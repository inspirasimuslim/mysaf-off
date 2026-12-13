-- Laporan usrah v2 (2026-12-13): naqib boleh merekod sesi kumpulan lain, kehadiran naqib + jemputan, sebab mad'u tidak hadir.
--
--  A. sekolah_usrah_sessions +naqib_hadir_ids (uuid[]; NULL = tidak direkod, cth sesi lama/import) +naqib_jemputan (teks bebas).
--  B. sekolah_usrah_tidak_hadir: sebab mad'u tidak hadir (baris wujud hanya bila sebab diisi).
--  C. RLS: naqib AKTIF boleh MEREKOD sesi kumpulan mana-mana (insert dengan recorded_by = dirinya) dan kemudian
--     membaca/menyunting sesi yang DIA rekod. Akses ke data kumpulan lain TIDAK dibuka secara umum — hanya melalui
--     tiga RPC sempit di bawah (nama sahaja; tiada telefon/kelas).
--  D. Pendua: indeks unik sedia ada (group_id, session_date, jenis) kekal — sesi sama untuk kumpulan sama (oleh sesiapa) ditolak (23505).
--     Mad'u tetamu dibuang daripada borang (jadual & data lama kekal).

alter table public.sekolah_usrah_sessions
  add column if not exists naqib_hadir_ids uuid[],
  add column if not exists naqib_jemputan text check (naqib_jemputan is null or char_length(naqib_jemputan) <= 300);

create table if not exists public.sekolah_usrah_tidak_hadir (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sekolah_usrah_sessions (id) on delete cascade,
  mad_u_id   uuid not null references public.sekolah_usrah_mad_u (id) on delete cascade,
  sebab      text not null check (char_length(btrim(sebab)) between 1 and 300),
  unique (session_id, mad_u_id)
);
create index if not exists sekolah_usrah_tidak_hadir_session_idx on public.sekolah_usrah_tidak_hadir (session_id);

create or replace function public.can_write_usrah_session(p_session_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_super_admin() or public.can_edit_perkaderan() or public.is_own_naqib_session(p_session_id)
      or (public.is_active_naqib() and exists (select 1 from public.sekolah_usrah_sessions s where s.id = p_session_id and s.recorded_by = auth.uid()));
$$;
revoke all on function public.can_write_usrah_session(uuid) from public, anon;
grant execute on function public.can_write_usrah_session(uuid) to authenticated;

alter table public.sekolah_usrah_tidak_hadir enable row level security;
drop policy if exists sekolah_usrah_tidak_hadir_select on public.sekolah_usrah_tidak_hadir;
create policy sekolah_usrah_tidak_hadir_select on public.sekolah_usrah_tidak_hadir for select to authenticated
  using (public.is_super_admin() or public.can_view_perkaderan() or public.can_write_usrah_session(session_id));
drop policy if exists sekolah_usrah_tidak_hadir_insert on public.sekolah_usrah_tidak_hadir;
create policy sekolah_usrah_tidak_hadir_insert on public.sekolah_usrah_tidak_hadir for insert to authenticated
  with check (public.can_write_usrah_session(session_id));
drop policy if exists sekolah_usrah_tidak_hadir_delete on public.sekolah_usrah_tidak_hadir;
create policy sekolah_usrah_tidak_hadir_delete on public.sekolah_usrah_tidak_hadir for delete to authenticated
  using (public.can_write_usrah_session(session_id));
revoke all on public.sekolah_usrah_tidak_hadir from anon;
revoke truncate, references, trigger, update on public.sekolah_usrah_tidak_hadir from authenticated;
grant select, insert, delete on public.sekolah_usrah_tidak_hadir to authenticated;

-- Sesi: tambah laluan "naqib aktif yang merekod sesi itu".
drop policy if exists sekolah_usrah_sessions_select on public.sekolah_usrah_sessions;
create policy sekolah_usrah_sessions_select on public.sekolah_usrah_sessions for select to authenticated
  using (public.is_super_admin() or public.can_view_perkaderan() or public.is_own_naqib_group(group_id)
         or (public.is_active_naqib() and recorded_by = auth.uid()));
drop policy if exists sekolah_usrah_sessions_insert on public.sekolah_usrah_sessions;
create policy sekolah_usrah_sessions_insert on public.sekolah_usrah_sessions for insert to authenticated
  with check (public.is_super_admin() or public.can_edit_perkaderan() or public.is_own_naqib_group(group_id)
              or (public.is_active_naqib() and recorded_by = auth.uid()));
drop policy if exists sekolah_usrah_sessions_update on public.sekolah_usrah_sessions;
create policy sekolah_usrah_sessions_update on public.sekolah_usrah_sessions for update to authenticated
  using (public.is_super_admin() or public.can_edit_perkaderan() or public.is_own_naqib_group(group_id)
         or (public.is_active_naqib() and recorded_by = auth.uid()))
  with check (public.is_super_admin() or public.can_edit_perkaderan() or public.is_own_naqib_group(group_id)
              or (public.is_active_naqib() and recorded_by = auth.uid()));

-- Kehadiran mad'u: ikut can_write_usrah_session.
drop policy if exists sekolah_usrah_attendance_select on public.sekolah_usrah_attendance;
create policy sekolah_usrah_attendance_select on public.sekolah_usrah_attendance for select to authenticated
  using (public.is_super_admin() or public.can_view_perkaderan() or public.can_write_usrah_session(session_id));
drop policy if exists sekolah_usrah_attendance_insert on public.sekolah_usrah_attendance;
create policy sekolah_usrah_attendance_insert on public.sekolah_usrah_attendance for insert to authenticated
  with check (public.can_write_usrah_session(session_id));
drop policy if exists sekolah_usrah_attendance_delete on public.sekolah_usrah_attendance;
create policy sekolah_usrah_attendance_delete on public.sekolah_usrah_attendance for delete to authenticated
  using (public.can_write_usrah_session(session_id));

-- ============================== RPC sempit ==============================
-- 1. Semua kumpulan aktif + naqibnya (untuk memilih kumpulan yang hendak dilapor). `sendiri` = pemanggil naqib kumpulan itu.
create or replace function public.perkaderan_kumpulan_rekod()
returns table (group_id uuid, sekolah text, tingkatan text, no_kumpulan integer, sendiri boolean, naqib jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_super_admin() or public.can_view_perkaderan() or public.is_active_naqib()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  return query
  select g.id, g.sekolah, g.tingkatan, g.no_kumpulan,
         public.is_own_naqib_group(g.id),
         coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'nama', m.full_name, 'gen', m.generasi) order by u.ord)
                     from unnest(array[g.naqib_member_id, g.default_partner_naqib_member_id] || coalesce(g.naqib_tambahan, '{}')) with ordinality u(mid, ord)
                     join public.members m on m.id = u.mid), '[]'::jsonb)
    from public.sekolah_usrah_groups g
   where g.is_active
   order by g.sekolah, g.tingkatan, g.no_kumpulan nulls last;
