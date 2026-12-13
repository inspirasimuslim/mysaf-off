-- Ujian 208 (Ijtima' Generasi). Dijalankan SELEPAS migration 208 dalam transaksi yang sama, kemudian rollback.
-- Impersonasi: rais sebenar (dummy dalam rais_lantikan), ahli biasa bukan rais, Super Admin.
do $$
declare
  v_rais_member uuid; v_rais_user uuid; v_kod text;
  v_other_user uuid;
  v_admin_user uuid;
  v_id uuid := gen_random_uuid();
  v_n integer;
  v_ok boolean;
  v_msg text;
begin
  select r.member_id, m.user_id, r.kod into v_rais_member, v_rais_user, v_kod
    from public.rais_lantikan r join public.members m on m.id = r.member_id
   where r.jenis = 'generasi' and r.peranan = 'rais' and m.user_id is not null
     and not m.must_change_password and not m.disekat
   order by r.kod desc limit 1;
  if v_rais_user is null then raise exception 'TEST: tiada rais sah'; end if;

  select m.user_id into v_other_user from public.members m
   where m.user_id is not null and not m.must_change_password and not m.disekat
     and not exists (select 1 from public.rais_lantikan r where r.member_id = m.id)
     and not exists (select 1 from public.admin_assignments a where a.user_id = m.user_id)
     and not public.is_super_admin(m.user_id)
   limit 1;
  select p.id into v_admin_user from public.profiles p where public.is_super_admin(p.id) limit 1;
  if v_other_user is null or v_admin_user is null then raise exception 'TEST: tiada ahli biasa/super admin'; end if;

  -- === Rais ===
  perform set_config('request.jwt.claims', json_build_object('sub', v_rais_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  select count(*) into v_n from public.ijtima_my_context();
  if v_n < 1 then raise exception 'TEST: rais tiada konteks'; end if;

  perform public.ijtima_save(v_id, v_kod, 'Rais Ujian', 20, 15, 'Homestay Ujian, Shah Alam', current_date, '2 Hari 1 Malam', 'Ringkasan program ujian yang cukup panjang.');
  select count(*) into v_n from public.ijtima_list() where id = v_id and boleh_sunting;
  if v_n <> 1 then raise exception 'TEST: rais tak nampak laporan sendiri'; end if;

  -- Kemas kini (id sama) berjaya
  perform public.ijtima_save(v_id, v_kod, 'Rais Ujian', 20, 16, 'Homestay Ujian, Shah Alam', current_date, '2 Hari 1 Malam', 'Ringkasan dikemas kini dan cukup panjang.');

  -- Hadir > ahli ditolak
  begin
    perform public.ijtima_save(gen_random_uuid(), v_kod, 'Rais Ujian', 10, 11, 'X lokasi', current_date - 1, 'T', 'Ringkasan cukup panjang ya.');
    raise exception 'TEST: hadir>ahli sepatutnya ditolak';
  exception when sqlstate 'P0001' then null; end;

  -- Tarikh sama (id lain) ditolak
  begin
    perform public.ijtima_save(gen_random_uuid(), v_kod, 'Rais Ujian', 20, 10, 'Lokasi lain', current_date, 'Tempoh', 'Ringkasan cukup panjang ya.');
    raise exception 'TEST: tarikh pendua sepatutnya ditolak';
  exception when sqlstate 'P0001' then null; end;

  -- Rais tidak boleh hantar untuk generasi lain
  begin
    perform public.ijtima_save(gen_random_uuid(), (select code from public.generations where code <> v_kod limit 1), 'Rais Ujian', 20, 10, 'Lokasi', current_date - 2, 'Tempoh', 'Ringkasan cukup panjang ya.');
    raise exception 'TEST: generasi lain sepatutnya ditolak';
  exception when sqlstate '42501' then null; end;

  select public.ijtima_can_manage(v_id) into v_ok;
  if not v_ok then raise exception 'TEST: rais sepatutnya boleh urus'; end if;
  execute 'reset role';

  -- Rekod gambar (simulasi Edge Function dengan kunci servis)
  insert into public.ijtima_generasi_photos (ijtima_id, drive_file_id) values (v_id, 'drive-ujian-1');

  perform set_config('request.jwt.claims', json_build_object('sub', v_rais_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.ijtima_photos(v_id);
  if v_n <> 1 then raise exception 'TEST: rais tak nampak gambar'; end if;
  select jumlah_gambar into v_n from public.ijtima_list() where id = v_id;
  if v_n <> 1 then raise exception 'TEST: jumlah gambar salah'; end if;
  execute 'reset role';

  -- === Ahli biasa (bukan rais, bukan admin) ===
  perform set_config('request.jwt.claims', json_build_object('sub', v_other_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.ijtima_list();
  if v_n <> 0 then raise exception 'TEST: ahli biasa nampak % laporan', v_n; end if;
  select count(*) into v_n from public.ijtima_my_context();
  if v_n <> 0 then raise exception 'TEST: ahli biasa ada konteks rais'; end if;
  begin
    perform * from public.ijtima_photos(v_id);
    raise exception 'TEST: ahli biasa sepatutnya ditolak lihat gambar';
  exception when sqlstate '42501' then null; end;
  begin
    perform public.ijtima_save(v_id, v_kod, 'Penyibuk', 20, 10, 'Lokasi', current_date, 'Tempoh', 'Ringkasan cukup panjang ya.');
    raise exception 'TEST: ahli biasa sepatutnya ditolak sunting';
  exception when sqlstate '42501' then null; end;
  select public.ijtima_can_manage(v_id) into v_ok;
  if v_ok then raise exception 'TEST: ahli biasa tak boleh urus'; end if;
  begin
    perform * from public.ijtima_generasi;
    raise exception 'TEST: table sepatutnya terkunci';
  exception when insufficient_privilege then null; end;
  execute 'reset role';

  -- === Super Admin ===
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.ijtima_list() where id = v_id;
  if v_n <> 1 then raise exception 'TEST: super admin tak nampak laporan'; end if;
  select count(*) into v_n from public.ijtima_photos(v_id);
  if v_n <> 1 then raise exception 'TEST: super admin tak nampak gambar'; end if;
  select public.ijtima_can_manage(v_id) into v_ok;
  if not v_ok then raise exception 'TEST: super admin sepatutnya boleh urus'; end if;
  execute 'reset role';

  raise notice 'UJIAN 208: SEMUA LULUS (rais generasi %)', v_kod;
end $$;
