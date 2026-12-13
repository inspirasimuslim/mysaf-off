import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { NoAccessScreen } from '@/components/no-access';
import { SaveShareButtons } from '@/components/save-share-buttons';
import { ScreenHeader } from '@/components/screen-header';
import { Panel, SummaryStrip } from '@/components/stat-charts';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadingScreen } from '@/components/ui/loading-screen';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { usePerkaderanMTAccess } from '@/lib/department-access';
import { toMalayErrorVerbose } from '@/lib/errors';
import { deliveryMessage, type DeliveryMode } from '@/lib/file-delivery';
import { useGoBack } from '@/lib/navigation';
import {
  analisaResult,
  downloadPerkaderanResult,
  fetchPerkaderanResult,
  tingkatanPendek,
  type PerkaderanResult,
  type ResultAnalisa,
} from '@/lib/perkaderan-result';
import { usePermissions } from '@/lib/permissions';

const fmt = (v: number | null) => (v === null ? '—' : (v * 100).toFixed(1) + '%');

const COLS = [
  { label: 'Sekolah', w: 150 },
  { label: 'Ting.', w: 44 },
  { label: 'Kump.', w: 48 },
  { label: "Mad'u", w: 52 },
  { label: 'Sesi', w: 44 },
  { label: 'Liputan bulan', w: 90 },
  { label: 'Hadir (sesi)', w: 84 },
  { label: "Hadir (mad'u)", w: 92 },
  { label: 'Tamrin', w: 66 },
  { label: '<50%', w: 52 },
];

function Cell({ w, strong, children }: { w: number; strong?: boolean; children: string }) {
  return (
    <Text style={{ width: w }} className={'pr-2 text-xs ' + (strong ? 'font-bold text-ink' : 'text-ink')}>
      {children}
    </Text>
  );
}

/**
 * Result Perkaderan untuk Jawatankuasa Merit — admin Lajnah Perkaderan / Super Admin sahaja.
 * Skrin ini ringkasan; analisis penuh (setiap mad'u, kumpulan bersama naqibnya, sesi, tamrin, kualiti data) ada dalam fail Excel.
 * Sistem hanya memantau dan menyediakan data: kelayakan Tamrin 3K diputuskan Jawatankuasa Merit.
 */
