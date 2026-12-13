import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { IjtimaDetailModal } from '@/components/ijtima-detail-modal';
import { NoAccessScreen } from '@/components/no-access';
import { SaveShareButtons } from '@/components/save-share-buttons';
import { ScreenHeader } from '@/components/screen-header';
import { LoadingScreen } from '@/components/ui/loading-screen';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { ToastBanner } from '@/components/ui/toast';
import { useGenerasiAccess } from '@/lib/department-access';
import { toMalayError, toMalayErrorVerbose } from '@/lib/errors';
import { deliveryMessage, type DeliveryMode } from '@/lib/file-delivery';
import { fetchIjtimaList, labelGenerasi, peratusHadir, type IjtimaReport } from '@/lib/ijtima';
import { downloadLaporanIG, laporanTerkini } from '@/lib/ijtima-laporan';
import { fetchGenerations } from '@/lib/members';
import { useGoBack } from '@/lib/navigation';
import { useColors } from '@/lib/theme';
import { useIsDesktop } from '@/lib/use-desktop';

type Bahagian = 'info' | 'galeri';

function hariIni(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
}

/** Tarikh padat: '11/2/2026', '11-12/2/2026', '30/1-1/2/2026' atau '30/12/2026-1/1/2027'. */
function tarikhRingkas(r: IjtimaReport): string {
  const [y1 = 0, m1 = 0, d1 = 0] = r.tarikh.split('-').map(Number);
  if (!r.tarikh_akhir || r.tarikh_akhir === r.tarikh) return d1 + '/' + m1 + '/' + y1;
  const [y2 = 0, m2 = 0, d2 = 0] = r.tarikh_akhir.split('-').map(Number);
  if (y1 !== y2) return d1 + '/' + m1 + '/' + y1 + '-' + d2 + '/' + m2 + '/' + y2;
  if (m1 !== m2) return d1 + '/' + m1 + '-' + d2 + '/' + m2 + '/' + y1;
  return d1 + '-' + d2 + '/' + m1 + '/' + y1;
}

/**
 * Laporan IG — admin LAJNAH PEMBANGUNAN GENERASI / Super Admin.
 * Satu baris setiap generasi: sudah / belum melaksanakan IG; bagi yang sudah, tarikh, tempat, kehadiran
 * ringkas, butang Info (maklumat penuh) dan Galeri (gambar). Butang bawah menjana laporan penuh Excel.
 */
