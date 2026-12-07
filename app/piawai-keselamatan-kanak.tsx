import { LegalPage, type LegalSection } from '@/components/legal-page';
import { POLICY_UPDATED, SUPPORT_EMAIL } from '@/constants/legal';

const SECTIONS: LegalSection[] = [
  {
    heading: 'Pendirian kami',
    body: [
      'MySAFF ialah aplikasi tertutup untuk ahli dewasa berdaftar sebuah persatuan. Kami tidak bertolak ansur dengan sebarang bentuk eksploitasi atau penderaan seksual kanak-kanak (CSAE) dan bahan penderaan seksual kanak-kanak (CSAM) dalam aplikasi ini.',
    ],
  },
  {
    heading: 'Akses terhad',
    body: [
      'Akaun hanya boleh dicipta oleh pentadbir persatuan untuk ahli yang disahkan. Tiada pendaftaran terbuka, tiada profil awam, dan tiada ciri mencari atau berhubung dengan orang luar. Aplikasi ini tidak ditujukan kepada kanak-kanak.',
    ],
  },
  {
    heading: 'Kandungan dan komunikasi',
    body: [
      'Ahli boleh menghantar mesej kepada jabatan persatuan dan kaunselor yang dilantik, dan memuat naik gambar seperti poster bisnes atau gambar program. Kandungan dan akaun boleh disemak, dibuang atau disekat oleh pentadbir.',
    ],
  },
  {
    heading: 'Tindakan kami',
    body: [
      'Sebarang kandungan atau akaun yang dilaporkan berkaitan CSAE/CSAM akan dikeluarkan serta-merta, akaun berkenaan disekat, dan perkara itu dilaporkan kepada pihak berkuasa yang berkaitan, termasuk Polis Diraja Malaysia dan badan perlindungan kanak-kanak yang berkenaan, selaras dengan undang-undang Malaysia (termasuk Akta Kesalahan-Kesalahan Seksual Terhadap Kanak-Kanak 2017).',
    ],
  },
  {
    heading: 'Melapor kebimbangan',
    body: [
      'Sesiapa yang mendapati kandungan atau tingkah laku yang membimbangkan boleh melapor kepada pentadbir melalui menu Maklum Balas dalam aplikasi' +
        (SUPPORT_EMAIL ? ' atau emel ' + SUPPORT_EMAIL : '') +
        '. Laporan akan disemak dan ditindak dengan segera.',
    ],
  },
];

export default function PiawaiKeselamatanKanakScreen() {
  return (
    <LegalPage
      title="Piawaian Keselamatan Kanak-kanak MySAFF"
      updated={POLICY_UPDATED}
      sections={SECTIONS}
    />
  );
}
