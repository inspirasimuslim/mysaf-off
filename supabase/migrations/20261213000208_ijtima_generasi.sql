-- mysaf-off -- Ijtima' Generasi (IG) -- LAJNAH PEMBANGUNAN GENERASI (2026-12-13)
--
-- Setiap generasi WAJIB mengadakan IG sekali setiap dua tahun; Rais/Raisah Generasi
-- menghantar laporan selepas setiap IG (ganti Google Form manual) + gambar acara
-- (disimpan dalam Google Drive Shared Drive melalui Edge Function, sama seperti Album).
--
-- Siapa boleh apa:
--   * Hantar / sunting laporan + muat naik gambar: Rais atau Raisah Generasi itu
--     (`rais_lantikan`, jenis 'generasi', diurus JABATAN SETIAUSAHA) -- untuk
--     generasi MEREKA SAHAJA.
--   * Lihat semua laporan + gambar ("Rumusan IG"): admin LAJNAH PEMBANGUNAN GENERASI
--     (can_view) dan Super Admin. Sunting laporan orang lain: can_edit.
-- Table TERKUNCI (RLS hidup, tiada polisi, tiada GRANT) -- semua akses melalui RPC
-- `security definer`; Edge Function menulis jadual gambar dengan kunci servis.

-- 1. Jadual -------------------------------------------------------------------

create table if not exists public.ijtima_generasi (
  id               uuid primary key default gen_random_uuid(),
  generasi         text not null references public.generations (code) on update cascade on delete restrict,
  nama_pelapor     text not null check (char_length(btrim(nama_pelapor)) between 2 and 120),
  pelapor_member_id uuid references public.members (id) on delete set null,
  bil_ahli         integer not null check (bil_ahli between 1 and 2000),
  bil_hadir        integer not null check (bil_hadir between 0 and 2000),
  lokasi           text not null check (char_length(btrim(lokasi)) between 2 and 200),
  tarikh           date not null check (tarikh >= date '2000-01-01'),
  tempoh           text not null check (char_length(btrim(tempoh)) between 2 and 120),
  ringkasan        text not null check (char_length(btrim(ringkasan)) between 10 and 4000),
  drive_folder_id  text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint ijtima_hadir_tak_lebih check (bil_hadir <= bil_ahli),
  constraint ijtima_satu_setiap_tarikh unique (generasi, tarikh)
);

create table if not exists public.ijtima_generasi_photos (
  id            uuid primary key default gen_random_uuid(),
  ijtima_id     uuid not null references public.ijtima_generasi (id) on delete cascade,
  drive_file_id text not null,
  uploaded_by   uuid,
  created_at    timestamptz not null default now()
);

create index if not exists ijtima_generasi_photos_ijtima_idx on public.ijtima_generasi_photos (ijtima_id);

alter table public.ijtima_generasi enable row level security;
alter table public.ijtima_generasi_photos enable row level security;
revoke all on table public.ijtima_generasi from anon, authenticated;
revoke all on table public.ijtima_generasi_photos from anon, authenticated;

-- 2. Pembantu akses (dalaman -- tidak di-grant) ---------------------------------

create or replace function public.ijtima_is_rais(p_generasi text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(exists (
    select 1
    from public.rais_lantikan r
    where r.jenis = 'generasi'
      and r.kod = p_generasi
      and r.member_id is not null
      and r.member_id = public.my_member_id(auth.uid())
  ), false);
$$;
revoke all on function public.ijtima_is_rais(text) from public, anon, authenticated;

create or replace function public.ijtima_can_view_all()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.has_department_access('LAJNAH PEMBANGUNAN GENERASI', false), false);
$$;
revoke all on function public.ijtima_can_view_all() from public, anon, authenticated;

create or replace function public.ijtima_can_edit_all()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.has_department_access('LAJNAH PEMBANGUNAN GENERASI', true), false);
$$;
revoke all on function public.ijtima_can_edit_all() from public, anon, authenticated;

