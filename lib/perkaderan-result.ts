import { supabase } from './supabase';
import { fmtDate } from './format-date';

/*
  Result Perkaderan — satu sumber kebenaran untuk skrin Result dan Excel Jawatankuasa Merit.

  Data mentah datang daripada RPC `perkaderan_result_data()` (migration 191/192): kiraan per mad'u, per kumpulan, senarai
  naqib/sesi/tamrin/ujian. Semua pengagregatan (sekolah x tingkatan, naqib, kedudukan, persentil, bendera) dibuat DI SINI
  daripada baris itu, supaya skrin dan Excel sentiasa menunjukkan angka yang sama.

  Prinsip: sistem hanya MEMANTAU dan menyediakan keputusan. Tiada lajur "layak/tidak layak" — kelayakan 3K diputuskan
  Jawatankuasa Merit. Kedudukan dan band ialah RUJUKAN untuk membantu analisis, bukan keputusan.
*/

// ============================== Jenis data mentah ==============================

export type ResultMadU = {
  mad_u_id: string;
  nama: string;
  kelas: string | null;
  tingkatan: string | null;
  sekolah: string;
  group_id: string;
  no_kumpulan: number | null;
  group_name: string;
  naqib_nama: string | null;
  ditambah: string;
  asas_hadir: number;
  asas_jumlah: number;
  baru_hadir: number;
  baru_jumlah: number;
  usrah_hadir: number;
  usrah_jumlah: number;
  usrah_ganti: number;
  tamrin_hadir: number;
  tamrin_jumlah: number;
  taq: boolean;
  tampenor: boolean;
  qtc: boolean;
  tamrin_dianggar: boolean;
  ujian_bil: number;
  ujian_pct: number | null;
};

export type ResultKumpulan = {
  group_id: string;
  sekolah: string;
  tingkatan: string | null;
  no_kumpulan: number | null;
  group_name: string;
  bermula: string;
  madu: number;
  sesi_import: number;
  sesi_asal: number;
  sesi_bonding: number;
  bulan_sepatutnya: number;
  bulan_ada: number;
  hadir_sesi: number;
  peluang_sesi: number;
  sesi_dinilai: number;
  fikrah_diliputi: number;
  fikrah_jumlah: number;
  /** Sesi Fikrah tanpa silibus dipilih dan tanpa kod Fikrah dalam topik: tidak boleh dikira dalam liputan Fikrah. */
  sesi_fikrah_tanpa_kod: number;
  sesi_terakhir: string | null;
  sesi_asal_tanpa_hadir: number;
  sesi_asal_tanpa_masa: number;
  lewat_rekod_purata: number | null;
};

export type ResultNaqib = {
  group_id: string;
  member_id: string;
  nama: string;
  generasi: string | null;
  peranan: 'Utama' | 'Kedua' | 'Tambahan';
  perlu_tukar_kata_laluan: boolean;
  disekat: boolean;
  sesi_direkod: number;
};

export type ResultSesi = {
  id: string;
  group_id: string;
  tarikh: string;
  jenis: 'fikrah' | 'bonding';
  topik: string | null;
  lokasi: string | null;
  masa_mula: string | null;
  masa_tamat: string | null;
  sumber: string | null;
  silibus: string | null;
  hadir_rekod: number | null;
  jumlah_rekod: number | null;
  hadir_baris: number;
  hadir: number | null;
  peluang: number | null;
  tetamu_berdaftar: number;
  tetamu_lain: number;
  pencatat: string | null;
  direkod_pada: string;
};

export type ResultTamrin = {
  id: string;
  nama: string;
  jenis: string;
  tingkatan: string | null;
  tarikh: string;
  tarikh_dianggar: boolean;
  hadir: number;
  layak: number;
};

export type ResultUjian = {
  id: string;
  nama: string;
  tarikh: string | null;
  penuh: number;
  lulus: number | null;
  dinilai: number;
  purata_pct: number | null;
};

export type PerkaderanResult = {
  meta: { program: { id: string; nama: string; data_import_hingga: string | null } | null; dijana: string; hari_ini: string };
  madu: ResultMadU[];
  kumpulan: ResultKumpulan[];
  naqib: ResultNaqib[];
  sesi: ResultSesi[];
  tamrin: ResultTamrin[];
  ujian: ResultUjian[];
};

export async function fetchPerkaderanResult(): Promise<PerkaderanResult> {
  const { data, error } = await supabase.rpc('perkaderan_result_data', { p_program: null });
  if (error) throw error;
  return data as PerkaderanResult;
}

// ============================== Alat analisis ==============================

/** Nisbah 0–1, atau null bila penyebut 0 (bukan 0% — "tiada data" berbeza daripada "tiada kehadiran"). */
export const ratio = (hadir: number, jumlah: number): number | null => (jumlah > 0 ? hadir / jumlah : null);

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] as number) : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

const mean = (values: number[]): number | null => (values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length);

/** Minimum sesi sebelum kedudukan/band dianggap bermakna; di bawahnya peratus terlalu goyah (1 sesi = 0% atau 100%). */
export const MIN_SESI_BERMAKNA = 4;

export const BAND_CEMERLANG = 0.85;
export const BAND_BAIK = 0.7;
export const BAND_SEDERHANA = 0.5;

export function band(p: number | null, jumlah: number): string {
  if (p === null) return 'Tiada data';
  if (jumlah < MIN_SESI_BERMAKNA) return 'Sampel kecil';
  if (p >= BAND_CEMERLANG) return 'Cemerlang (85% ke atas)';
  if (p >= BAND_BAIK) return 'Baik (70-84%)';
  if (p >= BAND_SEDERHANA) return 'Sederhana (50-69%)';
  return 'Perlu perhatian (bawah 50%)';
}

