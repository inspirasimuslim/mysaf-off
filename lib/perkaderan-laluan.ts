import { supabase } from './supabase';

/**
 * Laluan ke Tamrin 3K ikut GENERASI (migration 199).
 * Satu generasi (kohort) melalui TAQ -> Tampenor -> QTC -> (Kuiz 3K) -> Tamrin 3K merentas 2-3 tahun, jadi paksi laluan ialah
 * generasi, bukan tahun program. Semua RPC di sini dijawab hanya untuk admin Lajnah Perkaderan / Super Admin (42501 selainnya);
 * tulisan (simpan, jadual, gugur, pulih) memerlukan kebenaran sunting.
 */

export type LaluanJenis = 'taq' | 'tampenor' | 'qtc' | 'kuiz_3k' | 'tamrin_3k';
export type LaluanStatus = 'belum_dijadual' | 'akan_datang' | 'telah_berlangsung';

/** Susunan tahap pada laluan + teks paparan. */
export const LALUAN_TAHAP: { jenis: LaluanJenis; nama: string; penuh: string }[] = [
  { jenis: 'taq', nama: 'TAQ', penuh: 'Tamrin Asas Qiadi' },
  { jenis: 'tampenor', nama: 'Tampenor', penuh: 'Tamrin Pengurusan Organisasi' },
  { jenis: 'qtc', nama: 'QTC', penuh: 'Qiadi Training Course' },
  { jenis: 'kuiz_3k', nama: 'Kuiz 3K', penuh: 'Kuiz saringan sebelum Tamrin 3K' },
  { jenis: 'tamrin_3k', nama: 'Tamrin 3K', penuh: 'Saringan akhir untuk menjadi ahli' },
];

export type LaluanSenaraiRow = {
  generasi: string;
  aktif: boolean;
  tarikh_spm: string | null;
  tarikh_spm_dianggar: boolean;
  catatan: string | null;
  prasyarat: LaluanJenis[];
  madu: number;
  tingkatan_semasa: number;
};

export type LaluanTamrin = {
  id: string;
  nama: string;
  tarikh: string;
  tarikh_dianggar: boolean;
  lokasi: string | null;
  /** Generasi lain yang berkongsi tamrin ini (tamrin gabungan). */
  gabungan: string[];
  /** Bilangan hadir daripada generasi ini sahaja. */
  hadir: number;
  digugur: number;
};

export type LaluanTahap = {
  jenis: LaluanJenis;
  wajib: boolean;
  /** Mad'u generasi ini yang sudah menyelesaikan tahap (hadir tamrin jenis itu, mana-mana tahun). */
  selesai: number;
  jumlah: number;
  status: LaluanStatus;
  tamrin: LaluanTamrin[];
};

export type Laluan = {
  generasi: string;
  aktif: boolean;
  tarikh_spm: string | null;
  tarikh_spm_dianggar: boolean;
  catatan: string | null;
  prasyarat: LaluanJenis[];
  tingkatan_semasa: number;
  madu: number;
  layak: number;
  lulus_3k: number;
  sekolah: { sekolah: string; madu: number }[];
  tahap: LaluanTahap[];
  hari_ini: string;
};

export type LaluanHadirRow = {
  mad_u_id: string;
  nama: string;
  sekolah: string;
  tingkatan: string | null;
  no_kumpulan: number | null;
  hadir: boolean;
  tamrin_id: string | null;
  tamrin_nama: string | null;
  tamrin_tarikh: string | null;
  digugur: boolean;
  sebab: string | null;
  gugur_tamrin_id: string | null;
};

export type LaluanRankingRow = {
  mad_u_id: string;
  nama: string;
  sekolah: string;
  no_kumpulan: number | null;
  tingkatan: string | null;
  usrah_hadir: number;
  usrah_jumlah: number;
  taq: boolean;
  tampenor: boolean;
  qtc: boolean;
  kuiz_3k: boolean;
  tamrin_3k: boolean;
  mata: number;
  layak: boolean;
};

export async function fetchLaluanSenarai(): Promise<LaluanSenaraiRow[]> {
  const { data, error } = await supabase.rpc('perkaderan_laluan_senarai');
  if (error) throw error;
  return (data as LaluanSenaraiRow[] | null) ?? [];
}

