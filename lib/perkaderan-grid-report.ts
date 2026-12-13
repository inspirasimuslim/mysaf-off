import type { DeliveryMode, DeliveryResult } from './file-delivery';

/**
 * Laporan "Kehadiran Usrah" bentuk Google Sheet PIC (rujukan: KEHADIRAN USRAH (2026)).
 * Data: RPC `perkaderan_grid_export` (grid sejarah `sekolah_usrah_grid` + sesi yang direkod dalam app).
 * Guna `xlsx-js-style` (SheetJS tidak menyokong warna/fon). Pemformatan bersyarat Google Sheet digantikan warna tetap
 * (merah <=10%, kuning 30-35%, hijau >60% pada lajur %); formula (%, BIL, TOTAL) kekal hidup.
 */

export type GridNaqib = { nama: string; gen: string | null; jantina: string | null };
export type GridMadu = {
  nama: string;
  urutan: number;
  taq: boolean;
  tamp: boolean;
  qtc: boolean;
  bulan: Record<string, { ff: string | null; fb: number | null }>;
};
export type GridKumpulan = { sekolah: string; tingkatan: string; no: number; naqib: GridNaqib[]; madu: GridMadu[] };
export type GridData = { tahun: number; kumpulan: GridKumpulan[] };

export async function fetchGridData(tahun: number): Promise<GridData> {
  const { supabase } = await import('./supabase');
  const { data, error } = await supabase.rpc('perkaderan_grid_export', { p_tahun: tahun });
  if (error) throw new Error(error.message);
  return data as GridData;
}

const BULAN = ['JANUARI', 'FEBRUARI', 'MAC', 'APRIL', 'MEI', 'JUN', 'JULAI', 'OGOS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DISEMBER'];
const REHLAH = 'ULANGKAJI/\nREHLAH';
const TAJUK: Record<string, string[]> = {
  '5': [
    'F1\nAQIDAH DAN PERJUANGAN', "F2\nFIQH AMAL JAMA'IE", 'F3\nFIQH AL-AULAWIYYAT', 'F4\nTARBIAH ISLAMIYYAH', 'F5\nJIHAD',
    'F6\nPENERUSAN DAKWAH & JIHAD DALAM MASYARAKAT', 'F7\nPERJUANGAN ISLAM', 'F8\nFAKTOR PENENTU KEMENANGAN',
    REHLAH, REHLAH, REHLAH, REHLAH,
  ],
  '4': [
    'F1\nDAKWAH ISLAMIYYAH', 'F2\nAMAR MAKRUF &\nNAHI MUNGKAR', 'F3\nKEMBALI KEPADA\nMADRASAH\nRASULULLAH',
    'F4\nKONSEP\nKEPIMPINAN\nDALAM ISLAM', 'F5\nAKHLAK QIYADI\n& JUNDI', 'F6\nDAKWAH\nFARDIYYAH',
    'F7\nTUNTUTAN \nBERORGANISASI\nDALAM ISLAM', 'F8\nWAJIB BERAMAL\nUNTUK ISLAM', 'F9\nMANHAJ\nPERJUANGAN ISLAM',
    "F10\nKONSEP AMAL\nJAMA'IE", 'F11\nTADHIYYAH\n(PENGORBANAN)', REHLAH,
  ],
};
const JULAT_FIKRAH: Record<string, string> = { '5': 'F1 - F8', '4': 'F1 - F11', '3': 'F1 - F8' };

const C = {
  peach: 'FFFCE5CD', blue: 'FFCFE2F3', yellow: 'FFFFE599', cream: 'FFFFF2CC', cyan: 'FF00FFFF', green: 'FF00FF00',
  yel: 'FFFFFF00', pink: 'FFEAD1DC', red: 'FFFF0000', salmon: 'FFFDA1A1', white: 'FFFFFFFF',
};

type St = {
  fill?: string; bold?: boolean; sz?: number; font?: string; h?: 'center' | 'left'; v?: 'center' | 'top' | 'bottom';
  wrap?: boolean; border?: boolean;
};
const THIN = { style: 'thin', color: { rgb: 'FF000000' } };