export default function LaporanIGScreen() {
  const goBack = useGoBack();
  const router = useRouter();
  const colors = useColors();
  const desktop = useIsDesktop();
  const access = useGenerasiAccess();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reports, setReports] = useState<IjtimaReport[]>([]);
  const [semuaGenerasi, setSemuaGenerasi] = useState<string[]>([]);
  const [viewing, setViewing] = useState<{ report: IjtimaReport; bahagian: Bahagian } | null>(null);
  const [exporting, setExporting] = useState<DeliveryMode | null>(null);
  const [banner, setBanner] = useState<{ tone: 'positive' | 'info' | 'negative'; message: string } | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [rows, gens] = await Promise.all([fetchIjtimaList(), fetchGenerations().catch(() => [])]);
      setReports(rows);
      setSemuaGenerasi(gens.filter((g) => g.is_active).map((g) => g.code));
    } catch (caught) {
      setError(toMalayErrorVerbose(caught, 'Gagal memuatkan laporan IG.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (access.canView) void load();
    }, [access.canView, load]),
  );

  const { sudah, belum } = useMemo(() => {
    const terkini = laporanTerkini(reports);
    const kod = [...new Set([...semuaGenerasi, ...terkini.keys()])].sort();
    return {
      sudah: kod.filter((k) => terkini.has(k)).map((k) => ({ kod: k, report: terkini.get(k) as IjtimaReport })),
      belum: kod.filter((k) => !terkini.has(k)),
    };
  }, [reports, semuaGenerasi]);

  const lewat = (r: IjtimaReport) => String(Number(r.tarikh.slice(0, 4)) + 2) + r.tarikh.slice(4) < hariIni();

  const exportAll = useCallback(
    async (mode: DeliveryMode) => {
      if (exporting) return;
      setBanner(null);
      setExporting(mode);
      try {
        const out = await downloadLaporanIG(mode, semuaGenerasi, reports);
        setBanner({
          tone: out.result === 'cancelled' ? 'info' : 'positive',
          message: deliveryMessage(out.result, out.fileName, out.rows + ' laporan'),
        });
      } catch (caught) {
        setBanner({ tone: 'negative', message: toMalayError(caught, 'Gagal menjana laporan IG.') });
      } finally {
        setExporting(null);
      }
    },
    [exporting, reports, semuaGenerasi],
  );

  if (access.loading) return <LoadingScreen />;
  if (!access.canView) {
    return <NoAccessScreen title="Laporan IG" description="Laporan IG memerlukan kebenaran melihat pada LAJNAH PEMBANGUNAN GENERASI." />;
  }
  if (loading) return <LoadingScreen />;

  const Butang = ({ label, ikon, onPress, mati }: { label: string; ikon: 'document-text-outline' | 'images-outline'; onPress: () => void; mati?: boolean }) => (
    <Pressable
      accessibilityRole="button"
      disabled={mati}
      onPress={onPress}
      hitSlop={6}
      className={`flex-row items-center rounded-pill border border-line px-2 py-1 ${mati ? 'opacity-40' : 'active:opacity-60'}`}
      style={{ gap: 3 }}>
      <Ionicons name={ikon} size={12} color={colors.primary} />
      <Text className="text-[11px] font-semibold text-primary">{label}</Text>
    </Pressable>
  );

  return (
    <>
      <Screen padTop={false}>
        <ScreenHeader eyebrow="Lajnah Pembangunan Generasi" title="Laporan IG" subtitle="Ijtima' Generasi" onBackPress={goBack} />

        <View className="gap-3 px-gutter pb-8 pt-2">
          {error ? <Notice tone="negative" message={error} /> : null}
          {banner ? <ToastBanner tone={banner.tone} message={banner.message} /> : null}

          <View className="gap-2">
            <View className="gap-1">
              <Text className="text-xs font-semibold text-ink">Sudah melaksanakan ({sudah.length})</Text>
              <View className="flex-row flex-wrap" style={{ gap: 4 }}>
                {sudah.map(({ kod }) => (
                  <View key={kod} className="rounded-pill bg-primary-soft px-2.5 py-0.5">
                    <Text className="text-xs font-bold text-primary">{labelGenerasi(kod)}</Text>
                  </View>
                ))}
              </View>
            </View>
            <View className="gap-1">
              <Text className="text-xs font-semibold text-ink">Belum melaksanakan ({belum.length})</Text>
              <View className="flex-row flex-wrap" style={{ gap: 4 }}>
                {belum.map((kod) => (
                  <View key={kod} className="rounded-pill border border-line bg-surface px-2.5 py-0.5">
                    <Text className="text-xs font-semibold text-ink">{labelGenerasi(kod)}</Text>
                  </View>
                ))}
              </View>
            </View>
          </View>

          {sudah.length > 0 ? (
            <View className="overflow-hidden rounded-field border border-line bg-surface">
              <View className="flex-row items-center bg-background px-3 py-1.5">
                <Text className="text-xs font-semibold text-ink-muted" style={{ width: 44 }}>Gen.</Text>
                <Text className="flex-1 text-xs font-semibold text-ink-muted">Tarikh</Text>
                <Text className="text-xs font-semibold text-ink-muted" style={{ width: desktop ? 96 : 52 }}>Hadir</Text>
                <Text className="text-xs font-semibold text-ink-muted" style={{ width: 118 }}>{''}</Text>
              </View>
              {sudah.map(({ kod, report }) => {
                const peratus = peratusHadir(report);
                return (
                  <View key={kod} className="flex-row items-center border-t border-line px-3 py-1.5">
                    <Text className="text-sm font-bold text-ink" style={{ width: 44 }}>{labelGenerasi(kod)}</Text>
                    <Text className={`flex-1 text-xs ${lewat(report) ? 'text-warn' : 'text-ink'}`} numberOfLines={1}>
                      {tarikhRingkas(report)}
                    </Text>
                    <Text className="text-xs font-semibold text-ink" style={{ width: desktop ? 96 : 52 }}>
                      {report.bil_hadir}/{report.bil_ahli}
                      {desktop && peratus !== null ? <Text className="font-normal text-ink-muted"> · {peratus}%</Text> : null}
                    </Text>
                    <View className="flex-row" style={{ width: 118, gap: 4 }}>
                      <Butang label="Info" ikon="document-text-outline" onPress={() => setViewing({ report, bahagian: 'info' })} />
                      <Butang label="Galeri" ikon="images-outline" mati={report.jumlah_gambar === 0} onPress={() => setViewing({ report, bahagian: 'galeri' })} />
                    </View>
                  </View>
                );
              })}
            </View>
          ) : (
            <Text className="text-sm text-ink-muted">Belum ada laporan IG.</Text>
          )}

          <SaveShareButtons
            kind="file"
            variant="secondary"
            webLabel="Jana Laporan Penuh (Excel)"
            nativeCaption="Laporan IG semua generasi (.xlsx)"
            busy={exporting}
            onPress={(mode) => void exportAll(mode)}
          />
        </View>
      </Screen>

      <IjtimaDetailModal
        report={viewing?.report ?? null}
        bahagian={viewing?.bahagian ?? 'semua'}
        onClose={() => setViewing(null)}
        onChanged={() => void load()}
        onEdit={(report) => {
          setViewing(null);
          router.push({ pathname: '/(app)/ijtima-borang', params: { id: report.id } } as never);
        }}
      />
    </>
  );
}
