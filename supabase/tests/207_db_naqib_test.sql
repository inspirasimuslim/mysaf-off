
select set_config('request.jwt.claims', json_build_object('sub',(select id from public.profiles where public.is_super_admin(id) limit 1),'role','authenticated')::text, true);
set local role authenticated;
select count(*) baris, count(distinct naqib_id) naqib, sum(sesi_f) f, sum(sesi_b) b, sum(mad_u) mad_u from (select * from public.perkaderan_db_naqib()) x;
select nama, peranan, sekolah, tingkatan, no_kumpulan, mad_u, sesi_f, sesi_b, no_tel is not null as ada_tel from public.perkaderan_db_naqib() order by sesi_f + sesi_b desc limit 8;
select (select count(*) from public.perkaderan_db_sesi((select group_id from public.perkaderan_db_naqib() order by sesi_f desc limit 1), (select naqib_id from public.perkaderan_db_naqib() order by sesi_f desc limit 1), 'fikrah')) sesi_senarai,
       (select sesi_f from public.perkaderan_db_naqib() order by sesi_f desc limit 1) sesi_f_teratas;
rollback;
