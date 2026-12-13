import { View } from 'react-native';

import { NoAccessScreen } from '@/components/no-access';
import { AnalisaPanels } from '@/components/perkaderan-analisa-panels';
import { ProgramTahunBar } from '@/components/perkaderan-tahun-bar';
import { ScreenHeader } from '@/components/screen-header';
import { LoadingScreen } from '@/components/ui/loading-screen';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { usePerkaderanUsrahAccess } from '@/lib/department-access';
import { useGoBack } from '@/lib/navigation';
import { usePerkaderanProgram } from '@/lib/perkaderan-tahun';
import { useIsDesktop } from '@/lib/use-desktop';

/**
 * Analisa Usrah — skrin sendiri untuk Jabatan Usrah (paparan SAMA dengan tab "Analisa Usrah" dalam
 * Statistik Perkaderan MT; kedua-dua memakai `AnalisaPanels`, jadi angka sentiasa serupa).
 * Tahun diambil daripada program (satu setiap tahun).
 */
export default function PerkaderanAnalisaScreen() {
  const goBack = useGoBack();
  const desktop = useIsDesktop();
  const access = usePerkaderanUsrahAccess();
  const { programs, program, setProgramId, error } = usePerkaderanProgram(access.canView);

  if (access.loading) return <LoadingScreen />;
  if (!access.canView) {
    return <NoAccessScreen title="Analisa Usrah" description="Analisa usrah khusus untuk admin Lajnah Perkaderan - Jabatan Usrah atau MT." />;
  }

  return (
    <Screen padTop={false} wide>
      <ScreenHeader
        eyebrow="Perkaderan"
        title="Analisa Usrah"
        subtitle="Liputan bulan dan kehadiran setiap kumpulan"
        onBackPress={goBack}
      />
      <View className={desktop ? 'gap-4 px-gutter pb-10 pt-5' : 'gap-4 px-gutter pb-10 pt-4'}>
        {error ? <Notice tone="negative" message={error} /> : null}
        <ProgramTahunBar programs={programs} value={program?.id ?? null} onChange={setProgramId} />
        <AnalisaPanels program={program} />
      </View>
    </Screen>
  );
}
