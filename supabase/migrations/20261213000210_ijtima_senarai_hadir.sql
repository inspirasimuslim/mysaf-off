-- IG: kehadiran = senarai ahli generasi + tanda hadir (ganti bilangan taip). Nama pelapor,
-- generasi dan bilangan ahli ditetapkan pelayan (tidak diterima daripada klien).

create table if not exists public.ijtima_generasi_hadir (
  ijtima_id uuid not null references public.ijtima_generasi (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  primary key (ijtima_id, member_id)
);
alter table public.ijtima_generasi_hadir enable row level security;
revoke all on table public.ijtima_generasi_hadir from anon, authenticated;

-- Senarai ahli generasi untuk ditanda (rais generasi itu / admin LPG / Super Admin).
create or replace function public.ijtima_members(p_generasi text)
returns table (member_id uuid, nama text, nombor_ahli text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not (public.ijtima_is_rais(p_generasi) or public.ijtima_can_view_all()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  return query
    select m.id, m.full_name, m.nombor_ahli
    from public.members m
    where m.generasi = p_generasi and not m.disekat
    order by m.full_name;
end;
$$;
revoke all on function public.ijtima_members(text) from public, anon;
grant execute on function public.ijtima_members(text) to authenticated;

-- Ahli yang hadir bagi satu laporan.
create or replace function public.ijtima_hadir(p_ijtima uuid)
returns table (member_id uuid, nama text, nombor_ahli text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_gen text;
begin
  select generasi into v_gen from public.ijtima_generasi where id = p_ijtima;
  if v_gen is null or auth.uid() is null
     or not (public.ijtima_is_rais(v_gen) or public.ijtima_can_view_all()) then
    raise exception 'Tiada kebenaran.' using errcode = '42501';
  end if;
  return query
    select m.id, m.full_name, m.nombor_ahli
    from public.ijtima_generasi_hadir h
    join public.members m on m.id = h.member_id
    where h.ijtima_id = p_ijtima
    order by m.full_name;
end;
$$;
revoke all on function public.ijtima_hadir(uuid) from public, anon;
grant execute on function public.ijtima_hadir(uuid) to authenticated;

-- Simpan baharu (tanpa nama/bilangan daripada klien).
drop function if exists public.ijtima_save(uuid, text, text, integer, integer, text, date, text, text);

create or replace function public.ijtima_save(
  p_id        uuid,
  p_generasi  text,
  p_lokasi    text,
  p_tarikh    date,
  p_tempoh    text,
  p_ringkasan text,
  p_hadir     uuid[]
)
returns uuid
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_id      uuid := coalesce(p_id, gen_random_uuid());
  v_exists  public.ijtima_generasi%rowtype;
  v_gen     text;
  v_member  uuid := public.my_member_id(auth.uid());
  v_nama    text;
  v_hadir   uuid[];
  v_n_hadir integer;
  v_n_ahli  integer;
  v_valid   integer;
  v_edit    boolean;
begin
  if auth.uid() is null then
    raise exception 'Sila log masuk.' using errcode = '42501';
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
  v_edit := found;
  v_gen := case when v_edit then v_exists.generasi else p_generasi end;

  if v_gen is null then
    raise exception 'Generasi diperlukan.' using errcode = 'P0001';
  end if;

  -- Kebenaran: rais generasi itu (atau Super Admin); sunting oleh admin LPG (can_edit) juga dibenarkan.
  if v_edit then
    if not (public.ijtima_is_rais(v_gen) or public.ijtima_can_edit_all()) then
      raise exception 'Tiada kebenaran menyunting laporan ini.' using errcode = '42501';
    end if;
  elsif not public.ijtima_is_rais(v_gen) then
    raise exception 'Hanya Rais/Raisah generasi ini boleh menghantar laporan IG.' using errcode = '42501';
  end if;

  -- Kehadiran: unik, semua mesti ahli generasi ini, sekurang-kurangnya seorang.
  select coalesce(array_agg(distinct x), '{}') into v_hadir from unnest(coalesce(p_hadir, '{}')) x;
  v_n_hadir := coalesce(array_length(v_hadir, 1), 0);
  if v_n_hadir < 1 then
    raise exception 'Sila tandakan sekurang-kurangnya seorang ahli yang hadir.' using errcode = 'P0001';
  end if;
  select count(*) into v_valid from public.members m where m.id = any(v_hadir) and m.generasi = v_gen;
  if v_valid <> v_n_hadir then
    raise exception 'Senarai kehadiran mengandungi ahli bukan generasi ini.' using errcode = 'P0001';
  end if;
  select count(*) into v_n_ahli from public.members m where m.generasi = v_gen and not m.disekat;
  v_n_ahli := greatest(v_n_ahli, v_n_hadir);

  if v_edit then
    begin
      update public.ijtima_generasi
         set bil_ahli = v_n_ahli, bil_hadir = v_n_hadir, lokasi = btrim(p_lokasi), tarikh = p_tarikh,
             tempoh = btrim(p_tempoh), ringkasan = btrim(p_ringkasan), updated_at = now()
       where id = v_id;
    exception when unique_violation then
      raise exception 'Laporan IG untuk generasi ini pada tarikh tersebut sudah wujud.' using errcode = 'P0001';
    end;
  else
    select coalesce((select full_name from public.members where id = v_member), 'Super Admin') into v_nama;
    begin
      insert into public.ijtima_generasi
        (id, generasi, nama_pelapor, pelapor_member_id, bil_ahli, bil_hadir, lokasi, tarikh, tempoh, ringkasan)
      values
        (v_id, v_gen, v_nama, v_member, v_n_ahli, v_n_hadir, btrim(p_lokasi), p_tarikh, btrim(p_tempoh), btrim(p_ringkasan));
    exception when unique_violation then
      raise exception 'Laporan IG untuk generasi ini pada tarikh tersebut sudah wujud. Sila sunting laporan sedia ada.' using errcode = 'P0001';
    end;
  end if;

  delete from public.ijtima_generasi_hadir where ijtima_id = v_id;
  insert into public.ijtima_generasi_hadir (ijtima_id, member_id)
    select v_id, unnest(v_hadir);

  return v_id;
end;
$$;
revoke all on function public.ijtima_save(uuid, text, text, date, text, text, uuid[]) from public, anon;
grant execute on function public.ijtima_save(uuid, text, text, date, text, text, uuid[]) to authenticated;
