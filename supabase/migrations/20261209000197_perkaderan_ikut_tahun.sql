-- Lajnah Perkaderan SIAP UNTUK TAHUN-TAHUN AKAN DATANG.
--
-- Sebelum ini metrik hanya mengira kumpulan `is_active`, jadi sebaik tahun baharu bermula dan kumpulan tahun lama
-- diarkibkan, angka tahun lama (prestasi, result, analisa, ranking) hilang. Kini, bila program yang diminta BUKAN
-- program semasa (bukan program aktif bertahun tertinggi), kumpulan yang diarkibkan turut dikira — tetapi tetap
-- terhad kepada kumpulan program itu sendiri. Program semasa berkelakuan seperti dahulu (kumpulan aktif sahaja).
--
-- Had yang SENGAJA kekal: mad'u dalam kumpulan yang diarkibkan dipadam kekal 6 bulan selepas diarkibkan
-- (migration 176 — pelajar bawah umur), jadi paparan per-mad'u tahun lama hanya ada dalam tempoh itu;
-- bilangan sesi/kumpulan tahun lama kekal.
--
--  A. perkaderan_program_semasa(uuid): program itu program semasa?
--  B. metrik_madu, metrik_kumpulan, result_data, prestasi_ringkasan, prestasi_ujian, ujian_roster ikut A.
--  C. perkaderan_analisa_usrah +p_program (tahun penuh program; julat tarikh masih boleh diberi).
--  D. perkaderan_ranking_3k +p_program.
--  E. perkaderan_slots +p_program (Pantauan Usrah Sekolah ikut tahun).
--  F. perkaderan_tamrin_cari terhad kepada kumpulan program tamrin itu.