function dayDiff(later: string, earlier: string): number {
  return Math.round((Date.parse(later + 'T00:00:00Z') - Date.parse(earlier + 'T00:00:00Z')) / 86_400_000);
}

export function tingkatanPendek(t: string | null): string {
  return t ? t.replace('Tingkatan ', 'T') : '-';
}

const JENIS_TAMRIN: Record<string, string> = {
  taq: 'TAQ',
  tampenor: 'TAMPENOR',
  qtc: 'QTC',
  kuiz_3k: 'Kuiz 3K',
  tamrin_3k: 'Tamrin 3K',
  lain: 'Lain-lain',
};
export const jenisTamrinLabel = (j: string): string => JENIS_TAMRIN[j] ?? j;

// ============================== Hasil analisis ==============================

export type MadUAnalisa = ResultMadU & {
  usrah_nisbah: number | null;
  tamrin_nisbah: number | null;
  band: string;
  /** Kedudukan dalam tingkatan (semua sekolah), hanya bagi mad'u yang cukup sesi; kongsi nombor bila seri. */
  kedudukan: number | null;
  daripada: number;
  /** 0–100: peratus rakan sama tingkatan yang kehadirannya lebih rendah (+ separuh yang sama). */
  persentil: number | null;
  /** Bilangan usrah dihadiri + TAQ + TAMPENOR + QTC — sama formula dengan skrin Ranking Tamrin 3K. */
  mata: number;
  bendera: string[];
};

/** Naqib/naqibah dalam satu kumpulan: utama dahulu, kemudian kedua, kemudian tambahan. */
export type NaqibDalamKumpulan = {
  nama: string;
  generasi: string | null;
  peranan: 'Utama' | 'Kedua' | 'Tambahan';
  perlu_tukar_kata_laluan: boolean;
  disekat: boolean;
  sesi_direkod: number;
};

export type KumpulanAnalisa = ResultKumpulan & {
  /** Nama naqib/naqibah kumpulan ini (utama, kedua, tambahan). */
  naqib: string[];
  naqib_senarai: NaqibDalamKumpulan[];
  sesi_jumlah: number;
  liputan: number | null;
  kehadiran_laporan: number | null;
  fikrah_nisbah: number | null;
  /** Gabungan data mad'u: sum hadir / sum jumlah semua mad'u kumpulan. */
  kehadiran_madu: number | null;
  purata_madu: number | null;
  median_madu: number | null;
  terendah_madu: number | null;
  bawah_50: number;
  tanpa_data: number;
  /** Beza (mata peratus) kehadiran_madu kumpulan berbanding gabungan tingkatan yang sama. */
  beza_tingkatan: number | null;
  hari_sejak_sesi: number | null;
  tamrin_nisbah: number | null;
  bendera: string[];
};

/** Empat lajur naqib sehelai Kumpulan: nama + (generasi), kosong jika tiada; tambah "- belum tukar kata laluan" jika berkenaan. */
function naqibLajur(g: KumpulanAnalisa): (string | null)[] {
  const urut = [
    g.naqib_senarai.find((n) => n.peranan === 'Utama'),
    g.naqib_senarai.find((n) => n.peranan === 'Kedua'),
    ...g.naqib_senarai.filter((n) => n.peranan === 'Tambahan'),
  ];
  const lajur = urut.slice(0, 4).map((n) =>
    n ? n.nama + (n.generasi ? ' (' + n.generasi + ')' : '') + (n.perlu_tukar_kata_laluan ? ' - belum tukar kata laluan' : '') : null,
  );
  while (lajur.length < 4) lajur.push(null);
  return lajur;
}

function kumpLabel(g: { sekolah: string; tingkatan: string | null; no_kumpulan: number | null }): string {
  return g.sekolah + ' ' + tingkatanPendek(g.tingkatan) + ' K' + (g.no_kumpulan ?? '?');
}

const PERANAN_URUT: Record<string, number> = { Utama: 1, Kedua: 2, Tambahan: 3 };

export type NaqibAnalisa = {
  member_id: string;
  nama: string;
  generasi: string | null;
  kumpulan: string[];
  peranan: string[];
  madu: number;
  sesi: number;
  sesi_direkod: number;
  liputan: number | null;
  kehadiran_laporan: number | null;
  kehadiran_madu: number | null;
  perlu_tukar_kata_laluan: boolean;
  disekat: boolean;
  bendera: string[];
};

export type RingkasanSekolahTingkatan = {
  sekolah: string;
  tingkatan: string;
  kumpulan: number;
  madu: number;
  sesi: number;
  liputan: number | null;
  kehadiran_laporan: number | null;
  kehadiran_madu: number | null;
  median_madu: number | null;
  tamrin: number | null;
  bawah_50: number;
};

export type MasalahData = { kategori: string; bilangan: number; butiran: string };

export type ResultAnalisa = {
  hari_ini: string;
  madu: MadUAnalisa[];
  kumpulan: KumpulanAnalisa[];
  naqib: NaqibAnalisa[];
  ringkasan: RingkasanSekolahTingkatan[];
  keseluruhan: {
    kumpulan: number;
    madu: number;
    naqib: number;
    sesi: number;
    liputan: number | null;
    kehadiran_laporan: number | null;
    kehadiran_madu: number | null;
    median_madu: number | null;
    tamrin: number | null;
    bawah_50: number;
  };
  masalah: MasalahData[];
};

function sumBy<T>(rows: T[], f: (r: T) => number): number {
  return rows.reduce((a, r) => a + f(r), 0);
}

