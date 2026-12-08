-- Perkaderan: aliran lengkap (silibus ikut sekolah, masa sesi, tetamu) + metrik kanonik untuk result Jawatankuasa Merit  (2026-12-08)
--  A. perkaderan_silibus.sekolah (null = lalai semua sekolah); fungsi pilih senarai silibus bagi satu kumpulan.
--  B. sekolah_usrah_sessions: masa_mula/masa_tamat; semakan (tiada tarikh masa hadapan, tiada sesi bertindih data import, lokasi wajib);
--     satu sesi asal bagi (kumpulan, tarikh, jenis).
--  C. sekolah_usrah_tetamu: mad'u kumpulan lain / tetamu tidak berdaftar yang hadir sesi ini.
--  D. perkaderan_program.data_import_hingga (garis pemisah data import vs data asal); perkaderan_tamrin.tarikh_dianggar.
--  E. Metrik kanonik: perkaderan_metrik_madu / perkaderan_metrik_kumpulan / perkaderan_result_data. Prestasi, Ranking 3K dan Analisa kini
--     berkongsi definisi yang sama (sebelum ini tiga skrin memberi angka berbeza).
--  PEPIJAT dibetulkan: (1) Prestasi mengabaikan kehadiran usrah import (asas) tetapi Ranking memasukkannya; (2) penyebut tamrin mengira
--  semua tamrin T4+T5 untuk setiap mad'u; (3) tamrin bertarikh sementara (1 Jan) menjadikan penyebut 0; (4) Analisa mengira bulan semasa
--  sebagai 'tiada sesi' sebelum bulan itu tamat.

-- ============================== A. Silibus ikut sekolah ==============================
alter table public.perkaderan_silibus add column if not exists sekolah text;
alter table public.perkaderan_silibus drop constraint if exists perkaderan_silibus_tingkatan_urutan_key;
create unique index if not exists perkaderan_silibus_unik on public.perkaderan_silibus (coalesce(sekolah, ''), tingkatan, urutan);

-- Senarai khusus sekolah jika ada untuk (sekolah, tingkatan) itu; jika tidak, senarai lalai (sekolah null).
create or replace function public.perkaderan_silibus_kumpulan(p_sekolah text, p_tingkatan text)
returns table (id uuid, urutan integer, tajuk text, khusus boolean)
language sql stable security definer set search_path = public as $$
  with pilih as (
    select case when exists (select 1 from public.perkaderan_silibus x where x.tingkatan = p_tingkatan and x.sekolah = p_sekolah)
                then p_sekolah else null end as sk
  )
  select s.id, s.urutan, s.tajuk, (s.sekolah is not null)
    from public.perkaderan_silibus s, pilih
   where s.tingkatan = p_tingkatan and s.sekolah is not distinct from pilih.sk
   order by s.urutan;
$$;
revoke all on function public.perkaderan_silibus_kumpulan(text, text) from public, anon;
grant execute on function public.perkaderan_silibus_kumpulan(text, text) to authenticated;

-- ============================== D. Garis pemisah import + tarikh tamrin dianggar ==============================
alter table public.perkaderan_program add column if not exists data_import_hingga date;
update public.perkaderan_program set data_import_hingga = date '2026-11-30'
 where nama = 'Pra-Keahlian 2026' and data_import_hingga is null;

alter table public.perkaderan_tamrin add column if not exists tarikh_dianggar boolean not null default false;
update public.perkaderan_tamrin set tarikh_dianggar = true where tarikh = date '2026-01-01' and nama ilike '%import%';

-- Bila admin menukar tarikh tamrin dianggar, tarikh itu kini sebenar dan akhiran "(import ...)" dibuang daripada nama.
create or replace function public.perkaderan_tamrin_tarikh_sebenar() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.tarikh is distinct from old.tarikh and new.tarikh_dianggar is not distinct from old.tarikh_dianggar and old.tarikh_dianggar then
    new.tarikh_dianggar := false;
    new.nama := coalesce(nullif(btrim(regexp_replace(new.nama, '\s*\(import[^)]*\)\s*$', '')), ''), new.nama);
  end if;
  return new;
end $$;
drop trigger if exists perkaderan_tamrin_tarikh_sebenar on public.perkaderan_tamrin;
create trigger perkaderan_tamrin_tarikh_sebenar before update on public.perkaderan_tamrin
  for each row execute function public.perkaderan_tamrin_tarikh_sebenar();

