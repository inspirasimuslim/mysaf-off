import { supabase } from "./supabase";

/**
 * Program pra-keahlian, tamrin berjadual dan prestasi mad'u (migration 177).
 * Prestasi (`fetchPrestasi*`) hanya dijawab untuk admin LAJNAH PERKADERAN / Super Admin —
 * RPC menolak orang lain (42501). Naqib hanya merekod kehadiran tamrin.
 */

export type PerkaderanProgram = {
  id: string;
  tahun: number;
  nama: string;
  sasaran_usrah: number;
  aktif: boolean;
};
export const TAMRIN_JENIS_OPTIONS = [
  { value: "taq", label: "TAQ — Tamrin Asas Qiadi" },
  { value: "tampenor", label: "Tampenor — Tamrin Pengurusan Organisasi" },
  { value: "qtc", label: "QTC — Qiadi Training Course" },
  { value: "kuiz_3k", label: "Kuiz 3K" },
  { value: "tamrin_3k", label: "Tamrin 3K" },
  { value: "lain", label: "Lain-lain" },
];
/** Tiga tamrin tetap setiap tahun (satu setiap jenis — bukan satu setiap tingkatan). */
export const TAMRIN_UTAMA = [
  { jenis: "taq", nama: "TAQ", penuh: "Tamrin Asas Qiadi" },
  {
    jenis: "tampenor",
    nama: "Tampenor",
    penuh: "Tamrin Pengurusan Organisasi",
  },
  { jenis: "qtc", nama: "QTC", penuh: "Qiadi Training Course" },
] as const;
export const TAMRIN_UTAMA_JENIS: string[] = TAMRIN_UTAMA.map((t) => t.jenis);
/** Jenis tambahan (boleh lebih daripada satu setahun). */
export const TAMRIN_LAIN_OPTIONS = TAMRIN_JENIS_OPTIONS.filter(
  (o) => !TAMRIN_UTAMA_JENIS.includes(o.value),
);
export type PerkaderanTamrin = {
  id: string;
  program_id: string;
  nama: string;
  tarikh: string;
  lokasi: string | null;
  jenis: string;
  tarikh_dianggar: boolean;
};
/** Mad'u dalam carian kehadiran / senarai direkod. */
export type TamrinMadU = {
  mad_u_id: string;
  nama: string;
  sekolah: string;
  tingkatan: string | null;
  no_kumpulan: number | null;
};
export type TamrinCariRow = TamrinMadU & { hadir: boolean };

export type PrestasiMadU = {
  mad_u_id: string;
  nama: string;
  tingkatan: string;
  kelas: string | null;
  sekolah: string;
  group_name: string;
  naqib_nama: string | null;
  usrah_hadir: number;
  usrah_jumlah: number;
  tamrin_hadir: number;
  tamrin_jumlah: number;
  sasaran_usrah: number;
};

export type PrestasiRingkasan = {
  program: { id: string; nama: string; sasaran_usrah: number } | null;
  jumlah_madu: number;
  usrah_pct: number | null;
  tamrin_pct: number | null;
  sekolah: {
    sekolah: string;
    madu: number;
    usrah_pct: number | null;
    tamrin_pct: number | null;
  }[];
  tamrin: {
    id: string;
    nama: string;
    tarikh: string;
    hadir: number;
    jumlah: number;
  }[];
  bulanan: { bulan: string; sesi: number; hadir: number; peluang: number }[];
};

export type PrestasiDetail = {
  mad_u: {
    id: string;
    nama: string;
    tingkatan: string;
    kelas: string | null;
    sekolah: string;
    group_name: string;
    is_active: boolean;
  };
  sasaran_usrah: number | null;
  usrah: { tarikh: string; topik: string | null; hadir: boolean }[];
  tamrin: { tarikh: string; nama: string; hadir: boolean }[];
} | null;

export async function fetchPrograms(): Promise<PerkaderanProgram[]> {
  const { data, error } = await supabase
    .from("perkaderan_program")
    .select("id, tahun, nama, sasaran_usrah, aktif")
    .order("tahun", { ascending: false });
  if (error) throw error;
  return (data as PerkaderanProgram[] | null) ?? [];
}