export function analisaResult(r: PerkaderanResult): ResultAnalisa {
  const today = r.meta.hari_ini;

  // ----- Mad'u -----
  const dasar = r.madu.map((m) => ({
    ...m,
    usrah_nisbah: ratio(m.usrah_hadir, m.usrah_jumlah),
    tamrin_nisbah: ratio(m.tamrin_hadir, m.tamrin_jumlah),
  }));

  // Kedudukan dalam tingkatan: hanya mad'u dengan cukup sesi; seri berkongsi nombor (kaedah "1224").
  const kedudukanMap = new Map<string, { kedudukan: number; daripada: number; persentil: number }>();
  const ikutTingkatan = new Map<string, typeof dasar>();
  for (const m of dasar) {
    if (m.usrah_nisbah === null || m.usrah_jumlah < MIN_SESI_BERMAKNA) continue;
    const k = m.tingkatan ?? '-';
    ikutTingkatan.set(k, [...(ikutTingkatan.get(k) ?? []), m]);
  }
  for (const list of ikutTingkatan.values()) {
    const nilai = list.map((m) => Math.round((m.usrah_nisbah as number) * 10_000));
    for (const m of list) {
      const v = Math.round((m.usrah_nisbah as number) * 10_000);
      const lebihTinggi = nilai.filter((x) => x > v).length;
      const lebihRendah = nilai.filter((x) => x < v).length;
      const sama = nilai.filter((x) => x === v).length;
      kedudukanMap.set(m.mad_u_id, {
        kedudukan: lebihTinggi + 1,
        daripada: list.length,
        persentil: Math.round(((lebihRendah + 0.5 * sama) / list.length) * 100),
      });
    }
  }

  const madu: MadUAnalisa[] = dasar.map((m) => {
    const rank = kedudukanMap.get(m.mad_u_id);
    const bendera: string[] = [];
    if (m.usrah_jumlah === 0) bendera.push('Tiada data usrah');
    else if (m.usrah_jumlah < MIN_SESI_BERMAKNA) bendera.push('Sampel kecil (kurang ' + MIN_SESI_BERMAKNA + ' sesi)');
    if (m.tamrin_dianggar) bendera.push('Tarikh tamrin belum ditetapkan');
    if (dayDiff(today, m.ditambah) < 60) bendera.push('Mad\'u baharu (kurang 60 hari)');
    if (m.usrah_ganti > 0) bendera.push('Pernah hadir sebagai tetamu kumpulan lain');
    return {
      ...m,
      band: band(m.usrah_nisbah, m.usrah_jumlah),
      kedudukan: rank?.kedudukan ?? null,
      daripada: rank?.daripada ?? 0,
      persentil: rank?.persentil ?? null,
      mata: m.usrah_hadir + Number(m.taq) + Number(m.tampenor) + Number(m.qtc),
      bendera,
    };
  });

  // ----- Kumpulan -----
  const maduIkutKumpulan = new Map<string, MadUAnalisa[]>();
  for (const m of madu) maduIkutKumpulan.set(m.group_id, [...(maduIkutKumpulan.get(m.group_id) ?? []), m]);

  const naqibIkutKumpulan = new Map<string, ResultNaqib[]>();
  for (const n of r.naqib) naqibIkutKumpulan.set(n.group_id, [...(naqibIkutKumpulan.get(n.group_id) ?? []), n]);

  const gabunganTingkatan = new Map<string, number | null>();
  for (const t of new Set(madu.map((m) => m.tingkatan ?? '-'))) {
    const rows = madu.filter((m) => (m.tingkatan ?? '-') === t);
    gabunganTingkatan.set(t, ratio(sumBy(rows, (x) => x.usrah_hadir), sumBy(rows, (x) => x.usrah_jumlah)));
  }

  const kumpulan: KumpulanAnalisa[] = r.kumpulan.map((g) => {
    const anggota = maduIkutKumpulan.get(g.group_id) ?? [];
    const berdata = anggota.filter((m) => m.usrah_nisbah !== null);
    const kehadiranMadu = ratio(sumBy(anggota, (x) => x.usrah_hadir), sumBy(anggota, (x) => x.usrah_jumlah));
    const tingkatanKey = g.tingkatan ?? '-';
    const asas = gabunganTingkatan.get(tingkatanKey) ?? null;
    const sesiJumlah = g.sesi_import + g.sesi_asal;
    const hari = g.sesi_terakhir ? dayDiff(today, g.sesi_terakhir) : null;
    const bendera: string[] = [];
    if (sesiJumlah === 0) bendera.push('Tiada sesi direkod');
    else if (hari !== null && hari > 45) bendera.push('Tiada sesi lebih 45 hari');
    const liputan = ratio(g.bulan_ada, g.bulan_sepatutnya);
    if (liputan !== null && liputan < 0.5) bendera.push('Liputan bulan bawah 50%');
    if (g.sesi_asal_tanpa_hadir > 0) bendera.push(g.sesi_asal_tanpa_hadir + ' sesi tanpa kehadiran ditanda');
    if (anggota.length === 0) bendera.push("Tiada mad'u aktif");
    const bawah50 = berdata.filter((m) => m.usrah_jumlah >= MIN_SESI_BERMAKNA && (m.usrah_nisbah as number) < BAND_SEDERHANA).length;
    const nisbahBerdata = berdata.map((m) => m.usrah_nisbah as number);
    const senaraiNaqib: NaqibDalamKumpulan[] = [...(naqibIkutKumpulan.get(g.group_id) ?? [])]
      .sort((a, b) => (PERANAN_URUT[a.peranan] ?? 9) - (PERANAN_URUT[b.peranan] ?? 9))
      .map((n) => ({
        nama: n.nama,
        generasi: n.generasi,
        peranan: n.peranan,
        perlu_tukar_kata_laluan: n.perlu_tukar_kata_laluan,
        disekat: n.disekat,
        sesi_direkod: n.sesi_direkod,
      }));
    return {
      ...g,
      naqib: senaraiNaqib.map((n) => n.nama),
      naqib_senarai: senaraiNaqib,
      sesi_jumlah: sesiJumlah,
      liputan,
      kehadiran_laporan: ratio(g.hadir_sesi, g.peluang_sesi),
      fikrah_nisbah: ratio(g.fikrah_diliputi, g.fikrah_jumlah),
      kehadiran_madu: kehadiranMadu,
      purata_madu: mean(nisbahBerdata),
      median_madu: median(nisbahBerdata),
      terendah_madu: nisbahBerdata.length ? Math.min(...nisbahBerdata) : null,
      bawah_50: bawah50,
      tanpa_data: anggota.length - berdata.length,
      beza_tingkatan: kehadiranMadu !== null && asas !== null ? (kehadiranMadu - asas) * 100 : null,
      hari_sejak_sesi: hari,
      tamrin_nisbah: ratio(sumBy(anggota, (x) => x.tamrin_hadir), sumBy(anggota, (x) => x.tamrin_jumlah)),
      bendera,
    };
  });

  // ----- Naqib -----
  const gMap = new Map(kumpulan.map((g) => [g.group_id, g]));
  const naqibKey = new Map<string, ResultNaqib[]>();
  for (const n of r.naqib) naqibKey.set(n.member_id, [...(naqibKey.get(n.member_id) ?? []), n]);
  const naqib: NaqibAnalisa[] = [...naqibKey.entries()]
    .map(([memberId, rows]) => {
      const kump = rows.map((x) => gMap.get(x.group_id)).filter((g): g is KumpulanAnalisa => Boolean(g));
      const anggota = kump.flatMap((g) => maduIkutKumpulan.get(g.group_id) ?? []);
      const first = rows[0] as ResultNaqib;
      const bendera: string[] = [];
      if (first.disekat) bendera.push('Akaun disekat');
      if (first.perlu_tukar_kata_laluan) bendera.push('Belum tukar kata laluan sementara: tidak boleh merekod sesi dalam aplikasi');
      if (kump.some((g) => g.sesi_jumlah === 0)) bendera.push('Ada kumpulan tanpa sesi');
      return {
        member_id: memberId,
        nama: first.nama,
        generasi: first.generasi,
        kumpulan: kump.map((g) => g.sekolah + ' ' + tingkatanPendek(g.tingkatan) + ' K' + (g.no_kumpulan ?? '?')),
        peranan: rows.map((x) => x.peranan),
        madu: sumBy(kump, (g) => g.madu),
        sesi: sumBy(kump, (g) => g.sesi_jumlah),
        sesi_direkod: sumBy(rows, (x) => x.sesi_direkod),
        liputan: ratio(sumBy(kump, (g) => g.bulan_ada), sumBy(kump, (g) => g.bulan_sepatutnya)),
        kehadiran_laporan: ratio(sumBy(kump, (g) => g.hadir_sesi), sumBy(kump, (g) => g.peluang_sesi)),
        kehadiran_madu: ratio(sumBy(anggota, (x) => x.usrah_hadir), sumBy(anggota, (x) => x.usrah_jumlah)),
        perlu_tukar_kata_laluan: first.perlu_tukar_kata_laluan,
        disekat: first.disekat,
        bendera,
      };
    })
    .sort((a, b) => a.nama.localeCompare(b.nama));

  // ----- Sekolah x tingkatan -----
  const kunci = [...new Set(kumpulan.map((g) => g.sekolah + '||' + (g.tingkatan ?? '-')))];
  const ringkasan: RingkasanSekolahTingkatan[] = kunci
    .map((k) => {
      const [sekolah, tingkatan] = k.split('||') as [string, string];
      const kg = kumpulan.filter((g) => g.sekolah === sekolah && (g.tingkatan ?? '-') === tingkatan);
      const mm = madu.filter((m) => m.sekolah === sekolah && (m.tingkatan ?? '-') === tingkatan);
      const berdata = mm.filter((m) => m.usrah_nisbah !== null).map((m) => m.usrah_nisbah as number);
      return {
        sekolah,
        tingkatan,
        kumpulan: kg.length,
        madu: mm.length,
        sesi: sumBy(kg, (g) => g.sesi_jumlah),
        liputan: ratio(sumBy(kg, (g) => g.bulan_ada), sumBy(kg, (g) => g.bulan_sepatutnya)),
        kehadiran_laporan: ratio(sumBy(kg, (g) => g.hadir_sesi), sumBy(kg, (g) => g.peluang_sesi)),
        kehadiran_madu: ratio(sumBy(mm, (x) => x.usrah_hadir), sumBy(mm, (x) => x.usrah_jumlah)),
        median_madu: median(berdata),
        tamrin: ratio(sumBy(mm, (x) => x.tamrin_hadir), sumBy(mm, (x) => x.tamrin_jumlah)),
        bawah_50: sumBy(kg, (g) => g.bawah_50),
      };
    })
    .sort((a, b) => {
      const rank = (s: string) => (s.includes('FALAHIAH') ? 0 : s.includes('NAIM') ? 1 : 2);
      return rank(a.sekolah) - rank(b.sekolah) || a.sekolah.localeCompare(b.sekolah) || a.tingkatan.localeCompare(b.tingkatan);
    });

  const semuaBerdata = madu.filter((m) => m.usrah_nisbah !== null).map((m) => m.usrah_nisbah as number);
  const keseluruhan = {
    kumpulan: kumpulan.length,
    madu: madu.length,
    naqib: naqib.length,
    sesi: sumBy(kumpulan, (g) => g.sesi_jumlah),
    liputan: ratio(sumBy(kumpulan, (g) => g.bulan_ada), sumBy(kumpulan, (g) => g.bulan_sepatutnya)),
    kehadiran_laporan: ratio(sumBy(kumpulan, (g) => g.hadir_sesi), sumBy(kumpulan, (g) => g.peluang_sesi)),
    kehadiran_madu: ratio(sumBy(madu, (x) => x.usrah_hadir), sumBy(madu, (x) => x.usrah_jumlah)),
    median_madu: median(semuaBerdata),
    tamrin: ratio(sumBy(madu, (x) => x.tamrin_hadir), sumBy(madu, (x) => x.tamrin_jumlah)),
    bawah_50: sumBy(kumpulan, (g) => g.bawah_50),
  };

  // ----- Kualiti data -----
  const masalah: MasalahData[] = [];
  const tanpaData = madu.filter((m) => m.usrah_jumlah === 0);
  if (tanpaData.length) {
    masalah.push({
      kategori: "Mad'u tanpa data usrah",
      bilangan: tanpaData.length,
      butiran: tanpaData.map((m) => m.nama + ' (' + m.sekolah + ' ' + tingkatanPendek(m.tingkatan) + ' K' + (m.no_kumpulan ?? '?') + ')').join('; '),
    });
  }
  const sesiTanpaData = r.sesi.filter((s) => s.hadir === null);
  if (sesiTanpaData.length) {
    masalah.push({
      kategori: 'Sesi tanpa data kehadiran',
      bilangan: sesiTanpaData.length,
      butiran: 'Sesi import yang hanya ada tarikh/topik (tiada bilangan hadir) atau sesi baharu tanpa kehadiran ditanda. Tidak dikira dalam peratus kehadiran kumpulan.',
    });
  }
  const anggar = r.tamrin.filter((t) => t.tarikh_dianggar);
  if (anggar.length) {
    masalah.push({
      kategori: 'Tamrin bertarikh sementara',
      bilangan: anggar.length,
      butiran: anggar.map((t) => t.nama).join('; ') + '. Tarikh sebenar belum ditetapkan di Program & Tamrin; semua mad\'u tingkatan berkaitan dikira sebagai sepatutnya hadir.',
    });
  }
  const tamrinKosong = r.tamrin.filter((t) => t.layak > 0 && t.hadir === 0);
  if (tamrinKosong.length) {
    masalah.push({
      kategori: 'Tamrin tanpa sebarang kehadiran direkod',
      bilangan: tamrinKosong.length,
      butiran: tamrinKosong.map((t) => t.nama).join('; ') + '. Semak sama ada kehadiran belum diisi atau tamrin belum berlangsung.',
    });
  }
  const tukarKata = naqib.filter((n) => n.perlu_tukar_kata_laluan);
  if (tukarKata.length) {
    const ikutKumpulan = kumpulan
      .map((g) => ({ g, nama: g.naqib_senarai.filter((n) => n.perlu_tukar_kata_laluan).map((n) => n.nama) }))
      .filter((x) => x.nama.length > 0)
      .map((x) => kumpLabel(x.g) + ': ' + x.nama.join(', '));
    masalah.push({
      kategori: 'Naqib belum tukar kata laluan sementara',
      bilangan: tukarKata.length,
      butiran: ikutKumpulan.join('; ') + '. Akaun begini tidak boleh merekod sesi dalam aplikasi sehingga kata laluan ditukar.',
    });
  }
  const tiadaSesi = kumpulan.filter((g) => g.sesi_jumlah === 0 || (g.hari_sejak_sesi !== null && g.hari_sejak_sesi > 45));
  if (tiadaSesi.length) {
    masalah.push({
      kategori: 'Kumpulan tanpa sesi lebih 45 hari',
      bilangan: tiadaSesi.length,
      butiran: tiadaSesi.map((g) => g.sekolah + ' ' + tingkatanPendek(g.tingkatan) + ' K' + (g.no_kumpulan ?? '?')).join('; '),
    });
  }
  const fikrahTanpaKod = sumBy(kumpulan, (g) => g.sesi_fikrah_tanpa_kod);
  if (fikrahTanpaKod > 0) {
    const jumlahFikrah = r.sesi.filter((x) => x.jenis === 'fikrah').length;
    masalah.push({
      kategori: 'Sesi Fikrah tanpa silibus dikenal pasti',
      bilangan: fikrahTanpaKod,
      butiran:
        fikrahTanpaKod + ' daripada ' + jumlahFikrah + ' sesi Fikrah hanya mempunyai tajuk bertulis (bukan kod seperti Fikrah 2, FF4, NF7) atau tiada topik. Sesi ini tidak dikira dalam liputan Fikrah, jadi liputan Fikrah kumpulan mungkin kelihatan lebih rendah daripada hakikat. Sesi baharu dalam aplikasi memilih silibus terus.',
    });
  }
  if (keseluruhan.kehadiran_laporan !== null && keseluruhan.kehadiran_madu !== null) {
    masalah.push({
      kategori: 'Dua sumber kehadiran usrah',
      bilangan: 2,
      butiran:
        'Kehadiran mengikut laporan sesi = ' + (keseluruhan.kehadiran_laporan * 100).toFixed(1) + '%; mengikut data mad\'u (grid kehadiran) = ' + (keseluruhan.kehadiran_madu * 100).toFixed(1) +
        '%. Dua data import berbeza (bilangan ringkas laporan Google Form berbanding grid nama); angkanya tidak semestinya sama. Guna data mad\'u untuk menilai individu, laporan sesi untuk menilai kumpulan/naqib.',
    });
  }

  return { hari_ini: today, madu, kumpulan, naqib, ringkasan, keseluruhan, masalah };
}

