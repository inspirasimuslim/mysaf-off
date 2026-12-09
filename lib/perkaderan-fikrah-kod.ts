/**
 * Kesan kod sesi usrah (F1, F2, B3 ...) daripada teks `topik` laporan lama untuk PAPARAN jadual Pantauan dan penanda silibus.
 * TIDAK mengubah apa-apa dalam pangkalan data: RPC Analisa/Result (`perkaderan_fikrah_dikenal`) masih hanya mengira kod
 * yang ditulis sendiri oleh naqib (F1, FF2, NF3, "Fikrah 4").
 *
 * Rujukan penomboran = senarai silibus dalam app (`perkaderan_silibus`, `urutan`). Keputusan pemilik (2026-12-09):
 *  - KOD BIASA (F1, "Fikrah 2"): TAJUK MENANG. Jika kod tidak sepadan dengan tajuk, kod dianggap tersalah tulis dan diganti kod bagi tajuk itu.
 *  - KOD BERAWALAN SEKOLAH (FF1 = Falahiah Fikrah 1, NF1 = Naim Fikrah 1; FB1/NB1 = Bonding): KOD MENANG. Jika tajuk tiada atau
 *    tidak merangkumi kod itu, kod diambil dan tajuk dipadankan ikut silibus (dipaparkan di helaian sesi).
 *  - "Dakwah dan Amar Ma'ruf" dalam satu laporan = F1 + F2 (dua tajuk dalam satu sesi). "Dakwah Fardiyyah" ialah F6, bukan F1.
 *  - Laporan kod sahaja tanpa tajuk dibiarkan seperti ditulis (TIDAK ditukar ke penomboran lain). Ia kesilapan taip manual yang
 *    tidak akan berlaku lagi selepas laporan menggunakan dropdown silibus.
 *  - Jihad kekal dalam silibus Tingkatan 5 sahaja. Jika kumpulan Tingkatan 4 mengajarnya, itu pilihan naqib mengajar awal:
 *    dipapar "T5F5" dan TIDAK dikira sebagai Fikrah Tingkatan 4 yang dilaksanakan.
 */

