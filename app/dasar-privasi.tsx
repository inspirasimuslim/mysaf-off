import { LegalPage, type LegalSection } from '@/components/legal-page';
import { POLICY_UPDATED, SUPPORT_EMAIL } from '@/constants/legal';

const SECTIONS: LegalSection[] = [
  {
    heading: 'Tentang MySAFF',
    body: [
      'MySAFF ialah aplikasi untuk ahli berdaftar persatuan bagi mengurus keahlian dan aktiviti. Ia dikendalikan oleh Sakura Digital Resources bagi pihak persatuan dan hanya boleh digunakan oleh ahli yang akaunnya didaftarkan oleh pentadbir.',
    ],
  },
  {
    heading: 'Data yang kami kumpul',
    body: [
      'Profil ahli: nama, emel, nombor telefon, nombor kad pengenalan, alamat, serta maklumat pendidikan, pekerjaan, perniagaan dan keluarga yang anda isi.',
      'Maklumat kesihatan dan kebajikan (pilihan): jika anda mengisinya atau membuat permohonan bantuan, maklumat itu (termasuk status, pendapatan, tanggungan dan sebab keperluan) hanya boleh dilihat oleh anda dan pentadbir yang berkenaan.',
      'Rekod kewangan: status yuran, sumbangan dan bayaran. Kami tidak menyimpan nombor kad bank atau kata laluan perbankan anda; pembayaran diproses oleh penyedia pembayaran pihak ketiga. Jika anda memilih menghantar gambar kod QR penerimaan bantuan, gambar itu disimpan secara persendirian dan hanya boleh dilihat oleh anda dan pentadbir yang berkenaan.',
      'Mesej: mesej kepada jabatan dan mesej bimbingan. Mesej bimbingan hanya boleh dibaca oleh anda dan penasihat yang anda hubungi; pentadbir lain hanya melihat bilangan, bukan identiti atau kandungan.',
      'Maklumat orang lain: apabila anda mengisi maklumat keluarga, anda mengesahkan anda berhak memberikannya. Pengendali program boleh merekod nama, kelas dan nombor telefon peserta program bimbingan pelajar; data ini dipadam kekal 6 bulan selepas peserta dinyahaktifkan dan boleh dipadam serta-merta atas permintaan.',
      'Lokasi tepat: hanya ketika anda mengesahkan kehadiran, bagi menyemak anda berada di lokasi. Lokasi tidak dijejak di latar belakang.',
      'Kamera dan galeri: kamera untuk mengimbas kod QR; galeri untuk memilih gambar dan menyimpan gambar ke peranti anda.',
      'Maklumat teknikal: tarikh log masuk, token notifikasi peranti dan log aktiviti pentadbir untuk keselamatan.',
    ],
  },
  {
    heading: 'Bagaimana data digunakan',
    body: [
      'Data digunakan semata-mata untuk mengurus keahlian dan aktiviti persatuan, memaparkan direktori kepada ahli lain, menghantar pengumuman dan notifikasi, mengira kehadiran, menguruskan kewangan, menilai permohonan bantuan dan membolehkan ahli berhubung dengan jabatan dan penasihat.',
      'Kami tidak menjual data anda dan tidak memaparkan iklan pihak ketiga.',
    ],
  },
  {
    heading: 'Siapa boleh melihat data anda',
    body: [
      'Ahli lain hanya melihat maklumat direktori yang terhad (nama, generasi, gambar dan kenalan asas). Pentadbir melihat data mengikut kebenaran jabatan masing-masing. Data kesihatan, bantuan, mesej bimbingan dan maklumat sensitif lain mempunyai kawalan akses yang lebih ketat.',
    ],
  },
  {
    heading: 'Pihak ketiga yang memproses data',
    body: [
      'Supabase (pangkalan data, pengesahan dan storan fail); Google Maps dan Places (peta dan carian lokasi; teks carian dihantar kepada Google); Firebase Cloud Messaging dan Expo (menghantar notifikasi ke peranti); dan ToyyibPay (pembayaran dalam talian; nama, emel, telefon dan jumlah dihantar untuk memproses bil). Mereka memproses data hanya untuk menjalankan perkhidmatan ini. Data dihantar melalui sambungan disulitkan (HTTPS).',
    ],
  },
  {
    heading: 'Tempoh simpanan dan padam akaun',
    body: [
      'Data disimpan selagi anda ahli. Anda boleh memohon padam akaun melalui Tetapan > Padam Akaun dalam aplikasi, atau halaman /padam-akaun. Selepas diproses, akaun dan data peribadi anda (termasuk mesej, permohonan dan gambar) dipadam atau dianonimkan. Rekod kewangan boleh disimpan tanpa identiti peribadi untuk tujuan audit.',
    ],
  },
  {
    heading: 'Hak anda',
    body: [
      'Anda boleh melihat dan mengemas kini maklumat anda dalam aplikasi, serta memohon pembetulan atau pemadaman data. Kami mematuhi Akta Perlindungan Data Peribadi 2010 (Malaysia).',
    ],
  },
  {
    heading: 'Kanak-kanak',
    body: [
      'Aplikasi ini untuk ahli dewasa dan tidak ditujukan kepada kanak-kanak. Pelajar dalam program bimbingan tidak mempunyai akaun; maklumat mereka hanya dimasukkan oleh pengendali program yang dilantik.',
    ],
  },
  {
    heading: 'Perubahan dan hubungan',
    body: [
      'Dasar ini boleh dikemas kini dan tarikh terkini dipaparkan di atas.' +
        (SUPPORT_EMAIL
          ? ' Pertanyaan: ' + SUPPORT_EMAIL + '.'
          : ' Untuk pertanyaan, hubungi pentadbir persatuan melalui aplikasi.'),
    ],
  },
];

export default function DasarPrivasiScreen() {
  return <LegalPage title="Dasar Privasi MySAFF" updated={POLICY_UPDATED} sections={SECTIONS} />;
}