export async function saveProgram(input: {
  id?: string;
  tahun: number;
  nama: string;
  sasaran_usrah: number;
  aktif: boolean;
}): Promise<void> {
  const row = {
    tahun: input.tahun,
    nama: input.nama.trim(),
    sasaran_usrah: input.sasaran_usrah,
    aktif: input.aktif,
  };
  const { error } = input.id
    ? await supabase.from("perkaderan_program").update(row).eq("id", input.id)
    : await supabase.from("perkaderan_program").insert(row);
  if (error) throw error;
}

export async function fetchTamrin(
  programId: string,
): Promise<PerkaderanTamrin[]> {
  const { data, error } = await supabase
    .from("perkaderan_tamrin")
    .select("id, program_id, nama, tarikh, lokasi, jenis, tarikh_dianggar")
    .eq("program_id", programId)
    .order("tarikh", { ascending: true });
  if (error) throw error;
  return (data as PerkaderanTamrin[] | null) ?? [];
}

export async function saveTamrin(input: {
  id?: string;
  program_id: string;
  nama: string;
  tarikh: string;
  lokasi: string;
  jenis: string;
}): Promise<void> {
  const row = {
    program_id: input.program_id,
    nama: input.nama.trim(),
    tarikh: input.tarikh,
    lokasi: input.lokasi.trim() || null,
    jenis: input.jenis,
  };
  const { error } = input.id
    ? await supabase.from("perkaderan_tamrin").update(row).eq("id", input.id)
    : await supabase.from("perkaderan_tamrin").insert(row);
  if (error) throw error;
}

export async function deleteTamrin(id: string): Promise<void> {
  const { error } = await supabase
    .from("perkaderan_tamrin")
    .delete()
    .eq("id", id);
  if (error) throw error;
}

/** Bilangan hadir bagi setiap tamrin (kiraan sebenar, bukan bergantung pada had baris). */
export async function fetchTamrinHadirCounts(
  ids: string[],
): Promise<Record<string, number>> {
  const entries = await Promise.all(
    ids.map(async (id) => {
      const { count, error } = await supabase
        .from("perkaderan_tamrin_attendance")
        .select("tamrin_id", { count: "exact", head: true })
        .eq("tamrin_id", id);
      if (error) throw error;
      return [id, count ?? 0] as const;
    }),
  );
  return Object.fromEntries(entries);
}

export type TamrinInfo = {
  id: string;
  nama: string;
  jenis: string;
  tarikh: string;
  tahun: number | null;
};

export async function fetchTamrinInfo(id: string): Promise<TamrinInfo | null> {
  const { data, error } = await supabase
    .from("perkaderan_tamrin")
    .select("id, nama, jenis, tarikh, program:perkaderan_program(tahun)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as unknown as {
    id: string;
    nama: string;
    jenis: string;
    tarikh: string;
    program: { tahun: number } | { tahun: number }[] | null;
  };
  const program = Array.isArray(row.program) ? row.program[0] : row.program;
  return {
    id: row.id,
    nama: row.nama,
    jenis: row.jenis,
    tarikh: row.tarikh,
    tahun: program?.tahun ?? null,
  };
}

/** Cari mad'u aktif (semua kumpulan) ikut nama; sekurang-kurangnya 2 huruf. */
export async function cariMadUTamrin(
  tamrinId: string,
  q: string,
  limit = 30,
): Promise<TamrinCariRow[]> {
  const { data, error } = await supabase.rpc("perkaderan_tamrin_cari", {
    p_tamrin: tamrinId,
    p_q: q,
    p_limit: limit,
  });
  if (error) throw error;
  return (data as TamrinCariRow[] | null) ?? [];
}

/** Semua mad'u yang sudah direkod hadir (susunan nama). */
export async function fetchTamrinHadir(
  tamrinId: string,
): Promise<TamrinMadU[]> {
  const { data, error } = await supabase.rpc("perkaderan_tamrin_hadir", {
    p_tamrin: tamrinId,
  });
  if (error) throw error;
  return (data as TamrinMadU[] | null) ?? [];
}

