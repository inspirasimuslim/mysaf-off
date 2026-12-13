-- =============================================================================
-- Lajnah Perkaderan dipecahkan kepada TIGA department (2026-12-13)
--
--   LAJNAH PERKADERAN                    -> "Lajnah Perkaderan - MT"  (nama DB KEKAL; hanya label berubah)
--   LAJNAH PERKADERAN - JABATAN USRAH    -> Urus Kumpulan, Pantauan Usrah Sekolah, Silibus Fikrah, Analisa Usrah
--   LAJNAH PERKADERAN - JABATAN TAMRIN   -> Program & Tamrin (jadual, kehadiran, ujian)
--
-- Model akses:
--   * MT ialah SUPERSET: admin MT boleh lihat/edit semua yang Usrah dan Tamrin boleh (tiada regresi
--     untuk admin LAJNAH PERKADERAN sedia ada).
--   * BACA (`can_view_perkaderan`) = mana-mana satu daripada tiga. Jabatan Tamrin perlu nama mad'u untuk
--     menanda kehadiran; paparan per-skrin dikawal klien.
--   * TULIS dipisahkan: struktur usrah (kumpulan, mad'u, sesi, silibus, sekolah, naqib) hanya
--     MT/Usrah; program/tamrin/ujian/kehadiran tamrin hanya MT/Tamrin. `can_edit_perkaderan()` kini
--     bermaksud MT SAHAJA, jadi mana-mana fungsi yang tidak diskopkan di bawah kekal paling ketat.
--   * Fungsi/polisi ditulis semula secara dinamik daripada definisi SEMASA pangkalan data
--     (pg_get_functiondef / pg_policies) supaya tiada salinan manual badan fungsi yang boleh tersasar.
-- =============================================================================

-- 1. Department baharu ---------------------------------------------------------
insert into public.departments (name, is_active)
values ('LAJNAH PERKADERAN - JABATAN USRAH', true),
       ('LAJNAH PERKADERAN - JABATAN TAMRIN', true)
on conflict (name) do nothing;

-- 2. Pembantu akses ------------------------------------------------------------
create or replace function public.can_view_perkaderan_usrah(uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public
as $$
  select public.has_department_access('LAJNAH PERKADERAN', false, uid)
      or public.has_department_access('LAJNAH PERKADERAN - JABATAN USRAH', false, uid);
$$;

create or replace function public.can_edit_perkaderan_usrah(uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public
as $$
  select public.has_department_access('LAJNAH PERKADERAN', true, uid)
      or public.has_department_access('LAJNAH PERKADERAN - JABATAN USRAH', true, uid);
$$;

create or replace function public.can_view_perkaderan_tamrin(uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public
as $$
  select public.has_department_access('LAJNAH PERKADERAN', false, uid)
      or public.has_department_access('LAJNAH PERKADERAN - JABATAN TAMRIN', false, uid);
$$;

create or replace function public.can_edit_perkaderan_tamrin(uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public
as $$
  select public.has_department_access('LAJNAH PERKADERAN', true, uid)
      or public.has_department_access('LAJNAH PERKADERAN - JABATAN TAMRIN', true, uid);
$$;

-- BACA: mana-mana satu daripada tiga department.
create or replace function public.can_view_perkaderan(uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public
as $$
  select public.has_department_access('LAJNAH PERKADERAN', false, uid)
      or public.has_department_access('LAJNAH PERKADERAN - JABATAN USRAH', false, uid)
      or public.has_department_access('LAJNAH PERKADERAN - JABATAN TAMRIN', false, uid);
$$;

-- TULIS (lalai): MT sahaja. Skop Usrah/Tamrin diberikan secara eksplisit di bawah.
create or replace function public.can_edit_perkaderan(uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public
as $$
  select public.has_department_access('LAJNAH PERKADERAN', true, uid);
$$;

revoke all on function public.can_view_perkaderan_usrah(uuid), public.can_edit_perkaderan_usrah(uuid),
  public.can_view_perkaderan_tamrin(uuid), public.can_edit_perkaderan_tamrin(uuid) from public, anon;
grant execute on function public.can_view_perkaderan_usrah(uuid), public.can_edit_perkaderan_usrah(uuid),
  public.can_view_perkaderan_tamrin(uuid), public.can_edit_perkaderan_tamrin(uuid) to authenticated;

-- 3. Skopkan fungsi tulis ------------------------------------------------------
do $$
declare
  usrah_fns  text[] := array['perkaderan_padam_mad_u','perkaderan_slot_assign','perkaderan_sekolah_padam',
                             'perkaderan_set_asas','perkaderan_cari_madu_lain','can_write_usrah_session'];
  tamrin_fns text[] := array['perkaderan_tamrin_set','perkaderan_ujian_set','perkaderan_tamrin_tanda',
                             'perkaderan_laluan_jadual','perkaderan_tamrin_gugur','perkaderan_tamrin_pulih'];
  r   record;
  def text;
  n   integer := 0;
begin
  for r in
    select p.oid, p.proname
    from pg_proc p
    join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and p.proname = any (usrah_fns || tamrin_fns)
  loop
    def := pg_get_functiondef(r.oid);
    if def !~ 'can_edit_perkaderan\(' then
      raise notice 'Dilangkau (tiada can_edit_perkaderan): %', r.proname;
      continue;
    end if;
    execute regexp_replace(
      def, 'can_edit_perkaderan\(',
      case when r.proname = any (usrah_fns) then 'can_edit_perkaderan_usrah(' else 'can_edit_perkaderan_tamrin(' end,
      'g');
    n := n + 1;
  end loop;
  raise notice 'Fungsi diskopkan: %', n;
end $$;

-- 4. Skopkan polisi tulis ------------------------------------------------------
do $$
declare
  usrah_tbl  text[] := array['perkaderan_naqib_assignments','sekolah_usrah_groups','sekolah_usrah_mad_u',
                             'sekolah_usrah_sessions','sekolah_usrah_attendance','sekolah_usrah_tetamu',
                             'sekolah_usrah_tidak_hadir','perkaderan_silibus','perkaderan_sekolah'];
  tamrin_tbl text[] := array['perkaderan_program','perkaderan_tamrin','perkaderan_tamrin_attendance',
                             'perkaderan_ujian','perkaderan_tamrin_generasi','perkaderan_tamrin_gugur'];
  r      record;
  repl   text;
  q      text;
  wc     text;
  roles  text;
  stmt   text;
  n      integer := 0;
begin
  for r in
    select * from pg_policies
    where schemaname = 'public'
      and (coalesce(qual, '') ~ 'can_edit_perkaderan\(' or coalesce(with_check, '') ~ 'can_edit_perkaderan\(')
  loop
    if r.tablename = any (usrah_tbl) then repl := 'can_edit_perkaderan_usrah(';
    elsif r.tablename = any (tamrin_tbl) then repl := 'can_edit_perkaderan_tamrin(';
    else
      raise notice 'Polisi dikekalkan MT sahaja: %.%', r.tablename, r.policyname;
      continue;
    end if;
    q  := regexp_replace(coalesce(r.qual, ''), 'can_edit_perkaderan\(', repl, 'g');
    wc := regexp_replace(coalesce(r.with_check, ''), 'can_edit_perkaderan\(', repl, 'g');
    select string_agg(case when x = 'public' then 'public' else quote_ident(x) end, ', ')
      into roles from unnest(r.roles) x;
    stmt := format('create policy %I on public.%I as %s for %s to %s',
                   r.policyname, r.tablename, r.permissive, r.cmd, roles);
    if r.qual is not null then stmt := stmt || ' using (' || q || ')'; end if;
    if r.with_check is not null then stmt := stmt || ' with check (' || wc || ')'; end if;
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
    execute stmt;
    n := n + 1;
  end loop;
  raise notice 'Polisi diskopkan: %', n;
end $$;

-- 5. Maklum Balas ahli: kekal satu saluran (MT) -- dua department baharu tidak dipaparkan ----
create or replace function public.feedback_departments()
returns table (id uuid, name text)
language sql stable security definer set search_path = public
as $$
  select d.id, d.name from public.departments d
  where d.is_active and auth.uid() is not null and not public.account_suspended(auth.uid())
    and d.name not in ('LAJNAH PERKADERAN - JABATAN USRAH', 'LAJNAH PERKADERAN - JABATAN TAMRIN')
  order by d.name;
$$;
