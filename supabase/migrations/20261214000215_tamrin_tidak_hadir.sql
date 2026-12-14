-- Senarai mad'u yang BELUM hadir bagi satu tamrin (halaman Kehadiran). Jika tamrin ditag generasi (laluan 3K),
-- semua mad'u aktif generasi itu (merentas program); jika tidak, mad'u aktif program tamrin itu (sama skop dengan carian).
create or replace function public.perkaderan_tamrin_tidak_hadir(p_tamrin uuid)
returns table (mad_u_id uuid, nama text, sekolah text, tingkatan text, no_kumpulan integer)
language plpgsql stable security definer set search_path = public as $$
declare
  v_prog uuid;
  v_tag boolean;
begin
  if not (public.is_super_admin() or public.can_view_perkaderan_tamrin()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  select t.program_id into v_prog from public.perkaderan_tamrin t where t.id = p_tamrin;
  select exists (select 1 from public.perkaderan_tamrin_generasi tg where tg.tamrin_id = p_tamrin) into v_tag;
  return query
  select m.id, m.nama, g.sekolah, coalesce(m.tingkatan, g.tingkatan), g.no_kumpulan
    from public.sekolah_usrah_mad_u m
    join public.sekolah_usrah_groups g on g.id = m.group_id
    left join public.perkaderan_program p on p.id = g.program_id
   where m.is_active
     and not exists (select 1 from public.perkaderan_tamrin_attendance ta where ta.tamrin_id = p_tamrin and ta.mad_u_id = m.id)
     and case
           when v_tag then public.perkaderan_gen_kod(public.perkaderan_gen_no(coalesce(m.tingkatan, g.tingkatan), p.tahun))
                           in (select tg.generasi from public.perkaderan_tamrin_generasi tg where tg.tamrin_id = p_tamrin)
           else g.program_id is not distinct from v_prog and (g.is_active or not public.perkaderan_program_semasa(v_prog))
         end
   order by g.sekolah, coalesce(m.tingkatan, g.tingkatan), g.no_kumpulan, m.nama;
end $$;
revoke all on function public.perkaderan_tamrin_tidak_hadir(uuid) from public, anon;
grant execute on function public.perkaderan_tamrin_tidak_hadir(uuid) to authenticated;