/** Mad'u aktif yang BELUM direkod hadir bagi tamrin ini (skop: generasi bertag, atau program tamrin). */
export async function fetchTamrinTidakHadir(
  tamrinId: string,
): Promise<TamrinMadU[]> {
  const { data, error } = await supabase.rpc("perkaderan_tamrin_tidak_hadir", {
    p_tamrin: tamrinId,
  });
  if (error) throw error;
  return (data as TamrinMadU[] | null) ?? [];
}

/** Tanda / nyahtanda satu mad'u (disimpan terus). */
export async function tandaTamrin(
  tamrinId: string,
  madUId: string,
  hadir: boolean,
): Promise<void> {
  const { error } = await supabase.rpc("perkaderan_tamrin_tanda", {
    p_tamrin: tamrinId,
    p_mad_u: madUId,
    p_hadir: hadir,
  });
  if (error) throw error;
}

export async function fetchPrestasiRingkasan(
  programId: string | null,
): Promise<PrestasiRingkasan> {
  const { data, error } = await supabase.rpc("perkaderan_prestasi_ringkasan", {
    p_program: programId,
  });
  if (error) throw error;
  return data as PrestasiRingkasan;
}

export async function fetchPrestasiMadU(
  programId: string | null,
): Promise<PrestasiMadU[]> {
  const { data, error } = await supabase.rpc("perkaderan_prestasi_madu", {
    p_program: programId,
  });
  if (error) throw error;
  return (data as PrestasiMadU[] | null) ?? [];
}

export async function fetchPrestasiDetail(
  madUId: string,
): Promise<PrestasiDetail> {
  const { data, error } = await supabase.rpc("perkaderan_prestasi_detail", {
    p_mad_u: madUId,
  });
  if (error) throw error;
  return data as PrestasiDetail;
}

/** Peratus bulat, atau null bila tiada peluang (jumlah 0). */
export function pct(hadir: number, jumlah: number): number | null {
  return jumlah > 0 ? Math.round((100 * hadir) / jumlah) : null;
}

// ----- Ujian (migration 178) -----
export type PerkaderanUjian = {
  id: string;
  program_id: string;
  nama: string;
  tarikh: string;
  markah_penuh: number;
  markah_lulus: number;
};
export type UjianRosterRow = {
  mad_u_id: string;
  nama: string;
  tingkatan: string;
  sekolah: string;
  group_name: string;
  markah: number | null;
};
export type PrestasiUjian = {
  id: string;
  nama: string;
  tarikh: string;
  penuh: number;
  lulus: number;
  dinilai: number;
  bil_lulus: number;
  purata: number | null;
  aktif: number;
};
export type PrestasiUjianMadU = {
  nama: string;
  tarikh: string;
  penuh: number;
  lulus_markah: number;
  markah: number | null;
  lulus: boolean | null;
};

export async function fetchUjian(
  programId: string,
): Promise<PerkaderanUjian[]> {
  const { data, error } = await supabase
    .from("perkaderan_ujian")
    .select("id, program_id, nama, tarikh, markah_penuh, markah_lulus")
    .eq("program_id", programId)
    .order("tarikh", { ascending: true });
  if (error) throw error;
  return ((data as PerkaderanUjian[] | null) ?? []).map((u) => ({
    ...u,
    markah_penuh: Number(u.markah_penuh),
    markah_lulus: Number(u.markah_lulus),
  }));
}

export async function saveUjian(input: {
  id?: string;
  program_id: string;
  nama: string;
  tarikh: string;
  markah_penuh: number;
  markah_lulus: number;
}): Promise<void> {
  const row = {
    program_id: input.program_id,
    nama: input.nama.trim(),
    tarikh: input.tarikh,
    markah_penuh: input.markah_penuh,
    markah_lulus: input.markah_lulus,
  };
  const { error } = input.id
    ? await supabase.from("perkaderan_ujian").update(row).eq("id", input.id)
    : await supabase.from("perkaderan_ujian").insert(row);
  if (error) throw error;
}

