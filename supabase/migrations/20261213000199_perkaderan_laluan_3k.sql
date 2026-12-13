-- Laluan ke Tamrin 3K ikut GENERASI (migration 199)
--
-- Latar: tamrin pra-keahlian dilalui satu generasi (kohort) selama 2-3 tahun (TAQ -> Tampenor -> QTC -> Kuiz 3K -> Tamrin 3K),
-- tetapi program kita satu tahun dan tingkatan berubah setiap tahun. Generasi ialah paksi yang tidak basi:
--   generasi = i28 + (5 - tingkatan) + (tahun - 2026)        (T5 pada 2026 = i28, T4 = i29, T3 = i30)
-- Migration ini TIDAK mengubah struktur kumpulan/mad'u/program sedia ada; ia menambah lapisan laluan di atasnya.
--
--  A. Fungsi bantuan generasi.
--  B. perkaderan_laluan (pendaftar: aktif/tidak, tarikh SPM, prasyarat 3K, catatan) - disemai i28, i29, i30.
--  C. perkaderan_tamrin_generasi (tag generasi pada tamrin; tamrin gabungan = lebih daripada satu tag).
--     Indeks unik (program, jenis) dibuang kerana TAQ i29 dan TAQ i30 boleh wujud dalam tahun yang sama;
--     gantinya unik (generasi, jenis). Tamrin sedia ada ditanda i28 sahaja (semua yang hadir ialah T5).
--  D. perkaderan_tamrin_gugur (log kehadiran digugurkan admin + sebab). Menggugurkan = padam baris kehadiran
--     (jadi semua pengiraan sedia ada - ranking, prestasi - serta-merta mengecualikannya) + catat sebab.
--  E. RPC baca (admin Lajnah Perkaderan can_view / Super Admin): senarai, laluan, hadir, ranking.
--  F. RPC tulis (can_edit): simpan laluan, jadualkan tamrin untuk generasi (+gabungan), gugur, pulih.
--  G. perkaderan_tamrin_tanda dikemas kini: tanda/nyahtanda biasa turut membersihkan log gugur.
-- Tiada data dipadam. Tiada snapshot diperlukan (hanya tambah + buang satu indeks + tukar nama 3 tamrin).

-- ============================== A. Fungsi bantuan ==============================
create or replace function public.perkaderan_gen_no(p_tingkatan text, p_tahun integer)
returns integer language sql immutable as $$
  select case
    when substring(p_tingkatan from '[0-9]+') is null or p_tahun is null then null
    else 28 + (5 - substring(p_tingkatan from '[0-9]+')::int) + (p_tahun - 2026)
  end;
$$;

create or replace function public.perkaderan_gen_kod(p_no integer)
returns text language sql immutable as $$
  select case when p_no is null or p_no < 1 then null else 'i' || lpad(p_no::text, 2, '0') end;
$$;
revoke all on function public.perkaderan_gen_no(text, integer) from public, anon;
revoke all on function public.perkaderan_gen_kod(integer) from public, anon;
grant execute on function public.perkaderan_gen_no(text, integer) to authenticated;
grant execute on function public.perkaderan_gen_kod(integer) to authenticated;