create or replace function public.perkaderan_program_semasa(p_program uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_program is not distinct from public.perkaderan_program_resolve(null);
$$;
revoke all on function public.perkaderan_program_semasa(uuid) from public, anon, authenticated;

-- ============================== B/C. Metrik, analisa ==============================
-- perkaderan_metrik_madu (disalin daripada 20261208000191_perkaderan_aliran_result.sql, baris 175-243)
create or replace function public.perkaderan_metrik_madu(p_program uuid default null)
returns table (
  mad_u_id uuid, nama text, kelas text, tingkatan text, sekolah text, group_id uuid, no_kumpulan integer, group_name text,
  naqib_nama text, ditambah date,
  asas_hadir integer, asas_jumlah integer, baru_hadir integer, baru_jumlah integer,
  usrah_hadir integer, usrah_jumlah integer, usrah_ganti integer,
  tamrin_hadir integer, tamrin_jumlah integer, taq boolean, tampenor boolean, qtc boolean, tamrin_dianggar boolean,
  ujian_bil integer, ujian_pct numeric
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_prog  uuid;
  v_today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  v_cut   date;
begin
  if not (public.is_super_admin() or public.can_view_perkaderan()) then
    raise exception 'Tiada kebenaran melihat prestasi.' using errcode = '42501';
  end if;
  v_prog := public.perkaderan_program_resolve(p_program);
  select p.data_import_hingga into v_cut from public.perkaderan_program p where p.id = v_prog;
  v_cut := coalesce(v_cut, date '1900-01-01');

  return query
  with m as (
    select md.id, md.nama, md.kelas, coalesce(md.tingkatan, g.tingkatan) as tkt, g.sekolah, g.id as gid, g.no_kumpulan, g.group_name,
           nq.full_name as nq, (md.added_at at time zone 'Asia/Kuala_Lumpur')::date as ditambah,
           md.usrah_import_hadir as ah, md.usrah_import_jumlah as aj
      from public.sekolah_usrah_mad_u md
      join public.sekolah_usrah_groups g on g.id = md.group_id
      left join public.members nq on nq.id = g.naqib_member_id
     where md.is_active and (g.is_active or not public.perkaderan_program_semasa(v_prog)) and g.program_id is not distinct from v_prog
  ),
  ses as (
    select s.id as sid, s.group_id as gid, s.session_date as d
      from public.sekolah_usrah_sessions s
     where s.sumber is null and s.session_date > v_cut and s.session_date <= v_today
  ),
  tm as (
    select t.id, t.jenis, t.tingkatan, t.tarikh, t.tarikh_dianggar
      from public.perkaderan_tamrin t where t.program_id = v_prog and t.tarikh <= v_today
  )
  select m.id, m.nama, m.kelas, m.tkt, m.sekolah, m.gid, m.no_kumpulan, m.group_name, m.nq, m.ditambah,
         m.ah, m.aj,
         bh.n, bj.n,
         m.ah + bh.n, m.aj + bj.n, gn.n,
         th.n, tj.n,
         exists (select 1 from public.perkaderan_tamrin_attendance ta join tm on tm.id = ta.tamrin_id where ta.mad_u_id = m.id and tm.jenis = 'taq'),
         exists (select 1 from public.perkaderan_tamrin_attendance ta join tm on tm.id = ta.tamrin_id where ta.mad_u_id = m.id and tm.jenis = 'tampenor'),
         exists (select 1 from public.perkaderan_tamrin_attendance ta join tm on tm.id = ta.tamrin_id where ta.mad_u_id = m.id and tm.jenis = 'qtc'),
         exists (select 1 from tm where tm.tarikh_dianggar and (tm.tingkatan is null or tm.tingkatan = m.tkt)),
         uj.bil, uj.pct
    from m
    cross join lateral (select count(*)::int as n from public.sekolah_usrah_attendance a join ses on ses.sid = a.session_id
                         where a.mad_u_id = m.id and ses.gid = m.gid) bh
    cross join lateral (select count(*)::int as n from ses
                         where ses.gid = m.gid
                           and (ses.d >= m.ditambah or exists (select 1 from public.sekolah_usrah_attendance a where a.session_id = ses.sid and a.mad_u_id = m.id))) bj
    cross join lateral (select count(*)::int as n from public.sekolah_usrah_tetamu te join ses on ses.sid = te.session_id
                         where te.mad_u_id = m.id) gn
    cross join lateral (select count(*)::int as n from public.perkaderan_tamrin_attendance ta join tm on tm.id = ta.tamrin_id
                         where ta.mad_u_id = m.id) th
    cross join lateral (select count(*)::int as n from tm
                         where ((tm.tingkatan is null or tm.tingkatan = m.tkt) and (tm.tarikh_dianggar or tm.tarikh >= m.ditambah))
                            or exists (select 1 from public.perkaderan_tamrin_attendance ta where ta.tamrin_id = tm.id and ta.mad_u_id = m.id)) tj
    cross join lateral (select count(*)::int as bil, round(avg(100.0 * k.markah / u.markah_penuh), 1) as pct
                          from public.perkaderan_ujian_markah k join public.perkaderan_ujian u on u.id = k.ujian_id
                         where k.mad_u_id = m.id and u.program_id = v_prog) uj
   order by m.sekolah, m.tkt, m.no_kumpulan, m.nama;
end $$;

-- perkaderan_metrik_kumpulan (disalin daripada 20261208000193_fikrah_dikenal.sql, baris 27-98)
create or replace function public.perkaderan_metrik_kumpulan(p_program uuid default null)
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
      from public.sekolah_usrah_groups x where (x.is_active or not public.perkaderan_program_semasa(v_prog)) and x.program_id is not distinct from v_prog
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

-- perkaderan_result_data (disalin daripada 20261208000192_result_data_sesi_hadir.sql, baris 2-76)
create or replace function public.perkaderan_result_data(p_program uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_prog  uuid;
  v_today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  v_out   jsonb;
begin
  if not (public.is_super_admin() or public.can_view_perkaderan()) then
    raise exception 'Tiada kebenaran melihat result.' using errcode = '42501';
  end if;
  v_prog := public.perkaderan_program_resolve(p_program);

  select jsonb_build_object(
    'meta', jsonb_build_object(
      'program', (select to_jsonb(p) from (select id, nama, data_import_hingga from public.perkaderan_program where id = v_prog) p),
      'dijana', to_char(now() at time zone 'Asia/Kuala_Lumpur', 'YYYY-MM-DD HH24:MI'),
      'hari_ini', v_today),
    'madu', coalesce((select jsonb_agg(to_jsonb(x)) from public.perkaderan_metrik_madu(v_prog) x), '[]'::jsonb),
    'kumpulan', coalesce((select jsonb_agg(to_jsonb(x)) from public.perkaderan_metrik_kumpulan(v_prog) x), '[]'::jsonb),
    'naqib', coalesce((
      select jsonb_agg(jsonb_build_object(
        'group_id', g.id, 'member_id', n.id, 'nama', n.full_name, 'generasi', n.generasi, 'peranan',
        case o.ord when 1 then 'Utama' when 2 then 'Kedua' else 'Tambahan' end,
        'perlu_tukar_kata_laluan', coalesce(n.must_change_password, false), 'disekat', coalesce(n.disekat, false),
        'sesi_direkod', (select count(*)::int from public.sekolah_usrah_sessions s
                          where s.group_id = g.id and s.sumber is null and s.recorded_by is not null and s.recorded_by = n.user_id)))
        from public.sekolah_usrah_groups g
        cross join lateral unnest(array[g.naqib_member_id, g.default_partner_naqib_member_id] || g.naqib_tambahan) with ordinality as o(id, ord)
        join public.members n on n.id = o.id
       where (g.is_active or not public.perkaderan_program_semasa(v_prog)) and g.program_id is not distinct from v_prog), '[]'::jsonb),
    'sesi', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'group_id', s.group_id, 'tarikh', s.session_date, 'jenis', s.jenis, 'topik', s.topik, 'lokasi', s.location_text,
        'masa_mula', s.masa_mula, 'masa_tamat', s.masa_tamat, 'sumber', s.sumber,
        'silibus', (select string_agg('F' || ps.urutan, ', ' order by ps.urutan) from public.perkaderan_silibus ps where ps.id = any (s.silibus_ids)),
        'hadir_rekod', s.hadir_rekod, 'jumlah_rekod', s.jumlah_rekod,
        'hadir_baris', (select count(*)::int from public.sekolah_usrah_attendance a where a.session_id = s.id),
        'hadir', case when s.hadir_rekod is null and not exists (select 1 from public.sekolah_usrah_attendance a0 where a0.session_id = s.id) then null
                      when s.hadir_rekod is not null then s.hadir_rekod
                      else (select count(*)::int from public.sekolah_usrah_attendance a
                              join public.sekolah_usrah_mad_u mu on mu.id = a.mad_u_id and mu.is_active where a.session_id = s.id) end,
        'peluang', case when s.hadir_rekod is null and not exists (select 1 from public.sekolah_usrah_attendance a0 where a0.session_id = s.id) then null
                        when s.hadir_rekod is not null then s.jumlah_rekod
                        else (select count(*)::int from public.sekolah_usrah_mad_u mu
                               where mu.group_id = s.group_id and mu.is_active
                                 and ((mu.added_at at time zone 'Asia/Kuala_Lumpur')::date <= s.session_date
                                      or exists (select 1 from public.sekolah_usrah_attendance a where a.session_id = s.id and a.mad_u_id = mu.id))) end,
        'tetamu_berdaftar', (select count(*)::int from public.sekolah_usrah_tetamu t where t.session_id = s.id and t.mad_u_id is not null),
        'tetamu_lain', (select count(*)::int from public.sekolah_usrah_tetamu t where t.session_id = s.id and t.nama is not null),
        'pencatat', (select m.full_name from public.members m where m.user_id = s.recorded_by limit 1),
        'direkod_pada', (s.created_at at time zone 'Asia/Kuala_Lumpur')::date) order by s.session_date, s.created_at)
        from public.sekolah_usrah_sessions s join public.sekolah_usrah_groups g on g.id = s.group_id
       where (g.is_active or not public.perkaderan_program_semasa(v_prog)) and g.program_id is not distinct from v_prog and s.session_date <= v_today), '[]'::jsonb),
    'tamrin', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'nama', t.nama, 'jenis', t.jenis, 'tingkatan', t.tingkatan, 'tarikh', t.tarikh, 'tarikh_dianggar', t.tarikh_dianggar,
        'hadir', (select count(*)::int from public.perkaderan_tamrin_attendance ta
                    join public.sekolah_usrah_mad_u m on m.id = ta.mad_u_id join public.sekolah_usrah_groups g on g.id = m.group_id
                   where ta.tamrin_id = t.id and m.is_active and (g.is_active or not public.perkaderan_program_semasa(v_prog)) and g.program_id is not distinct from v_prog),
        'layak', (select count(*)::int from public.sekolah_usrah_mad_u m join public.sekolah_usrah_groups g on g.id = m.group_id
                   where m.is_active and (g.is_active or not public.perkaderan_program_semasa(v_prog)) and g.program_id is not distinct from v_prog
                     and ((t.tingkatan is null or t.tingkatan = coalesce(m.tingkatan, g.tingkatan))
                          and (t.tarikh_dianggar or t.tarikh >= (m.added_at at time zone 'Asia/Kuala_Lumpur')::date)
                          or exists (select 1 from public.perkaderan_tamrin_attendance ta where ta.tamrin_id = t.id and ta.mad_u_id = m.id)))
      ) order by t.tarikh, t.nama)
        from public.perkaderan_tamrin t where t.program_id = v_prog and t.tarikh <= v_today), '[]'::jsonb),
    'ujian', coalesce((
      select jsonb_agg(jsonb_build_object('id', u.id, 'nama', u.nama, 'tarikh', u.tarikh, 'penuh', u.markah_penuh, 'lulus', u.markah_lulus,
        'dinilai', (select count(*)::int from public.perkaderan_ujian_markah k where k.ujian_id = u.id),
        'purata_pct', (select round(avg(100.0 * k.markah / u.markah_penuh), 1) from public.perkaderan_ujian_markah k where k.ujian_id = u.id))
        order by u.tarikh)
        from public.perkaderan_ujian u where u.program_id = v_prog), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;

-- perkaderan_prestasi_ringkasan (disalin daripada 20261208000191_perkaderan_aliran_result.sql, baris 486-538)
create or replace function public.perkaderan_prestasi_ringkasan(p_program uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_prog  uuid;
  v_today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  v_out   jsonb;
begin
  if not (public.is_super_admin() or public.can_view_perkaderan()) then
    raise exception 'Tiada kebenaran melihat prestasi.' using errcode = '42501';
  end if;
  v_prog := public.perkaderan_program_resolve(p_program);

  with r as (select * from public.perkaderan_prestasi_madu(v_prog)),
  aktif as (
    select m.id, (m.added_at at time zone 'Asia/Kuala_Lumpur')::date as ditambah, g.id as gid, coalesce(m.tingkatan, g.tingkatan) as tkt
      from public.sekolah_usrah_mad_u m
      join public.sekolah_usrah_groups g on g.id = m.group_id
     where m.is_active and (g.is_active or not public.perkaderan_program_semasa(v_prog)) and g.program_id is not distinct from v_prog
  )
  select jsonb_build_object(
    'program', (select to_jsonb(p) from (select id, nama, sasaran_usrah from public.perkaderan_program where id = v_prog) p),
    'jumlah_madu', (select count(*) from r),
    'usrah_pct', (select case when sum(usrah_jumlah) > 0 then round(100.0 * sum(usrah_hadir) / sum(usrah_jumlah), 1) end from r),
    'tamrin_pct', (select case when sum(tamrin_jumlah) > 0 then round(100.0 * sum(tamrin_hadir) / sum(tamrin_jumlah), 1) end from r),
    'sekolah', coalesce((
      select jsonb_agg(jsonb_build_object(
        'sekolah', x.sekolah, 'madu', x.n,
        'usrah_pct', case when x.uj > 0 then round(100.0 * x.uh / x.uj, 1) end,
        'tamrin_pct', case when x.tj > 0 then round(100.0 * x.th / x.tj, 1) end) order by x.sekolah)
      from (select sekolah, count(*) n, sum(usrah_hadir) uh, sum(usrah_jumlah) uj, sum(tamrin_hadir) th, sum(tamrin_jumlah) tj
              from r group by sekolah) x), '[]'::jsonb),
    'tamrin', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'nama', t.nama, 'tarikh', t.tarikh,
        'hadir', (select count(*) from public.perkaderan_tamrin_attendance ta where ta.tamrin_id = t.id and ta.mad_u_id in (select id from aktif)),
        'jumlah', (select count(*) from aktif a
                    where ((t.tingkatan is null or t.tingkatan = a.tkt) and (t.tarikh_dianggar or a.ditambah <= t.tarikh))
                       or exists (select 1 from public.perkaderan_tamrin_attendance ta where ta.tamrin_id = t.id and ta.mad_u_id = a.id))) order by t.tarikh)
      from public.perkaderan_tamrin t where t.program_id = v_prog and t.tarikh <= v_today), '[]'::jsonb),
    'bulanan', coalesce((
      select jsonb_agg(jsonb_build_object('bulan', y.bulan, 'sesi', y.sesi, 'hadir', y.hadir, 'peluang', y.peluang) order by y.bulan)
      from (
        select to_char(s.session_date, 'YYYY-MM') as bulan, count(*) as sesi,
               sum(coalesce(s.hadir_rekod, (select count(*) from public.sekolah_usrah_attendance a where a.session_id = s.id))) as hadir,
               sum(coalesce(s.jumlah_rekod, (select count(*) from aktif k where k.gid = s.group_id and k.ditambah <= s.session_date))) as peluang
          from public.sekolah_usrah_sessions s
          join public.sekolah_usrah_groups g on g.id = s.group_id
         where g.program_id is not distinct from v_prog and s.session_date <= v_today
           and (s.hadir_rekod is not null or exists (select 1 from public.sekolah_usrah_attendance a0 where a0.session_id = s.id))
         group by 1) y), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;

-- perkaderan_prestasi_ujian (disalin daripada 20261125000178_perkaderan_ujian.sql, baris 79-97)
create or replace function public.perkaderan_prestasi_ujian(p_program uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_prog uuid;
begin
  if not (public.is_super_admin() or public.can_view_perkaderan()) then raise exception 'Tiada kebenaran melihat prestasi.' using errcode='42501'; end if;
  v_prog := public.perkaderan_program_resolve(p_program);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id',u.id,'nama',u.nama,'tarikh',u.tarikh,'penuh',u.markah_penuh,'lulus',u.markah_lulus,
      'dinilai', s.n, 'bil_lulus', s.l, 'purata', s.p, 'aktif', s.a) order by u.tarikh)
    from public.perkaderan_ujian u
    cross join lateral (
      select count(k.*)::int n, count(*) filter (where k.markah >= u.markah_lulus)::int l, round(avg(k.markah),1) p,
             (select count(*) from public.sekolah_usrah_mad_u m join public.sekolah_usrah_groups g on g.id=m.group_id
               where m.is_active and (g.is_active or not public.perkaderan_program_semasa(v_prog)) and g.program_id is not distinct from v_prog)::int a
        from public.perkaderan_ujian_markah k
        join public.sekolah_usrah_mad_u m on m.id = k.mad_u_id and m.is_active
       where k.ujian_id = u.id) s
    where u.program_id = v_prog), '[]'::jsonb);
