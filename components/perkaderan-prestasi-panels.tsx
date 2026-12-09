import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { MonthColumns, Panel, SummaryStrip, ValueBars } from '@/components/stat-charts';
import { Notice } from '@/components/ui/notice';
import { TextField } from '@/components/ui/text-field';
import { toMalayErrorVerbose } from '@/lib/errors';
import {
  fetchPrestasiMadU,
  fetchPrestasiRingkasan,
  fetchPrestasiUjian,
  pct,
  type PerkaderanProgram,
  type PrestasiMadU,
  type PrestasiRingkasan,
  type PrestasiUjian,
  sekolahLabel,
} from '@/lib/perkaderan-program';
import { useColors } from '@/lib/theme';

const fmt = (v: number | null) => (v == null ? '-' : Math.round(v) + '%');
const lebarPenuh = { width: '100%' } as const;
const BANDS: { label: string; min: number; max: number }[] = [
  { label: 'Di bawah 25%', min: 0, max: 24 },
  { label: '25% hingga 49%', min: 25, max: 49 },
  { label: '50% hingga 74%', min: 50, max: 74 },
  { label: '75% ke atas', min: 75, max: 100 },
];

/**
 * Prestasi Pra-Keahlian satu tahun (program) - HANYA admin Lajnah Perkaderan dan Super Admin (RPC menolak orang lain).
 * Mengukur kemajuan terhadap sasaran program (kehadiran sebenar / sesi yang telah berlangsung), bukan pemeringkatan antara pelajar.
 */
