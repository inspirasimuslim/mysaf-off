-- Result: tambah 'hadir' dan 'peluang' (kaedah sama seperti perkaderan_metrik_kumpulan; null jika sesi tiada data kehadiran) pada setiap sesi supaya Excel Sesi tepat.  (2026-12-08)
create or replace function public.perkaderan_result_data(p_program uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_prog  uuid;
  v_today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  v_out   jsonb;
begin
  if not (public.is_super_admin() or public.can_view_perkaderan()) then
    raise exception 'Tiada kebenaran melihat result.' using errcode = '42501';
  end if;
  v_prog := public.perkaderan_program_resolve(p_program);

  select jsonb_build_object(
    'meta', jsonb_build_object(
      'program', (select to_jsonb(p) from (select id, nama, data_import_hingga from public.perkaderan_program where id = v_prog) p),
      'dijana', to_char(now() at time zone 'Asia/Kuala_Lumpur', 'YYYY-MM-DD HH24:MI'),
      'hari_ini', v_today),
    'madu', coalesce((select jsonb_agg(to_jsonb(x)) from public.perkaderan_metrik_madu(v_prog) x), '[]'::jsonb),
    'kumpulan', coalesce((select jsonb_agg(to_jsonb(x)) from public.perkaderan_metrik_kumpulan(v_prog) x), '[]'::jsonb),
    'naqib', coalesce((
      select jsonb_agg(jsonb_build_object(
        'group_id', g.id, 'member_id', n.id, 'nama', n.full_name, 'generasi', n.generasi, 'peranan',
        case o.ord when 1 then 'Utama' when 2 then 'Kedua' else 'Tambahan' end,
        'perlu_tukar_kata_laluan', coalesce(n.must_change_password, false), 'disekat', coalesce(n.disekat, false),
        'sesi_direkod', (select count(*)::int from public.sekolah_usrah_sessions s
                          where s.group_id = g.id and s.sumber is null and s.recorded_by is not null and s.recorded_by = n.user_id)))
        from public.sekolah_usrah_groups g
        cross join lateral unnest(array[g.naqib_member_id, g.default_partner_naqib_member_id] || g.naqib_tambahan) with ordinality as o(id, ord)
        join public.members n on n.id = o.id
       where g.is_active and g.program_id is not distinct from v_prog), '[]'::jsonb),
    'sesi', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'group_id', s.group_id, 'tarikh', s.session_date, 'jenis', s.jenis, 'topik', s.topik, 'lokasi', s.location_text,
        'masa_mula', s.masa_mula, 'masa_tamat', s.masa_tamat, 'sumber', s.sumber,
        'silibus', (select string_agg('F' || ps.urutan, ', ' order by ps.urutan) from public.perkaderan_silibus ps where ps.id = any (s.silibus_ids)),
        'hadir_rekod', s.hadir_rekod, 'jumlah_rekod', s.jumlah_rekod,
        'hadir_baris', (select count(*)::int from public.sekolah_usrah_attendance a where a.session_id = s.id),
        'hadir', case when s.hadir_rekod is null and not exists (select 1 from public.sekolah_usrah_attendance a0 where a0.session_id = s.id) then null
                      when s.hadir_rekod is not null then s.hadir_rekod
                      else (select count(*)::int from public.sekolah_usrah_attendance a
                              join public.sekolah_usrah_mad_u mu on mu.id = a.mad_u_id and mu.is_active where a.session_id = s.id) end,
        'peluang', case when s.hadir_rekod is null and not exists (select 1 from public.sekolah_usrah_attendance a0 where a0.session_id = s.id) then null
                        when s.hadir_rekod is not null then s.jumlah_rekod
                        else (select count(*)::int from public.sekolah_usrah_mad_u mu
                               where mu.group_id = s.group_id and mu.is_active
                                 and ((mu.added_at at time zone 'Asia/Kuala_Lumpur')::date <= s.session_date
                                      or exists (select 1 from public.sekolah_usrah_attendance a where a.session_id = s.id and a.mad_u_id = mu.id))) end,
        'tetamu_berdaftar', (select count(*)::int from public.sekolah_usrah_tetamu t where t.session_id = s.id and t.mad_u_id is not null),
        'tetamu_lain', (select count(*)::int from public.sekolah_usrah_tetamu t where t.session_id = s.id and t.nama is not null),
        'pencatat', (select m.full_name from public.members m where m.user_id = s.recorded_by limit 1),
        'direkod_pada', (s.created_at at time zone 'Asia/Kuala_Lumpur')::date) order by s.session_date, s.created_at)
        from public.sekolah_usrah_sessions s join public.sekolah_usrah_groups g on g.id = s.group_id
       where g.is_active and g.program_id is not distinct from v_prog and s.session_date <= v_today), '[]'::jsonb),
    'tamrin', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'nama', t.nama, 'jenis', t.jenis, 'tingkatan', t.tingkatan, 'tarikh', t.tarikh, 'tarikh_dianggar', t.tarikh_dianggar,
        'hadir', (select count(*)::int from public.perkaderan_tamrin_attendance ta
                    join public.sekolah_usrah_mad_u m on m.id = ta.mad_u_id join public.sekolah_usrah_groups g on g.id = m.group_id
                   where ta.tamrin_id = t.id and m.is_active and g.is_active and g.program_id is not distinct from v_prog),
        'layak', (select count(*)::int from public.sekolah_usrah_mad_u m join public.sekolah_usrah_groups g on g.id = m.group_id
                   where m.is_active and g.is_active and g.program_id is not distinct from v_prog
                     and ((t.tingkatan is null or t.tingkatan = coalesce(m.tingkatan, g.tingkatan))
                          and (t.tarikh_dianggar or t.tarikh >= (m.added_at at time zone 'Asia/Kuala_Lumpur')::date)
                          or exists (select 1 from public.perkaderan_tamrin_attendance ta where ta.tamrin_id = t.id and ta.mad_u_id = m.id)))
      ) order by t.tarikh, t.nama)
        from public.perkaderan_tamrin t where t.program_id = v_prog and t.tarikh <= v_today), '[]'::jsonb),
    'ujian', coalesce((
      select jsonb_agg(jsonb_build_object('id', u.id, 'nama', u.nama, 'tarikh', u.tarikh, 'penuh', u.markah_penuh, 'lulus', u.markah_lulus,
        'dinilai', (select count(*)::int from public.perkaderan_ujian_markah k where k.ujian_id = u.id),
        'purata_pct', (select round(avg(100.0 * k.markah / u.markah_penuh), 1) from public.perkaderan_ujian_markah k where k.ujian_id = u.id))
        order by u.tarikh)
        from public.perkaderan_ujian u where u.program_id = v_prog), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;