export async function deleteUjian(id: string): Promise<void> {
  const { error } = await supabase
    .from("perkaderan_ujian")
    .delete()
    .eq("id", id);
  if (error) throw error;
}

export async function fetchUjianRoster(
  ujianId: string,
): Promise<UjianRosterRow[]> {
  const { data, error } = await supabase.rpc("perkaderan_ujian_roster", {
    p_ujian: ujianId,
  });
  if (error) throw error;
  return ((data as UjianRosterRow[] | null) ?? []).map((r) => ({
    ...r,
    markah: r.markah == null ? null : Number(r.markah),
  }));
}

export async function setUjianMarkah(
  ujianId: string,
  ids: string[],
  markah: (number | null)[],
): Promise<void> {
  const { error } = await supabase.rpc("perkaderan_ujian_set", {
    p_ujian: ujianId,
    p_ids: ids,
    p_markah: markah,
  });
  if (error) throw error;
}

export async function fetchPrestasiUjian(
  programId: string | null,
): Promise<PrestasiUjian[]> {
  const { data, error } = await supabase.rpc("perkaderan_prestasi_ujian", {
    p_program: programId,
  });
  if (error) throw error;
  return ((data as PrestasiUjian[] | null) ?? []).map((u) => ({
    ...u,
    penuh: Number(u.penuh),
    lulus: Number(u.lulus),
    purata: u.purata == null ? null : Number(u.purata),
  }));
}

export async function fetchPrestasiUjianMadU(
  madUId: string,
): Promise<PrestasiUjianMadU[]> {
  const { data, error } = await supabase.rpc("perkaderan_prestasi_ujian_madu", {
    p_mad_u: madUId,
  });
  if (error) throw error;
  return ((data as PrestasiUjianMadU[] | null) ?? []).map((u) => ({
    ...u,
    penuh: Number(u.penuh),
    lulus_markah: Number(u.lulus_markah),
    markah: u.markah == null ? null : Number(u.markah),
  }));
}

// ----- Silibus (migration 179) -----
/** `sekolah` null = senarai lalai (semua sekolah). Senarai khusus sekolah menggantikan lalai bagi (sekolah, tingkatan) itu. */
export type SilibusRow = {
  id: string;
  sekolah: string | null;
  tingkatan: string;
  urutan: number;
  tajuk: string;
};

export async function fetchSilibus(
  tingkatan?: string | null,
): Promise<SilibusRow[]> {
  let query = supabase
    .from("perkaderan_silibus")
    .select("id, sekolah, tingkatan, urutan, tajuk")
    .order("tingkatan")
    .order("urutan");
  if (tingkatan) query = query.eq("tingkatan", tingkatan);
  const { data, error } = await query;
  if (error) throw error;
  return (data as SilibusRow[] | null) ?? [];
}

/** Senarai tepat bagi satu skop (sekolah null = lalai) dan tingkatan — untuk skrin admin Silibus. */
export async function fetchSilibusScope(
  sekolah: string | null,
  tingkatan: string,
): Promise<SilibusRow[]> {
  let query = supabase
    .from("perkaderan_silibus")
    .select("id, sekolah, tingkatan, urutan, tajuk")
    .eq("tingkatan", tingkatan)
    .order("urutan");
  query = sekolah ? query.eq("sekolah", sekolah) : query.is("sekolah", null);
  const { data, error } = await query;
  if (error) throw error;
  return (data as SilibusRow[] | null) ?? [];
}

/** Senarai yang SEBENARNYA terpakai bagi satu kumpulan: khusus sekolah jika ada, jika tidak lalai (RPC `perkaderan_silibus_kumpulan`). */
export async function fetchSilibusKumpulan(
  sekolah: string,
  tingkatan: string,
): Promise<(SilibusRow & { khusus: boolean })[]> {
  const { data, error } = await supabase.rpc("perkaderan_silibus_kumpulan", {
    p_sekolah: sekolah,
    p_tingkatan: tingkatan,
  });
  if (error) throw error;
  type R = { id: string; urutan: number; tajuk: string; khusus: boolean };
  return ((data as R[] | null) ?? []).map((r) => ({
    id: r.id,
    sekolah: r.khusus ? sekolah : null,
    tingkatan,
    urutan: r.urutan,
    tajuk: r.tajuk,
    khusus: r.khusus,
  }));
}

