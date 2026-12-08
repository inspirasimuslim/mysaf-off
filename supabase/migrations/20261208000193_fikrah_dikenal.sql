-- Fikrah diliputi: satu takrif untuk semua skrin (Fikrah BERBEZA yang dapat dikenal pasti, dalam silibus kumpulan itu) + pelaporan sesi tanpa kod.  (2026-12-08)
-- Fikrah berbeza yang dapat dikenal pasti daripada sesi satu kumpulan: silibus_ids yang dipilih naqib, atau kod dalam topik sesi
-- import ('Fikrah 2', 'FF4', 'NF7', 'F5'). Hanya nombor yang wujud dalam senarai silibus kumpulan itu dikira. Tajuk bertulis tanpa kod
-- TIDAK ditekaan; sesi sebegitu dilaporkan berasingan (sesi_fikrah_tanpa_kod) supaya liputan Fikrah tidak nampak lebih rendah secara senyap.
create or replace function public.perkaderan_fikrah_dikenal(p_group uuid, p_dari date default null, p_hingga date default null)
returns table (urutan integer)
language sql stable security definer set search_path = public as $$
  with g as (select sekolah, tingkatan from public.sekolah_usrah_groups where id = p_group),
  allowed as (select k.urutan from g, public.perkaderan_silibus_kumpulan(g.sekolah, g.tingkatan) k),
  se as (
    select s.* from public.sekolah_usrah_sessions s
     where s.group_id = p_group and s.jenis = 'fikrah'
       and (p_dari is null or s.session_date >= p_dari) and (p_hingga is null or s.session_date <= p_hingga)
  ),
  c as (
    select ps.urutan from se cross join lateral unnest(se.silibus_ids) as u(sid) join public.perkaderan_silibus ps on ps.id = u.sid
    union
    select (r.m[1])::int from se cross join lateral regexp_matches(coalesce(se.topik, ''), '\m(?:fikrah|ff|nf|f)\s*(\d{1,2})\M', 'gi') as r(m)
     where cardinality(se.silibus_ids) = 0
  )
  select distinct c.urutan from c where c.urutan in (select a.urutan from allowed a) order by 1;
$$;
revoke all on function public.perkaderan_fikrah_dikenal(uuid, date, date) from public, anon;
grant execute on function public.perkaderan_fikrah_dikenal(uuid, date, date) to authenticated;