-- ============================== B. Pendaftar laluan ==============================
create table if not exists public.perkaderan_laluan (
  generasi text primary key check (generasi ~ '^i[0-9]{2,3}$'),
  aktif boolean not null default true,
  tarikh_spm date,
  tarikh_spm_dianggar boolean not null default true,
  catatan text check (catatan is null or char_length(catatan) <= 500),
  prasyarat text[] not null default array['taq', 'tampenor', 'qtc']::text[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint perkaderan_laluan_prasyarat_chk
    check (prasyarat <@ array['taq', 'tampenor', 'qtc', 'kuiz_3k', 'tamrin_3k']::text[])
);
alter table public.perkaderan_laluan enable row level security;
revoke all on public.perkaderan_laluan from public, anon, authenticated;

insert into public.perkaderan_laluan (generasi) values ('i28'), ('i29'), ('i30') on conflict do nothing;

-- ============================== C. Tag generasi pada tamrin ==============================
create table if not exists public.perkaderan_tamrin_generasi (
  tamrin_id uuid not null references public.perkaderan_tamrin (id) on delete cascade,
  generasi text not null references public.perkaderan_laluan (generasi) on update cascade on delete restrict,
  jenis text not null,
  primary key (tamrin_id, generasi)
);
alter table public.perkaderan_tamrin_generasi enable row level security;
revoke all on public.perkaderan_tamrin_generasi from public, anon, authenticated;

create or replace function public.perkaderan_tamrin_generasi_jenis()
returns trigger language plpgsql as $$
begin
  select t.jenis into new.jenis from public.perkaderan_tamrin t where t.id = new.tamrin_id;
  return new;
end $$;
drop trigger if exists perkaderan_tamrin_generasi_jenis_trg on public.perkaderan_tamrin_generasi;
create trigger perkaderan_tamrin_generasi_jenis_trg
  before insert on public.perkaderan_tamrin_generasi
  for each row execute function public.perkaderan_tamrin_generasi_jenis();

create or replace function public.perkaderan_tamrin_jenis_sync()
returns trigger language plpgsql as $$
begin
  if new.jenis is distinct from old.jenis then
    update public.perkaderan_tamrin_generasi set jenis = new.jenis where tamrin_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists perkaderan_tamrin_jenis_sync_trg on public.perkaderan_tamrin;
create trigger perkaderan_tamrin_jenis_sync_trg
  after update of jenis on public.perkaderan_tamrin
  for each row execute function public.perkaderan_tamrin_jenis_sync();

-- Satu tamrin bagi setiap (generasi, jenis) untuk lima tahap utama. Tamrin gabungan = satu tamrin, banyak tag.
drop index if exists public.perkaderan_tamrin_jenis_program_uq;
create unique index if not exists perkaderan_tamrin_generasi_jenis_uq
  on public.perkaderan_tamrin_generasi (generasi, jenis)
  where jenis in ('taq', 'tampenor', 'qtc', 'kuiz_3k', 'tamrin_3k');

-- Tamrin sedia ada (program 2026): semua yang hadir ialah mad'u T5 = i28.
insert into public.perkaderan_tamrin_generasi (tamrin_id, generasi)
select t.id, 'i28' from public.perkaderan_tamrin t where t.jenis in ('taq', 'tampenor', 'qtc')
on conflict do nothing;
update public.perkaderan_tamrin
   set nama = case jenis when 'taq' then 'TAQ' when 'tampenor' then 'Tampenor' else 'QTC' end || ' i28'
 where jenis in ('taq', 'tampenor', 'qtc') and nama !~ 'i[0-9]';

-- ============================== D. Log gugur kehadiran ==============================
create table if not exists public.perkaderan_tamrin_gugur (
  tamrin_id uuid not null references public.perkaderan_tamrin (id) on delete cascade,
  mad_u_id uuid not null references public.sekolah_usrah_mad_u (id) on delete cascade,
  sebab text not null check (char_length(btrim(sebab)) between 3 and 300),
  digugur_at timestamptz not null default now(),
  digugur_oleh uuid,
  primary key (tamrin_id, mad_u_id)
);
alter table public.perkaderan_tamrin_gugur enable row level security;
revoke all on public.perkaderan_tamrin_gugur from public, anon, authenticated;

-- ============================== E. RPC baca ==============================
-- Mad'u AKTIF sesuatu generasi (dalaman): generasi diterbitkan daripada tingkatan + tahun program kumpulannya.
create or replace function public.perkaderan_laluan_madu(p_generasi text)
returns table (mad_u_id uuid, nama text, sekolah text, tingkatan text, no_kumpulan integer, group_id uuid,
               added_at timestamptz, usrah_import_hadir integer, usrah_import_jumlah integer)
language sql stable security definer set search_path = public as $$
  select m.id, m.nama, g.sekolah, coalesce(m.tingkatan, g.tingkatan), g.no_kumpulan, g.id,
         m.added_at, m.usrah_import_hadir, m.usrah_import_jumlah
    from public.sekolah_usrah_mad_u m
    join public.sekolah_usrah_groups g on g.id = m.group_id
    join public.perkaderan_program p on p.id = g.program_id
   where m.is_active and g.is_active
     and public.perkaderan_gen_kod(public.perkaderan_gen_no(coalesce(m.tingkatan, g.tingkatan), p.tahun)) = p_generasi;
$$;
revoke all on function public.perkaderan_laluan_madu(text) from public, anon, authenticated;

create or replace function public.perkaderan_laluan_senarai()
returns table (generasi text, aktif boolean, tarikh_spm date, tarikh_spm_dianggar boolean, catatan text,
               prasyarat text[], madu integer, tingkatan_semasa integer)
language plpgsql stable security definer set search_path = public as $$
declare
  v_tahun integer := extract(year from (now() at time zone 'Asia/Kuala_Lumpur'))::int;
begin
  if not (public.is_super_admin() or public.can_view_perkaderan()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  return query
  select l.generasi, l.aktif, l.tarikh_spm, l.tarikh_spm_dianggar, l.catatan, l.prasyarat,
         (select count(*)::int from public.perkaderan_laluan_madu(l.generasi)),
         5 - (substring(l.generasi from '[0-9]+')::int - 28) + (v_tahun - 2026)
    from public.perkaderan_laluan l
   order by l.generasi;
end $$;
revoke all on function public.perkaderan_laluan_senarai() from public, anon;
grant execute on function public.perkaderan_laluan_senarai() to authenticated;

create or replace function public.perkaderan_laluan(p_generasi text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  l public.perkaderan_laluan%rowtype;
  v_today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  v_madu integer;
  v_layak integer;
  v_lulus integer;
  v_tahap jsonb := '[]'::jsonb;
  v_jenis text;
  v_tamrin jsonb;
  v_selesai integer;
  v_status text;
begin
  if not (public.is_super_admin() or public.can_view_perkaderan()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  select * into l from public.perkaderan_laluan x where x.generasi = p_generasi;
  if not found then
    raise exception 'Laluan % tidak dijumpai.', p_generasi;
  end if;

  select count(*)::int into v_madu from public.perkaderan_laluan_madu(p_generasi);

  foreach v_jenis in array array['taq', 'tampenor', 'qtc', 'kuiz_3k', 'tamrin_3k'] loop
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', t.id, 'nama', t.nama, 'tarikh', t.tarikh, 'tarikh_dianggar', t.tarikh_dianggar, 'lokasi', t.lokasi,
             'gabungan', coalesce((select jsonb_agg(x.generasi order by x.generasi) from public.perkaderan_tamrin_generasi x
                                    where x.tamrin_id = t.id and x.generasi <> p_generasi), '[]'::jsonb),
             'hadir', (select count(*)::int from public.perkaderan_tamrin_attendance ta
                         join public.perkaderan_laluan_madu(p_generasi) m on m.mad_u_id = ta.mad_u_id
                        where ta.tamrin_id = t.id),
             'digugur', (select count(*)::int from public.perkaderan_tamrin_gugur gg
                           join public.perkaderan_laluan_madu(p_generasi) m on m.mad_u_id = gg.mad_u_id
                          where gg.tamrin_id = t.id
                            and not exists (select 1 from public.perkaderan_tamrin_attendance a2
                                             where a2.tamrin_id = gg.tamrin_id and a2.mad_u_id = gg.mad_u_id))
           ) order by t.tarikh), '[]'::jsonb)
      into v_tamrin
      from public.perkaderan_tamrin t
      join public.perkaderan_tamrin_generasi tg on tg.tamrin_id = t.id and tg.generasi = p_generasi
     where t.jenis = v_jenis;

    select count(*)::int into v_selesai
      from public.perkaderan_laluan_madu(p_generasi) m
     where public.perkaderan_ada_tamrin(m.mad_u_id, v_jenis);

    v_status := case
      when jsonb_array_length(v_tamrin) = 0 then 'belum_dijadual'
      when exists (select 1 from jsonb_array_elements(v_tamrin) e
                    where (e->>'tarikh_dianggar')::boolean is not true and (e->>'tarikh')::date > v_today) then 'akan_datang'
      when exists (select 1 from jsonb_array_elements(v_tamrin) e
                    where ((e->>'tarikh_dianggar')::boolean is not true and (e->>'tarikh')::date <= v_today)
                       or (e->>'hadir')::int > 0) then 'telah_berlangsung'
      else 'belum_dijadual' end;

    v_tahap := v_tahap || jsonb_build_array(jsonb_build_object(
      'jenis', v_jenis, 'wajib', v_jenis = any (l.prasyarat), 'selesai', v_selesai, 'jumlah', v_madu,
      'status', v_status, 'tamrin', v_tamrin));
  end loop;

  select count(*)::int into v_layak
    from public.perkaderan_laluan_madu(p_generasi) m
   where v_madu > 0
     and not exists (select 1 from unnest(l.prasyarat) pj where not public.perkaderan_ada_tamrin(m.mad_u_id, pj));
  select count(*)::int into v_lulus
    from public.perkaderan_laluan_madu(p_generasi) m
   where public.perkaderan_ada_tamrin(m.mad_u_id, 'tamrin_3k');

  return jsonb_build_object(
    'generasi', l.generasi, 'aktif', l.aktif,
    'tarikh_spm', l.tarikh_spm, 'tarikh_spm_dianggar', l.tarikh_spm_dianggar,
    'catatan', l.catatan, 'prasyarat', to_jsonb(l.prasyarat),
    'tingkatan_semasa', 5 - (substring(l.generasi from '[0-9]+')::int - 28) + (extract(year from v_today)::int - 2026),
    'madu', v_madu, 'layak', v_layak, 'lulus_3k', v_lulus,
    'sekolah', coalesce((select jsonb_agg(jsonb_build_object('sekolah', s.sekolah, 'madu', s.n) order by s.sekolah)
                           from (select m.sekolah, count(*)::int as n from public.perkaderan_laluan_madu(p_generasi) m group by m.sekolah) s),
                        '[]'::jsonb),
    'tahap', v_tahap, 'hari_ini', v_today);
end $$;
revoke all on function public.perkaderan_laluan(text) from public, anon;
grant execute on function public.perkaderan_laluan(text) to authenticated;

-- Semua mad'u generasi ini + sama ada sudah selesai tahap `p_jenis` (hadir tamrin jenis itu - mana-mana tahun/tamrin - dan tidak digugurkan).
create or replace function public.perkaderan_laluan_hadir(p_generasi text, p_jenis text)
returns table (mad_u_id uuid, nama text, sekolah text, tingkatan text, no_kumpulan integer, hadir boolean,
               tamrin_id uuid, tamrin_nama text, tamrin_tarikh date, digugur boolean, sebab text, gugur_tamrin_id uuid)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_super_admin() or public.can_view_perkaderan()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  return query
  select m.mad_u_id, m.nama, m.sekolah, m.tingkatan, m.no_kumpulan,
         (a.tid is not null),
         a.tid, a.tnama, a.ttarikh,
         (a.tid is null and g.gid is not null), g.gsebab, g.gtamrin
    from public.perkaderan_laluan_madu(p_generasi) m
    left join lateral (
      select t.id as tid, t.nama as tnama, t.tarikh as ttarikh
        from public.perkaderan_tamrin_attendance ta
        join public.perkaderan_tamrin t on t.id = ta.tamrin_id
       where ta.mad_u_id = m.mad_u_id and t.jenis = p_jenis
       order by t.tarikh desc limit 1) a on true
    left join lateral (
      select gg.mad_u_id as gid, gg.sebab as gsebab, gg.tamrin_id as gtamrin
        from public.perkaderan_tamrin_gugur gg
        join public.perkaderan_tamrin t2 on t2.id = gg.tamrin_id
       where gg.mad_u_id = m.mad_u_id and t2.jenis = p_jenis
       order by gg.digugur_at desc limit 1) g on true
   order by m.sekolah, m.no_kumpulan, m.nama;
end $$;
revoke all on function public.perkaderan_laluan_hadir(text, text) from public, anon;
grant execute on function public.perkaderan_laluan_hadir(text, text) to authenticated;

-- Ranking semasa laluan: formula sama seperti Ranking Tamrin 3K (1 usrah dihadiri / TAQ / Tampenor / QTC = 1 mata),
-- tetapi merentas tahun (tamrin jenis itu mana-mana tahun) dan terhad kepada generasi ini.
create or replace function public.perkaderan_laluan_ranking(p_generasi text)
returns table (mad_u_id uuid, nama text, sekolah text, no_kumpulan integer, tingkatan text,
               usrah_hadir integer, usrah_jumlah integer, taq boolean, tampenor boolean, qtc boolean,
               kuiz_3k boolean, tamrin_3k boolean, mata integer, layak boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  l public.perkaderan_laluan%rowtype;
begin
  if not (public.is_super_admin() or public.can_view_perkaderan()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  select * into l from public.perkaderan_laluan x where x.generasi = p_generasi;
  if not found then return; end if;
  return query
  with b as (
    select m.mad_u_id as id, m.nama as nm, m.sekolah as sk, m.no_kumpulan as nk, m.tingkatan as tkt,
      m.usrah_import_hadir
        + (select count(*) from public.sekolah_usrah_attendance a
             join public.sekolah_usrah_sessions s on s.id = a.session_id
            where a.mad_u_id = m.mad_u_id and s.sumber is distinct from 'import_google_form')::int as hadir,
      m.usrah_import_jumlah
        + (select count(*) from public.sekolah_usrah_sessions s
            where s.group_id = m.group_id and s.sumber is distinct from 'import_google_form'
              and s.session_date >= (m.added_at at time zone 'Asia/Kuala_Lumpur')::date)::int as jumlah,
      public.perkaderan_ada_tamrin(m.mad_u_id, 'taq') as f_taq,
      public.perkaderan_ada_tamrin(m.mad_u_id, 'tampenor') as f_tam,
      public.perkaderan_ada_tamrin(m.mad_u_id, 'qtc') as f_qtc,
      public.perkaderan_ada_tamrin(m.mad_u_id, 'kuiz_3k') as f_kuiz,
      public.perkaderan_ada_tamrin(m.mad_u_id, 'tamrin_3k') as f_3k
    from public.perkaderan_laluan_madu(p_generasi) m)
  select b.id, b.nm, b.sk, b.nk, b.tkt, b.hadir, b.jumlah, b.f_taq, b.f_tam, b.f_qtc, b.f_kuiz, b.f_3k,
         b.hadir + b.f_taq::int + b.f_tam::int + b.f_qtc::int,
         not exists (
           select 1 from unnest(l.prasyarat) pj
            where not case pj when 'taq' then b.f_taq when 'tampenor' then b.f_tam when 'qtc' then b.f_qtc
                              when 'kuiz_3k' then b.f_kuiz when 'tamrin_3k' then b.f_3k else true end)
    from b
   order by 13 desc, b.nm;
end $$;
revoke all on function public.perkaderan_laluan_ranking(text) from public, anon;
grant execute on function public.perkaderan_laluan_ranking(text) to authenticated;

-- ============================== F. RPC tulis ==============================
create or replace function public.perkaderan_laluan_simpan(
  p_generasi text, p_aktif boolean, p_tarikh_spm date, p_spm_dianggar boolean, p_catatan text, p_prasyarat text[])
returns void language plpgsql security definer set search_path = public as $$
declare
  v_gen text := lower(btrim(coalesce(p_generasi, '')));
begin
  if not (public.is_super_admin() or public.can_edit_perkaderan()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  if v_gen !~ '^i[0-9]{2,3}$' then
    raise exception 'Kod generasi tidak sah (contoh: i31).';
  end if;
  if p_prasyarat is null or not (p_prasyarat <@ array['taq', 'tampenor', 'qtc', 'kuiz_3k', 'tamrin_3k']::text[]) then
    raise exception 'Prasyarat tidak sah.';
  end if;
  insert into public.perkaderan_laluan (generasi, aktif, tarikh_spm, tarikh_spm_dianggar, catatan, prasyarat)
  values (v_gen, coalesce(p_aktif, true), p_tarikh_spm, coalesce(p_spm_dianggar, true), nullif(btrim(p_catatan), ''), p_prasyarat)
  on conflict (generasi) do update
    set aktif = excluded.aktif, tarikh_spm = excluded.tarikh_spm, tarikh_spm_dianggar = excluded.tarikh_spm_dianggar,
        catatan = excluded.catatan, prasyarat = excluded.prasyarat, updated_at = now();
end $$;
revoke all on function public.perkaderan_laluan_simpan(text, boolean, date, boolean, text, text[]) from public, anon;
grant execute on function public.perkaderan_laluan_simpan(text, boolean, date, boolean, text, text[]) to authenticated;

-- Jadualkan / kemas kini tamrin sesuatu tahap untuk satu generasi; `p_gabung` = generasi lain yang berkongsi tamrin yang sama.
-- Program tahun tarikh itu dicipta (TIDAK aktif, supaya tidak menjadi "semasa") jika belum wujud.
create or replace function public.perkaderan_laluan_jadual(
  p_generasi text, p_jenis text, p_tarikh date, p_lokasi text, p_gabung text[] default '{}')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_gen text := lower(btrim(coalesce(p_generasi, '')));
  v_gabung text[];
  v_all text[];
  v_tamrin uuid;
  v_other uuid;
  v_prog uuid;
  v_nama text;
  v_tahun integer;
  g text;
begin
  if not (public.is_super_admin() or public.can_edit_perkaderan()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  if p_jenis is null or p_jenis not in ('taq', 'tampenor', 'qtc', 'kuiz_3k', 'tamrin_3k') then
    raise exception 'Jenis tamrin tidak sah.';
  end if;
  if p_tarikh is null then
    raise exception 'Tarikh tamrin diperlukan.';
  end if;
  if not exists (select 1 from public.perkaderan_laluan x where x.generasi = v_gen) then
    raise exception 'Laluan % belum didaftarkan.', v_gen;
  end if;
  select coalesce(array_agg(distinct lower(btrim(x))), '{}') into v_gabung
    from unnest(coalesce(p_gabung, '{}')) x
   where lower(btrim(x)) <> v_gen and btrim(x) <> '';
  foreach g in array v_gabung loop
    if not exists (select 1 from public.perkaderan_laluan x where x.generasi = g) then
      raise exception 'Laluan % belum didaftarkan.', g;
    end if;
  end loop;
  v_all := array[v_gen] || v_gabung;

  select tg.tamrin_id into v_tamrin
    from public.perkaderan_tamrin_generasi tg where tg.generasi = v_gen and tg.jenis = p_jenis;

  foreach g in array v_gabung loop
    select tg.tamrin_id into v_other
      from public.perkaderan_tamrin_generasi tg
     where tg.generasi = g and tg.jenis = p_jenis and tg.tamrin_id is distinct from v_tamrin
     limit 1;
    if v_other is not null then
      raise exception '% sudah ada % yang lain. Sunting tamrin itu atau keluarkan % daripada gabungan.', g, upper(p_jenis), g;
    end if;
  end loop;

  v_tahun := extract(year from p_tarikh)::int;
  select p.id into v_prog from public.perkaderan_program p where p.tahun = v_tahun;
  if v_prog is null then
    insert into public.perkaderan_program (tahun, nama, sasaran_usrah, aktif)
    values (v_tahun, 'Pra-Keahlian ' || v_tahun, 0, false) returning id into v_prog;
  end if;

  v_nama := case p_jenis when 'taq' then 'TAQ' when 'tampenor' then 'Tampenor' when 'qtc' then 'QTC'
                         when 'kuiz_3k' then 'Kuiz 3K' else 'Tamrin 3K' end
            || ' ' || (select string_agg(x, ' & ' order by x) from unnest(v_all) x);

  if v_tamrin is null then
    insert into public.perkaderan_tamrin (program_id, nama, tarikh, lokasi, jenis, tarikh_dianggar)
    values (v_prog, v_nama, p_tarikh, nullif(btrim(p_lokasi), ''), p_jenis, false)
    returning id into v_tamrin;
  else
    update public.perkaderan_tamrin
       set program_id = v_prog, nama = v_nama, tarikh = p_tarikh, lokasi = nullif(btrim(p_lokasi), ''), tarikh_dianggar = false
     where id = v_tamrin;
  end if;

  delete from public.perkaderan_tamrin_generasi where tamrin_id = v_tamrin and not (generasi = any (v_all));
  insert into public.perkaderan_tamrin_generasi (tamrin_id, generasi)
  select v_tamrin, x from unnest(v_all) x on conflict do nothing;
  return v_tamrin;
end $$;
revoke all on function public.perkaderan_laluan_jadual(text, text, date, text, text[]) from public, anon;
grant execute on function public.perkaderan_laluan_jadual(text, text, date, text, text[]) to authenticated;

-- Gugurkan kehadiran (dengan sebab) - kehadiran dipadam supaya semua pengiraan mengecualikannya; sebab disimpan dalam log.
create or replace function public.perkaderan_tamrin_gugur(p_tamrin uuid, p_mad_u uuid, p_sebab text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_sebab text := btrim(coalesce(p_sebab, ''));
begin
  if not (public.is_super_admin() or public.can_edit_perkaderan()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  if char_length(v_sebab) < 3 then
    raise exception 'Sebab pengguguran diperlukan (sekurang-kurangnya 3 aksara).';
  end if;
  if char_length(v_sebab) > 300 then
    raise exception 'Sebab terlalu panjang (maksimum 300 aksara).';
  end if;
  if not exists (select 1 from public.perkaderan_tamrin_attendance where tamrin_id = p_tamrin and mad_u_id = p_mad_u) then
    raise exception 'Mad''u ini tidak direkod hadir pada tamrin itu.';
  end if;
  delete from public.perkaderan_tamrin_attendance where tamrin_id = p_tamrin and mad_u_id = p_mad_u;
  insert into public.perkaderan_tamrin_gugur (tamrin_id, mad_u_id, sebab, digugur_oleh)
  values (p_tamrin, p_mad_u, v_sebab, auth.uid())
  on conflict (tamrin_id, mad_u_id) do update
    set sebab = excluded.sebab, digugur_at = now(), digugur_oleh = excluded.digugur_oleh;
end $$;
revoke all on function public.perkaderan_tamrin_gugur(uuid, uuid, text) from public, anon;
grant execute on function public.perkaderan_tamrin_gugur(uuid, uuid, text) to authenticated;

create or replace function public.perkaderan_tamrin_pulih(p_tamrin uuid, p_mad_u uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_super_admin() or public.can_edit_perkaderan()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.perkaderan_tamrin_gugur where tamrin_id = p_tamrin and mad_u_id = p_mad_u) then
    raise exception 'Tiada rekod pengguguran untuk dipulihkan.';
  end if;
  insert into public.perkaderan_tamrin_attendance (tamrin_id, mad_u_id) values (p_tamrin, p_mad_u) on conflict do nothing;
  delete from public.perkaderan_tamrin_gugur where tamrin_id = p_tamrin and mad_u_id = p_mad_u;
end $$;
revoke all on function public.perkaderan_tamrin_pulih(uuid, uuid) from public, anon;
grant execute on function public.perkaderan_tamrin_pulih(uuid, uuid) to authenticated;

-- ============================== G. Tanda biasa membersihkan log gugur ==============================
create or replace function public.perkaderan_tamrin_tanda(p_tamrin uuid, p_mad_u uuid, p_hadir boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_super_admin() or public.can_edit_perkaderan()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.perkaderan_tamrin where id = p_tamrin) then
    raise exception 'Tamrin tidak dijumpai.';
  end if;
  if not exists (select 1 from public.sekolah_usrah_mad_u where id = p_mad_u) then
    raise exception 'Mad''u tidak dijumpai.';
  end if;
  if p_hadir then
    insert into public.perkaderan_tamrin_attendance (tamrin_id, mad_u_id) values (p_tamrin, p_mad_u) on conflict do nothing;
  else
    delete from public.perkaderan_tamrin_attendance where tamrin_id = p_tamrin and mad_u_id = p_mad_u;
  end if;
  delete from public.perkaderan_tamrin_gugur where tamrin_id = p_tamrin and mad_u_id = p_mad_u;
end $$;
