import { supabase } from "@/lib/supabase";

export type DbNaqib = {
  naqib_id: string;
  nama: string;
  generasi: string | null;
  no_tel: string | null;
  peranan: "Utama" | "Kedua" | "Tambahan";
  group_id: string;
  sekolah: string;
  tingkatan: string;
  no_kumpulan: number | null;
  mad_u: number;
  sesi_f: number;
  sesi_b: number;
};

export type DbNaqibRank = DbNaqib & { jumlah: number; rank: number };

export type DbSesi = {
  sesi_id: string;
  tarikh: string;
  jenis: "fikrah" | "bonding";
  topik: string | null;
  lokasi: string | null;
  silibus_ids: string[] | null;
  tingkatan: string | null;
};

/** Satu baris setiap naqib per kumpulan (kumpulan aktif sahaja). Kiraan sesi = sesi yang naqib itu hadir. */
export async function fetchDbNaqib(): Promise<DbNaqib[]> {
  const { data, error } = await supabase.rpc("perkaderan_db_naqib");
  if (error) throw error;
  return ((data as DbNaqib[] | null) ?? []).map((r) => ({
    ...r,
    mad_u: Number(r.mad_u),
    sesi_f: Number(r.sesi_f),
    sesi_b: Number(r.sesi_b),
  }));
}

export async function fetchDbSesi(
  groupId: string,
  naqibId: string,
  jenis: "fikrah" | "bonding",
): Promise<DbSesi[]> {
  const { data, error } = await supabase.rpc("perkaderan_db_sesi", {
    p_group: groupId,
    p_naqib: naqibId,
    p_jenis: jenis,
  });
  if (error) throw error;
  return (data as DbSesi[] | null) ?? [];
}

/** Kedudukan global: jumlah sesi (F + B) tertinggi dahulu, kemudian F; seri berkongsi kedudukan. */
export function rankNaqib(rows: DbNaqib[]): DbNaqibRank[] {
  const sorted = rows
    .map((r) => ({ ...r, jumlah: r.sesi_f + r.sesi_b, rank: 0 }))
    .sort(
      (a, b) =>
        b.jumlah - a.jumlah ||
        b.sesi_f - a.sesi_f ||
        a.nama.localeCompare(b.nama),
    );
  let prev: DbNaqibRank | null = null;
  sorted.forEach((r, i) => {
    r.rank =
      prev && prev.jumlah === r.jumlah && prev.sesi_f === r.sesi_f
        ? prev.rank
        : i + 1;
    prev = r;
  });
  return sorted;
}

export const singkatTingkatan = (t: string | null) =>
  t ? t.replace("Tingkatan ", "T") : "";