end $$;

-- perkaderan_ujian_roster (disalin daripada 20261125000186_perkaderan_tamrin_ujian_lp_sahaja.sql, baris 54-74)
CREATE OR REPLACE FUNCTION public.perkaderan_ujian_roster(p_ujian uuid)
 RETURNS TABLE(mad_u_id uuid, nama text, tingkatan text, sekolah text, group_name text, markah numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_prog uuid; v_admin boolean := public.is_super_admin() or public.can_view_perkaderan();
begin
  select u.program_id into v_prog from public.perkaderan_ujian u where u.id = p_ujian;
  if v_prog is null then return; end if;
  if not v_admin then raise exception 'Tiada kebenaran.' using errcode='42501'; end if;
  return query
  select m.id, m.nama, m.tingkatan, g.sekolah, g.group_name,
         (select k.markah from public.perkaderan_ujian_markah k where k.ujian_id = p_ujian and k.mad_u_id = m.id)
    from public.sekolah_usrah_mad_u m
    join public.sekolah_usrah_groups g on g.id = m.group_id
   where m.is_active and (g.is_active or not public.perkaderan_program_semasa(v_prog)) and g.program_id is not distinct from v_prog
     
   order by g.sekolah, g.group_name, m.nama;
end $function$
;

-- perkaderan_analisa_usrah (disalin daripada 20261208000193, baris 100-173) + p_program
drop function if exists public.perkaderan_analisa_usrah(date, date);
create or replace function public.perkaderan_analisa_usrah(p_dari date default null, p_hingga date default null, p_program uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  v_tahun int;
  v_dari  date;
  v_hingga date;
  v_out jsonb;
begin
  if not (public.is_super_admin() or public.can_view_perkaderan()) then
    raise exception 'Tiada kebenaran melihat analisa.' using errcode = '42501';
  end if;
  if p_program is not null then
    select p.tahun into v_tahun from public.perkaderan_program p where p.id = p_program;
    if v_tahun is null then raise exception 'Program tidak dijumpai.'; end if;
  else
    v_tahun := extract(year from v_today)::int;
  end if;
  v_dari := date_trunc('month', coalesce(p_dari, make_date(v_tahun, 1, 1)))::date;
  v_hingga := least(coalesce(p_hingga, case when p_program is not null then make_date(v_tahun, 12, 31) else v_today end), v_today);
  if v_hingga < v_dari then
    -- Tahun program yang belum bermula: kosong, bukan ralat.
    if p_program is not null then
      return jsonb_build_object('dari', v_dari, 'hingga', v_dari, 'kumpulan', '[]'::jsonb, 'bulanan', '[]'::jsonb);
    end if;
    raise exception 'Julat tarikh tidak sah.';
  end if;

  with g as (
    select g.id, g.sekolah, g.group_name,
           greatest(v_dari, date_trunc('month', (g.created_at at time zone 'Asia/Kuala_Lumpur')::date)::date) as mula
      from public.sekolah_usrah_groups g
     where case when p_program is null then g.is_active
                else g.program_id = p_program and (g.is_active or not public.perkaderan_program_semasa(p_program)) end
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
revoke all on function public.perkaderan_analisa_usrah(date, date, uuid) from public, anon;
grant execute on function public.perkaderan_analisa_usrah(date, date, uuid) to authenticated;

-- ============================== D. Ranking 3K ikut program ==============================
drop function if exists public.perkaderan_ranking_3k(text);
create or replace function public.perkaderan_ranking_3k(p_tingkatan text default null, p_program uuid default null)
returns table (mad_u_id uuid, nama text, sekolah text, no_kumpulan int, tingkatan text,
               usrah_hadir int, usrah_jumlah int, taq boolean, tampenor boolean, qtc boolean, mata int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_super_admin() or public.can_view_perkaderan()) then
    raise exception 'Tiada kebenaran' using errcode = '42501';
  end if;
  return query
  select x.mad_u_id, x.nama, x.sekolah, x.no_kumpulan, x.tingkatan, x.usrah_hadir, x.usrah_jumlah, x.taq, x.tampenor, x.qtc,
         x.usrah_hadir + x.taq::int + x.tampenor::int + x.qtc::int
    from public.perkaderan_metrik_madu(p_program) x
   where p_tingkatan is null or x.tingkatan = p_tingkatan
   order by 11 desc, x.nama;
end $$;
revoke all on function public.perkaderan_ranking_3k(text, uuid) from public, anon;
grant execute on function public.perkaderan_ranking_3k(text, uuid) to authenticated;

-- ============================== E. Slot kumpulan ikut program ==============================
drop function if exists public.perkaderan_slots(text);
create or replace function public.perkaderan_slots(p_sekolah text, p_program uuid default null)
returns table(group_id uuid, tingkatan text, no_kumpulan integer, naqib_id uuid, naqib_nama text, partner_id uuid, partner_nama text,
              tambahan_ids uuid[], tambahan_nama text, madu integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_super_admin() or public.can_view_perkaderan()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  return query
  select g.id, g.tingkatan, g.no_kumpulan, g.naqib_member_id, n.full_name,
         g.default_partner_naqib_member_id, p.full_name, g.naqib_tambahan,
         (select string_agg(t.full_name, ' & ') from public.members t where t.id = any (g.naqib_tambahan)),
         (select count(*)::int from public.sekolah_usrah_mad_u m where m.group_id = g.id and m.is_active)
    from public.sekolah_usrah_groups g
    join public.members n on n.id = g.naqib_member_id
    left join public.members p on p.id = g.default_partner_naqib_member_id
   where g.sekolah = p_sekolah
     and case when p_program is null then g.is_active
              else g.program_id = p_program and (g.is_active or not public.perkaderan_program_semasa(p_program)) end
   order by g.tingkatan, g.no_kumpulan;
end $$;
revoke all on function public.perkaderan_slots(text, uuid) from public, anon;
grant execute on function public.perkaderan_slots(text, uuid) to authenticated;

-- ============================== F. Carian kehadiran tamrin ikut program tamrin ==============================
create or replace function public.perkaderan_tamrin_cari(p_tamrin uuid, p_q text, p_limit integer default 30)
returns table (mad_u_id uuid, nama text, sekolah text, tingkatan text, no_kumpulan integer, hadir boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  v_q text := lower(btrim(coalesce(p_q, '')));
  v_prog uuid;
begin
  if not (public.is_super_admin() or public.can_view_perkaderan()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  if char_length(v_q) < 2 then return; end if;
  select t.program_id into v_prog from public.perkaderan_tamrin t where t.id = p_tamrin;
  return query
  select m.id, m.nama, g.sekolah, coalesce(m.tingkatan, g.tingkatan), g.no_kumpulan,
         exists (select 1 from public.perkaderan_tamrin_attendance ta where ta.tamrin_id = p_tamrin and ta.mad_u_id = m.id)
    from public.sekolah_usrah_mad_u m
    join public.sekolah_usrah_groups g on g.id = m.group_id
   where m.is_active
     and (g.is_active or not public.perkaderan_program_semasa(v_prog))
     and g.program_id is not distinct from v_prog
     and position(v_q in lower(m.nama)) > 0
   order by (position(v_q in lower(m.nama)) = 1) desc, m.nama
   limit greatest(1, least(coalesce(p_limit, 30), 100));
end $$;
revoke all on function public.perkaderan_tamrin_cari(uuid, text, integer) from public, anon;
grant execute on function public.perkaderan_tamrin_cari(uuid, text, integer) to authenticated;
