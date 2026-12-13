import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { NoAccessScreen } from '@/components/no-access';
import { ProgramTahunBar } from '@/components/perkaderan-tahun-bar';
import { SaveShareButtons } from '@/components/save-share-buttons';
import { ScreenHeader } from '@/components/screen-header';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadingScreen } from '@/components/ui/loading-screen';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { TabBar } from '@/components/ui/tab-bar';
import { TextField } from '@/components/ui/text-field';
import { usePerkaderanMTAccess } from '@/lib/department-access';
import { toMalayErrorVerbose } from '@/lib/errors';
import { deliveryMessage, type DeliveryMode } from '@/lib/file-delivery';
import { useGoBack } from '@/lib/navigation';
import { downloadRanking3K, fetchRanking3K, rankRows, sekolahLabel, type RankingBaris, type RankingRow } from '@/lib/perkaderan-program';
import { usePerkaderanProgram } from '@/lib/perkaderan-tahun';
import { usePermissions } from '@/lib/permissions';
import { useColors } from '@/lib/theme';
import { useIsDesktop } from '@/lib/use-desktop';

const TINGKATAN_TAB = ['Tingkatan 5', 'Tingkatan 4', 'Tingkatan 3'];
const SEMUA = '__semua__';
/** Pingat untuk tiga kedudukan teratas (hanya bila ada mata). */
const PINGAT = ['#C9A227', '#9CA3AF', '#B0763C'];

type Kolum = { key: string; label: string; w?: number; flex?: number; center?: boolean };
const KOLUM: Kolum[] = [
  { key: 'rank', label: '#', w: 52, center: true },
  { key: 'nama', label: 'Nama', flex: 3 },
  { key: 'sekolah', label: 'Sekolah', flex: 2 },
  { key: 'kump', label: 'Kump.', w: 64, center: true },
  { key: 'usrah', label: 'Usrah', w: 84, center: true },
  { key: 'taq', label: 'TAQ', w: 72, center: true },
  { key: 'tampenor', label: 'Tampenor', w: 92, center: true },
  { key: 'qtc', label: 'QTC', w: 72, center: true },
  { key: 'mata', label: 'Mata', w: 84, center: true },
];
/** Lebar tetap di telefon (jadual boleh digeser mendatar). Di desktop nama dan sekolah mengisi ruang baki. */
const LEBAR_TELEFON: Record<string, number> = { nama: 200, sekolah: 170 };
const lebarTetap = (k: Kolum) => k.w ?? LEBAR_TELEFON[k.key] ?? 80;

function Sel({ k, desktop, children }: { k: Kolum; desktop: boolean; children: React.ReactNode }) {
  return (
    <View
      style={[
        desktop && k.flex ? { flex: k.flex, minWidth: 0 } : { width: lebarTetap(k) },
        { alignItems: k.center ? 'center' : 'flex-start', paddingRight: k.center ? 0 : 12 },
      ]}>
      {children}
    </View>
  );
}

function Kedudukan({ r }: { r: RankingBaris }) {
  if (r.rank <= 3 && r.mata > 0) {
    return (
      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: PINGAT[r.rank - 1], alignItems: 'center', justifyContent: 'center' }}>
        <Text className="text-xs font-bold text-white">{r.rank}</Text>
      </View>
    );
  }
  return <Text className="text-sm text-ink-muted">{r.rank}</Text>;
}

function Jadual({ rows, desktop }: { rows: RankingBaris[]; desktop: boolean }) {
  const colors = useColors();
  const lebar = KOLUM.reduce((n, k) => n + lebarTetap(k), 0) + 24;

  const isi = (
    <View style={desktop ? undefined : { width: lebar }}>
      <View className="flex-row items-center bg-primary px-3 py-3">
        {KOLUM.map((k) => (
          <Sel key={k.key} k={k} desktop={desktop}>
            <Text className="text-xs font-bold text-white">{k.label}</Text>
          </Sel>
        ))}
      </View>
      {rows.map((r, i) => (
        <View
          key={r.mad_u_id}
          className={`flex-row items-center border-t border-line px-3 ${desktop ? 'py-2.5' : 'py-2'} ${i % 2 === 1 ? 'bg-surface-muted' : 'bg-surface'}`}>
          <Sel k={KOLUM[0]!} desktop={desktop}>
            <Kedudukan r={r} />
          </Sel>
          <Sel k={KOLUM[1]!} desktop={desktop}>
            <Text className="text-sm font-semibold text-ink" numberOfLines={1}>
              {r.nama}
            </Text>
          </Sel>
          <Sel k={KOLUM[2]!} desktop={desktop}>
            <Text className="text-sm text-ink-muted" numberOfLines={1}>
              {sekolahLabel(r.sekolah)}
            </Text>
          </Sel>
          <Sel k={KOLUM[3]!} desktop={desktop}>
            <Text className="text-sm text-ink">{r.no_kumpulan ?? '-'}</Text>
          </Sel>
          <Sel k={KOLUM[4]!} desktop={desktop}>
            <Text className="text-sm text-ink">{r.usrah_hadir + '/' + r.usrah_jumlah}</Text>
          </Sel>
          {[r.taq, r.tampenor, r.qtc].map((hadir, n) => (
            <Sel key={n} k={KOLUM[5 + n]!} desktop={desktop}>
              {hadir ? <Ionicons name="checkmark-circle" size={20} color={colors.primary} /> : <Text className="text-sm text-ink-faint">-</Text>}
            </Sel>
          ))}
          <Sel k={KOLUM[8]!} desktop={desktop}>
            <View className="rounded-pill bg-primary-tint px-3 py-1">
              <Text className="text-sm font-bold text-primary">{r.mata}</Text>
            </View>
          </Sel>
        </View>
      ))}
    </View>
  );

  return (
    <View className="overflow-hidden rounded-card border border-line bg-surface">
      {desktop ? isi : <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator>{isi}</ScrollView>}
    </View>
  );
}