-- Boleh muat naik / padam gambar & sunting laporan `p_ijtima`? (dipanggil Edge Function
-- bagi pihak pemanggil, jadi di-grant kepada authenticated.)
create or replace function public.ijtima_can_manage(p_ijtima uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(exists (
    select 1 from public.ijtima_generasi g
    where g.id = p_ijtima
      and (public.ijtima_is_rais(g.generasi) or public.ijtima_can_edit_all())
  ), false);
$$;
revoke all on function public.ijtima_can_manage(uuid) from public, anon;
grant execute on function public.ijtima_can_manage(uuid) to authenticated;

-- 3. Konteks rais: generasi yang dia pegang + cadangan bilangan ahli --------------

create or replace function public.ijtima_my_context()
returns table (generasi text, peranan text, nama text, bil_ahli_dicadang integer)
language sql
stable
security definer
set search_path = public
as $$
  select r.kod, r.peranan, m.full_name,
         (select count(*)::integer from public.members x where x.generasi = r.kod and not x.disekat)
  from public.rais_lantikan r
  join public.members m on m.id = r.member_id
  where auth.uid() is not null
    and r.jenis = 'generasi'
    and r.member_id = public.my_member_id(auth.uid())
  order by r.kod;
$$;
revoke all on function public.ijtima_my_context() from public, anon;
grant execute on function public.ijtima_my_context() to authenticated;

-- 4. Senarai laporan yang boleh dilihat pemanggil ---------------------------------

create or replace function public.ijtima_list()
returns table (
  id             uuid,
  generasi       text,
  nama_pelapor   text,
  bil_ahli       integer,
  bil_hadir      integer,
  lokasi         text,
  tarikh         date,
  tempoh         text,
  ringkasan      text,
  created_at     timestamptz,
  updated_at     timestamptz,
  jumlah_gambar  integer,
  boleh_sunting  boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select g.id, g.generasi, g.nama_pelapor, g.bil_ahli, g.bil_hadir, g.lokasi, g.tarikh,
         g.tempoh, g.ringkasan, g.created_at, g.updated_at,
         (select count(*)::integer from public.ijtima_generasi_photos p where p.ijtima_id = g.id),
         (public.ijtima_is_rais(g.generasi) or public.ijtima_can_edit_all())
  from public.ijtima_generasi g
  where auth.uid() is not null
    and (public.ijtima_can_view_all() or public.ijtima_is_rais(g.generasi))
  order by g.tarikh desc, g.created_at desc;
$$;
revoke all on function public.ijtima_list() from public, anon;
grant execute on function public.ijtima_list() to authenticated;

-- 5. Gambar sesuatu laporan ---------------------------------------------------------

create or replace function public.ijtima_photos(p_ijtima uuid)
returns table (id uuid, drive_file_id text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_generasi text;
begin
  select g.generasi into v_generasi from public.ijtima_generasi g where g.id = p_ijtima;
  if v_generasi is null then return; end if;
  if not (public.ijtima_can_view_all() or public.ijtima_is_rais(v_generasi)) then
    raise exception 'Tiada kebenaran melihat gambar ini.' using errcode = '42501';
  end if;
  return query
    select p.id, p.drive_file_id, p.created_at
    from public.ijtima_generasi_photos p
    where p.ijtima_id = p_ijtima
    order by p.created_at, p.id;
end;
$$;
revoke all on function public.ijtima_photos(uuid) from public, anon;
grant execute on function public.ijtima_photos(uuid) to authenticated;

-- 6. Simpan (cipta / kemas kini) ---------------------------------------------------------

create or replace function public.ijtima_save(
  p_id        uuid,
  p_generasi  text,
  p_nama      text,
  p_bil_ahli  integer,
  p_bil_hadir integer,
  p_lokasi    text,
  p_tarikh    date,
  p_tempoh    text,
  p_ringkasan text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_id       uuid := coalesce(p_id, gen_random_uuid());
  v_exists   public.ijtima_generasi%rowtype;
  v_member   uuid := public.my_member_id(auth.uid());
begin
  if auth.uid() is null then
    raise exception 'Sila log masuk.' using errcode = '42501';
  end if;

  if p_nama is null or char_length(btrim(p_nama)) < 2 then
    raise exception 'Nama penuh diperlukan.' using errcode = 'P0001';
  end if;
  if p_bil_ahli is null or p_bil_ahli < 1 or p_bil_ahli > 2000 then
    raise exception 'Bilangan ahli generasi tidak sah.' using errcode = 'P0001';
  end if;
  if p_bil_hadir is null or p_bil_hadir < 0 or p_bil_hadir > 2000 then
    raise exception 'Bilangan ahli yang hadir tidak sah.' using errcode = 'P0001';
  end if;
  if p_bil_hadir > p_bil_ahli then
    raise exception 'Bilangan yang hadir tidak boleh melebihi bilangan ahli generasi.' using errcode = 'P0001';
  end if;
  if p_lokasi is null or char_length(btrim(p_lokasi)) < 2 then
    raise exception 'Lokasi diperlukan.' using errcode = 'P0001';
  end if;
  if p_tarikh is null then
    raise exception 'Tarikh diperlukan.' using errcode = 'P0001';
  end if;
  if p_tarikh > (now() at time zone 'Asia/Kuala_Lumpur')::date + 7 then
    raise exception 'Tarikh tidak boleh jauh di masa hadapan.' using errcode = 'P0001';
  end if;
  if p_tempoh is null or char_length(btrim(p_tempoh)) < 2 then
    raise exception 'Tempoh diperlukan.' using errcode = 'P0001';
  end if;
  if p_ringkasan is null or char_length(btrim(p_ringkasan)) < 10 then
    raise exception 'Ringkasan program terlalu pendek.' using errcode = 'P0001';
  end if;
  if char_length(p_ringkasan) > 4000 then
    raise exception 'Ringkasan terlalu panjang (maksimum 4000 aksara).' using errcode = 'P0001';
  end if;

  select * into v_exists from public.ijtima_generasi where id = v_id;

  if found then
    -- Kemas kini: pemegang jawatan generasi itu, atau admin LPG (can_edit). Generasi tidak boleh ditukar.
    if not (public.ijtima_is_rais(v_exists.generasi) or public.ijtima_can_edit_all()) then
      raise exception 'Tiada kebenaran menyunting laporan ini.' using errcode = '42501';
    end if;
    begin
      update public.ijtima_generasi
         set nama_pelapor = btrim(p_nama), bil_ahli = p_bil_ahli, bil_hadir = p_bil_hadir,
             lokasi = btrim(p_lokasi), tarikh = p_tarikh, tempoh = btrim(p_tempoh),
             ringkasan = btrim(p_ringkasan), updated_at = now()
       where id = v_id;
    exception when unique_violation then
      raise exception 'Laporan IG untuk generasi ini pada tarikh tersebut sudah wujud.' using errcode = 'P0001';
    end;
  else
    -- Cipta baharu: hanya Rais/Raisah generasi itu.
    if p_generasi is null or not public.ijtima_is_rais(p_generasi) then
      raise exception 'Hanya Rais/Raisah generasi ini boleh menghantar laporan IG.' using errcode = '42501';
    end if;
    begin
      insert into public.ijtima_generasi
        (id, generasi, nama_pelapor, pelapor_member_id, bil_ahli, bil_hadir, lokasi, tarikh, tempoh, ringkasan)
      values
        (v_id, p_generasi, btrim(p_nama), v_member, p_bil_ahli, p_bil_hadir, btrim(p_lokasi), p_tarikh, btrim(p_tempoh), btrim(p_ringkasan));
    exception when unique_violation then
      raise exception 'Laporan IG untuk generasi ini pada tarikh tersebut sudah wujud. Sila sunting laporan sedia ada.' using errcode = 'P0001';
    end;
  end if;

  return v_id;
end;
$$;
revoke all on function public.ijtima_save(uuid, text, text, integer, integer, text, date, text, text) from public, anon;
grant execute on function public.ijtima_save(uuid, text, text, integer, integer, text, date, text, text) to authenticated;
