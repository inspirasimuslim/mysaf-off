import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { IjtimaDetailModal } from '@/components/ijtima-detail-modal';
import { NoAccessScreen } from '@/components/no-access';
import { ScreenHeader } from '@/components/screen-header';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadingScreen } from '@/components/ui/loading-screen';
import { Notice } from '@/components/ui/notice';
import { PickerField } from '@/components/ui/picker-field';
import { Screen } from '@/components/ui/screen';
import { Segmented } from '@/components/ui/segmented';
import { TextField } from '@/components/ui/text-field';
import { useGenerasiAccess } from '@/lib/department-access';
import { toMalayErrorVerbose } from '@/lib/errors';
import { fmtDate } from '@/lib/format-date';
import { fetchIjtimaList, labelGenerasi, peratusHadir, tarikhIG, type IjtimaReport } from '@/lib/ijtima';
import { fetchGenerations } from '@/lib/members';
import { useGoBack } from '@/lib/navigation';
import { useColors } from '@/lib/theme';

type SortKey = 'tarikh' | 'generasi' | 'hadir' | 'gambar';

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'tarikh', label: 'Tarikh' },
  { value: 'generasi', label: 'Generasi' },
  { value: 'hadir', label: 'Hadir %' },
  { value: 'gambar', label: 'Gambar' },
];

/** 'YYYY-MM-DD' hari ini (waktu peranti) untuk semakan IG lewat. */
function hariIni(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
}

/**
 * Rumusan Ijtima' Generasi (IG) — admin LAJNAH PEMBANGUNAN GENERASI / Super Admin.
 * Semua laporan IG, boleh disusun/ditapis; ketik untuk butiran penuh + gambar (Google Drive).
 */