/** Salin senarai lalai ke senarai khusus sekolah (titik mula untuk disunting). Pulangkan bilangan disalin. */
export async function salinSilibusLalai(
  sekolah: string,
  tingkatan: string,
): Promise<number> {
  const lalai = await fetchSilibusScope(null, tingkatan);
  if (lalai.length === 0) return 0;
  const { error } = await supabase
    .from("perkaderan_silibus")
    .insert(
      lalai.map((r) => ({
        sekolah,
        tingkatan,
        urutan: r.urutan,
        tajuk: r.tajuk,
      })),
    );
  if (error) throw error;
  return lalai.length;
}

export async function saveSilibus(input: {
  id?: string;
  sekolah?: string | null;
  tingkatan: string;
  urutan: number;
  tajuk: string;
}): Promise<void> {
  const row = {
    sekolah: input.sekolah ?? null,
    tingkatan: input.tingkatan,
    urutan: input.urutan,
    tajuk: input.tajuk.trim(),
  };
  const { error } = input.id
    ? await supabase.from("perkaderan_silibus").update(row).eq("id", input.id)
    : await supabase.from("perkaderan_silibus").insert(row);
  if (error) throw error;
}

export async function deleteSilibus(id: string): Promise<void> {
  const { error } = await supabase
    .from("perkaderan_silibus")
    .delete()
    .eq("id", id);
  if (error) throw error;
}

// ----- Analisa usrah (migration 180) -----
export type AnalisaKumpulan = {
  group_id: string;
  sekolah: string;
  group_name: string | null;
  tingkatan: string | null;
  no_kumpulan: number | null;
  naqib: string | null;
  naqib2: string | null;
  madu: number;
  sesi: number;
  sesi_bonding: number;
  unit_silibus: number;
  bulan_ada: number;
  bulan_sepatutnya: number;
  hadir: number;
  peluang: number;
  sesi_terakhir: string | null;
  bulan_tiada: string[];
};
export type AnalisaUsrah = {
  dari: string;
  hingga: string;
  kumpulan: AnalisaKumpulan[];
  bulanan: {
    bulan: string;
    kumpulan_ada: number;
    kumpulan_sepatutnya: number;
  }[];
};

/** `programId` memilih TAHUN program (julat tarikh = tahun itu, kumpulan program itu walau sudah diarkibkan); tanpanya = program semasa. */
export async function fetchAnalisaUsrah(
  dari: string | null,
  hingga: string | null,
  programId: string | null = null,
): Promise<AnalisaUsrah> {
  const { data, error } = await supabase.rpc("perkaderan_analisa_usrah", {
    p_dari: dari,
    p_hingga: hingga,
    p_program: programId,
  });
  if (error) throw error;
  return data as AnalisaUsrah;
}

