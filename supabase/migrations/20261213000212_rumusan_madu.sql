-- Rumusan Mad'u (Statistik Perkaderan, 2026-12-13).
-- Satu baris setiap mad'u aktif program semasa: kumpulan + naqib, kehadiran usrah, kehadiran tamrin (TAQ/Tampenor/QTC) dan mata ranking.
-- Mata = usrah dihadiri + TAQ + Tampenor + QTC (formula sama dengan Ranking Tamrin 3K). Kedudukan dikira di klien atas semua baris.
-- Akses: admin Lajnah Perkaderan - MT / Super Admin (sama seperti metrik prestasi).
create or replace function public.perkaderan_rumusan_madu()
returns table(mad_u_id uuid, nama text, sekolah text, tingkatan text, no_kumpulan integer, naqib text[],
              usrah_hadir integer, usrah_jumlah integer, taq boolean, tampenor boolean, qtc boolean, mata integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_super_admin() or public.can_view_perkaderan_mt()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  return query
  select x.mad_u_id, x.nama::text, x.sekolah::text, x.tingkatan::text, x.no_kumpulan::integer,
         coalesce((select array_agg(n.full_name::text order by o.ord)
                     from public.sekolah_usrah_groups g
                     cross join lateral unnest(array[g.naqib_member_id, g.default_partner_naqib_member_id] || coalesce(g.naqib_tambahan, '{}')) with ordinality as o(id, ord)
                     join public.members n on n.id = o.id
                    where g.id = x.group_id), '{}'),
         x.usrah_hadir, x.usrah_jumlah, x.taq, x.tampenor, x.qtc,
         x.usrah_hadir + x.taq::int + x.tampenor::int + x.qtc::int
    from public.perkaderan_metrik_madu(null) x;
end $$;
revoke all on function public.perkaderan_rumusan_madu() from public, anon;
grant execute on function public.perkaderan_rumusan_madu() to authenticated;