export default function RumusanIGScreen() {
  const goBack = useGoBack();
  const router = useRouter();
  const colors = useColors();
  const access = useGenerasiAccess();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reports, setReports] = useState<IjtimaReport[]>([]);
  const [semuaGenerasi, setSemuaGenerasi] = useState<string[]>([]);
  const [viewing, setViewing] = useState<IjtimaReport | null>(null);

  const [cari, setCari] = useState('');
  const [tapisGenerasi, setTapisGenerasi] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>('tarikh');
  const [menurun, setMenurun] = useState(true);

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

  const dipaparkan = useMemo(() => {
    const kata = cari.trim().toLowerCase();
    const ditapis = reports.filter(
      (r) =>
        (!tapisGenerasi || r.generasi === tapisGenerasi) &&
        (!kata || (r.lokasi + ' ' + r.nama_pelapor + ' ' + r.generasi + ' ' + r.tempoh).toLowerCase().includes(kata)),
    );
    const nilai = (r: IjtimaReport): number | string => {
      if (sortKey === 'generasi') return r.generasi;
      if (sortKey === 'hadir') return peratusHadir(r) ?? -1;
      if (sortKey === 'gambar') return r.jumlah_gambar;
      return r.tarikh;
    };
    return [...ditapis].sort((a, b) => {
      const x = nilai(a);
      const y = nilai(b);
      const cmp = x < y ? -1 : x > y ? 1 : 0;
      return menurun ? -cmp : cmp;
    });
  }, [reports, cari, tapisGenerasi, sortKey, menurun]);

  const ringkasan = useMemo(() => {
    const terakhir = new Map<string, string>();
    for (const r of reports) {
      const semasa = terakhir.get(r.generasi);
      if (!semasa || r.tarikh > semasa) terakhir.set(r.generasi, r.tarikh);
    }
    const hari = hariIni();
    const belum = semuaGenerasi.filter((g) => !terakhir.has(g));
    const lewat = [...terakhir.entries()]
      .filter(([, tarikh]) => String(Number(tarikh.slice(0, 4)) + 2) + tarikh.slice(4) < hari)
      .map(([g]) => g)
      .sort();
    const peratus = reports.map(peratusHadir).filter((p): p is number => p !== null);
    const purata = peratus.length ? Math.round(peratus.reduce((a, b) => a + b, 0) / peratus.length) : null;
    return {
      melapor: terakhir.size,
      jumlahGenerasi: semuaGenerasi.length,
      belum,
      lewat,
      purata,
      gambar: reports.reduce((n, r) => n + r.jumlah_gambar, 0),
    };
  }, [reports, semuaGenerasi]);

  if (access.loading) return <LoadingScreen />;
  if (!access.canView) {
    return (
      <NoAccessScreen
        title="Rumusan IG"
        description="Rumusan IG memerlukan kebenaran melihat pada LAJNAH PEMBANGUNAN GENERASI."
      />
    );
  }
  if (loading) return <LoadingScreen />;

  const generasiPilihan = [...new Set(reports.map((r) => r.generasi))].sort().map((g) => ({ value: g, label: labelGenerasi(g) }));

  return (
    <>
      <Screen padTop={false}>
        <ScreenHeader eyebrow="Lajnah Pembangunan Generasi" title="Rumusan IG" subtitle="Laporan Ijtima' Generasi" onBackPress={goBack} />

        <View className="gap-4 px-gutter pb-10 pt-4">
          {error ? <Notice tone="negative" message={error} /> : null}

          <Card className="gap-2">
            <Text className="text-base font-semibold text-ink">
              {reports.length} laporan · {ringkasan.melapor} daripada {ringkasan.jumlahGenerasi} generasi pernah melapor
            </Text>
            <Text className="text-sm text-ink-muted">
              Purata kehadiran {ringkasan.purata !== null ? ringkasan.purata + '%' : '-'} · {ringkasan.gambar} gambar
            </Text>
            {ringkasan.lewat.length > 0 ? (
              <Text className="text-sm text-warn">IG lebih 2 tahun lalu: {ringkasan.lewat.map(labelGenerasi).join(', ')}</Text>
            ) : null}
            {ringkasan.belum.length > 0 ? (
              <Text className="text-sm text-ink-muted">Belum ada laporan dalam sistem: {ringkasan.belum.map(labelGenerasi).join(', ')}</Text>
            ) : null}
          </Card>

          <TextField label="Cari" value={cari} onChangeText={setCari} placeholder="Lokasi, pelapor atau generasi" />
          <PickerField
            label="Generasi"
            value={tapisGenerasi}
            options={generasiPilihan}
            onChange={setTapisGenerasi}
            placeholder="Semua generasi"
            clearable
            clearLabel="Semua generasi"
          />
          <View className="gap-2">
            <Segmented label="Susun mengikut" value={sortKey} options={SORT_OPTIONS} onChange={setSortKey} compact />
            <Pressable
              accessibilityRole="button"
              onPress={() => setMenurun((v) => !v)}
              className="flex-row items-center gap-1.5 self-start py-1 active:opacity-70">
              <Ionicons name={menurun ? 'arrow-down' : 'arrow-up'} size={16} color={colors.primary} />
              <Text className="text-sm font-medium text-primary">{menurun ? 'Tertinggi/terkini dahulu' : 'Terendah/terawal dahulu'}</Text>
            </Pressable>
          </View>

          {dipaparkan.length === 0 ? (
            <EmptyState
              icon="document-text-outline"
              title={reports.length === 0 ? 'Belum ada laporan IG' : 'Tiada padanan'}
              description={reports.length === 0 ? 'Laporan akan muncul di sini selepas Rais/Raisah generasi menghantarnya.' : 'Cuba ubah carian atau tapisan.'}
            />
          ) : (
            dipaparkan.map((report) => {
              const peratus = peratusHadir(report);
              return (
                <Pressable key={report.id} accessibilityRole="button" onPress={() => setViewing(report)} className="active:opacity-70">
                  <Card className="gap-1.5">
                    <View className="flex-row items-center justify-between">
                      <Text className="text-base font-semibold text-ink">
                        IG {labelGenerasi(report.generasi)} · {tarikhIG(report)}
                      </Text>
                      <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
                    </View>
                    <Text className="text-sm text-ink-muted" numberOfLines={1}>
                      {report.lokasi}
                    </Text>
                    <Text className="text-sm text-ink-muted">
                      Hadir {report.bil_hadir}/{report.bil_ahli}
                      {peratus !== null ? ' (' + peratus + '%)' : ''} · {report.jumlah_gambar} gambar
                    </Text>
                    <Text className="text-xs text-ink-muted">
                      Pelapor: {report.nama_pelapor} · dihantar {fmtDate(report.created_at)}
                    </Text>
                  </Card>
                </Pressable>
              );
            })
          )}
        </View>
      </Screen>

      <IjtimaDetailModal
        report={viewing}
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