// ----- Muat turun laporan analisa usrah (Excel) -----
export async function downloadAnalisaUsrah(
  data: AnalisaUsrah,
  mode: import("./file-delivery").DeliveryMode,
): Promise<{
  rows: number;
  fileName: string;
  result: import("./file-delivery").DeliveryResult;
}> {
  const XLSX = await import("xlsx");
  const { deliverWorkbook } = await import("./xlsx-download");
  const book = XLSX.utils.book_new();
  const ringkas = data.kumpulan.map((x) => ({
    Sekolah: x.sekolah,
    Tingkatan: x.tingkatan ?? "",
    Kumpulan: x.no_kumpulan ?? "",
    Naqib: [x.naqib, x.naqib2].filter(Boolean).join(" & "),
    "Bil. Mad'u": x.madu,
    "Bil. Sesi": x.sesi,
    "Sesi Bonding": x.sesi_bonding,
    "Fikrah Berbeza Diliputi": x.unit_silibus,
    "Bulan Ada Sesi": x.bulan_ada,
    "Bulan Sepatutnya": x.bulan_sepatutnya,
    "Liputan (%)": pct(x.bulan_ada, x.bulan_sepatutnya) ?? "",
    Hadir: x.hadir,
    "Peluang Hadir": x.peluang,
    "Kehadiran (%)": pct(x.hadir, x.peluang) ?? "",
    "Sesi Terakhir": x.sesi_terakhir ?? "",
    "Bulan Tiada Sesi": x.bulan_tiada.join(", "),
  }));
  // Bulan yang sedang berjalan (waktu Malaysia) tidak disertakan: hanya kumpulan yang sudah ada sesi dikira
  // "sepatutnya" pada bulan itu, jadi peratusnya mengelirukan (sama seperti graf dalam Statistik Perkaderan).
  const bulanSemasa = new Date(Date.now() + 8 * 3600 * 1000)
    .toISOString()
    .slice(0, 7);
  const bulanan = data.bulanan
    .filter((b) => b.bulan !== bulanSemasa)
    .map((b) => ({
      Bulan: b.bulan,
      "Kumpulan Ada Sesi": b.kumpulan_ada,
      "Kumpulan Sepatutnya": b.kumpulan_sepatutnya,
      "Liputan (%)": pct(b.kumpulan_ada, b.kumpulan_sepatutnya) ?? "",
    }));
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.json_to_sheet(ringkas),
    "Setiap Kumpulan",
  );
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.json_to_sheet(bulanan),
    "Mengikut Bulan",
  );
  const fileName =
    "analisa-usrah-" + data.dari + "-hingga-" + data.hingga + ".xlsx";
  const result = await deliverWorkbook(book, fileName, "Analisa Usrah", mode);
  return { rows: ringkas.length, fileName, result };
}

// ----- Ranking kelayakan Tamrin 3K (migration 188) -----
export type RankingRow = {
  mad_u_id: string;
  nama: string;
  sekolah: string;
  no_kumpulan: number | null;
  tingkatan: string;
  usrah_hadir: number;
  usrah_jumlah: number;
  taq: boolean;
  tampenor: boolean;
  qtc: boolean;
  mata: number;
};

export async function fetchRanking3K(
  tingkatan: string | null,
  programId: string | null = null,
): Promise<RankingRow[]> {
  const { data, error } = await supabase.rpc("perkaderan_ranking_3k", {
    p_tingkatan: tingkatan,
    p_program: programId,
  });
  if (error) throw error;
  return (data as RankingRow[] | null) ?? [];
}

export type RankingBaris = RankingRow & { rank: number };

/** Kedudukan dengan mata sama = kedudukan sama (1, 2, 2, 4). `rows` mesti sudah disusun mata tertinggi dahulu (RPC berbuat begitu). */
export function rankRows(rows: RankingRow[]): RankingBaris[] {
  let rank = 0;
  let prev: number | null = null;
  return rows.map((r, i) => {
    if (prev === null || r.mata !== prev) {
      rank = i + 1;
      prev = r.mata;
    }
    return { ...r, rank };
  });
}