drop function if exists public.perkaderan_metrik_kumpulan(uuid);
create function public.perkaderan_metrik_kumpulan(p_program uuid default null)
returns table (
  group_id uuid, sekolah text, tingkatan text, no_kumpulan integer, group_name text, bermula date,
  madu integer, sesi_import integer, sesi_asal integer, sesi_bonding integer,
  bulan_sepatutnya integer, bulan_ada integer,
  hadir_sesi integer, peluang_sesi integer, sesi_dinilai integer,
  fikrah_diliputi integer, fikrah_jumlah integer, sesi_fikrah_tanpa_kod integer,
  sesi_terakhir date, sesi_asal_tanpa_hadir integer, sesi_asal_tanpa_masa integer, lewat_rekod_purata numeric
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_prog  uuid;
  v_today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
begin
  if not (public.is_super_admin() or public.can_view_perkaderan()) then
    raise exception 'Tiada kebenaran melihat analisa.' using errcode = '42501';
  end if;
  v_prog := public.perkaderan_program_resolve(p_program);

  return query
  with g as (
    select x.id, x.sekolah, x.tingkatan, x.no_kumpulan, x.group_name,
           (x.created_at at time zone 'Asia/Kuala_Lumpur')::date as cdate
      from public.sekolah_usrah_groups x where x.is_active and x.program_id is not distinct from v_prog
  ),
  se as (
    select s.* from public.sekolah_usrah_sessions s join g on g.id = s.group_id where s.session_date <= v_today
  ),
  sh as (
    select se.id as sid, se.group_id as gid, se.session_date as d, se.sumber, se.jenis,
           case when se.hadir_rekod is not null then se.hadir_rekod
                else (select count(*)::int from public.sekolah_usrah_attendance a
                        join public.sekolah_usrah_mad_u mu on mu.id = a.mad_u_id and mu.is_active where a.session_id = se.id) end as hadir,
           case when se.hadir_rekod is not null then se.jumlah_rekod
                else (select count(*)::int from public.sekolah_usrah_mad_u mu
                       where mu.group_id = se.group_id and mu.is_active
                         and ((mu.added_at at time zone 'Asia/Kuala_Lumpur')::date <= se.session_date
                              or exists (select 1 from public.sekolah_usrah_attendance a where a.session_id = se.id and a.mad_u_id = mu.id))) end as peluang,
           (se.hadir_rekod is not null or exists (select 1 from public.sekolah_usrah_attendance a where a.session_id = se.id)) as ada_data
      from se
  ),
  bln as (
    select g.id as gid, d::date as bulan
      from g, generate_series(date_trunc('month', g.cdate)::date, date_trunc('month', v_today)::date, interval '1 month') d
     where d::date < date_trunc('month', v_today)::date
        or exists (select 1 from se where se.group_id = g.id and date_trunc('month', se.session_date)::date = d::date)
  )
  select g.id, g.sekolah, g.tingkatan, g.no_kumpulan, g.group_name, g.cdate,
         (select count(*)::int from public.sekolah_usrah_mad_u mu where mu.group_id = g.id and mu.is_active),
         (select count(*)::int from se where se.group_id = g.id and se.sumber is not null),
         (select count(*)::int from se where se.group_id = g.id and se.sumber is null),
         (select count(*)::int from se where se.group_id = g.id and se.jenis = 'bonding'),
         (select count(*)::int from bln where bln.gid = g.id),
         (select count(*)::int from bln where bln.gid = g.id
            and exists (select 1 from se where se.group_id = g.id and date_trunc('month', se.session_date)::date = bln.bulan)),
         (select coalesce(sum(sh.hadir), 0)::int from sh where sh.gid = g.id and sh.ada_data),
         (select coalesce(sum(sh.peluang), 0)::int from sh where sh.gid = g.id and sh.ada_data),
         (select count(*)::int from sh where sh.gid = g.id and sh.ada_data),
         (select count(*)::int from public.perkaderan_fikrah_dikenal(g.id, null, v_today)),
         (select count(*)::int from public.perkaderan_silibus_kumpulan(g.sekolah, g.tingkatan)),
         (select count(*)::int from se
           where se.group_id = g.id and se.jenis = 'fikrah' and cardinality(se.silibus_ids) = 0
             and not exists (select 1 from regexp_matches(coalesce(se.topik, ''), '\m(?:fikrah|ff|nf|f)\s*(\d{1,2})\M', 'gi') r(m)
                              where (r.m[1])::int in (select k.urutan from public.perkaderan_silibus_kumpulan(g.sekolah, g.tingkatan) k))),
         (select max(se.session_date) from se where se.group_id = g.id),
         (select count(*)::int from sh where sh.gid = g.id and sh.sumber is null and not sh.ada_data),
         (select count(*)::int from se where se.group_id = g.id and se.sumber is null and se.masa_mula is null),
         (select round(avg(((se.created_at at time zone 'Asia/Kuala_Lumpur')::date - se.session_date))::numeric, 1)
            from se where se.group_id = g.id and se.sumber is null)
    from g
   order by g.sekolah, g.tingkatan, g.no_kumpulan;
end $$;

create or replace function public.perkaderan_analisa_usrah(p_dari date default null, p_hingga date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  v_dari  date := date_trunc('month', coalesce(p_dari, make_date(extract(year from v_today)::int, 1, 1)))::date;
  v_hingga date := least(coalesce(p_hingga, v_today), v_today);
  v_out jsonb;
begin
  if not (public.is_super_admin() or public.can_view_perkaderan()) then
    raise exception 'Tiada kebenaran melihat analisa.' using errcode = '42501';
  end if;
  if v_hingga < v_dari then raise exception 'Julat tarikh tidak sah.'; end if;

  with g as (
    select g.id, g.sekolah, g.group_name,
           greatest(v_dari, date_trunc('month', (g.created_at at time zone 'Asia/Kuala_Lumpur')::date)::date) as mula
      from public.sekolah_usrah_groups g where g.is_active
  ),
  s as (
    select s.id, s.group_id as gid, s.session_date, s.jenis, s.hadir_rekod, s.jumlah_rekod,
           greatest(1, coalesce(cardinality(s.silibus_ids), 0)) as unit
      from public.sekolah_usrah_sessions s
      join g on g.id = s.group_id
     where s.session_date between v_dari and v_hingga
  ),
  bln as (
    select g.id as gid, to_char(m, 'YYYY-MM') as bulan
      from g, generate_series(g.mula, date_trunc('month', v_hingga)::date, interval '1 month') m
     where m::date < date_trunc('month', v_today)::date
        or exists (select 1 from s where s.gid = g.id and date_trunc('month', s.session_date)::date = m::date)
  ),
  agg as (
    select g.id as gid,
      (select count(*) from s where s.gid = g.id) as sesi,
      (select count(distinct to_char(s.session_date, 'YYYY-MM')) from s where s.gid = g.id and to_char(s.session_date,'YYYY-MM') in (select bulan from bln where gid = g.id)) as bulan_ada,
      (select count(*) from bln where gid = g.id) as bulan_sepatutnya,
      (select count(*) from public.perkaderan_fikrah_dikenal(g.id, v_dari, v_hingga)) as unit_silibus,
      (select count(*) from s where s.gid = g.id and s.jenis = 'bonding') as sesi_bonding,
      (select coalesce(sum(coalesce(s.hadir_rekod, (select count(*) from public.sekolah_usrah_attendance a
                join public.sekolah_usrah_mad_u m on m.id = a.mad_u_id and m.is_active where a.session_id = s.id))), 0)
         from s where s.gid = g.id and (s.hadir_rekod is not null or exists (select 1 from public.sekolah_usrah_attendance a where a.session_id = s.id))) as hadir,
      (select coalesce(sum(coalesce(s.jumlah_rekod, (select count(*) from public.sekolah_usrah_mad_u m
                where m.group_id = s.gid and m.is_active and m.added_at::date <= s.session_date))), 0)
         from s where s.gid = g.id and (s.hadir_rekod is not null or exists (select 1 from public.sekolah_usrah_attendance a where a.session_id = s.id))) as peluang,
      (select max(session_date) from s where s.gid = g.id) as sesi_terakhir,
      (select coalesce(jsonb_agg(b.bulan order by b.bulan), '[]'::jsonb) from bln b
        where b.gid = g.id and not exists (select 1 from s where s.gid = g.id and to_char(s.session_date,'YYYY-MM') = b.bulan)) as bulan_tiada,
      (select count(*) from public.sekolah_usrah_mad_u m where m.group_id = g.id and m.is_active) as madu
    from g
  )
  select jsonb_build_object(
    'dari', v_dari, 'hingga', v_hingga,
    'kumpulan', coalesce((
      select jsonb_agg(jsonb_build_object(
        'group_id', g.id, 'sekolah', g.sekolah, 'group_name', g.group_name, 'madu', a.madu,
        'tingkatan', (select x.tingkatan from public.sekolah_usrah_groups x where x.id = g.id),
        'no_kumpulan', (select x.no_kumpulan from public.sekolah_usrah_groups x where x.id = g.id),
        'naqib', (select n.full_name from public.sekolah_usrah_groups x join public.members n on n.id = x.naqib_member_id where x.id = g.id),
        'naqib2', (select string_agg(n.full_name, ' & ' order by o.ord) from public.sekolah_usrah_groups x
                     cross join lateral unnest(array[x.default_partner_naqib_member_id] || x.naqib_tambahan) with ordinality as o(id, ord)
                     join public.members n on n.id = o.id where x.id = g.id),
        'sesi', a.sesi, 'sesi_bonding', a.sesi_bonding, 'unit_silibus', a.unit_silibus,
        'bulan_ada', a.bulan_ada, 'bulan_sepatutnya', a.bulan_sepatutnya,
        'hadir', a.hadir, 'peluang', a.peluang, 'sesi_terakhir', a.sesi_terakhir, 'bulan_tiada', a.bulan_tiada)
        order by g.sekolah, (select x.tingkatan from public.sekolah_usrah_groups x where x.id = g.id), (select x.no_kumpulan from public.sekolah_usrah_groups x where x.id = g.id), g.group_name)
      from g join agg a on a.gid = g.id), '[]'::jsonb),
    'bulanan', coalesce((
      select jsonb_agg(jsonb_build_object('bulan', y.bulan, 'kumpulan_ada', y.ada, 'kumpulan_sepatutnya', y.perlu) order by y.bulan)
      from (select b.bulan, count(*) as perlu,
                   count(*) filter (where exists (select 1 from s where s.gid = b.gid and to_char(s.session_date,'YYYY-MM') = b.bulan)) as ada
              from bln b group by b.bulan) y), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;

revoke all on function public.perkaderan_metrik_kumpulan(uuid) from public, anon;
grant execute on function public.perkaderan_metrik_kumpulan(uuid) to authenticated;