end $$;
revoke all on function public.perkaderan_kumpulan_rekod() from public, anon;
grant execute on function public.perkaderan_kumpulan_rekod() to authenticated;

-- 2. Senarai mad'u sebuah kumpulan untuk tanda kehadiran (aktif + yang ada rekod hadir pada sesi ini). Nama sahaja.
create or replace function public.perkaderan_madu_rekod(p_group uuid, p_session uuid default null)
returns table (mad_u_id uuid, nama text, tingkatan text, removed boolean, hadir boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_super_admin() or public.can_view_perkaderan() or public.is_active_naqib()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  return query
  select m.id, m.nama, m.tingkatan, not m.is_active,
         exists (select 1 from public.sekolah_usrah_attendance a where a.session_id = p_session and a.mad_u_id = m.id)
    from public.sekolah_usrah_mad_u m
   where m.group_id = p_group
     and (m.is_active or exists (select 1 from public.sekolah_usrah_attendance a where a.session_id = p_session and a.mad_u_id = m.id))
   order by m.nama;
end $$;
revoke all on function public.perkaderan_madu_rekod(uuid, uuid) from public, anon;
grant execute on function public.perkaderan_madu_rekod(uuid, uuid) to authenticated;

-- 3. Sesi yang sudah dilapor untuk sebuah kumpulan (cegah pendua; tanda silibus yang sudah dilaksanakan).
create or replace function public.perkaderan_sesi_ringkas(p_group uuid)
returns table (id uuid, session_date date, jenis text, topik text, silibus_ids uuid[], pencatat text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_super_admin() or public.can_view_perkaderan() or public.is_active_naqib()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  return query
  select s.id, s.session_date, s.jenis, s.topik, s.silibus_ids, (select m.full_name from public.members m where m.user_id = s.recorded_by limit 1)
    from public.sekolah_usrah_sessions s
   where s.group_id = p_group
   order by s.session_date desc, s.created_at desc;
end $$;
revoke all on function public.perkaderan_sesi_ringkas(uuid) from public, anon;
grant execute on function public.perkaderan_sesi_ringkas(uuid) to authenticated;
