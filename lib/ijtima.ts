import { bantuanError, newId } from "./bantuan";
import { fmtDate } from "./format-date";
import { readJpegBase64 } from "./image-upload";
import { edgeMessage } from "./members";
import { supabase } from "./supabase";

/**
 * Ijtima' Generasi (IG) — LAJNAH PEMBANGUNAN GENERASI (migration 208).
 *
 * Mana-mana ahli generasi menghantar laporan selepas setiap IG;
 * admin LPG melihat semua ("Rumusan IG"). Semua akses melalui RPC (table terkunci).
 * Gambar disimpan dalam Google Drive melalui Edge Function `upload-ijtima-photo`
 * / `delete-ijtima-photo`; paparan guna `getPhotoAccessToken` + `driveImageSource`
 * daripada `lib/event-photos.ts` (token Drive yang sama dengan Album).
 */

export type IjtimaContext = {
  generasi: string;
  peranan: "ahli" | "Super Admin";
  nama: string;
  bil_ahli_dicadang: number;
};

export type IjtimaReport = {
  id: string;
  generasi: string;
  nama_pelapor: string;
  bil_ahli: number;
  bil_hadir: number;
  lokasi: string;
  /** 'YYYY-MM-DD' */
  tarikh: string;
  /** 'YYYY-MM-DD' */
  tarikh_akhir: string;
  ringkasan: string;
  created_at: string;
  updated_at: string;
  jumlah_gambar: number;
  boleh_sunting: boolean;
};

export type IjtimaPhoto = {
  id: string;
  drive_file_id: string;
  created_at: string;
};

export type IjtimaMember = {
  member_id: string;
  nama: string;
  nombor_ahli: string | null;
};

/** Nama pelapor, generasi dan bilangan ahli ditetapkan pelayan; kehadiran = id ahli yang ditanda hadir. */
export type IjtimaInput = {
  id: string;
  generasi: string;
  lokasi: string;
  tarikh: string;
  tarikh_akhir: string;
  ringkasan: string;
  hadir: string[];
};

export const MAX_GAMBAR_IG = 30;
const MAX_WIDTH = 1600;
const QUALITY = 0.75;

export { newId };
export const ijtimaError = bantuanError;

export async function fetchIjtimaContext(): Promise<IjtimaContext[]> {
  const { data, error } = await supabase.rpc("ijtima_my_context");
  if (error) throw error;
  return (data ?? []) as IjtimaContext[];
}

export async function fetchIjtimaList(): Promise<IjtimaReport[]> {
  const { data, error } = await supabase.rpc("ijtima_list");
  if (error) throw error;
  return (data ?? []) as IjtimaReport[];
}

export async function fetchIjtimaPhotos(
  ijtimaId: string,
): Promise<IjtimaPhoto[]> {
  const { data, error } = await supabase.rpc("ijtima_photos", {
    p_ijtima: ijtimaId,
  });
  if (error) throw error;
  return (data ?? []) as IjtimaPhoto[];
}

export async function fetchIjtimaMembers(
  generasi: string,
): Promise<IjtimaMember[]> {
  const { data, error } = await supabase.rpc("ijtima_members", {
    p_generasi: generasi,
  });
  if (error) throw error;
  return (data ?? []) as IjtimaMember[];
}

export async function fetchIjtimaHadir(
  ijtimaId: string,
): Promise<IjtimaMember[]> {
  const { data, error } = await supabase.rpc("ijtima_hadir", {
    p_ijtima: ijtimaId,
  });
  if (error) throw error;
  return (data ?? []) as IjtimaMember[];
}

export async function saveIjtima(input: IjtimaInput): Promise<string> {
  const { data, error } = await supabase.rpc("ijtima_save", {
    p_id: input.id,
    p_generasi: input.generasi,
    p_lokasi: input.lokasi,
    p_tarikh: input.tarikh,
    p_tarikh_akhir: input.tarikh_akhir,
    p_ringkasan: input.ringkasan,
    p_hadir: input.hadir,
  });
  if (error) throw error;
  return data as string;
}