export type KodSesi = {
  kod: string;
  /** Nombor Fikrah / Bonding; `null` bagi 'TA', 'KZ', 'T5F5', '?'. */
  no: number | null;
  jenis: 'fikrah' | 'bonding' | 'lain';
  /** `true` = kod dikesan daripada tajuk (bukan ditulis naqib). */
  dikesan: boolean;
  /** Kod yang naqib tulis jika berbeza daripada kod tajuk (cth "F2"); selainnya `null`. */
  ditulis: string | null;
  /** Penerangan untuk helaian sesi bila kod tidak sekadar dibaca terus (cth kod berawalan mengatasi tajuk, tajuk diajar awal). */
  catatan?: string | null;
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
    { no: 1, re: /dakwah islami|dakwah (?:&|dan) amar/ },
    { no: 2, re: /amar ma/ },
    { no: 3, re: /madrasah rasul/ },
    { no: 4, re: /kepimpinan|kepimipinan|kepemimpinan/ },
    { no: 5, re: /qiadi|jundi/ },
    { no: 6, re: /dakwah fardiyy/ },
    { no: 7, re: /berorganisasi/ },
    { no: 8, re: /wajib beramal|beramal untuk islam/ },
    { no: 9, re: /manhaj perjuangan/ },
    { no: 10, re: /amal jama/ },
    { no: 11, re: /tadh?iy+ah|pengorbanan/ },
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

/**
 * Tajuk yang bukan dalam silibus tingkatan itu tetapi diajar awal oleh naqib (tajuk tingkatan lebih tinggi).
 * Dipapar dengan kod tajuk asalnya (cth "T5F5") dan TIDAK dikira sebagai silibus tingkatan kumpulan.
 */
const DIAJAR_AWAL: Record<string, { re: RegExp; kod: string; catatan: string }[]> = {
  'Tingkatan 4': [
    {
      re: /\bjihad\b/,
      kod: 'T5F5',
      catatan: 'tajuk Jihad (Fikrah 5, Tingkatan 5) diajar awal oleh naqib; tiada dalam silibus Tingkatan 4',
    },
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

/**
 * 'Fikrah 2', 'F5' (kod biasa) dan 'FF4', 'NF7' (berawalan sekolah: Falahiah/Naim), juga "fikrah 1&2" dan "F1, 2".
 * Kumpulan 1 = awalan, 2 = nombor pertama, 3 = nombor tambahan.
 */
const KOD_FIKRAH = /\b(fikrah|ff|nf|f)\s*(\d{1,2})((?:\s*(?:&|,|\/|\+|dan)\s*\d{1,2}\b)*)/g;
/** 'NB3', 'FB3' — Bonding bernombor di dalam laporan sesi Fikrah. */
const KOD_BONDING = /\b(?:nb|fb)\s*(\d{1,2})\b/g;

function nombor(m: RegExpMatchArray): number[] {
  const out = [Number.parseInt(m[2]!, 10)];
  for (const x of (m[3] ?? '').matchAll(/\d{1,2}/g)) out.push(Number.parseInt(x[0], 10));
  return out;
}

const kodF = (nombors: number[]) => nombors.map((n) => 'F' + n).join(', ');

/**
 * Kod bagi satu sesi yang TIADA `silibus_ids`.
 * Keutamaan: kod berawalan FF/NF (jika tajuk tiada atau tidak merangkumi kod itu) -> tajuk silibus (ikut tingkatan; menang atas kod biasa)
 * -> tajuk diajar awal (cth Jihad pada T4) -> kod biasa tulisan naqib -> bonding bernombor -> Taaruf/Kuiz -> '?'.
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
    const awalan: number[] = [];
    const awalanTeks: string[] = [];
    const biasa: number[] = [];
    for (const m of teks.matchAll(KOD_FIKRAH)) {
      const berawalan = m[1] === 'ff' || m[1] === 'nf';
      for (const n of nombor(m)) {
        const senarai = berawalan ? awalan : biasa;
        if (n < 1 || n > 15 || senarai.includes(n)) continue;
        senarai.push(n);
        if (berawalan) awalanTeks.push(m[1]!.toUpperCase() + n);
      }
    }
    const tulis = [...new Set([...awalan, ...biasa])];
    const tajuk = (PERATURAN[tingkatan ?? ''] ?? []).filter((p) => p.re.test(teks)).map((p) => p.no);
    // Kod berawalan menang kecuali tajuk sudah merangkumi kod itu (cth NF1 + "Dakwah dan Amar Ma'ruf" = F1 + F2).
    const awalanMenang = awalan.length > 0 && !(tajuk.length > 0 && awalan.every((n) => tajuk.includes(n)));

    if (awalanMenang) {
      const catatan = tajuk.length > 0 ? 'kod yang naqib tulis (' + awalanTeks.join(', ') + ') diutamakan; tajuk yang ditulis sepadan ' + kodF(tajuk) : null;
      for (const n of awalan) tambah({ kod: 'F' + n, no: n, jenis: 'fikrah', dikesan: false, ditulis: null, catatan });
    } else if (tajuk.length > 0) {
      const sama = tajuk.length === tulis.length && tajuk.every((n) => tulis.includes(n));
      // Kod tulisan hanya dianggap bercanggah jika tajuk tidak merangkumi kod itu.
      const ditulis = tulis.length > 0 && !tulis.every((n) => tajuk.includes(n)) ? kodF(tulis) : null;
      for (const n of tajuk) tambah({ kod: 'F' + n, no: n, jenis: 'fikrah', dikesan: !sama, ditulis });
    } else {
      const awal = tingkatan ? DIAJAR_AWAL[tingkatan]?.find((d) => d.re.test(teks)) : undefined;
      if (awal) {
        tambah({ kod: awal.kod, no: null, jenis: 'lain', dikesan: true, ditulis: tulis.length > 0 ? kodF(tulis) : null, catatan: awal.catatan });
      } else {
        for (const n of tulis) tambah({ kod: 'F' + n, no: n, jenis: 'fikrah', dikesan: false, ditulis: null });
      }
    }
    for (const m of teks.matchAll(KOD_BONDING)) {
      const n = Number.parseInt(m[1]!, 10);
      tambah({ kod: 'B' + n, no: n, jenis: 'bonding', dikesan: false, ditulis: null });
    }
    if (out.length === 0) {
      if (/taaruf|pengenalan usrah/.test(teks)) tambah({ kod: 'TA', no: null, jenis: 'lain', dikesan: true, ditulis: null });
      else if (/kuiz|quiz/.test(teks)) tambah({ kod: 'KZ', no: null, jenis: 'lain', dikesan: true, ditulis: null });
      else tambah({ kod: '?', no: null, jenis: 'lain', dikesan: true, ditulis: null });
    }
  }
  return out.sort((a, b) => a.kod.localeCompare(b.kod, undefined, { numeric: true }));
}

type BarisSilibus = { id: string; urutan: number; tajuk: string };

/** Baris silibus yang diliputi oleh kod Fikrah no. `no`: nombor = `urutan` silibus untuk semua tingkatan. */
export function barisSilibusDaripadaKod(_tingkatan: string | null, no: number, baris: BarisSilibus[]): BarisSilibus[] {
  return baris.filter((b) => b.urutan === no);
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
