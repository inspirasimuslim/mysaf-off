/**
 * Kesan kod sesi usrah (F1, F2, B3 ...) daripada teks `topik` laporan lama untuk PAPARAN jadual Pantauan sahaja.
 * TIDAK mengubah apa-apa dalam pangkalan data: RPC Analisa/Result (`perkaderan_fikrah_dikenal`) masih hanya mengira kod
 * yang ditulis sendiri oleh naqib (F1, FF2, NF3, "Fikrah 4").
 *
 * Penomboran Fikrah mengikut penggunaan sebenar di lapangan 2026, bukan senarai `perkaderan_silibus`:
 *  - Tingkatan 4: F1 Dakwah + Amar Ma'ruf (satu tajuk), F2 Kepimpinan, F3 Tuntutan Berorganisasi, F4 Amal Jama'ie, F5 Akhlak Qiadi/Jundi, F6 Tadhiyyah, F7 Jihad.
 *  - Tingkatan 5 dan 3: sama dengan senarai silibus dalam app.
 */

export type KodSesi = {
  kod: string;
  /** Nombor Fikrah / Bonding; `null` bagi 'TA', 'KZ', '?'. */
  no: number | null;
  jenis: 'fikrah' | 'bonding' | 'lain';
  /** `true` = kod dikesan daripada tajuk (bukan ditulis naqib). */
  dikesan: boolean;
};

type Peraturan = { no: number; re: RegExp };

const PERATURAN: Record<string, Peraturan[]> = {
  'Tingkatan 3': [
    { no: 1, re: /islam sebagai|ad ?din/ },
    { no: 2, re: /aqidah islamiy|akidah islamiy/ },
    { no: 3, re: /tauhid/ },
    { no: 4, re: /syahadatain/ },
    { no: 5, re: /ibadah/ },
    { no: 6, re: /akhlak islamiy/ },
    { no: 7, re: /jahiliy/ },
    { no: 8, re: /kufur/ },
  ],
  'Tingkatan 4': [
    { no: 1, re: /dakwah islamiy|amar ma/ },
    { no: 2, re: /kepimpinan|kepimipinan|kepemimpinan/ },
    { no: 3, re: /berorganisasi/ },
    { no: 4, re: /amal jama/ },
    { no: 5, re: /qiadi|jundi/ },
    { no: 6, re: /tadh?iy+ah|pengorbanan/ },
    { no: 7, re: /\bjihad\b/ },
  ],
  'Tingkatan 5': [
    { no: 1, re: /aqidah|akidah/ },
    { no: 2, re: /fiqh amal|amal jama/ },
    { no: 3, re: /awlawiy/ },
    { no: 4, re: /tarbiah islamiy|tarbiyah islamiy|syakhsiah/ },
    { no: 5, re: /\bjihad\b/ },
    { no: 6, re: /penerusan dakwah/ },
    { no: 7, re: /perjuangan islam/ },
    { no: 8, re: /faktor penentu|kemenangan/ },
  ],
};

const normal = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9&+,/ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** 'Fikrah 2', 'FF4', 'NF7', 'F5', juga "fikrah 1&2" dan "F1, 2". Awalan F/N = Falahiah/Naim. */
const KOD_FIKRAH = /\b(?:fikrah|ff|nf|f)\s*(\d{1,2})((?:\s*(?:&|,|\/|\+|dan)\s*\d{1,2}\b)*)/g;
/** 'NB3', 'FB3' — Bonding bernombor di dalam laporan sesi Fikrah. */
const KOD_BONDING = /\b(?:nb|fb)\s*(\d{1,2})\b/g;

function nombor(m: RegExpMatchArray): number[] {
  const out = [Number.parseInt(m[1]!, 10)];
  for (const x of (m[2] ?? '').matchAll(/\d{1,2}/g)) out.push(Number.parseInt(x[0], 10));
  return out;
}

/**
 * Kod bagi satu sesi yang TIADA `silibus_ids`.
 * Keutamaan: kod yang ditulis naqib -> tajuk silibus (ikut tingkatan) -> bonding bernombor -> Taaruf/Kuiz -> '?'.
 */
export function kesanKodSesi(topik: string | null, jenisSesi: 'fikrah' | 'bonding', tingkatan: string | null): KodSesi[] {
  const teks = normal(topik ?? '');
  const out: KodSesi[] = [];
  const ada = new Set<string>();
  const tambah = (k: KodSesi) => {
    if (!ada.has(k.kod)) {
      ada.add(k.kod);
      out.push(k);
    }
  };

  if (jenisSesi === 'fikrah') {
    for (const m of teks.matchAll(KOD_FIKRAH)) for (const n of nombor(m)) if (n >= 1 && n <= 15) tambah({ kod: 'F' + n, no: n, jenis: 'fikrah', dikesan: false });
    if (out.length === 0) {
      for (const p of PERATURAN[tingkatan ?? ''] ?? []) if (p.re.test(teks)) tambah({ kod: 'F' + p.no, no: p.no, jenis: 'fikrah', dikesan: true });
    }
    for (const m of teks.matchAll(KOD_BONDING)) {
      const n = Number.parseInt(m[1]!, 10);
      tambah({ kod: 'B' + n, no: n, jenis: 'bonding', dikesan: false });
    }
    if (out.length === 0) {
      if (/taaruf|pengenalan usrah/.test(teks)) tambah({ kod: 'TA', no: null, jenis: 'lain', dikesan: true });
      else if (/kuiz|quiz/.test(teks)) tambah({ kod: 'KZ', no: null, jenis: 'lain', dikesan: true });
      else tambah({ kod: '?', no: null, jenis: 'lain', dikesan: true });
    }
  }
  return out.sort((a, b) => a.kod.localeCompare(b.kod, undefined, { numeric: true }));
}

type BarisSilibus = { id: string; urutan: number; tajuk: string };

/**
 * Baris silibus (DB) yang diliputi oleh kod Fikrah no. `no` dalam laporan satu kumpulan.
 * Tingkatan 5 dan 3: nombor lapangan = `urutan` silibus. Tingkatan 4: nombor lapangan (7 tajuk) TIDAK sama dengan `urutan` silibus
 * (11 tajuk), jadi dipadankan melalui tajuk — F1 = Dakwah + Amar Ma'ruf (dua baris), F7 Jihad tiada baris.
 */
export function barisSilibusDaripadaKod(tingkatan: string | null, no: number, baris: BarisSilibus[]): BarisSilibus[] {
  if (tingkatan !== 'Tingkatan 4') return baris.filter((b) => b.urutan === no);
  const p = PERATURAN['Tingkatan 4']!.find((x) => x.no === no);
  return p ? baris.filter((b) => p.re.test(normal(b.tajuk))) : [];
}

/** Id baris silibus yang sudah dilaksanakan: `silibus_ids` yang dipilih naqib + kod (ditulis/dikesan) daripada topik sesi lama. */
export function silibusDilaksanakan(
  sesi: { topik: string | null; silibus_ids: string[] | null }[],
  tingkatan: string | null,
  baris: BarisSilibus[],
): Set<string> {
  const siap = new Set<string>();
  for (const s of sesi) {
    for (const id of s.silibus_ids ?? []) siap.add(id);
    if ((s.silibus_ids ?? []).length > 0) continue;
    for (const k of kesanKodSesi(s.topik, 'fikrah', tingkatan)) {
      if (k.jenis === 'fikrah' && k.no !== null) for (const b of barisSilibusDaripadaKod(tingkatan, k.no, baris)) siap.add(b.id);
    }
  }
  return siap;
}
