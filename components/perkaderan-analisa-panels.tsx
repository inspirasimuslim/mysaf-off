import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';

import { SaveShareButtons } from '@/components/save-share-buttons';
import { MonthColumns, Panel, SummaryStrip, ValueBars } from '@/components/stat-charts';
import { Notice } from '@/components/ui/notice';
import { toMalayErrorVerbose } from '@/lib/errors';
import { deliveryMessage, type DeliveryMode } from '@/lib/file-delivery';
import {
  type AnalisaKumpulan,
  type AnalisaUsrah,
  downloadAnalisaUsrah,
  fetchAnalisaUsrah,
  pct,
  type PerkaderanProgram,
  sekolahLabel,
} from '@/lib/perkaderan-program';
import { useColors } from '@/lib/theme';

const COLS = [
  { key: 'k', label: 'Kump.', w: 56 },
  { key: 'n', label: 'Naqib', w: 220 },
  { key: 'm', label: "Mad'u", w: 56 },
  { key: 's', label: 'Sesi', w: 100 },
  { key: 'l', label: 'Liputan bulan', w: 110 },
  { key: 'h', label: 'Kehadiran', w: 110 },
  { key: 't', label: 'Sesi terakhir', w: 100 },
];

const fmt = (v: number | null) => (v == null ? '-' : Math.round(v) + '%');

function Cell({ w, strong, children }: { w: number; strong?: boolean; children: string }) {
  return (
    <Text style={{ width: w }} className={'pr-2 text-xs ' + (strong ? 'font-bold text-ink' : 'text-ink')}>
      {children}
    </Text>
  );
}

const lebarPenuh = { width: '100%' } as const;

/**
 * Analisa Usrah satu tahun (program). Liputan = bulan yang ada sesi / bulan sepatutnya (sasaran sebulan sekali, dikira dari bulan
 * kumpulan dicipta). Kehadiran = mad'u hadir / peluang hadir. Dipaparkan sebagai panel dalam Statistik Perkaderan.
 */