export function shortSekolah(sekolah: string): string {
  const s = sekolah.toUpperCase();
  if (s.includes('FALAHIAH')) return 'FALAHIAH';
  if (s.includes('NAIM')) return 'NAIM';
  return s.replace(/^SMKA?\s+/, '').split(' ')[0] ?? s;
}
const split2 = (k: string): [string, string] => { const i = k.indexOf('|'); return [k.slice(0, i), k.slice(i + 1)]; };
const tingNo = (t: string): string => /(\d)/.exec(t)?.[1] ?? '';
const genCalon = (ting: string, tahun: number) => 28 + (5 - Number(tingNo(ting))) + (tahun - 2026);

function cap(w: string) {
  return w.length ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w;
}
/** "Nama pendek" = perkataan sebelum BIN/BINTI/BT, + generasi (cth "Muhammad Faiz I26"). */
export function namaPendek(n: GridNaqib): string {
  const w = n.nama.trim().split(/\s+/);
  const i = w.findIndex((x, k) => k > 0 && /^(bin|binti|bt|bte|bn|b\.?)$/i.test(x));
  const base = (i > 0 ? w.slice(0, i) : w.slice(0, 2)).map(cap).join(' ');
  const gen = n.gen ? ' ' + n.gen.trim().replace(/^i?/i, 'I') : '';
  return base + gen;
}
const jantinaNaqib = (j: string | null): 'L' | 'P' => (/^(muslimin|lelaki|male|l$)/i.test((j ?? '').trim()) ? 'L' : 'P');
function jantinaMadu(nama: string): 'L' | 'P' | '?' {
  if (/\b(binti|bt|bte|binte)\b/i.test(nama)) return 'P';
  if (/\b(bin|bn)\b/i.test(nama) || /\bb\.?\s/i.test(nama)) return 'L';
  return '?';
}

type XL = typeof import('xlsx-js-style');