export async function uploadIjtimaPhoto(
  ijtimaId: string,
  uri: string,
): Promise<void> {
  const imageBase64 = await readJpegBase64(uri, MAX_WIDTH, QUALITY);
  const { data, error } = await supabase.functions.invoke(
    "upload-ijtima-photo",
    {
      body: { ijtima_id: ijtimaId, image_base64: imageBase64 },
    },
  );
  if (error)
    throw new Error(await edgeMessage(error, "Gagal memuat naik gambar."));
  if (data?.error) throw new Error(String(data.error));
}

export async function deleteIjtimaPhoto(photoId: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke(
    "delete-ijtima-photo",
    { body: { photo_id: photoId } },
  );
  if (error) throw new Error(await edgeMessage(error, "Gagal memadam gambar."));
  if (data?.error) throw new Error(String(data.error));
}

/** Peratus kehadiran (0-100, bulat); `null` jika bilangan ahli tidak sah. */
export function peratusHadir(
  report: Pick<IjtimaReport, "bil_ahli" | "bil_hadir">,
): number | null {
  if (!report.bil_ahli) return null;
  return Math.round((report.bil_hadir / report.bil_ahli) * 100);
}

/** 'dd-mm-yyyy' atau 'dd-mm-yyyy hingga dd-mm-yyyy' bila lebih sehari. */
export function tarikhIG(
  report: Pick<IjtimaReport, "tarikh" | "tarikh_akhir">,
): string {
  if (!report.tarikh_akhir || report.tarikh_akhir === report.tarikh)
    return fmtDate(report.tarikh);
  return fmtDate(report.tarikh) + " hingga " + fmtDate(report.tarikh_akhir);
}

const BULAN_MS = [
  "Januari",
  "Februari",
  "Mac",
  "April",
  "Mei",
  "Jun",
  "Julai",
  "Ogos",
  "September",
  "Oktober",
  "November",
  "Disember",
];

/** Tarikh ringkas bahasa Melayu: '14-15 November 2026', '30 Januari - 1 Februari 2026', '14 November 2026'. */
export function tarikhIGPenuh(
  report: Pick<IjtimaReport, "tarikh" | "tarikh_akhir">,
): string {
  const [y1 = 0, m1 = 1, d1 = 1] = report.tarikh.split("-").map(Number);
  const mula = d1 + " " + BULAN_MS[m1 - 1] + " " + y1;
  if (!report.tarikh_akhir || report.tarikh_akhir === report.tarikh)
    return mula;
  const [y2 = 0, m2 = 1, d2 = 1] = report.tarikh_akhir.split("-").map(Number);
  if (y1 === y2 && m1 === m2)
    return d1 + "-" + d2 + " " + BULAN_MS[m1 - 1] + " " + y1;
  if (y1 === y2)
    return (
      d1 +
      " " +
      BULAN_MS[m1 - 1] +
      " - " +
      d2 +
      " " +
      BULAN_MS[m2 - 1] +
      " " +
      y1
    );
  return mula + " - " + d2 + " " + BULAN_MS[m2 - 1] + " " + y2;
}

/** Tambah hari pada 'YYYY-MM-DD' (UTC, tiada isu zon waktu). */
export function tambahHari(tarikh: string, hari: number): string {
  const [y = 1970, m = 1, d = 1] = tarikh.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + hari));
  return (
    dt.getUTCFullYear() +
    "-" +
    String(dt.getUTCMonth() + 1).padStart(2, "0") +
    "-" +
    String(dt.getUTCDate()).padStart(2, "0")
  );
}

/** Label generasi dipaparkan: 'i28' -> 'I28'. */
export function labelGenerasi(kod: string): string {
  return kod.toUpperCase();
}