/**
 * Ranking penyertaan Tamrin 3K (rujukan Jawatankuasa Merit; kelayakan diputuskan oleh mereka) - admin Lajnah Perkaderan / Super Admin sahaja.
 * 1 item = 1 mata: setiap usrah dihadiri + TAQ + TAMPENOR + QTC. Data terus daripada kehadiran usrah naqib dan kehadiran tamrin
 * (RPC `perkaderan_ranking_3k`), jadi kumpulan/mad'u baharu masuk sendiri. Setiap tahun ada ranking sendiri (tahun program).
 */
export default function PerkaderanRankingScreen() {
  const goBack = useGoBack();
  const desktop = useIsDesktop();
  const { loading: permLoading, isSuperAdmin } = usePermissions();
  const { loading: accessLoading, canView } = usePerkaderanMTAccess();
  const allowed = isSuperAdmin() || canView;
  const ready = !permLoading && !accessLoading && allowed;

  const { programs, program, setProgramId, loading: programLoading, error: programError } = usePerkaderanProgram(ready);
  const programId = program?.id ?? null;

  const [tingkatan, setTingkatan] = useState<string>('Tingkatan 5');
  const [sekolah, setSekolah] = useState<string>(SEMUA);
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<RankingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'positive' | 'info' | 'negative'; message: string } | null>(null);
  const [exporting, setExporting] = useState<DeliveryMode | null>(null);

  const load = useCallback(async (id: string | null) => {
    setLoading(true);
    setError(null);
    try {
      setRows(await fetchRanking3K(null, id));
    } catch (caught) {
      setError(toMalayErrorVerbose(caught, 'Gagal memuatkan ranking.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ready && !programLoading) void load(programId);
  }, [load, programId, programLoading, ready]);

  // Satu tingkatan dikira kedudukannya sendiri; tapisan sekolah/carian hanya menyempitkan paparan (kedudukan kekal).
  const dalamTingkatan = useMemo(() => rankRows(rows.filter((r) => r.tingkatan === tingkatan)), [rows, tingkatan]);
  const bilTingkatan = useMemo(() => {
    const out = new Map<string, number>();
    for (const r of rows) out.set(r.tingkatan, (out.get(r.tingkatan) ?? 0) + 1);
    return out;
  }, [rows]);
  const senaraiSekolah = useMemo(() => {
    const out = new Map<string, number>();
    for (const r of dalamTingkatan) out.set(r.sekolah, (out.get(r.sekolah) ?? 0) + 1);
    return [...out.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [dalamTingkatan]);

  const q = search.trim().toLowerCase();
  // Menaip nama sekolah (atau awalan sesuatu perkataan dalam nama sekolah, sekurang-kurangnya 3 huruf) menyempitkan kepada
  // sekolah itu SAHAJA, bukan pelajar yang kebetulan bernama sama (cth "naim"). Selainnya padan nama atau sekolah.
  const sekolahCarian = useMemo(() => {
    if (q.length < 3) return null;
    const padan = senaraiSekolah
      .map(([nama]) => nama)
      .filter((nama) => {
        const l = nama.toLowerCase();
        return q.includes(' ') ? l.includes(q) : l.split(/\s+/).some((w) => w.startsWith(q));
      });
    return padan.length > 0 ? new Set(padan) : null;
  }, [q, senaraiSekolah]);
  const shown = useMemo(
    () =>
      dalamTingkatan.filter(
        (r) =>
          (sekolah === SEMUA || r.sekolah === sekolah) &&
          (sekolahCarian ? sekolahCarian.has(r.sekolah) : !q || r.nama.toLowerCase().includes(q) || r.sekolah.toLowerCase().includes(q)),
      ),
    [dalamTingkatan, sekolah, q, sekolahCarian],
  );

  // Apa yang dimuat turun = apa yang dipaparkan. Skop dalam nama fail: sekolah dipilih, atau sekolah tunggal yang dipadankan carian.
  const skop = useMemo(() => {
    if (sekolah !== SEMUA) return sekolah;
    const unik = new Set(shown.map((r) => r.sekolah));
    if (q && unik.size === 1) return [...unik][0]!;
    return q ? 'carian ' + q : 'semua sekolah';
  }, [sekolah, shown, q]);
  const skopTeks = sekolah !== SEMUA ? sekolahLabel(sekolah) : q ? 'carian "' + search.trim() + '"' : 'semua sekolah';

  const exportRanking = async (mode: DeliveryMode) => {
    if (exporting || shown.length === 0) return;
    setNotice(null);
    setExporting(mode);
    try {
      const report = await downloadRanking3K(shown, { tahun: program?.tahun ?? null, tingkatan, skop }, mode);
      setNotice({
        tone: report.result === 'cancelled' ? 'info' : 'positive',
        message: deliveryMessage(report.result, report.fileName, report.rows + " mad'u"),
      });
    } catch (caught) {
      setNotice({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal menjana fail.') });
    } finally {
      setExporting(null);
    }
  };

  if (permLoading || accessLoading) return <LoadingScreen />;
  if (!allowed) {
    return <NoAccessScreen title="Ranking Tamrin 3K" description="Hanya untuk admin Lajnah Perkaderan dan Super Admin." />;
  }

  return (
    <Screen padTop={false} wide>
      <ScreenHeader
        eyebrow="Perkaderan"
        title="Ranking Tamrin 3K"
        subtitle={(program ? program.nama + ' - ' : '') + shown.length + " mad'u"}
        onBackPress={goBack}
      />
      <View className={desktop ? 'gap-4 px-gutter pb-10 pt-5' : 'gap-4 px-gutter pb-10 pt-4'}>
        {programError ? <Notice tone="negative" message={programError} /> : null}
        {error ? <Notice tone="negative" message={error} /> : null}
        {notice ? <Notice tone={notice.tone} message={notice.message} /> : null}

        <ProgramTahunBar programs={programs} value={programId} onChange={setProgramId} />

        <TabBar
          value={tingkatan}
          options={TINGKATAN_TAB.map((t) => ({ value: t, label: t + ' (' + (bilTingkatan.get(t) ?? 0) + ')' }))}
          onChange={(t) => {
            setTingkatan(t);
            setSekolah(SEMUA);
          }}
        />

        {senaraiSekolah.length > 1 ? (
          <TabBar
            value={sekolah}
            options={[
              { value: SEMUA, label: 'Semua Sekolah (' + dalamTingkatan.length + ')' },
              ...senaraiSekolah.map(([nama, bil]) => ({ value: nama, label: sekolahLabel(nama) + ' (' + bil + ')' })),
            ]}
            onChange={setSekolah}
          />
        ) : null}

        <View className={desktop ? 'flex-row items-end gap-4' : 'gap-3'}>
          <View style={desktop ? { flex: 1 } : undefined}>
            <TextField label="Cari" placeholder="Nama atau sekolah" value={search} onChangeText={setSearch} />
          </View>
          <View style={desktop ? { minWidth: 320 } : undefined}>
            <SaveShareButtons
              kind="file"
              variant="secondary"
              disabled={shown.length === 0}
              webLabel={'Muat Turun Senarai (.xlsx) - ' + shown.length + " mad'u"}
              nativeCaption={'Ranking ' + tingkatan + ' - ' + skopTeks + ' (.xlsx)'}
              busy={exporting}
              onPress={(mode) => void exportRanking(mode)}
            />
          </View>
        </View>

        <Text className="text-xs text-ink-muted">
          1 item = 1 mata: setiap usrah dihadiri, ditambah TAQ, Tampenor dan QTC. Contoh 5 usrah + TAQ + QTC = 7 mata. Mata sama = kedudukan sama. Muat turun
          mengikut senarai yang dipaparkan: semua sekolah secara lalai, atau sekolah yang dipilih/ditaip.
        </Text>

        {loading || programLoading ? (
          <LoadingScreen />
        ) : !programId ? (
          <EmptyState icon="calendar-outline" title="Belum ada program" description="Cipta program tahun ini di Program & Tamrin dahulu." />
        ) : shown.length === 0 ? (
          <EmptyState icon="people-outline" title="Tiada mad'u" description="Tiada mad'u aktif untuk pilihan ini." />
        ) : (
          <Jadual rows={shown} desktop={desktop} />
        )}
      </View>
    </Screen>
  );
}
