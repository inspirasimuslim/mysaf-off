-- Nama naqib yang merekod setiap sesi usrah sekolah (2026-12-13)
--
-- Paparan baca-sahaja sesi (Pantauan Usrah Sekolah) memaparkan "naqib hadir". Sistem TIDAK merekod kehadiran naqib bagi setiap
-- sesi; yang ada ialah naqib yang merekod sesi (`recorded_by` = auth user). Nama ahli itu tidak boleh dibaca terus oleh admin
-- Lajnah Perkaderan melalui RLS `members`, jadi disediakan RPC sempit: hanya nama, hanya untuk satu kumpulan.
-- Akses: Super Admin / can_view_perkaderan / naqib kumpulan itu sendiri. Sesi import (tiada pencatat) tidak dipulangkan.

create or replace function public.perkaderan_sesi_pencatat(p_group uuid)
returns table(session_id uuid, nama text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_super_admin() or public.can_view_perkaderan() or public.is_own_naqib_group(p_group)) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  return query
    select s.id, m.full_name
      from public.sekolah_usrah_sessions s
      join public.members m on m.user_id = s.recorded_by
     where s.group_id = p_group and s.recorded_by is not null;
end $$;
revoke all on function public.perkaderan_sesi_pencatat(uuid) from public, anon;
grant execute on function public.perkaderan_sesi_pencatat(uuid) to authenticated;
