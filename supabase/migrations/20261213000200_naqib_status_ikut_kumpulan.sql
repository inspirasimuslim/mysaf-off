-- Status naqib/naqibah mengikut kumpulan (2026-12-13)
--
-- Peraturan: seseorang ialah naqib/naqibah AKTIF hanya selagi dia berada dalam sekurang-kurangnya satu kumpulan usrah sekolah
-- yang aktif (naqib utama, naqib kedua atau naqib tambahan). Dibuang daripada kumpulan terakhirnya (ditukar ganti, dikosongkan,
-- kumpulan diarkib atau dipadam) = lantikan naqib ditamatkan secara automatik. Tiada status "naqib belum ada kumpulan".
--
--  A. perkaderan_naqib_segerak(ids) - selaraskan lantikan (perkaderan_naqib_assignments) dengan keahlian kumpulan.
--     Lantikan lampau kekal sebagai sejarah (is_active = false), seperti sebelum ini; dilantik semula = baris baharu.
--  B. Pencetus pada sekolah_usrah_groups (insert / update / delete) memanggil A untuk ahli yang terlibat (lama + baharu).
--  C. Pembersihan sekali jalan: tamatkan lantikan aktif sedia ada yang tiada kumpulan aktif.
-- Tiada kolum/table baharu. Tiada data lain dipadam.

create or replace function public.perkaderan_naqib_segerak(p_ids uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare m uuid;
begin
  for m in select distinct x from unnest(coalesce(p_ids, '{}')) x where x is not null loop
    if exists (
      select 1 from public.sekolah_usrah_groups g
       where g.is_active
         and (g.naqib_member_id = m or g.default_partner_naqib_member_id = m or m = any (g.naqib_tambahan))
    ) then
      if not exists (select 1 from public.perkaderan_naqib_assignments a where a.member_id = m and a.is_active) then
        insert into public.perkaderan_naqib_assignments(member_id, assigned_by) values (m, auth.uid());
      end if;
    else
      update public.perkaderan_naqib_assignments set is_active = false where member_id = m and is_active;
    end if;
  end loop;
end $$;
revoke all on function public.perkaderan_naqib_segerak(uuid[]) from public, anon, authenticated;

create or replace function public.sekolah_usrah_groups_segerak_naqib()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_ids uuid[] := '{}';
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_ids := v_ids || array[old.naqib_member_id, old.default_partner_naqib_member_id] || coalesce(old.naqib_tambahan, '{}');
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_ids := v_ids || array[new.naqib_member_id, new.default_partner_naqib_member_id] || coalesce(new.naqib_tambahan, '{}');
  end if;
  perform public.perkaderan_naqib_segerak(v_ids);
  return null;
end $$;

drop trigger if exists sekolah_usrah_groups_segerak_naqib on public.sekolah_usrah_groups;
create trigger sekolah_usrah_groups_segerak_naqib
  after insert or update or delete on public.sekolah_usrah_groups
  for each row execute function public.sekolah_usrah_groups_segerak_naqib();

-- Pembersihan sekali jalan: lantikan aktif tanpa kumpulan aktif ditamatkan; ahli dalam kumpulan dipastikan berstatus aktif.
select public.perkaderan_naqib_segerak(array(
  select member_id from public.perkaderan_naqib_assignments where is_active
  union select naqib_member_id from public.sekolah_usrah_groups where is_active
  union select default_partner_naqib_member_id from public.sekolah_usrah_groups where is_active
  union select unnest(naqib_tambahan) from public.sekolah_usrah_groups where is_active
));
