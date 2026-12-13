
-- ---------- UJIAN 206 (dirollback) ----------
create temp table _t(label text, ok boolean);
grant all on _t to authenticated;
do $$
declare ua uuid; ub uuid; uc uuid; dm uuid; du uuid; dt uuid; tm uuid;
begin
  select id into dm from departments where name='LAJNAH PERKADERAN';
  select id into du from departments where name='LAJNAH PERKADERAN - JABATAN USRAH';
  select id into dt from departments where name='LAJNAH PERKADERAN - JABATAN TAMRIN';
  select id into ua from profiles where not is_super_admin(id) order by id limit 1 offset 0;
  select id into ub from profiles where not is_super_admin(id) order by id limit 1 offset 1;
  select id into uc from profiles where not is_super_admin(id) order by id limit 1 offset 2;
  select id into tm from perkaderan_tamrin limit 1;
  delete from admin_assignments where user_id in (ua,ub,uc);
  insert into admin_assignments(user_id,department_id,can_view,can_edit) values (ua,du,true,true),(ub,dt,true,true),(uc,dm,true,true);
  perform set_config('t.ua',ua::text,false); perform set_config('t.ub',ub::text,false); perform set_config('t.uc',uc::text,false); perform set_config('t.tm',tm::text,false);
end $$;
create or replace function pg_temp.try(sql text) returns boolean language plpgsql as $$
begin execute sql; return true; exception when others then return false; end $$;
grant execute on function pg_temp.try(text) to authenticated;
create or replace function pg_temp.cnt(sql text) returns bigint language plpgsql as $$
declare n bigint; begin execute sql into n; return n; exception when others then return -1; end $$;
grant execute on function pg_temp.cnt(text) to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub',current_setting('t.ua'),'role','authenticated')::text, true);
insert into _t select 'A(usrah) baca mad_u >0', pg_temp.cnt('select count(*) from sekolah_usrah_mad_u') > 0;
insert into _t select 'A(usrah) baca sesi >0', pg_temp.cnt('select count(*) from sekolah_usrah_sessions') > 0;
insert into _t select 'A(usrah) tak nampak kehadiran tamrin', pg_temp.cnt('select count(*) from perkaderan_tamrin_attendance') = 0;
insert into _t select 'A(usrah) nampak program (kongsi)', pg_temp.cnt('select count(*) from perkaderan_program') > 0;
insert into _t select 'A(usrah) BOLEH analisa usrah', pg_temp.try('select * from perkaderan_analisa_usrah(null,null,null)');
insert into _t select 'A(usrah) BOLEH grid export', pg_temp.try('select * from perkaderan_grid_export(2026)');
insert into _t select 'A(usrah) TIDAK boleh ranking', not pg_temp.try('select * from perkaderan_ranking_3k(''Tingkatan 5'',null)');
insert into _t select 'A(usrah) TIDAK boleh stat_perkaderan', not pg_temp.try('select stat_perkaderan(2026)');
insert into _t select 'A(usrah) TIDAK boleh tamrin_cari', not pg_temp.try('select * from perkaderan_tamrin_cari('''||current_setting('t.tm')||'''::uuid,''ahmad'',10)');
insert into _t select 'A(usrah) TIDAK boleh laluan', not pg_temp.try('select * from perkaderan_laluan_senarai()');

select set_config('request.jwt.claims', json_build_object('sub',current_setting('t.ub'),'role','authenticated')::text, true);
insert into _t select 'B(tamrin) TIDAK nampak mad_u terus', pg_temp.cnt('select count(*) from sekolah_usrah_mad_u') = 0;
insert into _t select 'B(tamrin) TIDAK nampak sesi', pg_temp.cnt('select count(*) from sekolah_usrah_sessions') = 0;
insert into _t select 'B(tamrin) nampak kehadiran tamrin >0', pg_temp.cnt('select count(*) from perkaderan_tamrin_attendance') > 0;
insert into _t select 'B(tamrin) nampak program (kongsi)', pg_temp.cnt('select count(*) from perkaderan_program') > 0;
insert into _t select 'B(tamrin) BOLEH tamrin_cari (nama+tingkatan+kumpulan)', pg_temp.try('select * from perkaderan_tamrin_cari('''||current_setting('t.tm')||'''::uuid,''ahmad'',10)');
insert into _t select 'B(tamrin) BOLEH tamrin_hadir', pg_temp.try('select * from perkaderan_tamrin_hadir('''||current_setting('t.tm')||'''::uuid)');
insert into _t select 'B(tamrin) TIDAK boleh analisa usrah', not pg_temp.try('select * from perkaderan_analisa_usrah(null,null,null)');
insert into _t select 'B(tamrin) TIDAK boleh ranking', not pg_temp.try('select * from perkaderan_ranking_3k(''Tingkatan 5'',null)');
insert into _t select 'B(tamrin) TIDAK boleh grid export', not pg_temp.try('select * from perkaderan_grid_export(2026)');

select set_config('request.jwt.claims', json_build_object('sub',current_setting('t.uc'),'role','authenticated')::text, true);
insert into _t select 'C(MT) baca mad_u >0', pg_temp.cnt('select count(*) from sekolah_usrah_mad_u') > 0;
insert into _t select 'C(MT) baca kehadiran tamrin >0', pg_temp.cnt('select count(*) from perkaderan_tamrin_attendance') > 0;
insert into _t select 'C(MT) BOLEH analisa', pg_temp.try('select * from perkaderan_analisa_usrah(null,null,null)');
insert into _t select 'C(MT) BOLEH ranking', pg_temp.try('select * from perkaderan_ranking_3k(''Tingkatan 5'',null)');
insert into _t select 'C(MT) BOLEH stat', pg_temp.try('select stat_perkaderan(2026)');
insert into _t select 'C(MT) BOLEH tamrin_cari', pg_temp.try('select * from perkaderan_tamrin_cari('''||current_setting('t.tm')||'''::uuid,''ahmad'',10)');
insert into _t select 'C(MT) BOLEH laluan', pg_temp.try('select * from perkaderan_laluan_senarai()');
reset role;
select label, ok from _t order by ok, label;
rollback;
