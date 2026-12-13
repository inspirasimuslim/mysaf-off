-- =============================================================================
-- Lajnah Perkaderan: BACA pun diasingkan ikut jabatan (2026-12-13) -- susulan 205
--
-- Keputusan pemilik: MT nampak semua; Jabatan Usrah dan Jabatan Tamrin hanya data jabatan
-- masing-masing, ditambah data ASAS jabatan lain yang memang perlu (cth Tamrin perlu nama mad'u,
-- tingkatan, kumpulan untuk menanda kehadiran -- diberi melalui RPC tamrin yang sempit).
--
--   MT sahaja       : statistik, prestasi, ranking, metrik/result, laluan 3K
--   Usrah (+MT)     : kumpulan, naqib, mad'u (termasuk no_tel), sesi, kehadiran usrah, analisa usrah, eksport
--   Tamrin (+MT)    : tamrin, kehadiran tamrin, ujian; carian/senarai mad'u melalui RPC tamrin
--   Kongsi (union)  : program (senarai tahun), sekolah, silibus -- data rujukan asas
-- =============================================================================

create or replace function public.can_view_perkaderan_mt(uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public
as $$ select public.has_department_access('LAJNAH PERKADERAN', false, uid); $$;
revoke all on function public.can_view_perkaderan_mt(uuid) from public, anon;
grant execute on function public.can_view_perkaderan_mt(uuid) to authenticated;

do $$
declare
  usrah_fns  text[] := array['perkaderan_analisa_usrah','perkaderan_export','perkaderan_grid_export',
    'perkaderan_kumpulan_rekod','perkaderan_madu_rekod','perkaderan_naqib_list','perkaderan_naqib_overview',
    'perkaderan_naqib_sessions','perkaderan_sesi_pencatat','perkaderan_sesi_ringkas','perkaderan_slots'];
  tamrin_fns text[] := array['perkaderan_tamrin_cari','perkaderan_tamrin_hadir','perkaderan_tamrin_roster','perkaderan_ujian_roster'];
  mt_fns     text[] := array['perkaderan_laluan','perkaderan_laluan_hadir','perkaderan_laluan_ranking','perkaderan_laluan_senarai',
    'perkaderan_metrik_kumpulan','perkaderan_metrik_madu','perkaderan_prestasi_detail','perkaderan_prestasi_madu',
    'perkaderan_prestasi_ringkasan','perkaderan_prestasi_ujian','perkaderan_prestasi_ujian_madu','perkaderan_ranking_3k',
    'perkaderan_result_data','stat_perkaderan'];
  r record; def text; repl text; n integer := 0;
begin
  for r in
    select p.oid, p.proname from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and p.proname = any (usrah_fns || tamrin_fns || mt_fns)
  loop
    def := pg_get_functiondef(r.oid);
    if def !~ 'can_view_perkaderan\(' then raise notice 'Dilangkau: %', r.proname; continue; end if;
    repl := case when r.proname = any (usrah_fns) then 'can_view_perkaderan_usrah('
                 when r.proname = any (tamrin_fns) then 'can_view_perkaderan_tamrin('
                 else 'can_view_perkaderan_mt(' end;
    execute regexp_replace(def, 'can_view_perkaderan\(', repl, 'g');
    n := n + 1;
  end loop;
  raise notice 'Fungsi baca diskopkan: %', n;
end $$;

do $$
declare
  usrah_tbl  text[] := array['perkaderan_naqib_assignments','sekolah_usrah_groups','sekolah_usrah_mad_u','sekolah_usrah_sessions',
                             'sekolah_usrah_attendance','sekolah_usrah_tetamu','sekolah_usrah_tidak_hadir','sekolah_usrah_grid'];
  tamrin_tbl text[] := array['perkaderan_tamrin','perkaderan_tamrin_attendance','perkaderan_ujian'];
  r record; repl text; q text; wc text; roles text; stmt text; n integer := 0;
begin
  for r in
    select * from pg_policies
    where schemaname = 'public'
      and (coalesce(qual, '') ~ 'can_view_perkaderan\(' or coalesce(with_check, '') ~ 'can_view_perkaderan\(')
  loop
    if r.tablename = any (usrah_tbl) then repl := 'can_view_perkaderan_usrah(';
    elsif r.tablename = any (tamrin_tbl) then repl := 'can_view_perkaderan_tamrin(';
    else raise notice 'Polisi baca kekal kongsi: %.%', r.tablename, r.policyname; continue;
    end if;
    q  := regexp_replace(coalesce(r.qual, ''), 'can_view_perkaderan\(', repl, 'g');
    wc := regexp_replace(coalesce(r.with_check, ''), 'can_view_perkaderan\(', repl, 'g');
    select string_agg(case when x = 'public' then 'public' else quote_ident(x) end, ', ') into roles from unnest(r.roles) x;
    stmt := format('create policy %I on public.%I as %s for %s to %s', r.policyname, r.tablename, r.permissive, r.cmd, roles);
    if r.qual is not null then stmt := stmt || ' using (' || q || ')'; end if;
    if r.with_check is not null then stmt := stmt || ' with check (' || wc || ')'; end if;
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
    execute stmt;
    n := n + 1;
  end loop;
  raise notice 'Polisi baca diskopkan: %', n;
end $$;
