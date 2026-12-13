-- Laporan kumpulan lain: sejarah laporan yang dihantar sendiri + padam (2026-12-13)
--  * RPC perkaderan_sesi_laporan_lain(): sesi yang DIREKOD pemanggil untuk kumpulan yang BUKAN kumpulannya (dengan label kumpulan).
--  * Naqib aktif boleh memadam sesi yang dia rekod sendiri (kehadiran/sebab ikut cascade).

create or replace function public.perkaderan_sesi_laporan_lain()
returns table (id uuid, group_id uuid, session_date date, jenis text, topik text, location_text text,
               sekolah text, tingkatan text, no_kumpulan integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_active_naqib() and not public.is_super_admin() then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  return query
  select s.id, s.group_id, s.session_date, s.jenis, s.topik, s.location_text, g.sekolah, g.tingkatan, g.no_kumpulan
    from public.sekolah_usrah_sessions s
    join public.sekolah_usrah_groups g on g.id = s.group_id
   where s.recorded_by = auth.uid() and not public.is_own_naqib_group(s.group_id)
   order by s.session_date desc, s.created_at desc;
end $$;
revoke all on function public.perkaderan_sesi_laporan_lain() from public, anon;
grant execute on function public.perkaderan_sesi_laporan_lain() to authenticated;

drop policy if exists sekolah_usrah_sessions_delete on public.sekolah_usrah_sessions;
create policy sekolah_usrah_sessions_delete on public.sekolah_usrah_sessions for delete to authenticated
  using (public.is_super_admin() or public.can_edit_perkaderan() or public.is_own_naqib_group(group_id)
         or (public.is_active_naqib() and recorded_by = auth.uid()));
