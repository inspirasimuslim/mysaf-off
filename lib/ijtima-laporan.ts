import * as XLSX from 'xlsx';

import { UserError } from './errors';
import type { DeliveryMode, DeliveryResult } from './file-delivery';
import { fmtDate } from './format-date';
import { fetchIjtimaHadir, labelGenerasi, peratusHadir, tarikhIG, type IjtimaReport } from './ijtima';
import { appendExportSheet } from './member-export';
import type { ExportSheet } from './member-export-sheets';
import { deliverWorkbook } from './xlsx-download';

/**
 * Laporan penuh IG semua generasi (Excel): Ringkasan (satu baris setiap generasi), Senarai IG
 * (semua laporan, butiran penuh) dan Kehadiran (nama ahli yang hadir bagi setiap laporan).
 * Hanya admin LPG / Super Admin boleh memanggilnya (RPC memeriksa kebenaran).
 */

/** Laporan terkini setiap generasi (ikut tarikh mula). */
export function laporanTerkini(reports: IjtimaReport[]): Map<string, IjtimaReport> {
  const peta = new Map<string, IjtimaReport>();
  for (const r of reports) {
    const semasa = peta.get(r.generasi);
    if (!semasa || r.tarikh > semasa.tarikh) peta.set(r.generasi, r);
  }
  return peta;
}

/** Sesi IG dua tahun sekali: 2026/2027, 2028/2029 ... (bermula pada tahun genap). */
export type SesiIG = { mula: string; akhir: string; label: string };

export function sesiIG(hari: Date = new Date()): SesiIG {
  const tahun = hari.getFullYear();
  const mula = tahun - (tahun % 2);
  return { mula: mula + '-01-01', akhir: mula + 1 + '-12-31', label: mula + '/' + (mula + 1) };
}

/** Laporan yang tarikh mulanya jatuh dalam sesi. */
export function dalamSesi(reports: IjtimaReport[], sesi: SesiIG): IjtimaReport[] {
  return reports.filter((r) => r.tarikh >= sesi.mula && r.tarikh <= sesi.akhir);
}

export type LaporanIGResult = { rows: number; fileName: string; result: DeliveryResult };

export async function downloadLaporanIG(
  mode: DeliveryMode,
  generasi: string[],
  reports: IjtimaReport[],
): Promise<LaporanIGResult> {
  if (generasi.length === 0 && reports.length === 0) throw new UserError('Tiada data IG untuk dieksport.');

  // Senarai nama hadir setiap laporan, berkelompok supaya tidak membebankan pelayan.
  const hadirPeta = new Map<string, string[]>();
  for (let i = 0; i < reports.length; i += 6) {
    const kumpulan = reports.slice(i, i + 6);
    const hasil = await Promise.all(kumpulan.map((r) => fetchIjtimaHadir(r.id)));
    kumpulan.forEach((r, index) => hadirPeta.set(r.id, (hasil[index] ?? []).map((m) => m.nama)));
  }

  const sesi = sesiIG();
  const terkini = laporanTerkini(dalamSesi(reports, sesi));
  const semuaKod = [...new Set([...generasi, ...reports.map((r) => r.generasi)])].sort();

  const ringkasan: ExportSheet = {
    name: 'Ringkasan',
    header: ['Generasi', 'Sesi', 'Status', 'Bilangan IG', 'IG Terakhir', 'Lokasi', 'Hadir', 'Bilangan Ahli', 'Kehadiran %', 'Gambar'],
    rows: semuaKod.map((kod) => {
      const bilangan = dalamSesi(reports, sesi).filter((r) => r.generasi === kod).length;
      const r = terkini.get(kod);
      return {
        Generasi: labelGenerasi(kod),
        Sesi: sesi.label,
        Status: r ? 'Sudah melaksanakan' : 'Belum melaksanakan',
        'Bilangan IG': bilangan,
        'IG Terakhir': r ? tarikhIG(r) : '',
        Lokasi: r?.lokasi ?? '',
        Hadir: r?.bil_hadir ?? '',
        'Bilangan Ahli': r?.bil_ahli ?? '',
        'Kehadiran %': r ? (peratusHadir(r) ?? '') : '',
        Gambar: r?.jumlah_gambar ?? '',
      };
    }),
  };

  const urutan = [...reports].sort((a, b) => (a.generasi === b.generasi ? (a.tarikh < b.tarikh ? 1 : -1) : a.generasi < b.generasi ? -1 : 1));

  const senarai: ExportSheet = {
    name: 'Senarai IG',
    header: ['Generasi', 'Tarikh Mula', 'Tarikh Akhir', 'Lokasi', 'Hadir', 'Bilangan Ahli', 'Kehadiran %', 'Gambar', 'Pelapor', 'Dihantar', 'Ringkasan'],
    rows: urutan.map((r) => ({
      Generasi: labelGenerasi(r.generasi),
      'Tarikh Mula': fmtDate(r.tarikh),
      'Tarikh Akhir': fmtDate(r.tarikh_akhir),
      Lokasi: r.lokasi,
      Hadir: r.bil_hadir,
      'Bilangan Ahli': r.bil_ahli,
      'Kehadiran %': peratusHadir(r) ?? '',
      Gambar: r.jumlah_gambar,
      Pelapor: r.nama_pelapor,
      Dihantar: fmtDate(r.created_at),
      Ringkasan: r.ringkasan,
    })),
  };

  const kehadiran: ExportSheet = {
    name: 'Kehadiran',
    header: ['Generasi', 'Tarikh Mula', 'Bil.', 'Nama Ahli Hadir'],
    rows: urutan.flatMap((r) =>
      (hadirPeta.get(r.id) ?? []).map((nama, index) => ({
        Generasi: labelGenerasi(r.generasi),
        'Tarikh Mula': fmtDate(r.tarikh),
        'Bil.': index + 1,
        'Nama Ahli Hadir': nama,
      })),
    ),
  };

  const book = XLSX.utils.book_new();
  appendExportSheet(book, ringkasan);
  appendExportSheet(book, senarai);
  appendExportSheet(book, kehadiran);

  const t = new Date();
  const stamp = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  const fileName = 'laporan-ig-semua-generasi-' + stamp + '.xlsx';
  const result = await deliverWorkbook(book, fileName, 'Laporan IG', mode);
  return { rows: reports.length, fileName, result };
}
