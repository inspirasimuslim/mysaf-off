-- Program semasa (bila tiada program dipilih) = program AKTIF dengan tahun tertinggi, bukan yang terakhir dicipta.
-- Perlu kerana kini boleh ditambah program tahun lama (cth 2025) tanpa merampas "program semasa".
create or replace function public.perkaderan_program_resolve(p_program uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select coalesce(p_program, (select id from public.perkaderan_program where aktif order by tahun desc, created_at desc limit 1));
$$;
revoke all on function public.perkaderan_program_resolve(uuid) from public, anon, authenticated;