export default function PerkaderanResultScreen() {
  const goBack = useGoBack();
  const { loading: permLoading, isSuperAdmin } = usePermissions();
  const { loading: accessLoading, canView } = usePerkaderanMTAccess();
  const allowed = isSuperAdmin() || canView;

  const [raw, setRaw] = useState<PerkaderanResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'positive' | 'info' | 'negative'; message: string } | null>(null);
  const [exporting, setExporting] = useState<DeliveryMode | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRaw(await fetchPerkaderanResult());
    } catch (caught) {
      setError(toMalayErrorVerbose(caught, 'Gagal memuatkan result.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!permLoading && !accessLoading && allowed) void load();
  }, [accessLoading, allowed, load, permLoading]);

  const a: ResultAnalisa | null = useMemo(() => (raw ? analisaResult(raw) : null), [raw]);

  const exportReport = async (mode: DeliveryMode) => {
    if (!raw || exporting) return;
    setNotice(null);
    setExporting(mode);
    try {
      const report = await downloadPerkaderanResult(raw, mode);
      setNotice({
        tone: report.result === 'cancelled' ? 'info' : 'positive',
        message: deliveryMessage(report.result, report.fileName, report.rows + " mad'u"),
      });
    } catch (caught) {
      setNotice({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal menjana fail Excel.') });
    } finally {
      setExporting(null);
    }
  };

  if (permLoading || accessLoading) return <LoadingScreen />;
  if (!allowed) return <NoAccessScreen title="Result Perkaderan" description="Hanya untuk admin Lajnah Perkaderan dan Super Admin." />;

  const k = a?.keseluruhan;
  const perhatian = (a?.kumpulan ?? []).filter((g) => g.bendera.length > 0);

  return (
    <Screen padTop={false}>
      <ScreenHeader title="Result Perkaderan" onBackPress={goBack} />
      <View className="gap-4 px-gutter pb-10">
        {error ? <Notice tone="negative" message={error} /> : null}
        {notice ? <Notice tone={notice.tone} message={notice.message} /> : null}
        {loading ? <LoadingScreen /> : null}

        {!loading && a && k && k.kumpulan === 0 ? (
          <EmptyState icon="stats-chart-outline" title="Belum ada data" description="Result muncul selepas kumpulan usrah sekolah dicipta dan sesi direkod." />
        ) : null}

        {!loading && a && k && k.kumpulan > 0 ? (
          <>
            <Text className="text-sm text-ink-muted">
              Untuk Jawatankuasa Merit. Sistem hanya memantau usrah dan kehadiran serta menyediakan data; kelayakan Tamrin 3K diputuskan oleh Jawatankuasa Merit.
            </Text>

            <SummaryStrip
              items={[
                { value: String(k.kumpulan), label: 'kumpulan' },
                { value: String(k.madu), label: "mad'u" },
                { value: String(k.naqib), label: 'naqib' },
                { value: String(k.sesi), label: 'sesi' },
                { value: fmt(k.kehadiran_madu), label: "kehadiran mad'u" },
                { value: fmt(k.liputan), label: 'liputan bulan' },
                { value: fmt(k.tamrin), label: 'kehadiran tamrin' },
              ]}
            />

            <SaveShareButtons
              kind="file"
              variant="primary"
              webLabel="Muat Turun Result (Excel)"
              nativeCaption="Result Perkaderan untuk Jawatankuasa Merit (.xlsx)"
              busy={exporting}
              onPress={(mode) => void exportReport(mode)}
            />
            <Text className="text-xs text-ink-muted">
              Fail Excel ada 9 helaian: Ringkasan, Kumpulan, Naqib, Mad'u (dengan band, kedudukan dalam tingkatan dan persentil), Sesi, Tamrin, Ujian, Kualiti Data dan Nota & Takrif. Fail mengandungi nama pelajar bawah 18 tahun: kongsi hanya dengan Jawatankuasa Merit.
            </Text>

            <Panel title="Mengikut sekolah dan tingkatan" caption="Dua sumber kehadiran: laporan sesi (kumpulan) dan data nama (mad'u). Lihat Nota dalam Excel." full>
              <ScrollView horizontal showsHorizontalScrollIndicator>
                <View style={{ minWidth: 700 }}>
                  <View className="flex-row border-b border-line pb-2">
                    {COLS.map((c) => (
                      <Text key={c.label} style={{ width: c.w }} className="text-xs font-semibold text-ink-muted">
                        {c.label}
                      </Text>
                    ))}
                  </View>
                  {a.ringkasan.map((x) => (
                    <View key={x.sekolah + x.tingkatan} className="flex-row border-b border-line py-2">
                      <Cell w={COLS[0]!.w} strong>{x.sekolah}</Cell>
                      <Cell w={COLS[1]!.w}>{tingkatanPendek(x.tingkatan)}</Cell>
                      <Cell w={COLS[2]!.w}>{String(x.kumpulan)}</Cell>
                      <Cell w={COLS[3]!.w}>{String(x.madu)}</Cell>
                      <Cell w={COLS[4]!.w}>{String(x.sesi)}</Cell>
                      <Cell w={COLS[5]!.w}>{fmt(x.liputan)}</Cell>
                      <Cell w={COLS[6]!.w}>{fmt(x.kehadiran_laporan)}</Cell>
                      <Cell w={COLS[7]!.w}>{fmt(x.kehadiran_madu)}</Cell>
                      <Cell w={COLS[8]!.w}>{fmt(x.tamrin)}</Cell>
                      <Cell w={COLS[9]!.w}>{String(x.bawah_50)}</Cell>
                    </View>
                  ))}
                </View>
              </ScrollView>
            </Panel>

            <Panel title="Perlu perhatian" caption={perhatian.length + ' kumpulan dengan bendera'} full>
              {perhatian.length === 0 ? (
                <Text className="text-sm text-ink-muted">Tiada kumpulan yang dibenderakan.</Text>
              ) : (
                <View className="gap-2">
                  {perhatian.slice(0, 15).map((g) => (
                    <View key={g.group_id} className="gap-0.5 border-b border-line pb-2">
                      <Text className="text-sm font-semibold text-ink">
                        {g.sekolah} · {tingkatanPendek(g.tingkatan)} · K{g.no_kumpulan ?? '?'}
                      </Text>
                      <Text className="text-xs text-ink-muted">
                        {g.naqib_senarai.length === 0
                          ? 'Tiada naqib'
                          : g.naqib_senarai.map((n) => n.nama + (n.peranan === 'Utama' ? '' : ' (' + n.peranan.toLowerCase() + ')')).join(' & ')}
                      </Text>
                      <Text className="text-xs text-ink">{g.bendera.join(' · ')}</Text>
                    </View>
                  ))}
                  {perhatian.length > 15 ? <Text className="text-xs text-ink-muted">Dan {perhatian.length - 15} lagi dalam fail Excel (helaian Kumpulan).</Text> : null}
                </View>
              )}
            </Panel>

            <Panel title="Kualiti data" caption="Perkara yang boleh menjejaskan ketepatan angka" full>
              {a.masalah.length === 0 ? (
                <Text className="text-sm text-ink-muted">Tiada isu dikesan.</Text>
              ) : (
                <View className="gap-3">
                  {a.masalah.map((m) => (
                    <View key={m.kategori} className="gap-0.5">
                      <Text className="text-sm font-semibold text-ink">
                        {m.kategori} ({m.bilangan})
                      </Text>
                      <Text className="text-xs text-ink-muted">{m.butiran}</Text>
                    </View>
                  ))}
                </View>
              )}
            </Panel>
          </>
        ) : null}
      </View>
    </Screen>
  );
}
