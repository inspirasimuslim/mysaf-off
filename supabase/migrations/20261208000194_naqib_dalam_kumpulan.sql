-- Naqib kedua/ketiga/keempat dikira bersama kumpulan masing-masing  (2026-12-08)
-- PEPIJAT: stat_perkaderan, perkaderan_naqib_overview dan perkaderan_naqib_sessions hanya memadankan `naqib_member_id` (naqib utama).
-- Naqib kedua (`default_partner_naqib_member_id`) dan naqib ketiga/keempat (`naqib_tambahan`) dipaparkan sebagai "Belum ada kumpulan" /
-- 0 kumpulan / 0 sesi walhal mereka ada kumpulan. Kini setiap naqib dikira dalam SETIAP kumpulan yang diuruskannya, apa jua peranannya.

-- 1. Statistik Perkaderan: naqib dipaparkan dalam kumpulan masing-masing.
--    Kunci lama `sekolah[].naqib[]` kekal (klien lama tidak rosak); kunci baharu `sekolah[].kumpulan[]` = kumpulan + senarai naqibnya.
create or replace function public.stat_perkaderan(p_year int)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not coalesce(public.can_view_perkaderan(), false) then
    perform public._stat_deny();
  end if;

  with grp as (
    select g.id, g.sekolah, g.tingkatan, g.no_kumpulan, g.group_name,
           coalesce((select count(*) from public.sekolah_usrah_mad_u mu where mu.group_id = g.id and mu.is_active), 0) as mad_u
      from public.sekolah_usrah_groups g
     where g.is_active
  ),
  pn as (
    select g.id as gid, o.id as member_id, o.ord, m.full_name as nama, m.generasi
      from public.sekolah_usrah_groups g
      cross join lateral unnest(array[g.naqib_member_id, g.default_partner_naqib_member_id] || g.naqib_tambahan) with ordinality as o(id, ord)
      join public.members m on m.id = o.id
     where g.is_active and o.id is not null
  ),
  naqib as (
    select pn.member_id, pn.nama, grp.sekolah, grp.group_name as kumpulan, grp.mad_u
      from pn join grp on grp.id = pn.gid
    union all
    -- Hanya naqib yang benar-benar dilantik tetapi tidak berada dalam mana-mana kumpulan aktif.
    select m.id, m.full_name, 'Belum ada kumpulan', null, 0
      from public.perkaderan_naqib_assignments a
      join public.members m on m.id = a.member_id
     where a.is_active and not exists (select 1 from pn where pn.member_id = a.member_id)
  ),
  sesi as (
    select extract(month from s.session_date)::int as bulan
    from public.sekolah_usrah_sessions s
    where extract(year from s.session_date)::int = p_year
  )
  select jsonb_build_object(
    'years', (
      select coalesce(jsonb_agg(y order by y desc), '[]'::jsonb) from (
        select distinct extract(year from session_date)::int as y from public.sekolah_usrah_sessions
        union select extract(year from now())::int
      ) s
    ),
    'jumlah_naqib', (select count(distinct member_id) from naqib),
    'jumlah_sesi', (select count(*) from sesi),
    'sesi_bulanan', (
      select coalesce(jsonb_agg(jsonb_build_object('bulan', mo, 'sesi', coalesce(x.n, 0)) order by mo), '[]'::jsonb)
      from generate_series(1, 12) mo
      left join (select bulan, count(*) as n from sesi group by 1) x on x.bulan = mo
    ),
    'sekolah', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'sekolah', t.sekolah,
        'bilangan_naqib', t.bil,
        'naqib', t.senarai,
        'kumpulan', t.kump
      ) order by t.sekolah), '[]'::jsonb)
      from (
        select
          s.sekolah,
          (select count(distinct n.member_id) from naqib n where n.sekolah = s.sekolah) as bil,
          (select coalesce(jsonb_agg(jsonb_build_object('nama', n.nama, 'kumpulan', n.kumpulan, 'mad_u', n.mad_u) order by n.nama), '[]'::jsonb)
             from naqib n where n.sekolah = s.sekolah) as senarai,
          (select coalesce(jsonb_agg(jsonb_build_object(
                    'tingkatan', gr.tingkatan, 'no', gr.no_kumpulan, 'nama', gr.group_name, 'mad_u', gr.mad_u,
                    'naqib', (select coalesce(jsonb_agg(jsonb_build_object(
                                       'nama', p.nama, 'generasi', p.generasi,
                                       'peranan', case p.ord when 1 then 'Utama' when 2 then 'Kedua' else 'Tambahan' end) order by p.ord), '[]'::jsonb)
                                from pn p where p.gid = gr.id)
                  ) order by gr.tingkatan, gr.no_kumpulan), '[]'::jsonb)
             from grp gr where gr.sekolah = s.sekolah) as kump
        from (select sekolah from naqib union select sekolah from grp) s
      ) t
    )
  ) into v_result;

  return v_result;
end;
$$;

-- 2. Senarai naqib (peringkat 1 admin): kumpulan dan sesi merangkumi naqib utama, kedua dan tambahan.
create or replace function public.perkaderan_naqib_overview()
returns table (
  member_id     uuid,
  full_name     text,
  generasi      text,
  sekolah_list  text,
  group_count   bigint,
  session_count bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    m.id,
    m.full_name,
    m.generasi,
    coalesce(string_agg(distinct g.sekolah, ', ' order by g.sekolah), 'Tiada kumpulan'),
    count(distinct g.id),
    count(s.id)
  from public.perkaderan_naqib_assignments a
  join public.members m on m.id = a.member_id
  left join public.sekolah_usrah_groups g
    on g.is_active
   and (g.naqib_member_id = m.id or g.default_partner_naqib_member_id = m.id or m.id = any (g.naqib_tambahan))
  left join public.sekolah_usrah_sessions s on s.group_id = g.id
  where a.is_active = true
    and (public.is_super_admin() or public.can_view_perkaderan())
  group by m.id, m.full_name, m.generasi
  order by m.full_name;
$$;

-- 3. Sesi semua kumpulan seorang naqib (utama, kedua atau tambahan).
create or replace function public.perkaderan_naqib_sessions(p_naqib_member_id uuid)
returns table (
  session_id    uuid,
  group_id      uuid,
  session_date  date,
  location_text text,
  sekolah       text,
  group_name    text
)
language sql
stable
security definer
set search_path = public
as $$
  select s.id, s.group_id, s.session_date, s.location_text, g.sekolah, g.group_name
  from public.sekolah_usrah_sessions s
  join public.sekolah_usrah_groups g on g.id = s.group_id
  where (g.naqib_member_id = p_naqib_member_id
         or g.default_partner_naqib_member_id = p_naqib_member_id
         or p_naqib_member_id = any (g.naqib_tambahan))
    and (public.is_super_admin() or public.can_view_perkaderan())
  order by s.session_date desc;
$$;

revoke all on function public.stat_perkaderan(int) from public, anon;
grant execute on function public.stat_perkaderan(int) to authenticated;
revoke all on function public.perkaderan_naqib_overview() from public, anon;
grant execute on function public.perkaderan_naqib_overview() to authenticated;
revoke all on function public.perkaderan_naqib_sessions(uuid) from public, anon;
grant execute on function public.perkaderan_naqib_sessions(uuid) to authenticated;

notify pgrst, 'reload schema';
