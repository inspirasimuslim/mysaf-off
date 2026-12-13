-- Grid kehadiran usrah per mad'u per bulan (rujukan: Google Sheet PIC "KEHADIRAN USRAH (2026)").
-- Sejarah (Jan-Dis 2026, sebelum naqib merekod dalam app) disimpan di sini; sesi yang direkod dalam app
-- diterbitkan semula semasa eksport (perkaderan_grid_export) dan mengatasi grid bagi bulan yang sama.

alter table public.sekolah_usrah_mad_u add column if not exists urutan integer;

create table if not exists public.sekolah_usrah_grid (
  mad_u_id uuid not null references public.sekolah_usrah_mad_u (id) on delete cascade,
  tahun    integer not null,
  bulan    integer not null check (bulan between 1 and 12),
  ff       text,                        -- kod Fikrah dihadiri, cth 'F1, F2'
  fb       integer check (fb is null or fb between 0 and 9),  -- bilangan Bonding dihadiri
  primary key (mad_u_id, tahun, bulan)
);

alter table public.sekolah_usrah_grid enable row level security;

drop policy if exists sekolah_usrah_grid_select on public.sekolah_usrah_grid;
create policy sekolah_usrah_grid_select on public.sekolah_usrah_grid
  for select to authenticated
  using (public.is_super_admin() or public.can_view_perkaderan());

revoke all on public.sekolah_usrah_grid from anon, public;
grant select on public.sekolah_usrah_grid to authenticated;

-- Eksport: satu jsonb. Hanya Super Admin / can_view_perkaderan.
create or replace function public.perkaderan_grid_export(p_tahun integer)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v jsonb;
begin
  if not (public.is_super_admin() or public.can_view_perkaderan()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;

  with grp as (
    select g.id, g.sekolah, g.tingkatan, g.no_kumpulan, g.naqib_member_id, g.default_partner_naqib_member_id, g.naqib_tambahan
    from sekolah_usrah_groups g
    where g.is_active and g.tingkatan is not null and g.no_kumpulan is not null
  ),
  naq as (
    select g.id gid,
      (select jsonb_agg(jsonb_build_object('nama', m.full_name, 'gen', m.generasi, 'jantina', m.jantina) order by x.ord)
         from (select id_, ord from (
                 select g.naqib_member_id id_, 1 ord
                 union all select g.default_partner_naqib_member_id, 2
                 union all select u, 3 from unnest(coalesce(g.naqib_tambahan, '{}'::uuid[])) u) q where id_ is not null) x
         join members m on m.id = x.id_) naqib
    from grp g
  ),
  madu as (
    select m.id, m.group_id, m.nama, coalesce(m.urutan, 1000000) urutan, m.added_at
    from sekolah_usrah_mad_u m join grp g on g.id = m.group_id
    where m.is_active
  ),
  tamrin as (
    select md.id,
      bool_or(t.jenis = 'taq') taq, bool_or(t.jenis = 'tampenor') tamp, bool_or(t.jenis = 'qtc') qtc
    from madu md
    join perkaderan_tamrin_attendance a on a.mad_u_id = md.id
    join perkaderan_tamrin t on t.id = a.tamrin_id
    group by md.id
  ),
  -- diterbitkan daripada sesi dalam app
  sesi as (
    select a.mad_u_id, extract(month from s.session_date)::int bulan,
      (select string_agg(distinct 'F' || sl.urutan::text, ', ' order by 'F' || sl.urutan::text)
         from perkaderan_silibus sl where sl.id = any(coalesce(s.silibus_ids, '{}'::uuid[])) and s.jenis = 'fikrah') ff,
      case when s.jenis = 'bonding' then 1 else 0 end fb
    from sekolah_usrah_attendance a
    join sekolah_usrah_sessions s on s.id = a.session_id
    where extract(year from s.session_date) = p_tahun
  ),
  sesi_agg as (
    select mad_u_id, bulan,
      string_agg(distinct ff, ', ' order by ff) ff, sum(fb)::int fb
    from sesi group by 1, 2
  ),
  bulan_madu as (
    select coalesce(s.mad_u_id, g.mad_u_id) mad_u_id, coalesce(s.bulan, g.bulan) bulan,
      case when s.mad_u_id is not null then s.ff else g.ff end ff,
      case when s.mad_u_id is not null then s.fb else g.fb end fb
    from sesi_agg s
    full join (select * from sekolah_usrah_grid where tahun = p_tahun) g
      on g.mad_u_id = s.mad_u_id and g.bulan = s.bulan
  ),
  madu_json as (
    select md.group_id,
      jsonb_agg(jsonb_build_object(
        'nama', md.nama, 'urutan', md.urutan,
        'taq', coalesce(t.taq, false), 'tamp', coalesce(t.tamp, false), 'qtc', coalesce(t.qtc, false),
        'bulan', coalesce((select jsonb_object_agg(b.bulan::text, jsonb_build_object('ff', b.ff, 'fb', b.fb))
                           from bulan_madu b where b.mad_u_id = md.id), '{}'::jsonb)
      ) order by md.urutan, md.nama) rows
    from madu md left join tamrin t on t.id = md.id
    group by md.group_id
  )
  select jsonb_build_object(
    'tahun', p_tahun,
    'kumpulan', coalesce(jsonb_agg(jsonb_build_object(
        'sekolah', g.sekolah, 'tingkatan', g.tingkatan, 'no', g.no_kumpulan,
        'naqib', coalesce(n.naqib, '[]'::jsonb), 'madu', coalesce(mj.rows, '[]'::jsonb))
      order by g.sekolah, g.tingkatan, g.no_kumpulan), '[]'::jsonb))
  into v
  from grp g
  left join naq n on n.gid = g.id
  left join madu_json mj on mj.group_id = g.id;

  return v;
end;
$$;

revoke all on function public.perkaderan_grid_export(integer) from public, anon;
grant execute on function public.perkaderan_grid_export(integer) to authenticated;