// ============================== Excel ==============================

type Sel = string | number | boolean | null | undefined;

const pctFmt = '0.0%';

function buatSheet(
  XLSX: typeof import('xlsx'),
  tajuk: string[],
  baris: Sel[][],
  opsyen: { lebar?: number[]; peratus?: number[]; perpuluhan?: number[]; autofilter?: boolean } = {},
) {
  const ws = XLSX.utils.aoa_to_sheet([tajuk, ...baris.map((b) => b.map((c) => (c === undefined ? null : c)))]);
  ws['!cols'] = tajuk.map((t, i) => ({ wch: opsyen.lebar?.[i] ?? Math.max(10, Math.min(40, t.length + 2)) }));
  const rows = baris.length;
  for (const col of opsyen.peratus ?? []) {
    for (let r = 1; r <= rows; r++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c: col })];
      if (cell && typeof cell.v === 'number') cell.z = pctFmt;
    }
  }
  for (const col of opsyen.perpuluhan ?? []) {
    for (let r = 1; r <= rows; r++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c: col })];
      if (cell && typeof cell.v === 'number') cell.z = '0.0';
    }
  }
  if (opsyen.autofilter !== false && rows > 0) {
    ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows, c: tajuk.length - 1 } }) };
  }
  return ws;
}

const ya = (b: boolean) => (b ? 'Ya' : 'Tidak');