export function AnalisaPanels({ program }: { program: PerkaderanProgram | null }) {
  const colors = useColors();
  const programId = program?.id ?? null;
  const tahun = program?.tahun ?? new Date().getFullYear();

  const [data, setData] = useState<AnalisaUsrah | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'positive' | 'info' | 'negative'; message: string } | null>(null);
  const [exporting, setExporting] = useState<DeliveryMode | null>(null);

  const load = useCallback(async () => {
    if (!programId) {
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setData(await fetchAnalisaUsrah(null, null, programId));
    } catch (caught) {
      setError(toMalayErrorVerbose(caught, 'Gagal memuatkan analisa.'));
    } finally {
      setLoading(false);
    }
  }, [programId]);

  useEffect(() => {
    void load();
  }, [load]);

  const k = useMemo(() => data?.kumpulan ?? [], [data]);

  const ringkas = useMemo(() => {
    const sum = (f: (x: AnalisaKumpulan) => number) => k.reduce((a, x) => a + f(x), 0);
    return {
      sesi: sum((x) => x.sesi),
      liputan: pct(sum((x) => x.bulan_ada), sum((x) => x.bulan_sepatutnya)),
      kehadiran: pct(sum((x) => x.hadir), sum((x) => x.peluang)),
    };
  }, [k]);

  // 12 lajur Jan-Dis; bulan tanpa kumpulan "sepatutnya" (belum tiba) dibiarkan kosong.
  // Bulan yang sedang berjalan (waktu Malaysia) TIDAK dilukis: hanya kumpulan yang sudah ada sesi dikira
  // sebagai "sepatutnya" pada bulan itu, jadi peratusnya mengelirukan (cth 1 daripada 1 = 100%).
  const bulanan = useMemo(() => {
    const nilai: (number | null)[] = Array.from({ length: 12 }, () => null);
    const butir: (string | null)[] = Array.from({ length: 12 }, () => null);
    const bulanSemasa = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 7);
    for (const b of data?.bulanan ?? []) {
      if (b.bulan === bulanSemasa) continue;
      const m = Number.parseInt(b.bulan.slice(5, 7), 10) - 1;
      if (m < 0 || m > 11) continue;
      nilai[m] = pct(b.kumpulan_ada, b.kumpulan_sepatutnya);
      butir[m] = b.kumpulan_ada + ' daripada ' + b.kumpulan_sepatutnya + ' kumpulan ada sesi';
    }
    return { nilai, butir };
  }, [data]);

  const ikutSekolah = useMemo(() => {
    const out = new Map<string, { kumpulan: number; ada: number; perlu: number; hadir: number; peluang: number }>();
    for (const x of k) {
      const e = out.get(x.sekolah) ?? { kumpulan: 0, ada: 0, perlu: 0, hadir: 0, peluang: 0 };
      e.kumpulan += 1;
      e.ada += x.bulan_ada;
      e.perlu += x.bulan_sepatutnya;
      e.hadir += x.hadir;
      e.peluang += x.peluang;
      out.set(x.sekolah, e);
    }
    return [...out.entries()].map(([sekolah, e]) => ({ sekolah, ...e }));
  }, [k]);

  // Kumpulan yang paling jarang melapor - tindakan susulan admin.
  const terendah = useMemo(
    () =>
      k
        .filter((x) => x.bulan_sepatutnya > 0)
        .map((x) => ({ x, lp: pct(x.bulan_ada, x.bulan_sepatutnya) ?? 0, kh: pct(x.hadir, x.peluang) }))
        .sort((a, b) => a.lp - b.lp || (a.kh ?? 101) - (b.kh ?? 101))
        .slice(0, 8),
    [k],
  );

  // sekolah -> tingkatan -> kumpulan (RPC sudah menyusun mengikut sekolah, tingkatan, no. kumpulan)
  const sekolahGroups = useMemo(() => {
    const out: [string, [string, AnalisaKumpulan[]][]][] = [];
    for (const x of k) {
      let sek = out.find((e) => e[0] === x.sekolah);
      if (!sek) out.push((sek = [x.sekolah, []]));
      const t = x.tingkatan ?? 'Tanpa tingkatan';
      let ting = sek[1].find((e) => e[0] === t);
      if (!ting) sek[1].push((ting = [t, []]));
      ting[1].push(x);
    }
    return out;
  }, [k]);

  const exportReport = async (mode: DeliveryMode) => {
    if (!data || exporting) return;
    setNotice(null);
    setExporting(mode);
    try {
      const report = await downloadAnalisaUsrah(data, mode);
      setNotice({
        tone: report.result === 'cancelled' ? 'info' : 'positive',
        message: deliveryMessage(report.result, report.fileName, report.rows + ' kumpulan'),
      });
    } catch (caught) {
      setNotice({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal menjana laporan.') });
    } finally {
      setExporting(null);
    }
  };

  if (!program) {
    return (
      <View style={lebarPenuh}>
        <Notice tone="info" message="Tiada program pra-keahlian untuk tahun ini. Tambah di Program & Tamrin supaya analisa tahun ini boleh dipaparkan." />
      </View>
    );
  }

  if (loading && !data) {
    return (
      <View style={lebarPenuh} className="items-center py-12">
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <>
      {error ? (
        <View style={lebarPenuh}>
          <Notice tone="negative" message={error} />
        </View>
      ) : null}
      {notice ? (
        <View style={lebarPenuh}>
          <Notice tone={notice.tone} message={notice.message} />
        </View>
      ) : null}

      {k.length === 0 ? (
        <View style={lebarPenuh}>
          <Notice tone="info" message={'Belum ada kumpulan atau sesi untuk tahun ' + tahun + '. Analisa muncul selepas kumpulan dicipta dan sesi direkod.'} />
        </View>
      ) : (
        <>
          <View style={lebarPenuh} className="gap-2">
            <SummaryStrip
              items={[
                { value: String(k.length), label: 'kumpulan' },
                { value: fmt(ringkas.liputan), label: 'liputan bulan' },
                { value: fmt(ringkas.kehadiran), label: "kehadiran mad'u" },
                { value: String(ringkas.sesi), label: 'sesi direkod' },
              ]}
            />
            <Text className="text-xs text-ink-muted">
              {"Liputan = bulan yang ada sesi daripada bulan sepatutnya (sasaran sebulan sekali, dikira dari bulan kumpulan dicipta). Kehadiran = mad'u hadir daripada peluang hadir."}
            </Text>
          </View>

          <Panel title="Kumpulan yang melapor setiap bulan" caption="Peratus kumpulan yang ada sekurang-kurangnya satu sesi pada bulan itu. Bulan yang sedang berjalan dipaparkan selepas ia berakhir. Ketuk lajur untuk bilangan.">
            <MonthColumns
              key={tahun}
              year={tahun}
              values={bulanan.nilai}
              maxValue={100}
              format={(v) => Math.round(v) + '%'}
              axisFormat={(v) => v + '%'}
              detail={(m) => bulanan.butir[m] ?? null}
            />
          </Panel>

          <Panel title="Liputan bulan mengikut sekolah" caption="Bulan yang ada sesi daripada bulan sepatutnya, semua kumpulan sekolah itu digabung">
            <ValueBars
              sorted
              format={(v) => Math.round(v) + '%'}
              rows={ikutSekolah.map((s) => ({
                key: s.sekolah,
                label: sekolahLabel(s.sekolah),
                value: pct(s.ada, s.perlu) ?? 0,
                fill: (pct(s.ada, s.perlu) ?? 0) / 100,
                display: fmt(pct(s.ada, s.perlu)),
                note: s.kumpulan + ' kumpulan',
              }))}
            />
          </Panel>

          <Panel title="Kehadiran mad'u mengikut sekolah" caption="Mad'u hadir daripada peluang hadir pada sesi yang direkod">
            <ValueBars
              sorted
              format={(v) => Math.round(v) + '%'}
              rows={ikutSekolah.map((s) => ({
                key: s.sekolah,
                label: sekolahLabel(s.sekolah),
                value: pct(s.hadir, s.peluang) ?? 0,
                fill: (pct(s.hadir, s.peluang) ?? 0) / 100,
                display: fmt(pct(s.hadir, s.peluang)),
                note: s.peluang > 0 ? s.hadir + '/' + s.peluang : '',
              }))}
            />
          </Panel>

          <Panel title="Kumpulan yang perlu disemak" caption="Liputan bulan paling rendah - sesuai untuk susulan dengan naqib/naqibah kumpulan itu">
            <ValueBars
              format={(v) => Math.round(v) + '%'}
              rows={terendah.map(({ x, lp, kh }) => ({
                key: x.group_id,
                label: sekolahLabel(x.sekolah) + (x.tingkatan ? ' T' + x.tingkatan.replace('Tingkatan ', '') : '') + (x.no_kumpulan ? ' K' + x.no_kumpulan : ''),
                value: lp,
                fill: lp / 100,
                display: x.bulan_ada + '/' + x.bulan_sepatutnya + ' bulan',
                note: kh == null ? '' : 'hadir ' + Math.round(kh) + '%',
              }))}
            />
          </Panel>

          <View style={lebarPenuh}>
            <SaveShareButtons
              kind="file"
              variant="secondary"
              webLabel="Muat Turun Analisa (.xlsx)"
              nativeCaption={'Analisa Usrah ' + tahun + ' (.xlsx)'}
              busy={exporting}
              onPress={(mode) => void exportReport(mode)}
            />
          </View>

          {sekolahGroups.map(([nama, rows]) => (
            <Panel key={nama} full title={sekolahLabel(nama)} caption={rows.reduce((n, r) => n + r[1].length, 0) + ' kumpulan'}>
              <ScrollView horizontal showsHorizontalScrollIndicator>
                <View style={{ minWidth: 760 }}>
                  <View className="flex-row border-b border-line pb-2">
                    {COLS.map((c) => (
                      <Text key={c.key} style={{ width: c.w }} className="text-xs font-semibold text-ink-muted">
                        {c.label}
                      </Text>
                    ))}
                  </View>
                  {rows.map(([tingkatan, list]) => (
                    <View key={tingkatan}>
                      <Text className="bg-surface-muted px-1 py-1.5 text-xs font-bold text-ink">{tingkatan}</Text>
                      {list.map((x) => (
                        <View key={x.group_id} className="border-b border-line py-2">
                          <View className="flex-row items-center">
                            <Cell w={COLS[0]!.w} strong>{x.no_kumpulan ? 'K' + x.no_kumpulan : '-'}</Cell>
                            <Cell w={COLS[1]!.w}>{[x.naqib, x.naqib2].filter(Boolean).join(' & ') || '-'}</Cell>
                            <Cell w={COLS[2]!.w}>{String(x.madu)}</Cell>
                            <Cell w={COLS[3]!.w}>{x.sesi + (x.sesi_bonding ? ' (' + x.sesi_bonding + ' bonding)' : '')}</Cell>
                            <Cell w={COLS[4]!.w}>{x.bulan_ada + '/' + x.bulan_sepatutnya + ' - ' + fmt(pct(x.bulan_ada, x.bulan_sepatutnya))}</Cell>
                            <Cell w={COLS[5]!.w}>{x.peluang ? x.hadir + '/' + x.peluang + ' - ' + fmt(pct(x.hadir, x.peluang)) : '-'}</Cell>
                            <Cell w={COLS[6]!.w}>{x.sesi_terakhir ?? '-'}</Cell>
                          </View>
                          {x.bulan_tiada.length > 0 ? <Text className="mt-1 text-xs text-ink-muted">Tiada sesi: {x.bulan_tiada.join(', ')}</Text> : null}
                        </View>
                      ))}
                    </View>
                  ))}
                </View>
              </ScrollView>
            </Panel>
          ))}
        </>
      )}
    </>
  );
}