-- Pembetulan rekod usrah sebelum garis import bagi satu mad'u (admin Lajnah / Super Admin sahaja).
create or replace function public.perkaderan_set_asas(p_mad_u uuid, p_hadir integer, p_jumlah integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_super_admin() or public.can_edit_perkaderan()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  if p_hadir is null or p_jumlah is null or p_hadir < 0 or p_jumlah < 0 or p_hadir > p_jumlah or p_jumlah > 40 then
    raise exception 'Hadir mesti antara 0 dan jumlah (maksimum 40).';
  end if;
  update public.sekolah_usrah_mad_u set usrah_import_hadir = p_hadir, usrah_import_jumlah = p_jumlah where id = p_mad_u;
  if not found then raise exception 'Mad''u tidak dijumpai.'; end if;
end $$;
revoke all on function public.perkaderan_set_asas(uuid, integer, integer) from public, anon;
grant execute on function public.perkaderan_set_asas(uuid, integer, integer) to authenticated;

-- ============================== B. Sesi: masa, semakan, keunikan ==============================
alter table public.sekolah_usrah_sessions
  add column if not exists masa_mula time,
  add column if not exists masa_tamat time;

create or replace function public.perkaderan_sesi_semak() returns trigger
language plpgsql set search_path = public as $$
declare
  v_today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  v_hingga date;
begin
  if new.sumber is not null then return new; end if;  -- sesi import: tiada semakan
  if tg_op = 'INSERT' or new.session_date is distinct from old.session_date then
    if new.session_date > v_today then
      raise exception 'Tarikh sesi tidak boleh pada masa hadapan.';
    end if;
    select p.data_import_hingga into v_hingga
      from public.sekolah_usrah_groups g join public.perkaderan_program p on p.id = g.program_id
     where g.id = new.group_id;
    if v_hingga is not null and new.session_date <= v_hingga then
      raise exception 'Data usrah hingga % telah diimport. Sesi baharu mesti selepas tarikh itu; hubungi Lajnah Perkaderan untuk pembetulan.',
        to_char(v_hingga, 'DD-MM-YYYY');
    end if;
  end if;
  if tg_op = 'INSERT' and coalesce(btrim(new.location_text), '') = '' then
    raise exception 'Lokasi sesi wajib diisi.';
  end if;
  if new.masa_mula is not null and new.masa_tamat is not null and new.masa_tamat <= new.masa_mula then
    raise exception 'Masa tamat mesti selepas masa mula.';
  end if;
  return new;
end $$;
drop trigger if exists sekolah_usrah_sessions_semak on public.sekolah_usrah_sessions;
create trigger sekolah_usrah_sessions_semak before insert or update on public.sekolah_usrah_sessions
  for each row execute function public.perkaderan_sesi_semak();

create unique index if not exists sekolah_usrah_sessions_asal_unik
  on public.sekolah_usrah_sessions (group_id, session_date, jenis) where sumber is null;

-- ============================== C. Tetamu (mad'u kumpulan lain / tidak berdaftar) ==============================
create table if not exists public.sekolah_usrah_tetamu (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sekolah_usrah_sessions (id) on delete cascade,
  mad_u_id   uuid references public.sekolah_usrah_mad_u (id) on delete cascade,
  nama       text check (nama is null or char_length(btrim(nama)) between 2 and 120),
  created_at timestamptz not null default now(),
  check ((mad_u_id is not null and nama is null) or (mad_u_id is null and nama is not null))
);
create unique index if not exists sekolah_usrah_tetamu_madu_unik on public.sekolah_usrah_tetamu (session_id, mad_u_id) where mad_u_id is not null;
create unique index if not exists sekolah_usrah_tetamu_nama_unik on public.sekolah_usrah_tetamu (session_id, lower(btrim(nama))) where nama is not null;
create index if not exists sekolah_usrah_tetamu_madu_idx on public.sekolah_usrah_tetamu (mad_u_id);

alter table public.sekolah_usrah_tetamu enable row level security;
drop policy if exists sekolah_usrah_tetamu_select on public.sekolah_usrah_tetamu;
create policy sekolah_usrah_tetamu_select on public.sekolah_usrah_tetamu for select to authenticated
  using (public.is_super_admin() or public.can_view_perkaderan() or public.is_own_naqib_session(session_id));
drop policy if exists sekolah_usrah_tetamu_insert on public.sekolah_usrah_tetamu;
create policy sekolah_usrah_tetamu_insert on public.sekolah_usrah_tetamu for insert to authenticated
  with check (public.is_super_admin() or public.can_edit_perkaderan() or public.is_own_naqib_session(session_id));
drop policy if exists sekolah_usrah_tetamu_delete on public.sekolah_usrah_tetamu;
create policy sekolah_usrah_tetamu_delete on public.sekolah_usrah_tetamu for delete to authenticated
  using (public.is_super_admin() or public.can_edit_perkaderan() or public.is_own_naqib_session(session_id));
revoke all on public.sekolah_usrah_tetamu from anon;
revoke truncate, references, trigger, update on public.sekolah_usrah_tetamu from authenticated;

create or replace function public.perkaderan_tetamu_semak() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.mad_u_id is not null and exists (
       select 1 from public.sekolah_usrah_mad_u m join public.sekolah_usrah_sessions s on s.id = new.session_id
        where m.id = new.mad_u_id and m.group_id = s.group_id) then
    raise exception 'Mad''u ini ahli kumpulan sesi ini. Tandakan dalam senarai kehadiran biasa.';
  end if;
  return new;
end $$;
drop trigger if exists sekolah_usrah_tetamu_semak on public.sekolah_usrah_tetamu;
create trigger sekolah_usrah_tetamu_semak before insert on public.sekolah_usrah_tetamu
  for each row execute function public.perkaderan_tetamu_semak();

-- Cari mad'u kumpulan lain (nama, sekolah, tingkatan, kumpulan sahaja; tiada telefon).
create or replace function public.perkaderan_cari_madu_lain(p_group_id uuid, p_q text)
returns table (mad_u_id uuid, nama text, sekolah text, tingkatan text, no_kumpulan integer)
language plpgsql stable security definer set search_path = public as $$
declare v_q text := btrim(coalesce(p_q, ''));
begin
  if not (public.is_super_admin() or public.can_edit_perkaderan() or public.is_own_naqib_group(p_group_id)) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  if char_length(v_q) < 2 then return; end if;
  v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  return query
  select m.id, m.nama, g.sekolah, coalesce(m.tingkatan, g.tingkatan), g.no_kumpulan
    from public.sekolah_usrah_mad_u m
    join public.sekolah_usrah_groups g on g.id = m.group_id
   where m.is_active and g.is_active and g.id <> p_group_id and m.nama ilike '%' || v_q || '%'
   order by m.nama limit 15;
end $$;
revoke all on function public.perkaderan_cari_madu_lain(uuid, text) from public, anon;
grant execute on function public.perkaderan_cari_madu_lain(uuid, text) to authenticated;

-- ============================== E. Metrik kanonik ==============================
-- Per mad'u. Usrah = asas (data import hingga garis pemisah) + sesi asal naqib selepas garis itu.
-- Hadir tidak pernah melebihi jumlah: sesi/tamrin yang dihadiri sentiasa masuk penyebut.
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
     where md.is_active and g.is_active and g.program_id is not distinct from v_prog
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
revoke all on function public.perkaderan_metrik_madu(uuid) from public, anon;
grant execute on function public.perkaderan_metrik_madu(uuid) to authenticated;

-- Per kumpulan (peringkat sesi: termasuk sesi import yang hanya ada bilangan).
create or replace function public.perkaderan_metrik_kumpulan(p_program uuid default null)
returns table (
  group_id uuid, sekolah text, tingkatan text, no_kumpulan integer, group_name text, bermula date,
  madu integer, sesi_import integer, sesi_asal integer, sesi_bonding integer,
  bulan_sepatutnya integer, bulan_ada integer,
  hadir_sesi integer, peluang_sesi integer, sesi_dinilai integer,
  fikrah_diliputi integer, fikrah_jumlah integer,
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
  ),
  cov as (
    select se.group_id as gid, ps.urutan
      from se cross join lateral unnest(se.silibus_ids) as u(sid) join public.perkaderan_silibus ps on ps.id = u.sid
     where se.jenis = 'fikrah'
    union
    select se.group_id, (r.m[1])::int
      from se cross join lateral regexp_matches(coalesce(se.topik, ''), 'fikrah\s*(\d+)', 'gi') as r(m)
     where se.jenis = 'fikrah' and cardinality(se.silibus_ids) = 0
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
         (select count(distinct cov.urutan)::int from cov
           where cov.gid = g.id and cov.urutan in (select k.urutan from public.perkaderan_silibus_kumpulan(g.sekolah, g.tingkatan) k)),
         (select count(*)::int from public.perkaderan_silibus_kumpulan(g.sekolah, g.tingkatan)),
         (select max(se.session_date) from se where se.group_id = g.id),
         (select count(*)::int from sh where sh.gid = g.id and sh.sumber is null and not sh.ada_data),
         (select count(*)::int from se where se.group_id = g.id and se.sumber is null and se.masa_mula is null),
         (select round(avg(((se.created_at at time zone 'Asia/Kuala_Lumpur')::date - se.session_date))::numeric, 1)
            from se where se.group_id = g.id and se.sumber is null)
    from g
   order by g.sekolah, g.tingkatan, g.no_kumpulan;
end $$;
revoke all on function public.perkaderan_metrik_kumpulan(uuid) from public, anon;
grant execute on function public.perkaderan_metrik_kumpulan(uuid) to authenticated;

-- Himpunan data mentah untuk skrin Result dan Excel Jawatankuasa Merit (pengagregatan dibuat di klien daripada baris ini).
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
       where g.is_active and g.program_id is not distinct from v_prog), '[]'::jsonb),
    'sesi', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'group_id', s.group_id, 'tarikh', s.session_date, 'jenis', s.jenis, 'topik', s.topik, 'lokasi', s.location_text,
        'masa_mula', s.masa_mula, 'masa_tamat', s.masa_tamat, 'sumber', s.sumber,
        'silibus', (select string_agg('F' || ps.urutan, ', ' order by ps.urutan) from public.perkaderan_silibus ps where ps.id = any (s.silibus_ids)),
        'hadir_rekod', s.hadir_rekod, 'jumlah_rekod', s.jumlah_rekod,
        'hadir_baris', (select count(*)::int from public.sekolah_usrah_attendance a where a.session_id = s.id),
        'tetamu_berdaftar', (select count(*)::int from public.sekolah_usrah_tetamu t where t.session_id = s.id and t.mad_u_id is not null),
        'tetamu_lain', (select count(*)::int from public.sekolah_usrah_tetamu t where t.session_id = s.id and t.nama is not null),
        'pencatat', (select m.full_name from public.members m where m.user_id = s.recorded_by limit 1),
        'direkod_pada', (s.created_at at time zone 'Asia/Kuala_Lumpur')::date) order by s.session_date, s.created_at)
        from public.sekolah_usrah_sessions s join public.sekolah_usrah_groups g on g.id = s.group_id
       where g.is_active and g.program_id is not distinct from v_prog and s.session_date <= v_today), '[]'::jsonb),
    'tamrin', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'nama', t.nama, 'jenis', t.jenis, 'tingkatan', t.tingkatan, 'tarikh', t.tarikh, 'tarikh_dianggar', t.tarikh_dianggar,
        'hadir', (select count(*)::int from public.perkaderan_tamrin_attendance ta
                    join public.sekolah_usrah_mad_u m on m.id = ta.mad_u_id join public.sekolah_usrah_groups g on g.id = m.group_id
                   where ta.tamrin_id = t.id and m.is_active and g.is_active and g.program_id is not distinct from v_prog),
        'layak', (select count(*)::int from public.sekolah_usrah_mad_u m join public.sekolah_usrah_groups g on g.id = m.group_id
                   where m.is_active and g.is_active and g.program_id is not distinct from v_prog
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
revoke all on function public.perkaderan_result_data(uuid) from public, anon;
grant execute on function public.perkaderan_result_data(uuid) to authenticated;

-- ============================== Selaraskan fungsi sedia ada dengan metrik kanonik ==============================
create or replace function public.perkaderan_prestasi_madu(p_program uuid default null)
returns table (mad_u_id uuid, nama text, tingkatan text, kelas text, sekolah text, group_name text, naqib_nama text,
               usrah_hadir integer, usrah_jumlah integer, tamrin_hadir integer, tamrin_jumlah integer, sasaran_usrah integer)
language plpgsql stable security definer set search_path = public as $$
declare v_prog uuid; v_target integer;
begin
  if not (public.is_super_admin() or public.can_view_perkaderan()) then
    raise exception 'Tiada kebenaran melihat prestasi.' using errcode = '42501';
  end if;
  v_prog := public.perkaderan_program_resolve(p_program);
  select p.sasaran_usrah into v_target from public.perkaderan_program p where p.id = v_prog;
  return query
  select x.mad_u_id, x.nama, x.tingkatan, x.kelas, x.sekolah, x.group_name, x.naqib_nama,
         x.usrah_hadir, x.usrah_jumlah, x.tamrin_hadir, x.tamrin_jumlah, coalesce(v_target, 0)
    from public.perkaderan_metrik_madu(v_prog) x
   order by x.sekolah, x.nama;
end $$;

drop function if exists public.perkaderan_ranking_3k(text);
create or replace function public.perkaderan_ranking_3k(p_tingkatan text default null)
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
    from public.perkaderan_metrik_madu(null) x
   where p_tingkatan is null or x.tingkatan = p_tingkatan
   order by 11 desc, x.nama;
end $$;
revoke all on function public.perkaderan_ranking_3k(text) from public, anon;
grant execute on function public.perkaderan_ranking_3k(text) to authenticated;

create or replace function public.perkaderan_prestasi_detail(p_mad_u uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  v_cut   date;
  m       public.sekolah_usrah_mad_u%rowtype;
  g       public.sekolah_usrah_groups%rowtype;
  x       record;
  v_tkt   text;
  v_add   date;
begin
  if not (public.is_super_admin() or public.can_view_perkaderan()) then
    raise exception 'Tiada kebenaran melihat prestasi.' using errcode = '42501';
  end if;
  select * into m from public.sekolah_usrah_mad_u where id = p_mad_u;
  if not found then return null; end if;
  select * into g from public.sekolah_usrah_groups where id = m.group_id;
  select p.data_import_hingga into v_cut from public.perkaderan_program p where p.id = g.program_id;
  v_cut := coalesce(v_cut, date '1900-01-01');
  v_tkt := coalesce(m.tingkatan, g.tingkatan);
  v_add := (m.added_at at time zone 'Asia/Kuala_Lumpur')::date;
  select * into x from public.perkaderan_metrik_madu(g.program_id) r where r.mad_u_id = m.id;

  return jsonb_build_object(
    'mad_u', jsonb_build_object('id', m.id, 'nama', m.nama, 'tingkatan', v_tkt, 'kelas', m.kelas,
                                'sekolah', g.sekolah, 'group_name', g.group_name, 'is_active', m.is_active),
    'sasaran_usrah', (select coalesce(sasaran_usrah, 0) from public.perkaderan_program where id = g.program_id),
    'asas', jsonb_build_object('hadir', m.usrah_import_hadir, 'jumlah', m.usrah_import_jumlah,
                               'hingga', case when v_cut > date '1900-01-01' then v_cut end),
    'ganti', coalesce(x.usrah_ganti, 0),
    'usrah', coalesce((
      select jsonb_agg(jsonb_build_object(
        'tarikh', s.session_date, 'topik', s.topik,
        'hadir', exists (select 1 from public.sekolah_usrah_attendance a where a.session_id = s.id and a.mad_u_id = m.id))
        order by s.session_date)
      from public.sekolah_usrah_sessions s
      where s.group_id = g.id and s.sumber is null and s.session_date > v_cut and s.session_date <= v_today
        and (s.session_date >= v_add or exists (select 1 from public.sekolah_usrah_attendance a where a.session_id = s.id and a.mad_u_id = m.id))), '[]'::jsonb),
    'tamrin', coalesce((
      select jsonb_agg(jsonb_build_object(
        'tarikh', t.tarikh, 'nama', t.nama, 'dianggar', t.tarikh_dianggar,
        'hadir', exists (select 1 from public.perkaderan_tamrin_attendance ta where ta.tamrin_id = t.id and ta.mad_u_id = m.id))
        order by t.tarikh)
      from public.perkaderan_tamrin t
      where t.program_id = g.program_id and t.tarikh <= v_today
        and (((t.tingkatan is null or t.tingkatan = v_tkt) and (t.tarikh_dianggar or t.tarikh >= v_add))
             or exists (select 1 from public.perkaderan_tamrin_attendance ta where ta.tamrin_id = t.id and ta.mad_u_id = m.id))), '[]'::jsonb)
  );
end $$;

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
     where m.is_active and g.is_active and g.program_id is not distinct from v_prog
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

-- Analisa usrah: bulan semasa tidak dikira 'sepatutnya' sebelum ia tamat (kecuali sudah ada sesi); selebihnya sama seperti 184.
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
      (select coalesce(sum(unit), 0) from s where s.gid = g.id and s.jenis = 'fikrah') as unit_silibus,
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