export function binaNota(r: PerkaderanResult): string[][] {
  const garis = r.meta.program?.data_import_hingga ?? null;
  return [
    ['Takrif dan cara kira'],
    ['Sumber data', "Semua angka dikira terus daripada pangkalan data MySAFF pada masa fail dijana (" + r.meta.dijana + "). Tiada angka dianggar secara manual."],
    ['Garis import', garis ? "Rekod usrah hingga " + garis + " diimport daripada laporan Google Form dan grid kehadiran 2026. Sesi selepas tarikh itu direkod naqib dalam aplikasi." : 'Tiada garis import ditetapkan.'],
    ['Kehadiran usrah mad\'u', "Hadir / jumlah sesi usrah yang sepatutnya dihadiri. Jumlah = rekod import (asas) + sesi aplikasi selepas garis import, bermula dari tarikh mad'u ditambah ke kumpulan (atau sesi yang dihadirinya). Hadir tidak pernah melebihi jumlah. Mad'u tanpa sebarang data = 'Tiada data' (bukan 0%)."],
    ['Kehadiran usrah kumpulan (laporan sesi)', "Jumlah hadir / jumlah peluang hadir merentas semua sesi kumpulan yang ada data kehadiran (sesi import menggunakan bilangan ringkas laporan). Sesi tanpa data kehadiran tidak dikira."],
    ['Dua sumber kehadiran', "Kehadiran mad'u (grid nama) dan kehadiran kumpulan (laporan sesi) datang daripada dua data import berbeza, maka tidak semestinya sama. Rujuk lajur berlabel dengan jelas pada setiap helaian."],
    ['Liputan bulan', "Bilangan bulan kumpulan ada sekurang-kurangnya satu sesi / bilangan bulan sepatutnya (sasaran sekali sebulan, dikira dari bulan kumpulan dicipta). Bulan semasa tidak dikira 'sepatutnya' sehingga ia tamat, kecuali sudah ada sesi."],
    ['Liputan Fikrah', "Bilangan Fikrah BERBEZA yang dapat dikenal pasti / jumlah Fikrah dalam silibus sekolah dan tingkatan kumpulan itu. Dikenal pasti = silibus dipilih naqib dalam aplikasi, atau kod dalam topik sesi import (Fikrah 2, FF4, NF7, F5). Tajuk bertulis tanpa kod tidak ditekaan dan dilaporkan dalam lajur 'Sesi Fikrah tanpa silibus dikenal'; liputan Fikrah import mungkin lebih rendah daripada hakikat."],
    ['Kehadiran tamrin', "Hadir / jumlah tamrin yang sepatutnya (ikut tingkatan, selepas mad'u ditambah). Tamrin bertarikh sementara dikira untuk semua mad'u tingkatan berkaitan."],
    ['Mata penyertaan', 'Bilangan usrah dihadiri + 1 bagi setiap satu daripada TAQ, TAMPENOR dan QTC yang dihadiri. Ini formula yang sama dengan skrin Ranking Tamrin 3K. Ia bukan penentu kelayakan.'],
    ['Band kehadiran', 'Cemerlang 85% ke atas; Baik 70-84%; Sederhana 50-69%; Perlu perhatian bawah 50%. Ambang rujukan sahaja; Jawatankuasa Merit boleh menapis sendiri. Mad\'u dengan kurang ' + MIN_SESI_BERMAKNA + ' sesi ditanda Sampel kecil dan tidak diberi kedudukan, kerana 1 sesi sahaja menjadikan peratus 0% atau 100%.'],
    ['Kedudukan dan persentil', "Dalam tingkatan yang sama (merentas sekolah), mengikut peratus kehadiran usrah. Nilai seri berkongsi kedudukan. Persentil = peratus rakan sama tingkatan yang kehadirannya lebih rendah (separuh bagi yang sama)."],
    ['Beza vs tingkatan', 'Kehadiran gabungan mad\'u kumpulan tolak kehadiran gabungan semua mad\'u tingkatan yang sama, dalam mata peratus.'],
    ['Naqib/naqibah', "Naqib dipaparkan dalam kumpulan masing-masing (helaian Kumpulan: Naqib utama, kedua, tambahan 1 dan 2); tiada senarai naqib berasingan. Prestasi naqib ialah prestasi kumpulan yang diuruskannya: liputan bulan, kehadiran kumpulan dan kehadiran mad'u. Naqib yang menguruskan lebih satu kumpulan muncul dalam setiap kumpulannya. '- belum tukar kata laluan' bermakna akaun itu tidak boleh merekod sesi dalam aplikasi lagi."],
    ['Kelayakan 3K', 'Sistem tidak menentukan kelayakan. Keputusan diambil Jawatankuasa Merit; fail ini hanya menyediakan data dan analisis.'],
    ['Privasi', "Fail ini mengandungi nama pelajar di bawah umur 18. Kongsi hanya dengan Jawatankuasa Merit dan jangan muat naik ke tempat awam."],
  ];
}

