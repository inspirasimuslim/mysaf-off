-- perkaderan_export(): sesi import (laporan Google Form lama) hanya menyimpan BILANGAN hadir
-- (sekolah_usrah_sessions.hadir_rekod / jumlah_rekod), bukan nama mad'u. Versi 094 mengira
-- bilangan_hadir daripada baris sekolah_usrah_attendance sahaja, jadi 110 daripada 112 sesi 2026
-- dilaporkan "0 hadir" dan setiap mad'u ditanda "Tidak" dalam Kehadiran Terperinci.
--   * bilangan_hadir = coalesce(hadir_rekod, bilangan baris kehadiran) — sama dengan perkaderan_analisa_usrah.
--   * Sesi import tanpa baris kehadiran (hanya bilangan, atau langsung tiada data hadir) TIDAK disenaraikan dalam
--     kehadiran_terperinci (menanda semua "Tidak" ialah maklumat palsu). Import tanpa sebarang data hadir dilaporkan
--     bilangan_hadir = null (tidak diketahui), bukan 0. ringkasan_sesi membawa jumlah_rekod + jenis_rekod.
-- Bentuk jsonb hanya ditambah dua kunci (jumlah_rekod, jenis_rekod); klien lama mengabaikannya.

create or replace function public.perkaderan_export(p_group_id uuid default null, p_month int default null, p_year int default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not (public.is_super_admin() or public.can_view_perkaderan()) then
    raise exception 'Eksport ini hanya untuk admin LAJNAH PERKADERAN.' using errcode = 'PK001';
  end if;

  with relevant_groups as (
    select g.id, g.group_name, g.sekolah, g.is_active as group_active, m.full_name as naqib_name
    from public.sekolah_usrah_groups g
    join public.members m on m.id = g.naqib_member_id
    where p_group_id is null or g.id = p_group_id
  ),
  session_summary as (
    select
      rg.group_name,
      rg.naqib_name,
      rg.sekolah,
      rg.group_active,
      s.id as session_id,
      s.session_date,
      s.location_text,
      s.topik,
      pm.full_name as partner_naqib_name,
      s.partner_naqib_hadir,
      s.hadir_rekod,
      s.jumlah_rekod,
      s.sumber,
      (select count(*) from public.sekolah_usrah_attendance a where a.session_id = s.id) as bilangan_baris
    from public.sekolah_usrah_sessions s
    join relevant_groups rg on rg.id = s.group_id
    left join public.members pm on pm.id = s.partner_naqib_member_id
    where (p_month is null or extract(month from s.session_date) = p_month)
      and (p_year is null or extract(year from s.session_date) = p_year)
  ),
  -- Mad'u relevan bagi setiap sesi: AKTIF sekarang, PLUS mana-mana mad'u yang
  -- sudah dibuang tetapi ada rekod hadir sejarah pada sesi itu — sejarah tidak
  -- pernah hilang daripada laporan walaupun mad'u itu sudah tiada dalam senarai.
  relevant_mad_u as (
    select s.id as session_id, mu.id as mad_u_id, mu.nama, mu.tingkatan, mu.is_active as mad_u_active
    from public.sekolah_usrah_sessions s
    join relevant_groups rg on rg.id = s.group_id
    join public.sekolah_usrah_mad_u mu on mu.group_id = s.group_id and mu.is_active = true
    union
    select a.session_id, mu.id, mu.nama, mu.tingkatan, mu.is_active
    from public.sekolah_usrah_attendance a
    join public.sekolah_usrah_mad_u mu on mu.id = a.mad_u_id
    join public.sekolah_usrah_sessions s on s.id = a.session_id
    join relevant_groups rg on rg.id = s.group_id
  ),
  -- `detail` bercantum dengan `session_summary` (bukan `sekolah_usrah_sessions`
  -- terus), jadi tapisan bulan/tahun di atas terpakai automatik di sini juga.
  -- Sesi yang hanya ada bilangan (import) tiada butiran nama, jadi dikecualikan.
  detail as (
    select
      ss.group_name,
      ss.group_active,
      rm.nama,
      rm.tingkatan,
      rm.mad_u_active,
      ss.session_date,
      ss.partner_naqib_name,
      ss.partner_naqib_hadir,
      exists (
        select 1 from public.sekolah_usrah_attendance a
        where a.session_id = rm.session_id and a.mad_u_id = rm.mad_u_id
      ) as hadir
    from relevant_mad_u rm
    join session_summary ss on ss.session_id = rm.session_id
    where ss.bilangan_baris > 0 or ss.sumber is distinct from 'import_google_form'
  )
  select jsonb_build_object(
    'ringkasan_sesi', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'kumpulan', group_name,
          'naqib', naqib_name,
          'sekolah', sekolah,
          'status_kumpulan', case when group_active then 'Aktif' else 'Diarkib' end,
          'tarikh', session_date,
          'lokasi', location_text,
          'topik', topik,
          'bilangan_hadir', case when sumber = 'import_google_form' and hadir_rekod is null and bilangan_baris = 0
                                 then null else coalesce(hadir_rekod, bilangan_baris) end,
          'jumlah_rekod', jumlah_rekod,
          'jenis_rekod', case when hadir_rekod is not null and bilangan_baris = 0
                              then 'Bilangan sahaja (sesi import, nama tidak disimpan)'
                              when sumber = 'import_google_form' and hadir_rekod is null and bilangan_baris = 0
                              then 'Tiada rekod kehadiran (sesi import)'
                              else 'Senarai nama' end,
          'partner_naqib', partner_naqib_name,
          'partner_hadir', case when partner_naqib_name is null then null else partner_naqib_hadir end
        ) order by group_name, session_date
      ), '[]'::jsonb)
      from session_summary
    ),
    'kehadiran_terperinci', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'kumpulan', group_name,
          'status_kumpulan', case when group_active then 'Aktif' else 'Diarkib' end,
          'nama_mad_u', nama,
          'status_mad_u', case when mad_u_active then 'Aktif' else 'Tidak Aktif' end,
          'tingkatan', tingkatan,
          'tarikh_sesi', session_date,
          'hadir', hadir,
          'partner_naqib', partner_naqib_name,
          'partner_hadir', case when partner_naqib_name is null then null else partner_naqib_hadir end
        ) order by group_name, session_date, nama
      ), '[]'::jsonb)
      from detail
    )
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.perkaderan_export(uuid, int, int) from public, anon;
grant execute on function public.perkaderan_export(uuid, int, int) to authenticated;

notify pgrst, 'reload schema';
