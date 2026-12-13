import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { PendingTasksNotice } from '@/components/admin-notifications-ui';
import { NaqibHubSection } from '@/components/naqib-hub-section';
import { ScreenHeader } from '@/components/screen-header';
import { ActionRow } from '@/components/ui/action-row';
import { CollapsibleSection } from '@/components/ui/collapsible-section';
import { HubFocusProvider } from '@/lib/hub-focus';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import {
  useDepartmentAccess,
  useMbmAccess,
  useNgoAccess,
  useGenerasiAccess,
  useKesihatanAccess,
  useMemberAccess,
  usePerkaderanMTAccess,
  usePerkaderanTamrinAccess,
  usePerkaderanUsrahAccess,
  usePipisAccess,
  useProgramAccess,
  useUsrahAccess,
  useYuranAccess,
  useZakatAccess,
} from '@/lib/department-access';
import { useCounselorUnread } from '@/lib/counseling';
import { departmentLabel, useFeedbackDepartments } from '@/lib/feedback-chat';
import { HubSearchProvider } from '@/lib/hub-search';
import { useGoBack } from '@/lib/navigation';
import { ORG_CHART_DEPARTMENT } from '@/lib/org-chart';
import { usePermissions } from '@/lib/permissions';
import { kawasanUsrahLabel } from '@/types/database';

/**
 * Hub Admin — satu-satunya pintu masuk ke panel pentadbiran.
 *
 * Skrin ini TIDAK memperkenalkan peraturan akses baharu. Setiap kad hanya
 * mengulangi semakan yang sudah dikuatkuasakan oleh skrin destinasinya:
 * skrin Super Admin menyemak `isSuperAdmin()` sendiri, dan modul ahli menyemak
 * kebenaran department melalui `useMemberAccess()`. Menyembunyikan kad di sini
 * hanyalah supaya pengguna tidak menemui pintu yang akan menolaknya — RLS di
 * Supabase tetap penentu muktamad.
 *
 * Setiap department ialah satu seksyen yang boleh ditutup, tertutup secara
 * lalai: Super Admin melihat enam seksyen dan lima belas kad, dan senarai
 * terbuka sepenuhnya memaksa tatal jauh untuk sampai ke Bendahari. Kiraan kad
 * pada kepala seksyen memberitahu isinya tanpa perlu membuka. Pengecualian —
 * admin yang hanya memegang SATU department mendapat seksyennya terbuka, kerana
 * tiada apa-apa lagi untuk dikemaskan dan satu ketukan tambahan hanyalah beban.
 */

/**
 * Butang "Result untuk Jawatankuasa Merit" (Lajnah Perkaderan) disorok sementara (2026-12-13): skrin kosong kerana
 * program lalai = tahun tertinggi (2027, tiada data). Tukar kepada true untuk hidupkan semula. Skrin + data tidak diubah.
 */
const PAPAR_RESULT_MERIT = false;