/** Nama fail selamat: huruf kecil, tanpa aksara khas. */
function slugFail(teks: string): string {
  return teks
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Muat turun Excel senarai ranking yang sedang dipaparkan (tingkatan dipilih + tapisan sekolah/carian). */
export async function downloadRanking3K(
  rows: RankingBaris[],
  meta: { tahun: number | null; tingkatan: string; skop: string },
  mode: import("./file-delivery").DeliveryMode,
): Promise<{
  rows: number;
  fileName: string;
  result: import("./file-delivery").DeliveryResult;
}> {
  const XLSX = await import("xlsx");
  const { deliverWorkbook } = await import("./xlsx-download");
  const book = XLSX.utils.book_new();
  const data = rows.map((r) => ({
    Kedudukan: r.rank,
    Nama: r.nama,
    Sekolah: r.sekolah,
    Tingkatan: r.tingkatan,
    Kumpulan: r.no_kumpulan ?? "",
    "Usrah Dihadiri": r.usrah_hadir,
    "Jumlah Usrah": r.usrah_jumlah,
    TAQ: r.taq ? "Hadir" : "Tidak",
    Tampenor: r.tampenor ? "Hadir" : "Tidak",
    QTC: r.qtc ? "Hadir" : "Tidak",
    Mata: r.mata,
  }));
  const sheet = XLSX.utils.json_to_sheet(data);
  sheet["!cols"] = [
    { wch: 10 },
    { wch: 38 },
    { wch: 28 },
    { wch: 12 },
    { wch: 9 },
    { wch: 15 },
    { wch: 13 },
    { wch: 8 },
    { wch: 10 },
    { wch: 8 },
    { wch: 7 },
  ];
  XLSX.utils.book_append_sheet(
    book,
    sheet,
    ("Ranking " + meta.tingkatan).slice(0, 31),
  );
  const fileName =
    "ranking-tamrin-3k-" +
    [
      meta.tahun ? String(meta.tahun) : "",
      slugFail(meta.tingkatan),
      slugFail(meta.skop),
    ]
      .filter(Boolean)
      .join("-") +
    ".xlsx";
  const result = await deliverWorkbook(
    book,
    fileName,
    "Ranking Tamrin 3K",
    mode,
  );
  return { rows: data.length, fileName, result };
}

/** Nama sekolah dalam huruf besar penuh dari DB — dilembutkan untuk dibaca (SMKA kekal huruf besar). */
export function sekolahLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/\b([a-z])/g, (letter) => letter.toUpperCase())
    .replace(/\b(Smka|Smk|Sma|Tg)\b/g, (word) => word.toUpperCase());
}

/** Muat turun Excel senarai mad'u yang direkod hadir satu tamrin, dibezakan mengikut sekolah. */
export async function downloadTamrinHadir(
  list: TamrinMadU[],
  info: TamrinInfo | null,
  mode: import("./file-delivery").DeliveryMode,
): Promise<{
  rows: number;
  fileName: string;
  result: import("./file-delivery").DeliveryResult;
}> {
  const XLSX = await import("xlsx");
  const { deliverWorkbook } = await import("./xlsx-download");
  const book = XLSX.utils.book_new();
  const susun = [...list].sort(
    (a, b) =>
      a.sekolah.localeCompare(b.sekolah) ||
      (a.tingkatan ?? "").localeCompare(b.tingkatan ?? "") ||
      (a.no_kumpulan ?? 0) - (b.no_kumpulan ?? 0) ||
      a.nama.localeCompare(b.nama),
  );
  const senarai = susun.map((m, i) => ({
    Bil: i + 1,
    Nama: m.nama,
    Sekolah: m.sekolah,
    Tingkatan: m.tingkatan ?? "",
    Kumpulan: m.no_kumpulan ?? "",
  }));
  const sheet = XLSX.utils.json_to_sheet(senarai);
  sheet["!cols"] = [
    { wch: 6 },
    { wch: 38 },
    { wch: 28 },
    { wch: 12 },
    { wch: 9 },
  ];
  const bilSekolah = new Map<string, number>();
  for (const m of susun)
    bilSekolah.set(m.sekolah, (bilSekolah.get(m.sekolah) ?? 0) + 1);
  const ringkasan = [...bilSekolah.entries()].map(([sekolah, bil]) => ({
    Sekolah: sekolah,
    "Bilangan Hadir": bil,
  }));
  ringkasan.push({ Sekolah: "JUMLAH", "Bilangan Hadir": susun.length });
  const ringkasSheet = XLSX.utils.json_to_sheet(ringkasan);
  ringkasSheet["!cols"] = [{ wch: 30 }, { wch: 15 }];
  XLSX.utils.book_append_sheet(book, sheet, "Senarai Hadir");
  XLSX.utils.book_append_sheet(book, ringkasSheet, "Ikut Sekolah");
  const nama = info
    ? info.nama + (info.tahun ? " " + info.tahun : "")
    : "tamrin";
  const fileName = "kehadiran-" + slugFail(nama) + ".xlsx";
  const result = await deliverWorkbook(
    book,
    fileName,
    "Kehadiran " + nama,
    mode,
  );
  return { rows: senarai.length, fileName, result };
}