export async function buildGridWorkbook(data: GridData): Promise<import('xlsx-js-style').WorkBook> {
  const mod = (await import('xlsx-js-style')) as unknown as { default?: XL } & XL;
  const XLSX: XL = (mod.default ?? mod) as XL;
  const tahun = data.tahun;
  const col = (n: number) => XLSX.utils.encode_col(n - 1);
  const addr = (r: number, c: number) => col(c) + r;

  const sty = (s: St) => ({
    font: { name: s.font ?? 'Arial', sz: s.sz ?? 10, bold: !!s.bold },
    fill: s.fill ? { patternType: 'solid', fgColor: { rgb: s.fill } } : undefined,
    alignment: { horizontal: s.h, vertical: s.v ?? 'center', wrapText: !!s.wrap },
    border: s.border ? { top: THIN, bottom: THIN, left: THIN, right: THIN } : undefined,
  });

  type Val = string | number | boolean | null | { f: string; pct?: boolean };
  function put(ws: import('xlsx-js-style').WorkSheet, r: number, c: number, v: Val, s: St = {}) {
    const cell: Record<string, unknown> = { s: sty(s) };
    if (v === null || v === '') cell.t = 'z';
    else if (typeof v === 'string') { cell.t = 's'; cell.v = v; }
    else if (typeof v === 'number') { cell.t = 'n'; cell.v = v; }
    else if (typeof v === 'boolean') { cell.t = 'b'; cell.v = v; }
    else { cell.t = 'n'; cell.f = v.f; if (v.pct) cell.z = '0.00%'; }
    ws[addr(r, c)] = cell;
  }
  function box(ws: import('xlsx-js-style').WorkSheet, r1: number, c1: number, r2: number, c2: number, v: Val, s: St = {}) {
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) put(ws, r, c, r === r1 && c === c1 ? v : null, s);
    if (r1 !== r2 || c1 !== c2) {
      const m = (ws['!merges'] ??= []);
      m.push({ s: { r: r1 - 1, c: c1 - 1 }, e: { r: r2 - 1, c: c2 - 1 } });
    }
  }
  const finish = (ws: import('xlsx-js-style').WorkSheet, maxR: number, maxC: number) => {
    ws['!ref'] = `A1:${addr(maxR, maxC)}`;
  };

  const wb = XLSX.utils.book_new();

  // Kumpulan ikut sekolah + tingkatan (hanya yang ada mad'u dalam jadual kehadiran)
  const urutSek = (s: string) => (shortSekolah(s) === 'FALAHIAH' ? 0 : 1);
  const kumpulan = data.kumpulan.filter((g) => g.madu.length > 0);
  const keys = Array.from(new Set(kumpulan.map((g) => `${g.tingkatan}|${g.sekolah}`)));
  keys.sort((a, b) => {
    const [ta, sa] = split2(a);
    const [tb, sb] = split2(b);
    return Number(tingNo(tb)) - Number(tingNo(ta)) || urutSek(sa) - urutSek(sb) || sa.localeCompare(sb);
  });

  // ---------- DATA KUMPULAN ----------
  {
    const ws: import('xlsx-js-style').WorkSheet = {};
    const lists: { nama: string; gen: string; calon: string; naim: boolean }[] = [];
    const cohorts = ['5', '4'];
    const cols: { t: string; sek: string; j: 'L' | 'P' }[] = [];
    for (const t of cohorts) for (const [sek, j] of [['FALAHIAH', 'L'], ['FALAHIAH', 'P'], ['NAIM', 'P']] as const) cols.push({ t, sek, j });
    const nNaq = cols.map(() => new Set<string>());
    const nKump = cols.map(() => 0);
    const nMadu = cols.map(() => 0);
    const seen = new Set<string>();
    for (const k of keys) {
      const [ting, sekolah] = split2(k);
      const t = tingNo(ting);
      for (const g of kumpulan.filter((x) => x.tingkatan === ting && x.sekolah === sekolah).sort((a, b) => a.no - b.no)) {
        g.naqib.forEach((n, idx) => {
          const dk = `${n.nama}|${t}|${shortSekolah(sekolah)}`;
          if (!seen.has(dk)) {
            seen.add(dk);
            lists.push({ nama: n.nama.trim().toUpperCase(), gen: (n.gen ?? '').toLowerCase(), calon: 'i' + genCalon(ting, tahun), naim: shortSekolah(sekolah) === 'NAIM' });
          }
          const ci = cols.findIndex((c) => c.t === t && c.sek === shortSekolah(sekolah) && c.j === jantinaNaqib(n.jantina));
          if (ci >= 0) nNaq[ci]!.add(n.nama);
          if (idx === 0 && ci >= 0) { nKump[ci]! += 1; nMadu[ci]! += g.madu.length; }
        });
      }
    }
    const H = { bold: true, fill: C.blue, h: 'center' as const, wrap: true, border: true };
    box(ws, 2, 2, 4, 2, 'BIL', H); box(ws, 2, 3, 4, 3, 'NAMA', H); box(ws, 2, 4, 4, 4, 'GENERASI', H); box(ws, 2, 5, 4, 5, "MAD'U\nCALON", H);
    lists.forEach((l, i) => {
      const r = 5 + i;
      const fl = l.naim ? C.peach : C.white;
      put(ws, r, 2, i + 1, { fill: C.blue, h: 'center', border: true });
      put(ws, r, 3, l.nama, { fill: fl, border: true });
      put(ws, r, 4, l.gen, { fill: fl, h: 'center', border: true });
      put(ws, r, 5, l.calon, { fill: fl, h: 'center', border: true });
    });
    // ringkasan
    put(ws, 2, 7, 'GEN.', H); put(ws, 3, 7, 'SEKOLAH', H); put(ws, 4, 7, 'JANTINA', H);
    box(ws, 2, 8, 2, 10, `I${genCalon('Tingkatan 5', tahun)} (FORM 5)`, { ...H, fill: C.pink });
    box(ws, 2, 11, 2, 13, `I${genCalon('Tingkatan 4', tahun)} (FORM 4)`, { ...H, fill: C.pink });
    const S3 = { bold: true, fill: C.cream, h: 'center' as const, border: true };
    box(ws, 3, 8, 3, 9, 'FALAHIAH', S3); put(ws, 3, 10, 'NAIM', S3);
    box(ws, 3, 11, 3, 12, 'FALAHIAH', S3); put(ws, 3, 13, 'NAIM', S3);
    cols.forEach((c, i) => put(ws, 4, 8 + i, c.j, { fill: C.salmon, h: 'center', border: true }));
    const baris = (r: number, label: string, vals: number[]) => {
      put(ws, r, 7, label, H);
      vals.forEach((v, i) => put(ws, r, 8 + i, v, { h: 'center', border: true }));
    };
    baris(5, "BIL. NUQABA'", nNaq.map((s) => s.size));
    box(ws, 6, 7, 7, 7, "JUMLAH\nNUQABA'", { ...H, fill: C.green });
    box(ws, 6, 8, 6, 10, { f: 'SUM(H5:J5)' }, { bold: true, fill: C.cyan, h: 'center', border: true });
    box(ws, 6, 11, 6, 13, { f: 'SUM(K5:M5)' }, { bold: true, fill: C.cyan, h: 'center', border: true });
    box(ws, 7, 8, 7, 13, { f: 'SUM(H6:M6)' }, { bold: true, fill: C.green, h: 'center', border: true });
    baris(8, 'BIL. KUMP.', nKump);
    baris(9, "BIL. MAD'U", nMadu);
    box(ws, 10, 7, 11, 7, "JUMLAH\nMAD'U", { ...H, fill: C.green });
    box(ws, 10, 8, 10, 10, { f: 'SUM(H9:J9)' }, { bold: true, fill: C.cyan, h: 'center', border: true });
    box(ws, 10, 11, 10, 13, { f: 'SUM(K9:M9)' }, { bold: true, fill: C.cyan, h: 'center', border: true });
    box(ws, 11, 8, 11, 13, { f: 'SUM(H10:M10)' }, { bold: true, fill: C.green, h: 'center', border: true });
    ws['!cols'] = [{ wch: 2 }, { wch: 7.75 }, { wch: 58.75 }, { wch: 10 }, { wch: 10 }, { wch: 2 }, { wch: 14 }, ...Array(6).fill({ wch: 10 })];
    finish(ws, Math.max(11, 4 + lists.length), 13);
    XLSX.utils.book_append_sheet(wb, ws, 'DATA KUMPULAN');
  }

  // ---------- Satu helaian setiap sekolah + tingkatan ----------
  for (const k of keys) {
    const [ting, sekolah] = split2(k);
    const t = tingNo(ting);
    const sek = shortSekolah(sekolah);
    const pre = sek[0]; // F / N
    const gen = genCalon(ting, tahun);
    const ws: import('xlsx-js-style').WorkSheet = {};
    const grups = kumpulan.filter((g) => g.tingkatan === ting && g.sekolah === sekolah).sort((a, b) => a.no - b.no);
    const FT = 45; // AS
    const mc = (m: number) => 9 + 3 * m; // lajur FF bulan m (0..11)

    // legenda
    put(ws, 2, 3, JULAT_FIKRAH[t] ?? 'F1 - F8', { fill: C.cream, h: 'center', border: true });
    put(ws, 2, 4, 'FIKRAH 1 - FIKRAH 11', { border: true });
    put(ws, 3, 3, pre + 'F', { fill: C.cyan, h: 'center', border: true }); put(ws, 3, 4, sek + ' FIKRAH', { border: true });
    put(ws, 4, 3, pre + 'B', { fill: C.yel, h: 'center', border: true }); put(ws, 4, 4, sek + ' BONDING', { border: true });

    // kepala
    box(ws, 6, 2, 7, 4, `TINGKATAN ${t} CALON I${gen} (${sek}) - ${tahun}`, { fill: C.peach, bold: true, sz: 12, h: 'center', border: true });
    box(ws, 6, 5, 7, 8, 'KEHADIRAN TAMRIN', { fill: C.peach, bold: true, h: 'center', border: true });
    box(ws, 6, 9, 6, 44, null, { fill: C.peach, bold: true, h: 'center', border: true });
    box(ws, 6, FT, 10, FT, 'TOTAL\nFIKRAH', { fill: C.cyan, bold: true, h: 'center', wrap: true, border: true });
    box(ws, 6, FT + 1, 10, FT + 1, 'TOTAL\n(FF + FB)', { fill: C.green, bold: true, h: 'center', wrap: true, border: true });
    const HK = { fill: C.yellow, bold: true, h: 'center' as const, wrap: true, border: true };
    box(ws, 8, 2, 10, 2, 'KUMP.', HK); box(ws, 8, 3, 10, 3, "NUQABA'", HK); box(ws, 8, 4, 10, 4, "MAD'U", HK);
    const HT = { fill: C.cream, bold: true, h: 'center' as const, wrap: true, border: true };
    box(ws, 8, 5, 10, 5, 'TAQ', HT); box(ws, 8, 6, 10, 6, 'TAMPENOR', HT); box(ws, 8, 7, 10, 7, 'QTC', HT); box(ws, 8, 8, 10, 8, '%', HT);
    const tajuk = TAJUK[t] ?? Array(12).fill('');
    for (let m = 0; m < 12; m++) {
      const c = mc(m);
      box(ws, 7, c, 7, c + 2, BULAN[m] ?? '', { fill: C.blue, bold: true, h: 'center', border: true });
      box(ws, 8, c, 8, c + 2, tajuk[m] ?? '', { fill: C.cream, bold: true, h: 'center', wrap: true, border: true });
      box(ws, 9, c, 9, c + 1, pre + 'F', { fill: C.cyan, bold: true, h: 'center', border: true });
      box(ws, 9, c + 2, 10, c + 2, pre + 'B', { fill: C.yel, bold: true, h: 'center', border: true });
      put(ws, 10, c, 'FIKRAH', { fill: C.cyan, bold: true, h: 'center', border: true });
      put(ws, 10, c + 1, 'BIL', { fill: C.cyan, bold: true, h: 'center', border: true });
    }

    // data
    const aktif = Array.from({ length: 12 }, (_, b) =>
      grups.some((g) => g.madu.some((m) => { const x = m.bulan[String(b + 1)]; return !!x && (!!x.ff || x.fb !== null); })),
    );
    let r = 11;
    const naqSet = new Set<string>();
    let jL = 0, jP = 0, jX = 0, firstData = r, lastData = r;
    grups.forEach((g, gi) => {
      const r0 = r;
      g.naqib.forEach((n) => naqSet.add(n.nama));
      g.madu.forEach((m, mi) => {
        const rr = r + mi;
        const jm = jantinaMadu(m.nama);
        if (jm === 'L') jL++; else if (jm === 'P') jP++; else jX++;
        put(ws, rr, 4, `${mi + 1}. ${m.nama.trim()}`, { font: 'Comic Sans MS', border: true, v: 'bottom' });
        put(ws, rr, 5, m.taq, { fill: C.white, border: true });
        put(ws, rr, 6, m.tamp, { fill: C.white, border: true });
        put(ws, rr, 7, m.qtc, { fill: C.white, border: true });
        put(ws, rr, 8, { f: `COUNTIF(E${rr}:G${rr},TRUE)/COUNTA(E${rr}:G${rr})`, pct: true }, { fill: C.blue, h: 'center', border: true });
        const fbCols: string[] = [];
        const bilCols: string[] = [];
        for (let b = 0; b < 12; b++) {
          const c = mc(b);
          const cell = m.bulan[String(b + 1)];
          put(ws, rr, c, cell?.ff ?? null, { fill: C.white, bold: true, h: 'center', border: true });
          // Warna skala 0 (merah) -> 1 (hijau) seperti sheet PIC; hanya untuk bulan yang ada data dalam helaian ini.
          const bil = cell?.ff ? cell.ff.split(',').filter((x) => x.trim()).length : 0;
          put(ws, rr, c + 1, { f: `IF(ISBLANK(${addr(rr, c)}), 0, LEN(TRIM(${addr(rr, c)}))-LEN(SUBSTITUTE(TRIM(${addr(rr, c)}),",",""))+1)` }, { fill: aktif[b] ? (bil >= 1 ? C.green : C.red) : undefined, h: 'center', border: true });
          const fbv = cell?.fb ?? null;
          put(ws, rr, c + 2, fbv, { fill: fbv === null ? undefined : fbv >= 1 ? C.green : C.red, h: 'center', border: true });
          bilCols.push(addr(rr, c + 1));
          fbCols.push(`${addr(rr, c + 1)}:${addr(rr, c + 2)}`);
        }
        put(ws, rr, FT, { f: `SUM(${bilCols.join(',')})` }, { fill: C.cyan, bold: true, h: 'center', border: true });
        put(ws, rr, FT + 1, { f: `SUM(${fbCols.join(',')})` }, { fill: C.green, bold: true, h: 'center', border: true });
      });
      const r1 = r + g.madu.length - 1;
      box(ws, r0, 2, r1, 2, g.no, { h: 'center', border: true });
      box(ws, r0, 3, r1, 3, g.naqib.map(namaPendek).join('\n'), { font: 'Comic Sans MS', h: 'center', wrap: true, border: true });
      lastData = r1;
      r = r1 + 1;
      if (gi < grups.length - 1) {
        box(ws, r, 2, r, 8, null, { fill: C.peach });
        box(ws, r, 9, r, 46, null, { fill: C.peach });
        r++;
      }
    });

    // jumlah + peratusan
    const jt = jL + jP + jX;
    const bahagian: string[] = [];
    if (jL) bahagian.push(`${jL} L`);
    if (jP) bahagian.push(`${jP} P`);
    if (jX) bahagian.push(`${jX} ?`);
    const teksMadu = jL && jP ? `${bahagian.join(' & ')} = ${jt} ORANG` : bahagian.length === 1 && !jX ? (bahagian[0] ?? '') : `${jt} ORANG`;
    const F = { fill: C.yellow, bold: true, h: 'center' as const, border: true };
    put(ws, r, 2, 'JUMLAH', F); put(ws, r, 3, `${naqSet.size} NUQABA`, F); put(ws, r, 4, teksMadu, F);
    put(ws, r, 5, null, F); put(ws, r, 6, null, F); put(ws, r, 7, null, F);
    const rp = r + 1;
    box(ws, rp, 2, rp, 4, 'PERATUSAN (%)', F);
    for (const c of [5, 6, 7]) {
      const L = col(c);
      put(ws, rp, c, { f: `COUNTIF(${L}${firstData}:${L}${lastData},TRUE)/COUNTA(${L}${firstData}:${L}${lastData})`, pct: true }, F);
    }

    ws['!cols'] = [
      { wch: 7 }, { wch: 8 }, { wch: 20 }, { wch: 44 },
      { wch: 10.13 }, { wch: 10.13 }, { wch: 10.13 }, { wch: 10.13 },
      ...Array(36).fill({ wch: 15 }), { wch: 12 }, { wch: 12 },
    ];
    finish(ws, rp, FT + 1);
    XLSX.utils.book_append_sheet(wb, ws, `${sek} I${gen} (F${t} ${tahun})`);
  }
  return wb;
}