export async function fetchLaluan(generasi: string): Promise<Laluan> {
  const { data, error } = await supabase.rpc('perkaderan_laluan', { p_generasi: generasi });
  if (error) throw error;
  return data as Laluan;
}

export async function fetchLaluanHadir(generasi: string, jenis: LaluanJenis): Promise<LaluanHadirRow[]> {
  const { data, error } = await supabase.rpc('perkaderan_laluan_hadir', { p_generasi: generasi, p_jenis: jenis });
  if (error) throw error;
  return (data as LaluanHadirRow[] | null) ?? [];
}

export async function fetchLaluanRanking(generasi: string): Promise<LaluanRankingRow[]> {
  const { data, error } = await supabase.rpc('perkaderan_laluan_ranking', { p_generasi: generasi });
  if (error) throw error;
  return (data as LaluanRankingRow[] | null) ?? [];
}

export async function simpanLaluan(input: {
  generasi: string;
  aktif: boolean;
  tarikh_spm: string | null;
  tarikh_spm_dianggar: boolean;
  catatan: string;
  prasyarat: LaluanJenis[];
}): Promise<void> {
  const { error } = await supabase.rpc('perkaderan_laluan_simpan', {
    p_generasi: input.generasi,
    p_aktif: input.aktif,
    p_tarikh_spm: input.tarikh_spm,
    p_spm_dianggar: input.tarikh_spm_dianggar,
    p_catatan: input.catatan,
    p_prasyarat: input.prasyarat,
  });
  if (error) throw error;
}

export async function jadualkanTamrinLaluan(input: {
  generasi: string;
  jenis: LaluanJenis;
  tarikh: string;
  lokasi: string;
  gabung: string[];
}): Promise<string> {
  const { data, error } = await supabase.rpc('perkaderan_laluan_jadual', {
    p_generasi: input.generasi,
    p_jenis: input.jenis,
    p_tarikh: input.tarikh,
    p_lokasi: input.lokasi,
    p_gabung: input.gabung,
  });
  if (error) throw error;
  return data as string;
}

export async function gugurkanHadir(tamrinId: string, madUId: string, sebab: string): Promise<void> {
  const { error } = await supabase.rpc('perkaderan_tamrin_gugur', { p_tamrin: tamrinId, p_mad_u: madUId, p_sebab: sebab });
  if (error) throw error;
}

export async function pulihkanHadir(tamrinId: string, madUId: string): Promise<void> {
  const { error } = await supabase.rpc('perkaderan_tamrin_pulih', { p_tamrin: tamrinId, p_mad_u: madUId });
  if (error) throw error;
}

/** "i28" -> 28; kod tidak sah -> NaN. */
export function generasiNo(kod: string): number {
  return Number.parseInt(kod.replace(/[^0-9]/g, ''), 10);
}

/** Kod generasi seterusnya selepas yang tertinggi dalam senarai ("i30" -> "i31"). */
export function generasiBerikutnya(senarai: { generasi: string }[]): string {
  const tertinggi = senarai.reduce((max, row) => Math.max(max, generasiNo(row.generasi) || 0), 27);
  return 'i' + String(tertinggi + 1).padStart(2, '0');
}

export function tahapNama(jenis: LaluanJenis): string {
  return LALUAN_TAHAP.find((t) => t.jenis === jenis)?.nama ?? jenis;
}

const BULAN = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'];

/** '2027-01-17' -> '17 Jan 2027'; kosong -> '-'. */
export function tarikhPendek(iso: string | null | undefined): string {
  if (!iso) return '-';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return '-';
  return String(d).padStart(2, '0') + '-' + String(m).padStart(2, '0') + '-' + y;
}

/** Hari dari `dari` hingga `hingga` (ISO tarikh); negatif bila sudah lepas. */
export function bezaHari(dari: string, hingga: string): number {
  const a = Date.parse(dari.slice(0, 10) + 'T00:00:00Z');
  const b = Date.parse(hingga.slice(0, 10) + 'T00:00:00Z');
  return Math.round((b - a) / 86400000);
}