export function PrestasiPanels({ program }: { program: PerkaderanProgram | null }) {
  const router = useRouter();
  const colors = useColors();
  const programId = program?.id ?? null;

  const [ringkasan, setRingkasan] = useState<PrestasiRingkasan | null>(null);
  const [madU, setMadU] = useState<PrestasiMadU[]>([]);
  const [ujian, setUjian] = useState<PrestasiUjian[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    if (!programId) {
      setRingkasan(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [r, m, uj] = await Promise.all([fetchPrestasiRingkasan(programId), fetchPrestasiMadU(programId), fetchPrestasiUjian(programId)]);
      setRingkasan(r);
      setMadU(m);
      setUjian(uj);
    } catch (caught) {
      setError(toMalayErrorVerbose(caught, 'Gagal memuatkan prestasi.'));
    } finally {
      setLoading(false);
    }
  }, [programId]);

  useEffect(() => {
    void load();
  }, [load]);

  const bulanan = useMemo(() => {
    const nilai: (number | null)[] = Array.from({ length: 12 }, () => null);
    const butir: (string | null)[] = Array.from({ length: 12 }, () => null);
    for (const b of ringkasan?.bulanan ?? []) {
      const m = Number.parseInt(b.bulan.slice(5, 7), 10) - 1;
      if (m < 0 || m > 11) continue;
      nilai[m] = pct(b.hadir, b.peluang);
      butir[m] = b.sesi + ' sesi, ' + b.hadir + ' daripada ' + b.peluang + ' peluang hadir';
    }
    return { nilai, butir };
  }, [ringkasan]);

  // Taburan: berapa mad'u berada pada setiap tahap kehadiran usrah - lebih berguna daripada purata sahaja.
  const taburanUsrah = useMemo(() => {
    const bil = BANDS.map(() => 0);
    let tiada = 0;
    for (const m of madU) {
      const p = pct(m.usrah_hadir, m.usrah_jumlah);
      if (p === null) tiada += 1;
      else {
        const i = BANDS.findIndex((band) => p >= band.min && p <= band.max);
        bil[i] = (bil[i] ?? 0) + 1;
      }
    }
    return { bil, tiada };
  }, [madU]);

  const taburanTamrin = useMemo(() => {
    const maks = madU.reduce((n, m) => Math.max(n, m.tamrin_jumlah, m.tamrin_hadir), 0);
    const bil = Array.from({ length: maks + 1 }, () => 0);
    for (const m of madU) {
      const i = Math.min(m.tamrin_hadir, maks);
      bil[i] = (bil[i] ?? 0) + 1;
    }
    return { maks, bil };
  }, [madU]);

  const perluPerhatian = useMemo(
    () =>
      madU
        .map((m) => ({ m, p: pct(m.usrah_hadir, m.usrah_jumlah) }))
        .filter((x): x is { m: PrestasiMadU; p: number } => x.p !== null && x.p < 50 && x.m.usrah_jumlah >= 3)
        .sort((a, b) => a.p - b.p || a.m.nama.localeCompare(b.m.nama))
        .slice(0, 10),
    [madU],
  );

  const q = search.trim().toLowerCase();
  const senarai = useMemo(() => madU.filter((m) => !q || m.nama.toLowerCase().includes(q) || m.sekolah.toLowerCase().includes(q)), [madU, q]);

  const bukaMadU = (id: string) => router.push({ pathname: '/(app)/admin/perkaderan-prestasi-madu', params: { id } });

  if (!program) {
    return (
      <View style={lebarPenuh}>
        <Notice tone="info" message="Tiada program pra-keahlian untuk tahun ini. Tambah di Program & Tamrin supaya prestasi tahun ini boleh dipaparkan." />
      </View>
    );
  }

  if (loading && !ringkasan) {
    return (
      <View style={lebarPenuh} className="items-center py-12">
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!ringkasan?.program) {
    return (
      <View style={lebarPenuh} className="gap-3">
        {error ? <Notice tone="negative" message={error} /> : null}
        <Notice tone="info" message="Belum ada data prestasi untuk program ini." />
      </View>
    );
  }

  const jumlahMadU = madU.length;

  return (
    <>
      {error ? (
        <View style={lebarPenuh}>
          <Notice tone="negative" message={error} />
        </View>
      ) : null}

      <View style={lebarPenuh} className="gap-2">
        <SummaryStrip
          items={[
            { value: String(ringkasan.jumlah_madu), label: "mad'u aktif" },
            { value: fmt(ringkasan.usrah_pct), label: 'kehadiran usrah' },
            { value: fmt(ringkasan.tamrin_pct), label: 'kehadiran tamrin' },
          ]}
        />
        <Text className="text-xs text-ink-muted">
          {ringkasan.program.nama +
            (ringkasan.program.sasaran_usrah ? ' - sasaran ' + ringkasan.program.sasaran_usrah + ' sesi usrah' : '') +
            '. Peratus dikira daripada sesi dan tamrin yang telah berlangsung.'}
        </Text>
      </View>

      <Panel title="Kehadiran usrah mengikut bulan" caption="Peratus mad'u hadir daripada peluang hadir. Ketuk lajur untuk bilangan sesi.">
        <MonthColumns
          key={program.tahun}
          year={program.tahun}
          values={bulanan.nilai}
          maxValue={100}
          format={(v) => Math.round(v) + '%'}
          axisFormat={(v) => v + '%'}
          detail={(m) => bulanan.butir[m] ?? null}
        />
      </Panel>

      <Panel title="Taburan kehadiran usrah" caption="Berapa mad'u pada setiap tahap kehadiran - bukan sekadar purata">
        <ValueBars
          format={(v) => v + " mad'u"}
          rows={[
            ...BANDS.map((b, i) => ({
              key: b.label,
              label: b.label,
              value: taburanUsrah.bil[i]!,
              fill: jumlahMadU > 0 ? taburanUsrah.bil[i]! / jumlahMadU : 0,
              note: jumlahMadU > 0 ? Math.round((100 * taburanUsrah.bil[i]!) / jumlahMadU) + '%' : '',
            })),
            ...(taburanUsrah.tiada > 0
              ? [{ key: 'tiada', label: 'Belum ada sesi untuk dinilai', value: taburanUsrah.tiada, fill: taburanUsrah.tiada / jumlahMadU, note: '' }]
              : []),
          ]}
        />
      </Panel>

      <Panel title="Kehadiran tamrin" caption="Mad'u hadir setiap tamrin yang telah berlangsung">
        {ringkasan.tamrin.length === 0 ? (
          <Text className="text-sm text-ink-muted">Belum ada tamrin yang berlangsung.</Text>
        ) : (
          <ValueBars
            format={(v) => Math.round(v) + '%'}
            rows={ringkasan.tamrin.map((t) => ({
              key: t.id,
              label: t.nama,
              value: pct(t.hadir, t.jumlah) ?? 0,
              fill: (pct(t.hadir, t.jumlah) ?? 0) / 100,
              display: fmt(pct(t.hadir, t.jumlah)),
              note: t.hadir + '/' + t.jumlah,
            }))}
          />
        )}
      </Panel>

      <Panel title="Mad'u mengikut bilangan tamrin dihadiri" caption="Berapa banyak tamrin telah dihadiri setiap mad'u">
        {taburanTamrin.maks === 0 && taburanTamrin.bil[0] === 0 ? (
          <Text className="text-sm text-ink-muted">Belum ada tamrin yang berlangsung.</Text>
        ) : (
          <ValueBars
            format={(v) => v + " mad'u"}
            rows={taburanTamrin.bil.map((n, i) => ({
              key: 'tamrin-' + i,
              label: i === 0 ? 'Belum hadir mana-mana' : i + ' tamrin',
              value: n,
              fill: jumlahMadU > 0 ? n / jumlahMadU : 0,
              note: jumlahMadU > 0 ? Math.round((100 * n) / jumlahMadU) + '%' : '',
            }))}
          />
        )}
      </Panel>

      <Panel title="Ujian" caption="Purata markah (% daripada markah penuh); lulus = bilangan mencapai markah lulus">
        {ujian.length === 0 ? (
          <Text className="text-sm text-ink-muted">Belum ada ujian.</Text>
        ) : (
          <ValueBars
            format={(v) => Math.round(v) + '%'}
            rows={ujian.map((u) => ({
              key: u.id,
              label: u.nama,
              value: u.purata == null ? 0 : (100 * u.purata) / u.penuh,
              fill: u.purata == null ? 0 : u.purata / u.penuh,
              display: u.purata == null ? '-' : u.purata + '/' + u.penuh,
              note: 'lulus ' + u.bil_lulus + '/' + u.dinilai,
            }))}
          />
        )}
      </Panel>

      <Panel title="Mengikut sekolah" caption="Purata kehadiran usrah; tamrin di sebelah kanan">
        <ValueBars
          sorted
          format={(v) => Math.round(v) + '%'}
          rows={ringkasan.sekolah.map((s) => ({
            key: s.sekolah,
            label: sekolahLabel(s.sekolah),
            value: s.usrah_pct ?? 0,
            fill: (s.usrah_pct ?? 0) / 100,
            display: fmt(s.usrah_pct),
            note: 'tamrin ' + fmt(s.tamrin_pct) + ' - ' + s.madu + " mad'u",
          }))}
        />
      </Panel>

      <Panel full title="Mad'u yang perlu disemak" caption="Kehadiran usrah di bawah 50% (sekurang-kurangnya 3 sesi dinilai). Ketuk untuk perincian dan carta.">
        {perluPerhatian.length === 0 ? (
          <Text className="text-sm text-ink-muted">{"Tiada mad'u di bawah 50% kehadiran usrah."}</Text>
        ) : (
          <View className="gap-2">
            {perluPerhatian.map(({ m, p }) => (
              <Pressable
                key={m.mad_u_id}
                accessibilityRole="button"
                accessibilityLabel={m.nama}
                onPress={() => bukaMadU(m.mad_u_id)}
                className="flex-row items-center gap-3 rounded-card border border-line px-3 py-2 active:opacity-70">
                <View className="flex-1">
                  <Text className="text-sm font-semibold text-ink" numberOfLines={1}>
                    {m.nama}
                  </Text>
                  <Text className="text-xs text-ink-muted" numberOfLines={1}>
                    {sekolahLabel(m.sekolah) + ' - ' + m.tingkatan + (m.kelas ? ' ' + m.kelas : '')}
                  </Text>
                </View>
                <Text className="text-sm font-bold text-ink">{p + '%'}</Text>
                <Text className="w-12 text-right text-xs text-ink-muted">{m.usrah_hadir + '/' + m.usrah_jumlah}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </Panel>

      <Panel full title="Setiap mad'u" caption="Ketik untuk lihat perincian dan carta">
        <TextField label="Cari nama atau sekolah" value={search} onChangeText={setSearch} />
        <View className="mt-3 flex-row flex-wrap gap-2">
          {senarai.map((m) => (
            <Pressable
              key={m.mad_u_id}
              accessibilityRole="button"
              accessibilityLabel={m.nama}
              onPress={() => bukaMadU(m.mad_u_id)}
              className="rounded-card border border-line p-3 active:opacity-70"
              style={{ flexGrow: 1, flexBasis: 300 }}>
              <Text className="text-sm font-semibold text-ink" numberOfLines={1}>
                {m.nama}
              </Text>
              <Text className="text-xs text-ink-muted" numberOfLines={1}>
                {sekolahLabel(m.sekolah) + ' - ' + m.tingkatan + (m.kelas ? ' ' + m.kelas : '')}
              </Text>
              <Text className="mt-1 text-xs text-ink">
                {'Usrah ' + m.usrah_hadir + '/' + m.usrah_jumlah + ' (' + fmt(pct(m.usrah_hadir, m.usrah_jumlah)) + ') - Tamrin ' + m.tamrin_hadir + '/' + m.tamrin_jumlah}
              </Text>
            </Pressable>
          ))}
          {senarai.length === 0 ? <Text className="text-sm text-ink-muted">Tiada padanan.</Text> : null}
        </View>
      </Panel>
    </>
  );
}
