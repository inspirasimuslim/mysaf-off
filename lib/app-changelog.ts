import Constants from 'expo-constants';

import { getItem, setItem } from '@/lib/secure-storage';

/**
 * Senarai ciri MySAFF (Bahasa Malaysia) dan catatan "Apa yang baharu" bagi setiap versi.
 *
 * AMALAN: setiap kali versi app dinaikkan (app.json), tambah entri BAHARU di HUJUNG
 * `CHANGELOG` (versi sama persis dengan `version` dalam app.json) dan, jika ada ciri
 * baharu, tambah ke `FEATURE_GROUPS`. Notifikasi di Utama hanya muncul bila entri
 * untuk versi terpasang wujud dan ahli belum menutupnya.
 */

export type FeatureGroup = {
  title: string;
  icon: string;
  items: string[];
};

export const FEATURE_GROUPS: FeatureGroup[] = [
  {
    title: 'Utama',
    icon: 'home-outline',
    items: [
      'Ringkasan yuran dan PIPIS dalam satu paparan.',
      'Pengumuman dan acara terkini persatuan.',
      'Notifikasi dalam app dan push ke telefon untuk program baharu, peringatan program, pengumuman, balasan, permohonan dan perkara yang perlu tindakan (loceng di atas skrin).',
      'Hari jadi ahli pada bulan semasa.',
    ],
  },
  {
    title: 'Profil & Maklumat Ahli',
    icon: 'person-outline',
    items: [
      'Kemas kini maklumat peribadi, pendidikan, pekerjaan, perniagaan, keluarga, komitmen dan kesihatan.',
      'Maklumat kesihatan hanya boleh dilihat oleh anda dan pihak yang diberi kebenaran.',
      'Status kelengkapan data dan tarikh kemas kini terakhir.',
    ],
  },
  {
    title: 'Ahli & Organisasi',
    icon: 'people-outline',
    items: [
      'Direktori ahli dengan carian dan jawatan dalam carta organisasi.',
      'Carta organisasi persatuan.',
      'Senarai pasangan ahli MBM dan rumusan statistik ahli.',
    ],
  },
  {
    title: 'Pembayaran',
    icon: 'card-outline',
    items: [
      'Bayar yuran dan sumbangan PIPIS secara dalam talian melalui ToyyibPay.',
      'Infaq Tabung Zakat tanpa sasaran, lengkap dengan sejarah pembayaran anda.',
      'Bayaran khas (ad-hoc) mengikut keperluan persatuan.',
      'Rekod yuran dan sumbangan sendiri boleh disemak pada bila-bila masa.',
    ],
  },
  {
    title: 'Direktori',
    icon: 'grid-outline',
    items: [
      'Permohonan Bantuan Zakat (belajar / bekerja / berkahwin) dengan jejak status permohonan.',
      'Bantuan Kaunseling: hubungi kaunselor melalui WhatsApp, telefon atau mesej dalam app. Pihak Lajnah Kebajikan hanya tahu bilangan, bukan identiti anda.',
      'Album gambar acara.',
      'Koleksi Dokumen persatuan.',
      'Bisnes Ahli: promosi dan carian perniagaan ahli.',
      'Majlis Baitul Muslim.',
      'NGO Rasmi: perihal, tahun penubuhan dan jawatankuasa terkini NGO persatuan.',
      'Pencapaian Akademik: dinding kehormatan ahli pemegang PhD dan Sarjana.',
      'Header skrin Utama bertema mengikut perayaan dan hari jadi anda.',
      'Maklum Balas: berbual terus dengan department yang anda pilih.',
      "Ijtima' Generasi: mana-mana ahli generasi boleh menghantar laporan IG dengan senarai hadir dan gambar.",
      'Ciri-ciri MySAFF: senarai ciri dan catatan versi ini.',
    ],
  },
  {
    title: 'Pentadbir (Admin Hub)',
    icon: 'shield-checkmark-outline',
    items: [
      'Hub setiap department dengan butang Maklum Balas dan notifikasi sendiri.',
      'Pengurusan ahli, yuran, PIPIS, acara, pengumuman dan dokumen mengikut kebenaran.',
      'Pengurusan Tabung Zakat: permohonan bantuan dan rekod infaq (muat turun Excel).',
      'Pelantikan kaunselor dan senarai kaunselor aktif / dibuang bersama bilangan hubungan.',
      'Kehadiran usrah dan imbasan kod.',
      'Usrah sekolah: naqib rekod sesi untuk kumpulan sendiri atau kumpulan lain, termasuk kehadiran naqib dan sebab mad\'u tidak hadir.',
      'Lajnah Perkaderan (MT, Jabatan Usrah, Jabatan Tamrin): urus kumpulan, Pantauan Usrah Sekolah, Program & Tamrin ikut tahun, Laluan 3K ikut generasi, Ranking Tamrin 3K, Rumusan Naqib dan Mad\'u, laporan kehadiran format PIC.',
      'Laporan IG (Lajnah Pembangunan Generasi): status setiap generasi bagi sesi dua tahun dan laporan Excel.',
      'Statistik Log Masuk (admin Data & Sumber Manusia): carta interaktif dan log masuk terakhir setiap ahli.',
    ],
  },
  {
    title: 'Keselamatan & Privasi',
    icon: 'lock-closed-outline',
    items: [
      'Akses data mengikut peranan dan department.',
      'Kunci masa tidak aktif secara automatik.',
      'Data sensitif (kesihatan, kaunseling) dilindungi dengan akses terhad.',
    ],
  },
];

