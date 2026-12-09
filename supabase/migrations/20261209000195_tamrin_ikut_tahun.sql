-- Tamrin ikut TAHUN: satu TAQ, satu Tampenor, satu QTC bagi setiap tahun (program) — bukan satu setiap tingkatan.
-- Kehadiran direkod dengan mencari nama dalam SEMUA mad'u (bukan hanya kumpulan program) dan tanda terus.
--  A. Snapshot rollback (backup_20260929.*_pre_tahun).
--  B. perkaderan_program.tahun (satu program setiap tahun); tab ikut tahun di skrin Program & Tamrin.
--  C. Gabung rekod tamrin T4/T5 (import) jadi satu setiap jenis: kehadiran digabung, nama jadi TAQ/Tampenor/QTC, tingkatan dikosongkan.
--     Unik (program, jenis) bagi TAQ/Tampenor/QTC. tarikh_dianggar KEKAL (tarikh import 1 Jan 2026 masih sementara).
--  D. Program lalai bagi kumpulan baharu = program aktif dengan tahun tertinggi.
--  E. RPC kehadiran: perkaderan_tamrin_cari, perkaderan_tamrin_hadir, perkaderan_tamrin_tanda (tanda terus, satu mad'u).

-- ============================== A. Snapshot ==============================
create schema if not exists backup_20260929;
create table if not exists backup_20260929.perkaderan_program_pre_tahun as select * from public.perkaderan_program;
create table if not exists backup_20260929.perkaderan_tamrin_pre_tahun as select * from public.perkaderan_tamrin;
create table if not exists backup_20260929.perkaderan_tamrin_attendance_pre_tahun as select * from public.perkaderan_tamrin_attendance;

-- ============================== B. Tahun pada program ==============================
alter table public.perkaderan_program add column if not exists tahun smallint;
update public.perkaderan_program
   set tahun = coalesce(nullif((regexp_match(nama, '(20[0-9][0-9])'))[1], '')::smallint, extract(year from created_at)::smallint)
 where tahun is null;
alter table public.perkaderan_program alter column tahun set not null;
alter table public.perkaderan_program drop constraint if exists perkaderan_program_tahun_check;
alter table public.perkaderan_program add constraint perkaderan_program_tahun_check check (tahun between 2000 and 2100);
create unique index if not exists perkaderan_program_tahun_uq on public.perkaderan_program (tahun);

-- ============================== C. Gabung tamrin T4/T5 ==============================
do $$
declare
  r record;
  v_keep uuid;
begin
  for r in
    select program_id, jenis from public.perkaderan_tamrin
     where jenis in ('taq', 'tampenor', 'qtc')
     group by program_id, jenis having count(*) > 1
  loop
    select t.id into v_keep
      from public.perkaderan_tamrin t
     where t.program_id = r.program_id and t.jenis = r.jenis
     order by (select count(*) from public.perkaderan_tamrin_attendance a where a.tamrin_id = t.id) desc, t.tarikh, t.created_at, t.id
     limit 1;

    insert into public.perkaderan_tamrin_attendance (tamrin_id, mad_u_id)
    select v_keep, a.mad_u_id
      from public.perkaderan_tamrin_attendance a
      join public.perkaderan_tamrin t on t.id = a.tamrin_id
     where t.program_id = r.program_id and t.jenis = r.jenis and t.id <> v_keep
    on conflict do nothing;

    delete from public.perkaderan_tamrin
     where program_id = r.program_id and jenis = r.jenis and id <> v_keep;   -- kehadiran lama ikut cascade
  end loop;
end $$;

update public.perkaderan_tamrin
   set nama = case jenis when 'taq' then 'TAQ' when 'tampenor' then 'Tampenor' else 'QTC' end,
       tingkatan = null
 where jenis in ('taq', 'tampenor', 'qtc');

create unique index if not exists perkaderan_tamrin_jenis_program_uq
  on public.perkaderan_tamrin (program_id, jenis) where jenis in ('taq', 'tampenor', 'qtc');

-- ============================== D. Program lalai kumpulan baharu ==============================
create or replace function public.sekolah_usrah_groups_default_program()
returns trigger language plpgsql as $$
begin
  if new.program_id is null then
    select p.id into new.program_id from public.perkaderan_program p where p.aktif order by p.tahun desc, p.created_at desc limit 1;
  end if;
  return new;
end $$;

-- ============================== E. RPC kehadiran ==============================
-- Cari mad'u AKTIF (semua kumpulan, semua program) ikut nama; `hadir` = sudah direkod untuk tamrin ini.
create or replace function public.perkaderan_tamrin_cari(p_tamrin uuid, p_q text, p_limit integer default 30)
returns table (mad_u_id uuid, nama text, sekolah text, tingkatan text, no_kumpulan integer, hadir boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  v_q text := lower(btrim(coalesce(p_q, '')));
begin
  if not (public.is_super_admin() or public.can_view_perkaderan()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  if char_length(v_q) < 2 then return; end if;
  return query
  select m.id, m.nama, g.sekolah, coalesce(m.tingkatan, g.tingkatan), g.no_kumpulan,
         exists (select 1 from public.perkaderan_tamrin_attendance ta where ta.tamrin_id = p_tamrin and ta.mad_u_id = m.id)
    from public.sekolah_usrah_mad_u m
    join public.sekolah_usrah_groups g on g.id = m.group_id
   where m.is_active and g.is_active
     and position(v_q in lower(m.nama)) > 0
   order by (position(v_q in lower(m.nama)) = 1) desc, m.nama
   limit greatest(1, least(coalesce(p_limit, 30), 100));
end $$;
revoke all on function public.perkaderan_tamrin_cari(uuid, text, integer) from public, anon;
grant execute on function public.perkaderan_tamrin_cari(uuid, text, integer) to authenticated;

-- Semua yang sudah direkod hadir untuk tamrin ini (termasuk mad'u yang kemudian dinyahaktifkan).
create or replace function public.perkaderan_tamrin_hadir(p_tamrin uuid)
returns table (mad_u_id uuid, nama text, sekolah text, tingkatan text, no_kumpulan integer, is_active boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_super_admin() or public.can_view_perkaderan()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  return query
  select m.id, m.nama, g.sekolah, coalesce(m.tingkatan, g.tingkatan), g.no_kumpulan, m.is_active
    from public.perkaderan_tamrin_attendance ta
    join public.sekolah_usrah_mad_u m on m.id = ta.mad_u_id
    join public.sekolah_usrah_groups g on g.id = m.group_id
   where ta.tamrin_id = p_tamrin
   order by m.nama;
end $$;
revoke all on function public.perkaderan_tamrin_hadir(uuid) from public, anon;
grant execute on function public.perkaderan_tamrin_hadir(uuid) to authenticated;

-- Tanda / nyahtanda SATU mad'u (idempoten). Admin Lajnah (can_edit) / Super Admin sahaja.
create or replace function public.perkaderan_tamrin_tanda(p_tamrin uuid, p_mad_u uuid, p_hadir boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_super_admin() or public.can_edit_perkaderan()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.perkaderan_tamrin where id = p_tamrin) then
    raise exception 'Tamrin tidak dijumpai.';
  end if;
  if not exists (select 1 from public.sekolah_usrah_mad_u where id = p_mad_u) then
    raise exception 'Mad''u tidak dijumpai.';
  end if;
  if p_hadir then
    insert into public.perkaderan_tamrin_attendance (tamrin_id, mad_u_id) values (p_tamrin, p_mad_u) on conflict do nothing;
  else
    delete from public.perkaderan_tamrin_attendance where tamrin_id = p_tamrin and mad_u_id = p_mad_u;
  end if;
end $$;
revoke all on function public.perkaderan_tamrin_tanda(uuid, uuid, boolean) from public, anon;
grant execute on function public.perkaderan_tamrin_tanda(uuid, uuid, boolean) to authenticated;