export default function AdminHubScreen() {
  const router = useRouter();
  const goBack = useGoBack();
  const [hubSearch, setHubSearch] = useState('');
  const { isSuperAdmin, isActiveNaqib, isCounselor, isMbmPanel, kawasanAreas, loading: permissionsLoading } = usePermissions();
  const memberAccess = useMemberAccess();
  const usrahAccess = useUsrahAccess();
  const programAccess = useProgramAccess();
  const yuranAccess = useYuranAccess();
  const pipisAccess = usePipisAccess();
  // SETIAUSAHA — bukan JABATAN SETIAUSAHA (`programAccess`). Dua department.
  const orgChartAccess = useDepartmentAccess(ORG_CHART_DEPARTMENT);
  const generasiAccess = useGenerasiAccess();
  // Lajnah Perkaderan = 3 department (migration 205): MT (superset), Jabatan Usrah, Jabatan Tamrin.
  const perkaderanMt = usePerkaderanMTAccess();
  const perkaderanUsrah = usePerkaderanUsrahAccess();
  const perkaderanTamrin = usePerkaderanTamrinAccess();
  const kesihatanAccess = useKesihatanAccess();
  // TABUNG ZAKAT — department khusus, BUKAN LAJNAH KEBAJIKAN (`kesihatanAccess`).
  const zakatAccess = useZakatAccess();
  // LAJNAH PEMBANGUNAN NGO — memiliki modul NGO Rasmi (migration 157).
  const ngoAccess = useNgoAccess();
  // MAJLIS BAITUL MUSLIM — permohonan MBM (migration 171).
  const mbmAccess = useMbmAccess();

  // Maklum Balas Ahli (migration 151/152): SETIAP department ada butang sendiri; peta ini mengandungi
  // department yang pemanggil boleh lihat (Super Admin: semua aktif) beserta bilangan belum dibaca.
  const feedback = useFeedbackDepartments();
  const fbCount = (name: string) => (feedback.byName[name] ? 1 : 0);
  const fbUnread = (name: string) => feedback.byName[name]?.unread ?? 0;
  const feedbackRow = (name: string) => {
    const info = feedback.byName[name];
    if (!info) return null;
    return (
      <ActionRow
        icon="chatbubbles-outline"
        title="Maklum Balas"
        subtitle={'Balas dan lihat sejarah chat ahli untuk ' + departmentLabel(name)}
        badge={info.unread}
        onPress={() =>
          router.push({ pathname: '/(app)/admin/maklum-balas-chat', params: { dept: info.id, n: String(Date.now()) } })
        }
      />
    );
  };
  // Seksyen yang hanya mengandungi butang Maklum Balas (department tanpa modul lain lagi).
  const feedbackOnlySection = (name: string, title: string) =>
    feedback.byName[name] ? (
      <CollapsibleSection variant="plain" title={title} count={1} alert={fbUnread(name)} defaultOpen={openByDefault}>
        {feedbackRow(name)}
      </CollapsibleSection>
    ) : null;

  const mbmPanel = isMbmPanel();
  const counselor = isCounselor();
  const counselorUnread = useCounselorUnread(counselor);
  const superAdmin = isSuperAdmin();
  const naqib = isActiveNaqib();
  // Admin kawasan yang BUKAN admin LAJNAH TARBIAH: seksyen Tarbiah penuh tidak dipaparkan, ganti dengan seksyen kawasannya.
  const kawasanOnly = kawasanAreas.length > 0 && !usrahAccess.canView;

  /*
    Setiap department dimuat berasingan. Seksyen dipasang hanya selepas
    kesemuanya selesai — jika tidak, seksyen pertama yang siap dipasang ketika
    kiraan masih satu, terbuka, dan kekal terbuka selepas yang lain menyusul.
    `NaqibHubSection` menguruskan bacaan kumpulan/sesinya SENDIRI (lihat
    komponen itu) — Hub tidak perlu menunggunya untuk memaparkan seksyen lain.
  */
  const accessLoading =
    permissionsLoading ||
    feedback.loading ||
    [
      memberAccess,
      usrahAccess,
      programAccess,
      yuranAccess,
      pipisAccess,
      orgChartAccess,
      generasiAccess,
      perkaderanMt,
      perkaderanUsrah,
      perkaderanTamrin,
      kesihatanAccess,
      zakatAccess,
      ngoAccess,
      mbmAccess,
    ].some((access) => access.loading);
  const visibleSections = [
    superAdmin,
    memberAccess.canView,
    usrahAccess.canView,
    programAccess.canView,
    yuranAccess.canView,
    pipisAccess.canView,
    orgChartAccess.canView,
    generasiAccess.canView,
    perkaderanMt.canView,
    perkaderanUsrah.canView,
    perkaderanTamrin.canView,
    kesihatanAccess.canView,
    zakatAccess.canView,
    ngoAccess.canView,
    mbmAccess.canView,
    naqib,
    kawasanOnly,
    counselor,
    mbmPanel,
    Object.keys(feedback.byName).length > 0,
  ].filter(Boolean).length;
  const nothingAvailable = visibleSections === 0;
  const openByDefault = visibleSections === 1;

  // Fokus seksyen: buka lajnah -> tatal ke situ; back dari fungsi dalamnya -> tatal ke situ semula (bukan ke atas).
  const containerY = useRef(0);
  const focused = useRef<{ title: string; y: number } | null>(null);
  const [scrollTarget, setScrollTarget] = useState<{ y: number; token: number } | undefined>(undefined);
  const [activeSection, setActiveSection] = useState<string | null>(null);
  const scrollToFocused = useCallback(() => {
    const f = focused.current;
    if (f) setScrollTarget({ y: Math.max(0, containerY.current + f.y - 8), token: Date.now() });
  }, []);
  const hubFocus = useMemo(
    () => ({
      active: activeSection,
      opened: (title: string, y: number) => {
        focused.current = { title, y };
        setActiveSection(title);
        scrollToFocused();
      },
      closed: (title: string) => {
        if (focused.current?.title === title) {
          focused.current = null;
          setActiveSection(null);
        }
      },
      moved: (title: string, y: number) => {
        const f = focused.current;
        if (f && f.title === title && Math.abs(f.y - y) > 1) {
          // Seksyen sebelumnya tutup -> kedudukan berubah; tatal semula ke seksyen yang baru dibuka.
          f.y = y;
          scrollToFocused();
        }
      },
    }),
    [activeSection, scrollToFocused],
  );
  // Screen menatal ke atas bila difokus semula; kesan ini berjalan selepasnya dan memulihkan seksyen yang dibuka.
  useFocusEffect(
    useCallback(() => {
      if (!focused.current) return;
      const t = setTimeout(scrollToFocused, 60);
      return () => clearTimeout(t);
    }, [scrollToFocused]),
  );

  return (
    <Screen padTop={false} scrollTarget={scrollTarget}>
      <ScreenHeader
        eyebrow="Panel Pentadbiran"
        title="Hub Admin"
        onBackPress={goBack}
      />

      <HubSearchProvider value={hubSearch}>
      <HubFocusProvider value={hubFocus}>
      <View className="gap-4 px-gutter pt-6" onLayout={(e) => { containerY.current = e.nativeEvent.layout.y; }}>
        <PendingTasksNotice />
        {/* Cari modul: tapis kad ikut tajuk/keterangan merentas semua seksyen (seksyen yang sepadan dibuka sendiri). */}
        {accessLoading || visibleSections < 3 ? null : (
          <TextField
            label="Cari dalam Hub"
            placeholder="cth. yuran, zakat, kaunselor"
            value={hubSearch}
            onChangeText={setHubSearch}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            topAnchored
          />
        )}
        {accessLoading ? null : (
        <>
        {/*
          Carta organisasi dan Ahli Diputihkan dimiliki oleh department
          SETIAUSAHA — BUKAN JABATAN SETIAUSAHA di atas walaupun namanya
          hampir sama. Dua department dalam seed data, dua seksyen.
          Seksyen terbuka pada can_view (bukan can_edit sahaja seperti dulu):
          Ahli Diputihkan ada mod paparan-sahaja, jadi admin can_view perlu
          nampak seksyen ini. Carta Organisasi sendiri kekal can_edit sahaja
          kerana paparannya sudah terbuka kepada semua ahli dari tab Ahli.
        */}
        {orgChartAccess.canView ? (
          <CollapsibleSection
            variant="plain"
            title="Setiausaha Agung (SUA)"
            count={orgChartAccess.canEdit ? 2 : 1 + fbCount('SETIAUSAHA')} alert={fbUnread('SETIAUSAHA')}
            defaultOpen={openByDefault}>
            {orgChartAccess.canEdit ? (
              <ActionRow
                icon="git-network-outline"
                title="Carta Organisasi"
                subtitle="Tetapkan pemegang jawatan, tambah atau padam bahagian dan jawatan, susun semula"
                onPress={() => router.push('/(app)/admin/org-chart-manage')}
              />
            ) : null}

            <ActionRow
              icon="person-remove-outline"
              title="Ahli Diputihkan"
              subtitle={
                orgChartAccess.canEdit
                  ? 'Rekod sejarah ahli yang diputihkan secara rasmi'
                  : 'Rekod sejarah ahli yang diputihkan secara rasmi (paparan sahaja)'
              }
              onPress={() => router.push('/(app)/admin/ahli-diputihkan')}
            />

            {feedbackRow('SETIAUSAHA')}
          </CollapsibleSection>
        ) : null}

        {feedbackOnlySection('TIMBALAN SETIAUSAHA', 'Timbalan Setiausaha (TSUA)')}

        {/*
          Program am berkongsi table dan kod QR dengan usrah, tetapi bukan
          pemiliknya: ia milik JABATAN SETIAUSAHA, dan kehadirannya TIDAK masuk
          ke grid dua belas bulan Lajnah Tarbiah. Kad berasingan kerana kedua-dua
          modul boleh dipegang secara berasingan.
        */}
        {programAccess.canView ? (
          <CollapsibleSection
            variant="plain"
            title="Jabatan Setiausaha (JSU)"
            count={programAccess.canEdit ? 3 : 2 + fbCount('JABATAN SETIAUSAHA')} alert={fbUnread('JABATAN SETIAUSAHA')}
            defaultOpen={openByDefault}>
            <ActionRow
              icon="calendar-outline"
              title="Program"
              subtitle={
                programAccess.canEdit
                  ? 'Cipta program, jana kod QR dan eksport kehadiran setiap program'
                  : 'Semak program dan eksport kehadiran (paparan sahaja)'
              }
              onPress={() => router.push('/(app)/admin/program-events')}
            />

            <ActionRow
              icon="megaphone-outline"
              title="Pengumuman"
              subtitle={
                programAccess.canEdit
                  ? 'Cipta dan urus pengumuman yang dipapar di skrin Utama ahli'
                  : 'Semak pengumuman (paparan sahaja)'
              }
              onPress={() => router.push('/(app)/admin/announcements')}
            />

            {programAccess.canEdit ? (
              <ActionRow
                icon="ribbon-outline"
                title="Rais / Raisah Generasi"
                subtitle="Lantik atau tukar Rais dan Raisah bagi setiap generasi"
                onPress={() => router.push({ pathname: '/(app)/admin/rais-lantikan', params: { jenis: 'generasi' } })}
              />
            ) : null}

            {feedbackRow('JABATAN SETIAUSAHA')}
          </CollapsibleSection>
        ) : null}

        {/*
          Yuran dimiliki oleh BENDAHARI — department ketiga yang berasingan
          daripada modul ahli dan usrah. Seorang admin boleh memegang satu
          tanpa yang lain, jadi kadnya berdiri sendiri.
        */}
        {yuranAccess.canView ? (
          <CollapsibleSection
            variant="plain"
            title="Bendahari Kehormat (BK)"
            count={4 + fbCount('BENDAHARI')} alert={fbUnread('BENDAHARI')}
            defaultOpen={openByDefault}>
            <ActionRow
              icon="wallet-outline"
              title="Yuran"
              subtitle={
                yuranAccess.canEdit
                  ? 'Semak baki, rekod bayaran, jana yuran tahunan dan eksport laporan'
                  : 'Semak baki dan eksport laporan (paparan sahaja)'
              }
              onPress={() => router.push('/(app)/admin/yuran-list')}
            />

            <ActionRow
              icon="people-circle-outline"
              title="Bayaran Kumpulan"
              subtitle={
                yuranAccess.canEdit
                  ? 'Rekod bayaran yuran satu generasi sekali gus, dan urus sejarah batch'
                  : 'Semak sejarah bayaran kumpulan (paparan sahaja)'
              }
              onPress={() => router.push('/(app)/admin/yuran-group-payment')}
            />

            {/*
              Pembayaran adhoc berkongsi department dengan Yuran tetapi bukan
              bentuknya: ia papan notis tanpa lejar — tiada baki, tiada siapa
              yang direkod sebagai sudah membayar. Kad berasingan supaya
              perbezaan itu tidak hilang di bawah satu nama.
            */}
            <ActionRow
              icon="qr-code-outline"
              title="Pembayaran Adhoc"
              subtitle={
                yuranAccess.canEdit
                  ? 'Cipta tabung/infaq, muat naik kod QR DuitNow dan urus paparannya'
                  : 'Semak senarai tabung dan infaq (paparan sahaja)'
              }
              onPress={() => router.push('/(app)/admin/adhoc-payment-list')}
            />

            <ActionRow
              icon="stats-chart-outline"
              title="Statistik Yuran"
              subtitle="Kutipan bulanan dan tunggakan mengikut generasi"
              onPress={() => router.push('/(app)/admin/statistik-yuran')}
            />

            {feedbackRow('BENDAHARI')}
          </CollapsibleSection>
        ) : null}

        {/*
          Modul usrah dimiliki oleh LAJNAH TARBIAH — department yang berbeza
          daripada modul ahli, jadi seorang admin boleh melihat satu
          bahagian tanpa yang satu lagi.
        */}
        {kawasanOnly ? (
          <CollapsibleSection
            variant="plain"
            title={'Usrah Kawasan Saya (' + kawasanAreas.map((kod) => kawasanUsrahLabel(kod)).join(', ') + ')'}
            count={3}
            defaultOpen={openByDefault}>
            <ActionRow
              icon="qr-code-outline"
              title="Program Usrah"
              subtitle="Cipta dan urus sesi usrah kawasan anda, jana kod QR"
              onPress={() => router.push('/(app)/admin/usrah-events')}
            />
            <ActionRow
              icon="people-outline"
              title="Kumpulan Usrah"
              subtitle="Urus kumpulan usrah, ahli dan naqib kawasan anda"
              onPress={() => router.push('/(app)/admin/kumpulan-usrah')}
            />
            <ActionRow
              icon="stats-chart-outline"
              title="Statistik Tarbiah"
              subtitle="Kehadiran dan taburan ahli kawasan anda"
              onPress={() => router.push('/(app)/admin/statistik-tarbiah')}
            />
          </CollapsibleSection>
        ) : null}

        {usrahAccess.canView ? (
          <CollapsibleSection
            variant="plain"
            title="Lajnah Tarbiah (LT)"
            count={usrahAccess.canEdit ? 7 : 3 + fbCount('LAJNAH TARBIAH')} alert={fbUnread('LAJNAH TARBIAH')}
            defaultOpen={openByDefault}>
            <ActionRow
              icon="qr-code-outline"
              title="Program Usrah"
              subtitle={
                usrahAccess.canEdit
                  ? 'Cipta sesi usrah, jana kod QR dan muat turun laporan tahunan'
                  : 'Semak sesi usrah dan muat turun laporan (paparan sahaja)'
              }
              onPress={() => router.push('/(app)/admin/usrah-events')}
            />

            <ActionRow
              icon="people-outline"
              title="Kumpulan Usrah"
              subtitle="Urus kumpulan usrah setiap kawasan, ahli dan naqibnya"
              onPress={() => router.push('/(app)/admin/kumpulan-usrah')}
            />

            <ActionRow
              icon="stats-chart-outline"
              title="Statistik Tarbiah"
              subtitle="Kehadiran usrah bulanan mengikut kawasan dan generasi, taburan ahli"
              onPress={() => router.push('/(app)/admin/statistik-tarbiah')}
            />

            {usrahAccess.canEdit ? (
              <ActionRow
                icon="cloud-upload-outline"
                title="Muat Naik Usrah"
                subtitle="Import kehadiran usrah bulanan dari fail Excel"
                onPress={() => router.push('/(app)/admin/usrah-upload')}
              />
            ) : null}

            {usrahAccess.canEdit ? (
              <ActionRow
                icon="cloud-upload-outline"
                title="Muat Naik Kumpulan Usrah"
                subtitle="Import senarai kumpulan, ahli dan naqib dari fail Excel"
                onPress={() => router.push('/(app)/admin/kumpulan-usrah-upload')}
              />
            ) : null}

            {usrahAccess.canEdit ? (
              <ActionRow
                icon="key-outline"
                title="Admin Usrah Kawasan"
                subtitle="Lantik beberapa admin bagi setiap kawasan — mereka hanya boleh urus kawasan sendiri"
                onPress={() => router.push('/(app)/admin/admin-kawasan')}
              />
            ) : null}

            {usrahAccess.canEdit ? (
              <ActionRow
                icon="ribbon-outline"
                title="Rais / Raisah Usrah Kawasan"
                subtitle="Lantik atau tukar Rais dan Raisah bagi setiap kawasan usrah"
                onPress={() => router.push({ pathname: '/(app)/admin/rais-lantikan', params: { jenis: 'kawasan' } })}
              />
            ) : null}

            {feedbackRow('LAJNAH TARBIAH')}
          </CollapsibleSection>
        ) : null}

        {/*
          Lajnah Perkaderan dipecahkan kepada tiga seksyen (migration 205). MT ialah superset, jadi admin MT
          nampak ketiga-tiganya; Jabatan Usrah dan Jabatan Tamrin hanya seksyen masing-masing.
        */}
        {perkaderanMt.canView ? (
          <CollapsibleSection
            variant="plain"
            title="Lajnah Perkaderan - MT"
            count={2 + (PAPAR_RESULT_MERIT ? 1 : 0) + fbCount('LAJNAH PERKADERAN')} alert={fbUnread('LAJNAH PERKADERAN')}
            defaultOpen={openByDefault}>
            {PAPAR_RESULT_MERIT ? (
              <ActionRow
                icon="document-text-outline"
                title="Result untuk Jawatankuasa Merit"
                subtitle="Analisis penuh mad'u, kumpulan dan naqib; muat turun Excel"
                onPress={() => router.push('/(app)/admin/perkaderan-result')}
              />
            ) : null}
            <ActionRow
              icon="podium-outline"
              title="Ranking Tamrin 3K"
              subtitle="Mata penyertaan: usrah dihadiri + TAQ, TAMPENOR, QTC (rujukan sahaja)"
              onPress={() => router.push('/(app)/admin/perkaderan-ranking')}
            />

            <ActionRow
              icon="stats-chart-outline"
              title="Statistik Perkaderan"
              subtitle="Naqib, kekerapan usrah, analisa kumpulan, prestasi pra-keahlian dan laluan 3K"
              onPress={() => router.push('/(app)/admin/statistik-perkaderan')}
            />

            {feedbackRow('LAJNAH PERKADERAN')}
          </CollapsibleSection>
        ) : null}

        {/* "Urus Kumpulan" dan "Silibus Fikrah" perlukan can_edit; "Pantauan" dan "Analisa" cukup dengan can_view. */}
        {perkaderanUsrah.canView ? (
          <CollapsibleSection
            variant="plain"
            title="Lajnah Perkaderan - Jabatan Usrah"
            count={2 + (perkaderanUsrah.canEdit ? 2 : 0)}
            defaultOpen={openByDefault}>
            {perkaderanUsrah.canEdit ? (
              <ActionRow
                icon="ribbon-outline"
                title="Urus Kumpulan"
                subtitle="Tambah kumpulan, pilih sekolah, lantik naqib dan isi nama mad'u"
                onPress={() => router.push('/(app)/admin/urus-kumpulan')}
              />
            ) : null}
            <ActionRow
              icon="school-outline"
              title="Pantauan Usrah Sekolah"
              subtitle={
                perkaderanUsrah.canEdit
                  ? 'Semak semua kumpulan dan muat turun laporan kehadiran'
                  : 'Semak semua kumpulan dan muat turun laporan (paparan sahaja)'
              }
              onPress={() => router.push('/(app)/admin/perkaderan-groups')}
            />
            {perkaderanUsrah.canEdit ? (
              <ActionRow
                icon="library-outline"
                title="Silibus Fikrah"
                subtitle="Tetapkan senarai Fikrah setiap tingkatan"
                onPress={() => router.push('/(app)/admin/perkaderan-silibus')}
              />
            ) : null}
            <ActionRow
              icon="analytics-outline"
              title="Analisa Usrah"
              subtitle="Liputan bulan dan kehadiran setiap kumpulan"
              onPress={() => router.push('/(app)/admin/perkaderan-analisa')}
            />
          </CollapsibleSection>
        ) : null}

        {perkaderanTamrin.canView ? (
          <CollapsibleSection variant="plain" title="Lajnah Perkaderan - Jabatan Tamrin" count={1} defaultOpen={openByDefault}>
            <ActionRow
              icon="calendar-outline"
              title="Program & Tamrin"
              subtitle={perkaderanTamrin.canEdit ? 'Tetapkan program pra-keahlian dan tarikh tamrin' : 'Lihat jadual tamrin dan rekod kehadiran'}
              onPress={() => router.push('/(app)/admin/perkaderan-program')}
            />
          </CollapsibleSection>
        ) : null}

        {naqib ? <NaqibHubSection defaultOpen={openByDefault} /> : null}

        {feedbackOnlySection('LAJNAH HAL EHWAL SEKOLAH & ALUMNI', 'Lajnah Hal Ehwal Sekolah & Alumni (LHESA)')}

        {/*
          Penarafan aktiviti dimiliki oleh LAJNAH PEMBANGUNAN GENERASI. Admin
          sahaja — tiada pautan dari mana-mana skrin ahli.
        */}
        {generasiAccess.canView ? (
          <CollapsibleSection
            variant="plain"
            title="Lajnah Pembangunan Generasi (LPG)"
            count={2 + fbCount('LAJNAH PEMBANGUNAN GENERASI')} alert={fbUnread('LAJNAH PEMBANGUNAN GENERASI')}
            defaultOpen={openByDefault}>
            <ActionRow
              icon="trophy-outline"
              title="Penarafan Ahli dan Generasi"
              subtitle="Ahli paling aktif, generasi terbaik dan ahli paling tidak aktif mengikut tempoh"
              onPress={() => router.push('/(app)/admin/aktiviti-terbaik')}
            />

            <ActionRow
              icon="people-circle-outline"
              title="Laporan IG"
              subtitle="Generasi yang sudah dan belum melaksanakan Ijtima' Generasi — info, galeri dan laporan penuh"
              onPress={() => router.push('/(app)/admin/rumusan-ig')}
            />

            {feedbackRow('LAJNAH PEMBANGUNAN GENERASI')}
          </CollapsibleSection>
        ) : null}

        {/* NGO Rasmi dimiliki oleh LAJNAH PEMBANGUNAN NGO: lihat = can_view, tambah/sunting/padam = can_edit. */}
        {ngoAccess.canView || feedback.byName['LAJNAH PEMBANGUNAN NGO'] ? (
          <CollapsibleSection
            variant="plain"
            title="Lajnah Pembangunan NGO (LPN)"
            count={(ngoAccess.canView ? 1 : 0) + fbCount('LAJNAH PEMBANGUNAN NGO')}
            alert={fbUnread('LAJNAH PEMBANGUNAN NGO')}
            defaultOpen={openByDefault}>
            {ngoAccess.canView ? (
              <ActionRow
                icon="people-circle-outline"
                title="NGO Rasmi"
                subtitle={
                  ngoAccess.canEdit
                    ? 'Tambah, sunting atau padam NGO, perihal, tahun penubuhan dan jawatankuasa'
                    : 'Lihat senarai NGO dan jawatankuasa (paparan sahaja)'
                }
                onPress={() => router.push('/(app)/ngo')}
              />
            ) : null}

            {feedbackRow('LAJNAH PEMBANGUNAN NGO')}
          </CollapsibleSection>
        ) : null}

        {mbmAccess.canView || feedback.byName['MAJLIS BAITUL MUSLIM'] ? (
          <CollapsibleSection
            variant="plain"
            title="Majlis Baitul Muslim (MBM)"
            count={(mbmAccess.canView ? 1 : 0) + fbCount('MAJLIS BAITUL MUSLIM')}
            alert={fbUnread('MAJLIS BAITUL MUSLIM')}
            defaultOpen={openByDefault}>
            {mbmAccess.canView ? (
              <ActionRow
                icon="people-outline"
                title="Lantik Panel"
                subtitle="Lantik atau nyahaktif panel dan lihat bilangan permohonan — butiran hanya untuk panel"
                onPress={() => router.push('/(app)/admin/mbm-panel-urus')}
              />
            ) : null}

            {feedbackRow('MAJLIS BAITUL MUSLIM')}
          </CollapsibleSection>
        ) : null}

        {/* Kaunselor dilantik oleh LAJNAH KEBAJIKAN (migration 153); LK hanya nampak BILANGAN ahli yang menghubungi. */}
        {feedback.byName['LAJNAH KEBAJIKAN'] ? (
          <CollapsibleSection
            variant="plain"
            title="Lajnah Kebajikan (LK)"
            count={2}
            alert={fbUnread('LAJNAH KEBAJIKAN')}
            defaultOpen={openByDefault}>
            <ActionRow
              icon="heart-circle-outline"
              title="Kaunselor"
              subtitle="Lantik kaunselor, lihat senarai (aktif dan dibuang) serta bilangan ahli yang menghubungi"
              onPress={() => router.push('/(app)/admin/kaunselor')}
            />
            {feedbackRow('LAJNAH KEBAJIKAN')}
          </CollapsibleSection>
        ) : null}

        {/* Panel MBM aktif — hanya permohonan yang memilih panel itu (migration 173). */}
        {mbmPanel ? (
          <CollapsibleSection variant="plain" title="Majlis Baitul Muslim (MBM) - Panel" count={1} defaultOpen={openByDefault}>
            <ActionRow
              icon="heart-outline"
              title="Permohonan untuk Anda"
              subtitle="Permohonan ahli yang memilih anda sebagai panel — panel lain tidak melihatnya"
              onPress={() => router.push('/(app)/admin/mbm-panel')}
            />
          </CollapsibleSection>
        ) : null}

        {/* Sesi Kaunseling — hanya kaunselor aktif (bukan melalui department). */}
        {counselor ? (
          <CollapsibleSection variant="plain" title="Sesi Kaunseling" count={1} alert={counselorUnread} defaultOpen={openByDefault}>
            <ActionRow
              icon="heart-outline"
              title="Peti Masuk Kaunseling"
              subtitle="Mesej ahli yang menghubungi anda — hanya anda yang melihat identiti mereka"
              badge={counselorUnread}
              onPress={() => router.push('/(app)/admin/kaunseling-peti')}
            />
          </CollapsibleSection>
        ) : null}

        {/* Data kesihatan ahli — department KESIHATAN AHLI sahaja (bukan LAJNAH KEBAJIKAN / JABATAN DATA). */}
        {kesihatanAccess.canView ? (
          <CollapsibleSection variant="plain" title="Lajnah Kebajikan (LK) — Kesihatan Ahli" count={1 + fbCount('KESIHATAN AHLI')} alert={fbUnread('KESIHATAN AHLI')} defaultOpen={openByDefault}>
            <ActionRow
              icon="medkit-outline"
              title="Eksport Data Kesihatan"
              subtitle="Muat turun masalah kesihatan yang direkodkan ahli (sensitif)"
              onPress={() => router.push('/(app)/admin/eksport-kesihatan')}
            />

            {feedbackRow('KESIHATAN AHLI')}
          </CollapsibleSection>
        ) : null}

        {/* Permohonan zakat — department TABUNG ZAKAT sahaja (bukan LAJNAH KEBAJIKAN). */}
        {zakatAccess.canView ? (
          <CollapsibleSection variant="plain" title="Lajnah Kebajikan (LK) — Tabung Zakat" count={2 + fbCount('TABUNG ZAKAT')} alert={fbUnread('TABUNG ZAKAT')} defaultOpen={openByDefault}>
            <ActionRow
              icon="hand-left-outline"
              title="Permohonan Zakat"
              subtitle={
                zakatAccess.canEdit
                  ? 'Semak, minta maklumat tambahan, luluskan atau tolak permohonan zakat ahli'
                  : 'Lihat permohonan zakat ahli (paparan sahaja)'
              }
              onPress={() => router.push('/(app)/admin/bantuan')}
            />

            <ActionRow
              icon="cash-outline"
              title="Infaq Zakat"
              subtitle="Semua rekod bayaran infaq ahli (ToyyibPay), ringkasan dan muat turun Excel"
              onPress={() => router.push('/(app)/admin/infaq-zakat')}
            />

            {feedbackRow('TABUNG ZAKAT')}
          </CollapsibleSection>
        ) : null}

        {feedbackOnlySection('LAJNAH MUSLIMAT', 'Lajnah Muslimat (LM)')}

        {/*
          PIPIS ASET dimiliki oleh LAJNAH EKONOMI DAN ASET dan bukan oleh
          BENDAHARI, walaupun kedua-duanya menyentuh wang: yuran ialah hutang
          keahlian, PIPIS ialah dana aset. Dua department, dua kad.
        */}
        {pipisAccess.canView ? (
          <CollapsibleSection
            variant="plain"
            title="Lajnah Ekonomi & Aset (LEA)"
            count={3 + fbCount('LAJNAH EKONOMI DAN ASET')} alert={fbUnread('LAJNAH EKONOMI DAN ASET')}
            defaultOpen={openByDefault}>
            <ActionRow
              icon="business-outline"
              title="PIPIS ASET"
              subtitle={
                pipisAccess.canEdit
                  ? 'Semak sumbangan, rekod pelarasan, import fail dan eksport laporan'
                  : 'Semak sumbangan dan eksport laporan (paparan sahaja)'
              }
              onPress={() => router.push('/(app)/admin/pipis-list')}
            />

            <ActionRow
              icon="stats-chart-outline"
              title="Statistik PIPIS"
              subtitle="Kutipan mengikut bulan dan generasi, terkumpul vs baki"
              onPress={() => router.push('/(app)/admin/statistik-pipis')}
            />

            {/* Iklan perniagaan ahli — department yang sama (LAJNAH EKONOMI DAN ASET). */}
            <ActionRow
              icon="storefront-outline"
              title="Iklan Perniagaan"
              subtitle={
                pipisAccess.canEdit
                  ? 'Semak, lulus atau tolak iklan bisnes yang dihantar ahli'
                  : 'Lihat iklan bisnes yang menunggu semakan (paparan sahaja)'
              }
              onPress={() => router.push('/(app)/admin/semakan-iklan')}
            />

            {feedbackRow('LAJNAH EKONOMI DAN ASET')}
          </CollapsibleSection>
        ) : null}

        {/*
          Modul ahli dimiliki oleh JABATAN DATA & SUMBER MANUSIA, bukan oleh
          peranan Super Admin — jadi ia muncul untuk sesiapa yang memegang
          kebenaran department itu, termasuk admin biasa.
        */}
        {memberAccess.canView ? (
          <CollapsibleSection
            variant="plain"
            title="Jabatan Data & Sumber Manusia (JDSM)"
            count={(memberAccess.canEdit ? 5 : 4) + fbCount('JABATAN DATA & SUMBER MANUSIA')} alert={fbUnread('JABATAN DATA & SUMBER MANUSIA')}
            defaultOpen={openByDefault}>
            <ActionRow
              icon="people-outline"
              title="Senarai Ahli"
              subtitle={
                memberAccess.canEdit
                  ? 'Cari, semak dan sunting rekod ahli'
                  : 'Cari dan semak rekod ahli (paparan sahaja)'
              }
              onPress={() => router.push('/(app)/admin/ahli-list')}
            />

            <ActionRow
              icon="stats-chart-outline"
              title="Statistik Kelengkapan Data"
              subtitle="Peratus kelengkapan profil ahli mengikut kategori, eksport laporan"
              onPress={() => router.push('/(app)/admin/statistik-kelengkapan-data')}
            />

            <ActionRow
              icon="pulse-outline"
              title="Statistik Log Masuk"
              subtitle="Carta log masuk harian hingga tahunan, siapa log masuk dan log masuk terakhir ahli"
              onPress={() => router.push('/(app)/admin/statistik-login')}
            />

            <ActionRow
              icon="school-outline"
              title="Pencapaian Akademik"
              subtitle={
                memberAccess.canEdit
                  ? 'Tambah, sunting atau padam ahli pemegang PhD dan Sarjana (dinding kehormatan)'
                  : 'Lihat dinding kehormatan PhD dan Sarjana (paparan sahaja)'
              }
              onPress={() => router.push('/(app)/phd')}
            />

            {memberAccess.canEdit ? (
              <ActionRow
                icon="cloud-upload-outline"
                title="Muat Naik Ahli"
                subtitle="Import senarai ahli dari fail Excel"
                onPress={() => router.push('/(app)/admin/ahli-upload')}
              />
            ) : null}

            {feedbackRow('JABATAN DATA & SUMBER MANUSIA')}
          </CollapsibleSection>
        ) : null}

        {feedbackOnlySection('I-GEM', 'Ikhwan Generasi Muda (I-GEM)')}

        {/*
          Ketiga-tiga skrin ini menolak bukan-Super Admin dengan skrin "Tiada
          akses" mereka sendiri (`departments.tsx` termasuk — ia menyemak
          `isSuperAdmin()` sebelum memapar senarai). Kad disembunyikan supaya
          admin department tidak dihantar ke pintu yang pasti menolaknya.
        */}
        {superAdmin ? (
          <CollapsibleSection
            variant="plain"
            title="Super Admin"
            count={9}
            defaultOpen={openByDefault}>
            <ActionRow
              icon="business-outline"
              title="Department"
              subtitle="Tambah, aktif/nonaktif dan padam department"
              onPress={() => router.push('/(app)/admin/departments')}
            />

            <ActionRow
              icon="layers-outline"
              title="Generasi"
              subtitle="Tambah, aktif/nonaktif dan padam generasi"
              onPress={() => router.push('/(app)/admin/generasi')}
            />

            <ActionRow
              icon="school-outline"
              title="Senarai Sekolah"
              subtitle="Tambah, sunting, aktif/nonaktif dan padam sekolah (dropdown tab Pendidikan)"
              onPress={() => router.push('/(app)/admin/senarai-sekolah')}
            />

            <ActionRow
              icon="color-palette-outline"
              title="Tema Header"
              subtitle="Muat naik latar header Utama untuk perayaan dan hari jadi ahli"
              onPress={() => router.push('/(app)/admin/tema-header')}
            />

            <ActionRow
              icon="shield-outline"
              title="Urus Admin"
              subtitle="Lantik admin dan tetapkan kebenaran department"
              onPress={() => router.push('/(app)/admin/admins')}
            />

            <ActionRow
              icon="shield-checkmark-outline"
              title="Super Admin"
              subtitle="Lantik atau turunkan pangkat Super Admin"
              onPress={() => router.push('/(app)/admin/super-admins')}
            />

            <ActionRow
              icon="trash-outline"
              title="Permintaan Padam Akaun"
              subtitle="Permintaan ahli untuk memadam akaun dan data"
              onPress={() => router.push('/(app)/admin/permintaan-padam-akaun')}
            />

            {/*
              Bukan di bawah "Data & Sumber Manusia" walaupun ia menyentuh
              rekod ahli: operasi ini mencipta AKAUN secara pukal dengan kata
              laluan yang diketahui umum, dan itu keputusan peringkat
              organisasi, bukan kerja penyelenggaraan rekod.
            */}
            <ActionRow
              icon="chatbubble-ellipses-outline"
              title="Arkib Maklum Balas Lama"
              subtitle="Maklum balas sehala yang dihantar ahli sebelum sistem chat"
              onPress={() => router.push('/(app)/admin/app-feedback')}
            />

            <ActionRow
              icon="key-outline"
              title="Provision Akaun Ahli"
              subtitle="Cipta akaun log masuk untuk ahli yang belum ada akaun"
              onPress={() => router.push('/(app)/admin/provision-accounts')}
            />

            {/*
              Pasangan kepada Provision, dan di sebelahnya atas sebab yang sama:
              ia menetapkan kata laluan yang diketahui umum kepada ratusan akaun
              sekaligus. Provision menyentuh ahli yang BELUM ada akaun; yang ini
              menyentuh ahli yang ada akaun tetapi belum pernah masuk.
            */}
            <ActionRow
              icon="refresh-outline"
              title="Reset Akaun Belum Login"
              subtitle="Reset kata laluan dan tempoh untuk ahli yang belum berjaya log masuk kali pertama"
              onPress={() => router.push('/(app)/admin/bulk-reset-unlogged')}
            />

            <ActionRow
              icon="document-text-outline"
              title="Log Aktiviti Admin"
              subtitle="Jejak tindakan admin merentasi sistem — siapa, apa dan bila"
              onPress={() => router.push('/(app)/admin/activity-log')}
            />
          </CollapsibleSection>
        ) : null}

        {/*
          Admin tanpa sebarang kebenaran department masih melepasi guard
          `admin/_layout.tsx`, jadi hub boleh berakhir kosong — beritahu sebabnya
          dan bukan biarkan skrin lompang.
        */}
        {nothingAvailable ? (
          <EmptyState
            icon="lock-closed-outline"
            title="Tiada bahagian tersedia"
            description="Akaun anda belum diberikan kebenaran pada mana-mana department. Hubungi Super Admin untuk capaian."
          />
        ) : null}
        </>
        )}
      </View>
      </HubFocusProvider>
      </HubSearchProvider>
    </Screen>
  );
}
