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
import { fmtDate } from '@/lib/format-date';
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

/** Tarikh ringkas: '13-12-2026' atau '13-12-2026 – 14-12-2026'. */
function tarikhRingkas(r: IjtimaReport): string {
  return !r.tarikh_akhir || r.tarikh_akhir === r.tarikh ? fmtDate(r.tarikh) : fmtDate(r.tarikh) + ' – ' + fmtDate(r.tarikh_akhir);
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
    const bilangan = new Map<string, number>();
    for (const r of reports) bilangan.set(r.generasi, (bilangan.get(r.generasi) ?? 0) + 1);
    return {
      sudah: kod.filter((k) => terkini.has(k)).map((k) => ({ kod: k, report: terkini.get(k) as IjtimaReport, bilangan: bilangan.get(k) ?? 1 })),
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
      className={`flex-row items-center rounded-pill border border-line px-3 py-1.5 ${mati ? 'opacity-40' : 'active:opacity-60'}`}
      style={{ gap: 5 }}>
      <Ionicons name={ikon} size={14} color={colors.primary} />
      <Text className="text-xs font-semibold text-primary">{label}</Text>
    </Pressable>
  );

  return (
    <>
      <Screen padTop={false}>
        <ScreenHeader eyebrow="Lajnah Pembangunan Generasi" title="Laporan IG" subtitle="Ijtima' Generasi" onBackPress={goBack} />

        <View className="gap-4 px-gutter pb-10 pt-3">
          {error ? <Notice tone="negative" message={error} /> : null}
          {banner ? <ToastBanner tone={banner.tone} message={banner.message} /> : null}

          <Text className="text-sm text-ink-muted">
            <Text className="font-semibold text-ink">{sudah.length} sudah</Text>
            {' melaksanakan  ·  '}
            <Text className="font-semibold text-ink">{belum.length} belum</Text>
          </Text>

          {sudah.length > 0 ? (
            <View className="gap-1.5">
              <Text className="text-xs font-semibold text-ink-muted">SUDAH MELAKSANAKAN</Text>
              <View className="overflow-hidden rounded-field border border-line bg-surface">
                {sudah.map(({ kod, report, bilangan }, index) => {
                  const peratus = peratusHadir(report);
                  return (
                    <View key={kod} className={`px-3 py-2.5 ${index > 0 ? 'border-t border-line' : ''}`} style={{ gap: 6 }}>
                      <View className="flex-row items-center justify-between">
                        <View className="flex-row items-center" style={{ gap: 8 }}>
                          <Text className="text-base font-bold text-ink">{labelGenerasi(kod)}</Text>
                          {bilangan > 1 ? <Text className="text-xs text-ink-muted">{bilangan} IG</Text> : null}
                          {lewat(report) ? <Text className="text-xs font-medium text-warn">lebih 2 tahun</Text> : null}
                        </View>
                        <Text className="text-sm font-semibold text-ink">
                          {report.bil_hadir}/{report.bil_ahli}
                          <Text className="font-normal text-ink-muted"> hadir{peratus !== null ? ' · ' + peratus + '%' : ''}</Text>
                        </Text>
                      </View>
                      <Text className="text-xs text-ink-muted" numberOfLines={desktop ? 1 : 2}>
                        {tarikhRingkas(report)}  ·  {report.lokasi}
                      </Text>
                      <View className="flex-row" style={{ gap: 8 }}>
                        <Butang label="Info" ikon="document-text-outline" onPress={() => setViewing({ report, bahagian: 'info' })} />
                        <Butang
                          label={'Galeri' + (report.jumlah_gambar > 0 ? ' (' + report.jumlah_gambar + ')' : '')}
                          ikon="images-outline"
                          mati={report.jumlah_gambar === 0}
                          onPress={() => setViewing({ report, bahagian: 'galeri' })}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          ) : null}

          {belum.length > 0 ? (
            <View className="gap-1.5">
              <Text className="text-xs font-semibold text-ink-muted">BELUM MELAKSANAKAN</Text>
              <View className="flex-row flex-wrap" style={{ gap: 6 }}>
                {belum.map((kod) => (
                  <View key={kod} className="rounded-pill border border-line bg-surface px-3 py-1.5">
                    <Text className="text-sm font-semibold text-ink">{labelGenerasi(kod)}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {sudah.length === 0 && belum.length === 0 ? <Text className="text-sm text-ink-muted">Tiada generasi aktif.</Text> : null}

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