export type ChangelogEntry = {
  version: string;
  date: string;
  highlights: string[];
};

/** Versi terbaru di HUJUNG. */
export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '1.3.29',
    date: '13-10-2026',
    highlights: [
      'Maklum Balas kini dihantar kepada department pilihan anda; setiap department mempunyai peti masuk dan notifikasi sendiri.',
      'Seksyen baharu dalam Admin Hub: TSUA, LHESA, LPN, LM dan I-GEM.',
      'Bantuan Kaunseling: hubungi kaunselor dengan privasi terjaga.',
      'Infaq Tabung Zakat dalam tab Bayar / Infaq.',
    ],
  },
  {
    version: '1.3.30',
    date: '13-10-2026',
    highlights: [
      'Ciri-ciri MySAFF: senarai lengkap ciri app dalam Bahasa Malaysia di tab Direktori.',
      'Notifikasi "Apa yang baharu" selepas app dikemas kini.',
    ],
  },
  {
    version: '1.3.31',
    date: '14-10-2026',
    highlights: [
      'Header skrin Utama kini bertema mengikut perayaan dan hari jadi anda.',
      'NGO Rasmi: perihal, tahun penubuhan dan jawatankuasa terkini 7 NGO persatuan.',
      'Hari Jadi Bulan Ini: hari ini diserlahkan dan nama boleh diketik terus ke profil ahli.',
      'Lantik kaunselor lebih mudah: cadangan nama muncul semasa menaip.',
      'Pembetulan app tersangkut "loading" semasa dibuka dalam rangkaian perlahan.',
    ],
  },
  {
    version: '1.3.32',
    date: '19-10-2026',
    highlights: [
      'Kehadiran usrah: bulan yang sudah tamat tanpa rekod kini dikira tidak hadir secara automatik (hitam pada jalur), dan ahli baharu dikira bermula bulan menyertai.',
      'Jalur usrah lebih mudah dibaca: tanda ✓ / ✕, legenda dan teks lebih besar.',
      'Senarai Ahli, Album dan Sejarah Usrah dimuatkan dengan kerangka, dan boleh ditarik ke bawah untuk muat semula.',
      'Hub Admin: kotak carian untuk terus ke modul yang dicari.',
      'Notis untuk menetapkan log masuk biometrik, dan graf statistik yang lebih tepat.',
      'Bilangan gambar dalam Album dikemas kini serta-merta; senarai Pasangan MBM tidak lagi memaparkan 0 anak.',
      'Admin Data: Statistik Log Masuk (carta harian, mingguan, bulanan, tahunan), senarai siapa log masuk dan log masuk terakhir setiap ahli.',
      'Pencapaian Akademik: dinding kehormatan ahli pemegang PhD dan Sarjana, lengkap dengan gambar, generasi dan tajuk penyelidikan (jubin baharu di Direktori).',
      'Bantuan Kaunseling: senarai kaunselor kini dengan gambar; ketik nama untuk melihat latar belakang pendidikan dan pekerjaan.',
    ],
  },
  {
    version: '1.3.33',
    date: '19-11-2026',
    highlights: [
      'Log masuk kini menyebut cap jari dan pengecaman wajah (notis Utama, Tetapan dan skrin log masuk).',
      'Eksport Excel kehadiran usrah dan transaksi kini lengkap untuk semua ahli (sebelum ini terpotong pada 1,000 baris).',
      'Kad Kehadiran Usrah di Utama lebih padat, tanpa petunjuk warna.',
      'Notifikasi admin: selepas dibuka atau ditutup, ia disenyapkan sehingga ada permohonan baharu.',
      'Lantik admin: nama dan susunan department sama dengan Hub Admin.',
      'Poster tambahan program dan usrah kini boleh disimpan.',
    ],
  },
  {
    version: '1.3.34',
    date: '25-11-2026',
    highlights: [
      'Majlis Baitul Muslim kini dalam app: maklumat MBM, artikel Konsep The Big Rock dan borang kecenderungan awal ahli untuk berMBM.',
      'Hanya panel yang dipilih menerima permohonan; panel lain dan admin tidak melihat butiran pemohon.',
      'Notifikasi push ke telefon untuk maklum balas, kaunseling, permohonan bantuan dan permohonan MBM.',
      'Lantik panel MBM dalam Hub Admin.',
    ],
  },
  {
    version: '1.3.35',
    date: '25-11-2026',
    highlights: [
      'Notifikasi program, usrah dan pengumuman: program baharu, peringatan 24 jam dan 2 jam sebelum bermula, serta perubahan atau pembatalan.',
      'Loceng Notifikasi di bahagian atas setiap skrin dengan peti masuk 60 hari.',
      'Admin boleh menghidupkan atau mematikan setiap jenis notifikasi bagi setiap program, usrah dan pengumuman.',
      'Latar bahagian Majlis Baitul Muslim dimudahkan.',
      'Usrah Sekolah: kelas dan no. telefon mad\'u (pilihan); mad\'u yang dinyahaktifkan dipadam kekal automatik selepas 6 bulan.',
      'Lajnah Perkaderan: tetapkan program dan tarikh tamrin, rekod kehadiran tamrin, serta lihat prestasi mad\'u dengan carta (admin Lajnah dan Super Admin sahaja).',
      'Ujian pra-keahlian: admin tetapkan ujian dan markah lulus, naqib masukkan markah mad\'u.',
      'Laporan usrah: pilih jenis sesi (Fikrah/Bonding), silibus Fikrah (boleh lebih satu), ulasan naqib, dan butang "Semua hadir".',
      'Analisa Usrah (admin Lajnah): liputan bulan dan kehadiran mad\'u setiap kumpulan, serta bulan tanpa sesi.',
      'Analisa Usrah boleh dimuat turun sebagai Excel.',
      'Pelantikan naqib ikut struktur: sekolah (senarai boleh ditambah/dibuang), tingkatan 3-5, kumpulan 1-10, kemudian naqib.',
      'Analisa Usrah dipaparkan dalam jadual setiap sekolah, dikategori ikut tingkatan dan kumpulan.',
      'Hub Admin: bila tekan back dari fungsi dalam sesuatu lajnah, skrin kembali ke lajnah itu (bukan melompat ke atas).',
      'Usrah sekolah: satu kumpulan kini boleh ada sehingga 4 naqib/naqibah setaraf.',
      'Dua naqib kumpulan setaraf — kedua-duanya boleh merekod sesi dan kehadiran.',
      'Jenis tamrin (TAQ, Tampenor, QTC, Kuiz 3K, Tamrin 3K) dan skrin Silibus Fikrah untuk admin Lajnah.',
    ],
  },
  {
    version: '1.3.36',
    date: '19-12-2026',
    highlights: [
      'Semua tarikh kini dipaparkan dalam format hari-bulan-tahun (dd-mm-yyyy).',
      "Ijtima' Generasi: laporan IG dihantar oleh mana-mana ahli generasi, lengkap dengan senarai hadir dan gambar; paparan penuh dengan gambar untuk tatapan ahli generasi.",
      'Usrah sekolah: naqib boleh melapor sesi untuk kumpulan lain, merekod naqib yang hadir dan sebab mad\'u tidak hadir.',
      'Lajnah Perkaderan kini tiga bahagian (MT, Jabatan Usrah, Jabatan Tamrin), masing-masing dengan menu sendiri.',
      'Pantauan Usrah Sekolah: jadual bulanan setiap kumpulan, ketik sesi untuk butiran, dan muat turun laporan kehadiran format PIC.',
      'Program & Tamrin ikut tahun: satu TAQ, Tampenor dan QTC setiap tahun; rekod kehadiran dengan carian nama dan senarai belum hadir.',
      'Laluan 3K ikut generasi, Ranking Tamrin 3K bertab, serta Rumusan Naqib/Naqibah dan Rumusan Mad\'u.',
      'Poster program kini boleh dizum dan dipaparkan bersebelahan kod QR.',
      'Pelbagai penambahbaikan paparan dan pembetulan pepijat.',
    ],
  },
];

const SEEN_KEY = 'mysaff.whatsnew.seen';

export function currentAppVersion(): string {
  return Constants.nativeAppVersion ?? Constants.expoConfig?.version ?? '';
}

export function changelogForVersion(version: string): ChangelogEntry | null {
  return CHANGELOG.find((entry) => entry.version === version) ?? null;
}

export async function getSeenVersion(): Promise<string | null> {
  try {
    return await getItem(SEEN_KEY);
  } catch {
    return null;
  }
}

export async function markVersionSeen(version: string): Promise<void> {
  try {
    await setItem(SEEN_KEY, version);
  } catch {
    // Simpanan tidak tersedia: notifikasi mungkin muncul semula, tidak kritikal.
  }
}