const PANE_XML =
  '<sheetViews><sheetView workbookViewId="0"><pane xSplit="8" ySplit="10" topLeftCell="I11" activePane="bottomRight" state="frozen"/>' +
  '<selection pane="topRight"/><selection pane="bottomLeft"/><selection pane="bottomRight" activeCell="I11" sqref="I11"/></sheetView></sheetViews>';

/** Tulis buku kerja ke bait .xlsx dan bekukan panel (baris 1-10, lajur A-H) pada setiap helaian kehadiran. */
export async function writeGridWorkbook(wb: import('xlsx-js-style').WorkBook): Promise<Uint8Array> {
  const mod = (await import('xlsx-js-style')) as unknown as { default?: XL } & XL;
  const XLSX: XL = (mod.default ?? mod) as XL;
  const raw = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
  const { unzipSync, zipSync, strFromU8, strToU8 } = await import('fflate');
  const files = unzipSync(raw);
  for (const name of Object.keys(files)) {
    const m = /^xl\/worksheets\/sheet(\d+)\.xml$/.exec(name);
    if (!m || m[1] === '1') continue; // sheet1 = DATA KUMPULAN
    const xml = strFromU8(files[name]!);
    const baru = xml.replace(/<sheetViews>.*?<\/sheetViews>/s, PANE_XML);
    if (baru !== xml) files[name] = strToU8(baru);
  }
  return zipSync(files);
}

export async function downloadGridReport(
  tahun: number,
  mode: DeliveryMode,
): Promise<{ rows: number; fileName: string; result: DeliveryResult }> {
  const data = await fetchGridData(tahun);
  const bytes = await writeGridWorkbook(await buildGridWorkbook(data));
  const { deliverFile } = await import('./file-delivery');
  const fileName = `Kehadiran-Usrah-${tahun}.xlsx`;
  const result = await deliverFile(
    bytes,
    fileName,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Kehadiran Usrah ' + tahun,
    mode,
  );
  return { rows: data.kumpulan.reduce((n, g) => n + g.madu.length, 0), fileName, result };
}