export async function downloadPerkaderanResult(
  r: PerkaderanResult,
  mode: import('./file-delivery').DeliveryMode,
): Promise<{ rows: number; fileName: string; result: import('./file-delivery').DeliveryResult }> {
  const XLSX = await import('xlsx');
  const { deliverWorkbook } = await import('./xlsx-download');
  const a = analisaResult(r);
  const book = XLSX.utils.book_new();
  const k = a.keseluruhan;

  // ---- 1. Ringkasan ----
  const ringkasanRows: Sel[][] = [
    ['RESULT PERKADERAN USRAH SEKOLAH'],
    ['Program', r.meta.program?.nama ?? '-'],
    ['Dijana', r.meta.dijana],
    ['Rekod import hingga', r.meta.program?.data_import_hingga ?? '-'],
    [],
    ['Keseluruhan'],
    ['Kumpulan aktif', k.kumpulan],
    ["Mad'u aktif", k.madu],
    ['Naqib/naqibah', k.naqib],
    ['Sesi usrah direkod', k.sesi],
    ['Liputan bulan', k.liputan],
    ['Kehadiran kumpulan (laporan sesi)', k.kehadiran_laporan],
    ["Kehadiran mad'u (data nama)", k.kehadiran_madu],
    ["Median kehadiran mad'u", k.median_madu],
    ["Mad'u di bawah 50% (cukup sesi)", k.bawah_50],
    ['Kehadiran tamrin', k.tamrin],
    [],
    ['Mengikut sekolah dan tingkatan'],
    ['Sekolah', 'Tingkatan', 'Kumpulan', "Mad'u", 'Sesi', 'Liputan bulan', 'Kehadiran kumpulan (laporan sesi)', "Kehadiran mad'u (data nama)", "Median mad'u", 'Kehadiran tamrin', "Mad'u bawah 50%"],
    ...a.ringkasan.map((x): Sel[] => [x.sekolah, tingkatanPendek(x.tingkatan), x.kumpulan, x.madu, x.sesi, x.liputan, x.kehadiran_laporan, x.kehadiran_madu, x.median_madu, x.tamrin, x.bawah_50]),
  ];
  const wsRingkas = XLSX.utils.aoa_to_sheet(ringkasanRows);
  wsRingkas['!cols'] = [{ wch: 38 }, { wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 14 }, { wch: 22 }, { wch: 22 }, { wch: 14 }, { wch: 16 }, { wch: 14 }];
  for (const addr of Object.keys(wsRingkas)) {
    if (addr.startsWith('!')) continue;
    const cell = wsRingkas[addr];
    const { r: rr, c: cc } = XLSX.utils.decode_cell(addr);
    const kpi = rr >= 10 && rr <= 15 && cc === 1 && rr !== 14;
    const jadual = rr >= 19 && cc >= 5 && cc <= 9;
    if (cell && typeof cell.v === 'number' && (kpi || jadual)) cell.z = pctFmt;
  }
  XLSX.utils.book_append_sheet(book, wsRingkas, 'Ringkasan');

  // ---- 2. Kumpulan ----
  XLSX.utils.book_append_sheet(
    book,
    buatSheet(
      XLSX,
      [
        'Sekolah', 'Tingkatan', 'Kumpulan', 'Naqib utama', 'Naqib kedua', 'Naqib tambahan 1', 'Naqib tambahan 2', "Bil. mad'u", 'Sesi (jumlah)', 'Sesi import', 'Sesi aplikasi', 'Sesi bonding',
        'Bulan ada sesi', 'Bulan sepatutnya', 'Liputan bulan', 'Kehadiran kumpulan (laporan sesi)', "Kehadiran mad'u (data nama)", "Purata mad'u", "Median mad'u",
        "Mad'u terendah", "Mad'u bawah 50%", "Mad'u tanpa data", 'Beza vs tingkatan (mata %)', 'Fikrah berbeza diliputi', 'Fikrah dalam silibus', 'Liputan Fikrah', 'Sesi Fikrah tanpa silibus dikenal',
        'Kehadiran tamrin', 'Sesi terakhir', 'Hari sejak sesi', 'Purata lewat rekod (hari)', 'Bendera',
      ],
      a.kumpulan.map((g) => [
        g.sekolah, tingkatanPendek(g.tingkatan), g.no_kumpulan, ...naqibLajur(g), g.madu, g.sesi_jumlah, g.sesi_import, g.sesi_asal, g.sesi_bonding,
        g.bulan_ada, g.bulan_sepatutnya, g.liputan, g.kehadiran_laporan, g.kehadiran_madu, g.purata_madu, g.median_madu,
        g.terendah_madu, g.bawah_50, g.tanpa_data, g.beza_tingkatan === null ? null : Math.round(g.beza_tingkatan * 10) / 10, g.fikrah_diliputi, g.fikrah_jumlah, g.fikrah_nisbah, g.sesi_fikrah_tanpa_kod,
        g.tamrin_nisbah, g.sesi_terakhir, g.hari_sejak_sesi, g.lewat_rekod_purata, g.bendera.join('; '),
      ]),
      { lebar: [22, 10, 9, 36, 36, 36, 36, 10, 12, 11, 12, 11, 12, 14, 12, 18, 18, 12, 12, 12, 14, 14, 16, 14, 14, 12, 18, 14, 13, 12, 16, 44], peratus: [14, 15, 16, 17, 18, 19, 25, 27], perpuluhan: [22, 30] },
    ),
    'Kumpulan',
  );

  // ---- 3. Mad'u ----
  const naqibKumpulan = new Map(a.kumpulan.map((g) => [g.group_id, g.naqib.join(' & ')]));
  XLSX.utils.book_append_sheet(
    book,
    buatSheet(
      XLSX,
      [
        'Sekolah', 'Tingkatan', 'Kelas', 'Kumpulan', 'Naqib/naqibah', 'Nama', 'Ditambah', 'Usrah hadir', 'Usrah jumlah', 'Kehadiran usrah', 'Band',
        'Kedudukan dalam tingkatan', 'Daripada', 'Persentil', 'Usrah import hadir', 'Usrah import jumlah', 'Usrah aplikasi hadir', 'Usrah aplikasi jumlah',
        'Hadir sebagai tetamu', 'TAQ', 'TAMPENOR', 'QTC', 'Tamrin hadir', 'Tamrin sepatutnya', 'Kehadiran tamrin', 'Mata penyertaan',
        'Ujian dinilai', 'Purata ujian', 'Bendera',
      ],
      a.madu.map((m) => [
        m.sekolah, tingkatanPendek(m.tingkatan), m.kelas, m.no_kumpulan === null ? '-' : 'K' + m.no_kumpulan, naqibKumpulan.get(m.group_id) ?? m.naqib_nama, m.nama, m.ditambah, m.usrah_hadir, m.usrah_jumlah, m.usrah_nisbah, m.band,
        m.kedudukan, m.daripada || null, m.persentil, m.asas_hadir, m.asas_jumlah, m.baru_hadir, m.baru_jumlah,
        m.usrah_ganti, ya(m.taq), ya(m.tampenor), ya(m.qtc), m.tamrin_hadir, m.tamrin_jumlah, m.tamrin_nisbah, m.mata,
        m.ujian_bil, m.ujian_pct === null ? null : m.ujian_pct / 100, m.bendera.join('; '),
      ]),
      { lebar: [22, 10, 12, 10, 28, 38, 12, 11, 12, 14, 26, 14, 10, 10, 12, 13, 13, 14, 12, 8, 11, 8, 12, 14, 14, 12, 12, 12, 52], peratus: [9, 24, 27] },
    ),
    "Mad'u",
  );

  // ---- 4. Sesi ----
  const gLabel = new Map(r.kumpulan.map((g) => [g.group_id, kumpLabel(g)]));
  XLSX.utils.book_append_sheet(
    book,
    buatSheet(
      XLSX,
      ['Tarikh', 'Kumpulan', 'Jenis', 'Silibus', 'Topik', 'Lokasi', 'Masa mula', 'Masa tamat', 'Hadir', 'Peluang hadir', 'Kehadiran', 'Tetamu berdaftar', 'Tetamu lain', 'Direkod oleh', 'Direkod pada', 'Sumber'],
      r.sesi.map((s) => [
        fmtDate(s.tarikh), gLabel.get(s.group_id) ?? '', s.jenis === 'bonding' ? 'Bonding' : 'Fikrah', s.silibus, s.topik, s.lokasi, s.masa_mula?.slice(0, 5) ?? null, s.masa_tamat?.slice(0, 5) ?? null,
        s.hadir, s.peluang, s.hadir !== null && s.peluang ? s.hadir / s.peluang : null, s.tetamu_berdaftar, s.tetamu_lain, s.pencatat, s.direkod_pada, s.sumber ? 'Import' : 'Aplikasi',
      ]),
      { lebar: [12, 30, 10, 14, 36, 22, 10, 10, 8, 12, 11, 15, 11, 28, 13, 10], peratus: [10] },
    ),
    'Sesi',
  );

  // ---- 6. Tamrin ----
  XLSX.utils.book_append_sheet(
    book,
    buatSheet(
      XLSX,
      ['Tamrin', 'Jenis', 'Tingkatan', 'Tarikh', 'Tarikh sementara', 'Hadir', 'Sepatutnya hadir', 'Kehadiran'],
      r.tamrin.map((t) => [t.nama, jenisTamrinLabel(t.jenis), tingkatanPendek(t.tingkatan), fmtDate(t.tarikh), ya(t.tarikh_dianggar), t.hadir, t.layak, t.layak > 0 ? t.hadir / t.layak : null]),
      { lebar: [52, 12, 10, 12, 16, 8, 16, 11], peratus: [7] },
    ),
    'Tamrin',
  );

  // ---- 7. Ujian (jika ada) ----
  if (r.ujian.length > 0) {
    XLSX.utils.book_append_sheet(
      book,
      buatSheet(
        XLSX,
        ['Ujian', 'Tarikh', 'Markah penuh', 'Markah lulus', "Mad'u dinilai", 'Purata (%)'],
        r.ujian.map((u) => [u.nama, fmtDate(u.tarikh), u.penuh, u.lulus, u.dinilai, u.purata_pct === null ? null : u.purata_pct / 100]),
        { lebar: [40, 12, 14, 14, 14, 12], peratus: [5] },
      ),
      'Ujian',
    );
  }

  // ---- 8. Kualiti data ----
  XLSX.utils.book_append_sheet(
    book,
    buatSheet(XLSX, ['Perkara', 'Bilangan', 'Butiran'], a.masalah.map((m) => [m.kategori, m.bilangan, m.butiran]), { lebar: [42, 10, 120], autofilter: false }),
    'Kualiti Data',
  );

  // ---- 9. Nota ----
  const wsNota = XLSX.utils.aoa_to_sheet(binaNota(r));
  wsNota['!cols'] = [{ wch: 40 }, { wch: 140 }];
  XLSX.utils.book_append_sheet(book, wsNota, 'Nota & Takrif');

  const fileName = 'result-perkaderan-' + r.meta.hari_ini + '.xlsx';
  const result = await deliverWorkbook(book, fileName, 'Result Perkaderan', mode);
  return { rows: a.madu.length, fileName, result };
}
