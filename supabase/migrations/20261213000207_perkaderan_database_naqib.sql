-- Database keseluruhan naqib (Statistik Perkaderan, 2026-12-13).
-- Satu baris setiap naqib PER KUMPULAN (naqib dalam 2 kumpulan = 2 baris; naqib yang tidak hadir tidak dikira sesi).
-- "Hadir" sesuatu sesi: naqib_hadir_ids jika direkod; sesi import Google Form (tiada rekod naqib) dikira untuk semua naqib kumpulan;
-- selainnya pencatat sesi atau rakan naqib yang ditanda hadir. Akses: MT atau Jabatan Usrah (nombor telefon naqib terdedah kepada mereka).

create or replace function public.perkaderan_db_hadir(s public.sekolah_usrah_sessions, m_id uuid, m_user uuid)
returns boolean language sql immutable as $$
  select case
    when s.naqib_hadir_ids is not null then m_id = any (s.naqib_hadir_ids)
    when s.sumber = 'import_google_form' then true
    else coalesce(s.recorded_by = m_user, false)
         or (s.partner_naqib_member_id = m_id and coalesce(s.partner_naqib_hadir, false))
  end
$$;
revoke all on function public.perkaderan_db_hadir(public.sekolah_usrah_sessions, uuid, uuid) from public, anon;
grant execute on function public.perkaderan_db_hadir(public.sekolah_usrah_sessions, uuid, uuid) to authenticated;

create or replace function public.perkaderan_db_naqib()
returns table(naqib_id uuid, nama text, generasi text, no_tel text, peranan text, group_id uuid, sekolah text,
              tingkatan text, no_kumpulan integer, mad_u bigint, sesi_f bigint, sesi_b bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_view_perkaderan_usrah() then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  return query
  with peranan_g as (
    select g.id gid, g.naqib_member_id mid, 'Utama'::text p, 1 o from public.sekolah_usrah_groups g where g.is_active and g.naqib_member_id is not null
    union all
    select g.id, g.default_partner_naqib_member_id, 'Kedua', 2 from public.sekolah_usrah_groups g where g.is_active and g.default_partner_naqib_member_id is not null
    union all
    select g.id, t, 'Tambahan', 3 from public.sekolah_usrah_groups g, unnest(coalesce(g.naqib_tambahan, '{}')) t where g.is_active
  ), uniq as (
    select distinct on (gid, mid) gid, mid, p from peranan_g order by gid, mid, o
  )
  select m.id, m.full_name::text, m.generasi::text, m.no_tel::text, u.p, g.id, g.sekolah::text, g.tingkatan::text, g.no_kumpulan::integer,
    (select count(*) from public.sekolah_usrah_mad_u d where d.group_id = g.id and d.is_active),
    (select count(*) from public.sekolah_usrah_sessions s where s.group_id = g.id and s.jenis = 'fikrah' and public.perkaderan_db_hadir(s, m.id, m.user_id)),
    (select count(*) from public.sekolah_usrah_sessions s where s.group_id = g.id and s.jenis = 'bonding' and public.perkaderan_db_hadir(s, m.id, m.user_id))
  from uniq u
  join public.sekolah_usrah_groups g on g.id = u.gid
  join public.members m on m.id = u.mid;
end $$;
revoke all on function public.perkaderan_db_naqib() from public, anon;
grant execute on function public.perkaderan_db_naqib() to authenticated;

create or replace function public.perkaderan_db_sesi(p_group uuid, p_naqib uuid, p_jenis text)
returns table(sesi_id uuid, tarikh date, jenis text, topik text, lokasi text, silibus_ids uuid[], tingkatan text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_view_perkaderan_usrah() then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  return query
  select s.id, s.session_date, s.jenis::text, s.topik::text, s.location_text::text, s.silibus_ids, g.tingkatan::text
    from public.sekolah_usrah_sessions s
    join public.sekolah_usrah_groups g on g.id = s.group_id
    join public.members m on m.id = p_naqib
   where s.group_id = p_group and s.jenis = p_jenis and public.perkaderan_db_hadir(s, m.id, m.user_id)
   order by s.session_date desc, s.created_at desc;
end $$;
revoke all on function public.perkaderan_db_sesi(uuid, uuid, text) from public, anon;
grant execute on function public.perkaderan_db_sesi(uuid, uuid, text) to authenticated;
