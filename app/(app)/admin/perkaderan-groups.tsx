import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';

import { SesiSheet } from '@/components/perkaderan-sesi-sheet';
import { SaveShareButtons } from '@/components/save-share-buttons';
import { ScreenHeader } from '@/components/screen-header';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadingScreen } from '@/components/ui/loading-screen';
import { PickerField } from '@/components/ui/picker-field';
import { Screen } from '@/components/ui/screen';
import { SectionTitle } from '@/components/ui/section-title';
import { TabBar } from '@/components/ui/tab-bar';
import { TextField } from '@/components/ui/text-field';
import { ToastBanner } from '@/components/ui/toast';
import { usePerkaderanAccess } from '@/lib/department-access';
import { toMalayErrorVerbose } from '@/lib/errors';
import { deliveryMessage, type DeliveryMode } from '@/lib/file-delivery';
import { useGoBack } from '@/lib/navigation';
import { fetchNaqibOverview, fetchSekolahList, fetchSlots, type PerkaderanSlot } from '@/lib/perkaderan';
import { BULAN_PENDEK, downloadPantauanBulanan, fetchPantauanBulanan, fetchTahunSesi, namaPendek, type PantauanBaris, type SelBulan } from '@/lib/perkaderan-pantauan';
import { fetchPrograms, type PerkaderanProgram } from '@/lib/perkaderan-program';
import { downloadPerkaderanReport } from '@/lib/perkaderan-report';
import { programUntukTahun } from '@/lib/perkaderan-tahun';
import { usePermissions } from '@/lib/permissions';
import { useIsDesktop } from '@/lib/use-desktop';
import { generationLabel, MONTH_OPTIONS, type NaqibOverview } from '@/types/database';

type Banner = {
  tone: 'positive' | 'info' | 'negative';
  message: string;
} | null;

const ALL_MONTHS = '0';
const MONTH_FILTER_OPTIONS = [{ value: ALL_MONTHS, label: 'Semua Bulan' }, ...MONTH_OPTIONS];

type GroupRow = {
  groupId: string;
  sekolah: string;
  tingkatan: string;
  no: number;
  people: { id: string; nama: string; gen: string }[];
  bulan: (SelBulan[] | null)[];
};

// Warna pudar setiap tingkatan (lut sinar, jadi sesuai tema cerah/gelap) untuk senang dirujuk.
const TINGKATAN_WARNA: Record<string, string> = {
  '3': 'rgba(245, 158, 11, 0.16)',
  '4': 'rgba(59, 130, 246, 0.14)',
  '5': 'rgba(16, 185, 129, 0.16)',
};
const BULAN_HURUF = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'O', 'S', 'O', 'N', 'D'];
/** Lebar tetingkap (px) minimum untuk memaparkan lajur Naqib; kurang daripada ini naqib dibuka melalui K#. */
const LEBAR_NAQIB = 1180;

type Mod = 'luas' | 'sempit' | 'mudah-alih';
type SesiBuka = { id: string; groupId: string; tajuk: string; naqib: string[]; kod: string; dikesan: boolean; ditulis: string | null; catatan: string | null; padanan: string[] };

const jumlahSesi = (bulan: (SelBulan[] | null)[]) => bulan.reduce((n, sel) => n + (sel ? new Set(sel.map((x) => x.sesiId)).size : 0), 0);

/** Kod sesi yang boleh diketik -> butiran sesi. */
function Kod({ kod, jenis, besar, onPress }: { kod: string; jenis: SelBulan['jenis']; besar: boolean; onPress: () => void }) {
  const warna =
    jenis === 'fikrah' ? 'border-transparent bg-primary-tint' : jenis === 'bonding' ? 'border-line bg-surface' : 'border-line bg-surface-muted';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={'Butiran sesi ' + kod}
      hitSlop={6}
      onPress={onPress}
      className={(besar ? 'px-2 py-1 ' : 'px-0.5 py-0.5 ') + 'rounded-field border active:opacity-60 ' + warna}>
      <Text className={(besar ? 'text-xs ' : 'text-[10px] ') + 'font-semibold ' + (jenis === 'lain' ? 'text-ink-muted' : 'text-primary')}>{kod}</Text>
    </Pressable>
  );
}

type JadualProps = {
  sekolah: string;
  rows: GroupRow[];
  mod: Mod;
  akan: (m: number) => boolean;
  bukaSesi: (g: GroupRow, sesiId: string, sel: SelBulan[]) => void;
  bukaKumpulan: (g: GroupRow) => void;
};

/**
 * Satu jadual setiap sekolah. Lajur bulan berkongsi lebar yang ada (flex), tiada skrol mendatar pada mana-mana resolusi:
 * `luas` (desktop) = lajur Naqib + Sesi; `sempit` (desktop kecil) dan `mudah-alih` = hanya K# + 12 bulan.
 */
function JadualSekolah({ sekolah, rows, mod, akan, bukaSesi, bukaKumpulan }: JadualProps) {
  const luas = mod === 'luas';
  const mudahAlih = mod === 'mudah-alih';
  const px = mudahAlih ? 'px-2' : 'px-4';
  const lebarGrup = mudahAlih ? 30 : luas ? 56 : 44;
  const tingkatanList = [...new Set(rows.map((g) => g.tingkatan))];
  return (
    <View className="overflow-hidden rounded-card border border-line bg-surface">
      <View className={'flex-row items-baseline justify-between gap-2 border-b border-line bg-primary-tint py-2.5 ' + px}>
        <Text className={(mudahAlih ? 'text-sm ' : 'text-base ') + 'flex-1 font-bold text-ink'} numberOfLines={1}>
          {sekolah}
        </Text>
        <Text className="text-xs text-ink-muted">
          {rows.length} kumpulan · {rows.reduce((n, g) => n + jumlahSesi(g.bulan), 0)} sesi
        </Text>
      </View>
      <View className={'flex-row items-center py-2 ' + px}>
        <Text style={{ width: lebarGrup }} className="text-xs font-semibold text-ink-muted">
          {mudahAlih ? 'K' : 'Kump.'}
        </Text>
        {luas ? (
          <Text style={{ flex: 1.5, minWidth: 0 }} className="text-xs font-semibold text-ink-muted">
            Naqib
          </Text>
        ) : null}
        {BULAN_PENDEK.map((b, m) => (
          <Text key={b} style={{ flex: 1, minWidth: 0 }} numberOfLines={1} className={'text-xs font-semibold text-ink-muted ' + (mudahAlih ? 'text-center' : '')}>
            {mudahAlih ? BULAN_HURUF[m] : b}
          </Text>
        ))}
        {luas ? (
          <Text style={{ width: 40 }} className="text-right text-xs font-semibold text-ink-muted">
            Sesi
          </Text>
        ) : null}
      </View>
      {tingkatanList.map((t) => (
        <View key={t}>
          <View style={{ backgroundColor: TINGKATAN_WARNA[t] }} className={'border-t border-line py-1.5 ' + px}>
            <Text className="text-xs font-bold text-ink">{'Tingkatan ' + t}</Text>
          </View>
          {rows
            .filter((g) => g.tingkatan === t)
            .map((g) => (
              <View key={g.groupId} className={'flex-row items-start border-t border-line ' + (mudahAlih ? 'py-1.5 ' : 'py-2.5 ') + px}>
                <Pressable accessibilityRole="button" accessibilityLabel={'Maklumat usrah kumpulan ' + g.no} hitSlop={6} onPress={() => bukaKumpulan(g)} style={{ width: lebarGrup }} className="active:opacity-60">
                  <Text className={(mudahAlih ? 'text-xs ' : 'text-sm ') + 'font-bold text-primary'}>{'K' + g.no}</Text>
                </Pressable>
                {luas ? (
                  <View style={{ flex: 1.5, minWidth: 0 }} className="gap-0.5 pr-3">
                    {g.people.map((p) => (
                      <Text key={p.id} className="text-sm text-ink" numberOfLines={1}>
                        {namaPendek(p.nama)} <Text className="text-xs text-ink-muted">{p.gen}</Text>
                      </Text>
                    ))}
                  </View>
                ) : null}
                {BULAN_PENDEK.map((b, m) => {
                  const sel = g.bulan[m];
                  return (
                    <View
                      key={b}
                      style={{ flex: 1, minWidth: 0 }}
                      className={'flex-col ' + (mudahAlih ? 'items-center gap-0.5' : 'items-start gap-1 pr-1')}>
                      {sel && sel.length > 0 ? (
                        sel.map((x, i) => <Kod key={x.sesiId + x.kod + i} kod={x.kod} jenis={x.jenis} besar={!mudahAlih} onPress={() => bukaSesi(g, x.sesiId, sel)} />)
                      ) : (
                        <Text className={'text-ink-faint ' + (mudahAlih ? 'text-[10px]' : 'text-xs')}>{akan(m) ? '' : luas ? 'Tiada' : '–'}</Text>
                      )}
                    </View>
                  );
                })}
                {luas ? (
                  <Text style={{ width: 40 }} className="text-right text-sm font-semibold text-ink">
                    {jumlahSesi(g.bulan)}
                  </Text>
                ) : null}
              </View>
            ))}
        </View>
      ))}
    </View>
  );
}

/**
 * Pantauan Usrah Sekolah: jadual BULANAN (Jan–Dis) setiap kumpulan — "Tiada" jika tidak berusrah bulan itu,
 * jika ada: kod Fikrah yang dibuat (F1, F2 ...). Ketuk nombor kumpulan (K1, K2 ...) -> perjalanan usrah kumpulan itu (naqib, mad'u, senarai sesi); semuanya baca sahaja, mengubah hanya melalui butang Sunting sesi.
 */
export default function PerkaderanGroupsScreen() {
  const router = useRouter();
  const goBack = useGoBack();
  const { width } = useWindowDimensions();
  const desktop = useIsDesktop();
  const mod: Mod = !desktop ? 'mudah-alih' : width >= LEBAR_NAQIB ? 'luas' : 'sempit';
  // Dua bahagian muat turun bersebelahan di desktop; bertindan di telefon dan tetingkap sempit.
  const sebelah = desktop && width >= 760;
  const { loading: accessLoading, canView, canEdit: departmentCanEdit } = usePerkaderanAccess();
  const { isSuperAdmin } = usePermissions();
  const canEdit = isSuperAdmin() || departmentCanEdit;

  const tahunIni = new Date().getFullYear();
  const bulanIni = new Date().getMonth();
  const [tahun, setTahun] = useState(tahunIni);
  const [tahunList, setTahunList] = useState<number[]>([tahunIni]);
  const tahunRef = useRef(tahunIni);
  const seqRef = useRef(0);
  // Kumpulan dipaparkan ikut program (tahun) yang dipilih, termasuk kumpulan tahun lama yang sudah diarkibkan.
  const programsRef = useRef<PerkaderanProgram[]>([]);
  const sekolahRef = useRef<{ nama: string }[]>([]);
  const [sesiBuka, setSesiBuka] = useState<SesiBuka | null>(null);

  const [naqibs, setNaqibs] = useState<NaqibOverview[]>([]);
  const [slots, setSlots] = useState<{ sekolah: string; slots: PerkaderanSlot[] }[]>([]);
  const [bulanan, setBulanan] = useState<Map<string, (SelBulan[] | null)[]>>(new Map());
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<Banner>(null);
  const [exporting, setExporting] = useState<DeliveryMode | null>(null);
  const [exportingBulanan, setExportingBulanan] = useState<DeliveryMode | null>(null);
  const [exportingGrid, setExportingGrid] = useState<DeliveryMode | null>(null);

  const [monthFilter, setMonthFilter] = useState(ALL_MONTHS);
  const [yearFilter, setYearFilter] = useState('');

  const load = useCallback(async () => {
    try {
      const [overview, sekolahList, sesi, tahunSenarai, programList] = await Promise.all([
        fetchNaqibOverview(),
        fetchSekolahList(),
        fetchPantauanBulanan(tahunRef.current),
        fetchTahunSesi(),
        fetchPrograms().catch(() => [] as PerkaderanProgram[]),
      ]);
      programsRef.current = programList;
      sekolahRef.current = sekolahList;
      setNaqibs(overview);
      setBulanan(sesi);
      // Tahun daripada sesi digabung dengan tahun program (tahun baharu muncul sebaik programnya ditambah).
      setTahunList([...new Set([...tahunSenarai, ...programList.map((p) => p.tahun)])].sort((a, b) => b - a));
      const prog = programUntukTahun(programList, tahunRef.current);
      const perSekolah = await Promise.all(
        sekolahList.map(async (x) => ({
          sekolah: x.nama,
          slots: await fetchSlots(x.nama, prog?.id ?? null),
        })),
      );
      setSlots(perSekolah.filter((x) => x.slots.length > 0));
    } catch (caught) {
      setBanner({
        tone: 'negative',
        message: toMalayErrorVerbose(caught, 'Gagal memuatkan pantauan usrah.'),
      });
    } finally {
      setLoading(false);
    }
  }, []);

  // Tukar tahun: sesi DAN kumpulan program tahun itu dimuat semula (kumpulan tahun lama diarkibkan bila tahun baharu bermula).
  const pilihTahun = useCallback(async (y: number) => {
    tahunRef.current = y;
    setTahun(y);
    const seq = ++seqRef.current;
    try {
      const prog = programUntukTahun(programsRef.current, y);
      const [sesi, perSekolah] = await Promise.all([
        fetchPantauanBulanan(y),
        Promise.all(sekolahRef.current.map(async (x) => ({ sekolah: x.nama, slots: await fetchSlots(x.nama, prog?.id ?? null) }))),
      ]);
      if (seq === seqRef.current) {
        setBulanan(sesi);
        setSlots(perSekolah.filter((x) => x.slots.length > 0));
      }
    } catch (caught) {
      setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal memuatkan sesi tahun ' + y + '.') });
    }
  }, []);

  // `useFocusEffect` — segar semula selepas kembali dari skrin lain (skrin tab tersembunyi kekal terpasang).
  useFocusEffect(
    useCallback(() => {
      if (accessLoading || !canView) return;
      void load();
    }, [accessLoading, canView, load]),
  );

  // Sekolah > tingkatan > kumpulan; naqib + generasi hanya dalam helaian butiran.
  const groups = useMemo<GroupRow[]>(() => {
    const byId = new Map(naqibs.map((n) => [n.member_id, n]));
    const person = (id: string, nama: string | null) => {
      const n = byId.get(id);
      return {
        id,
        nama: nama ?? n?.full_name ?? '—',
        gen: n?.generasi ? generationLabel(n.generasi) : '—',
      };
    };
    return slots.flatMap(({ sekolah, slots: list }) =>
      [...list]
        .sort((a, b) => a.tingkatan.localeCompare(b.tingkatan) || a.no_kumpulan - b.no_kumpulan)
        .map((g) => ({
          groupId: g.group_id,
          sekolah,
          tingkatan: g.tingkatan.replace('Tingkatan ', ''),
          no: g.no_kumpulan,
          people: [
            person(g.naqib_id, g.naqib_nama),
            ...(g.partner_id ? [person(g.partner_id, g.partner_nama)] : []),
            ...(g.tambahan_ids ?? []).map((id) => person(id, null)),
          ],
          bulan: bulanan.get(g.group_id) ?? Array.from({ length: 12 }, () => null),
        })),
    );
  }, [naqibs, slots, bulanan]);

  // Bulan yang belum tiba dibiarkan kosong (bukan "Tiada").
  const akan = (m: number) => tahun > tahunIni || (tahun === tahunIni && m > bulanIni);

  const bukaSesi = (g: GroupRow, sesiId: string, sel: SelBulan[]) => {
    const milik = sel.filter((x) => x.sesiId === sesiId);
    setSesiBuka({
      id: sesiId,
      groupId: g.groupId,
      tajuk: 'T' + g.tingkatan + ' K' + g.no + ' · ' + g.sekolah,
      naqib: g.people.map((p) => namaPendek(p.nama)),
      kod: milik.map((x) => x.kod).join(', '),
      dikesan: milik.some((x) => x.dikesan),
      ditulis: milik.find((x) => x.ditulis)?.ditulis ?? null,
      catatan: milik.find((x) => x.catatan)?.catatan ?? null,
      padanan: milik.map((x) => x.padanan).filter((p): p is string => Boolean(p)),
    });
  };

  const bukaKumpulan = (g: GroupRow) => router.push({ pathname: '/(app)/admin/perkaderan-kumpulan-info', params: { id: g.groupId } });

  const bySekolah = useMemo(() => {
    const out: { sekolah: string; rows: GroupRow[] }[] = [];
    for (const g of groups) {
      const last = out[out.length - 1];
      if (last && last.sekolah === g.sekolah) last.rows.push(g);
      else out.push({ sekolah: g.sekolah, rows: [g] });
    }
    return out;
  }, [groups]);

  const exportBulanan = useCallback(
    async (mode: DeliveryMode) => {
      if (exportingBulanan) return;
      setBanner(null);
      setExportingBulanan(mode);
      try {
        const baris: PantauanBaris[] = groups.map((g) => ({
          sekolah: g.sekolah,
          tingkatan: g.tingkatan,
          no: g.no,
          naqib: g.people.map((p) => ({ nama: p.nama, gen: p.gen })),
          bulan: g.bulan,
        }));
        const report = await downloadPantauanBulanan(baris, tahun, mode);
        setBanner({
          tone: report.result === 'cancelled' ? 'info' : 'positive',
          message: deliveryMessage(report.result, report.fileName, report.rows + ' kumpulan'),
        });
      } catch (caught) {
        setBanner({
          tone: 'negative',
          message: toMalayErrorVerbose(caught, 'Gagal menjana fail.'),
        });
      } finally {
        setExportingBulanan(null);
      }
    },
    [exportingBulanan, groups, tahun],
  );

  const exportGrid = useCallback(
    async (mode: DeliveryMode) => {
      if (exportingGrid) return;
      setBanner(null);
      setExportingGrid(mode);
      try {
        const { downloadGridReport } = await import('@/lib/perkaderan-grid-report');
        const report = await downloadGridReport(tahun, mode);
        setBanner({
          tone: report.result === 'cancelled' ? 'info' : 'positive',
          message: deliveryMessage(report.result, report.fileName, report.rows + " mad'u"),
        });
      } catch (caught) {
        setBanner({
          tone: 'negative',
          message: toMalayErrorVerbose(caught, 'Gagal menjana laporan kehadiran. Cuba lagi.'),
        });
      } finally {
        setExportingGrid(null);
      }
    },
    [exportingGrid, tahun],
  );

  const exportAll = useCallback(
    async (mode: DeliveryMode) => {
      if (exporting) return;

      const month = monthFilter === ALL_MONTHS ? null : Number.parseInt(monthFilter, 10);
      const year = yearFilter.trim() ? Number.parseInt(yearFilter, 10) : null;

      setBanner(null);
      setExporting(mode);
      try {
        const report = await downloadPerkaderanReport(null, null, mode, month, year);
        setBanner({
          tone: report.result === 'cancelled' ? 'info' : 'positive',
          message: deliveryMessage(report.result, report.fileName, report.rows + ' sesi'),
        });
      } catch (caught) {
        setBanner({
          tone: 'negative',
          message: toMalayErrorVerbose(caught, 'Gagal menjana laporan.'),
        });
      } finally {
        setExporting(null);
      }
    },
    [exporting, monthFilter, yearFilter],
  );

  if (accessLoading || loading) return <LoadingScreen />;

  if (!canView) {
    return (
      <Screen padTop={false}>
        <ScreenHeader title="Pantauan Usrah Sekolah" onBackPress={goBack} />
        <View className="px-gutter">
          <EmptyState
            icon="lock-closed-outline"
            title="Tiada akses"
            description="Pantauan usrah sekolah memerlukan kebenaran melihat pada department LAJNAH PERKADERAN."
          />
        </View>
      </Screen>
    );
  }

  return (
    <>
      <Screen padTop={false} fluid>
        <ScreenHeader
          eyebrow="Panel Admin"
          title="Pantauan Usrah Sekolah"
          subtitle={naqibs.length + ' naqib aktif · ' + slots.reduce((n, x) => n + x.slots.length, 0) + ' kumpulan'}
          onBackPress={goBack}
        />

        <View className="gap-6 px-gutter pt-6">
          {banner ? <ToastBanner tone={banner.tone} message={banner.message} /> : null}

          {groups.length === 0 ? (
            <EmptyState icon="school-outline" title="Belum ada kumpulan" description="Kumpulan usrah yang dilantik akan muncul di sini." />
          ) : (
            <View className="gap-3">
              <SectionTitle
                title={'Usrah Setiap Bulan ' + tahun}
                caption={
                  mod === 'luas'
                    ? "Ketuk kod sesi (cth F1) untuk lihat butiran dan kehadiran. Ketuk K1, K2... untuk lihat perjalanan usrah kumpulan itu."
                    : "Ketuk kod sesi (cth F1) untuk lihat butiran dan kehadiran. Ketuk K1, K2... untuk lihat naqib, mad'u dan sesi kumpulan itu."
                }
              />

              {tahunList.length > 1 ? (
                <TabBar value={String(tahun)} options={tahunList.map((y) => ({ value: String(y), label: String(y) }))} onChange={(v) => void pilihTahun(Number(v))} />
              ) : null}

              <View className="gap-4">
                {bySekolah.map(({ sekolah, rows }) => (
                  <JadualSekolah key={sekolah} sekolah={sekolah} rows={rows} mod={mod} akan={akan} bukaSesi={bukaSesi} bukaKumpulan={bukaKumpulan} />
                ))}
              </View>
              <Text className="text-xs text-ink-muted">
                F = Fikrah · B = Bonding · TA = Taaruf · KZ = Kuiz · ? = tajuk tiada kod Fikrah · T5F5 = tajuk Fikrah 5 Tingkatan 5 yang diajar awal. Kod F biasa yang tidak sepadan dengan tajuk diganti kod tajuk; kod berawalan FF/NF yang ditulis naqib diutamakan (ketik kod untuk lihat tajuk).
                {mod === 'luas' ? ' Tiada = tiada usrah bulan itu.' : ' – = tiada usrah bulan itu.'}
              </Text>
            </View>
          )}

          <View className={sebelah ? 'flex-row items-start gap-4 pb-8' : 'gap-6 pb-8'}>
          <View style={sebelah ? { flex: 1 } : undefined}>
            <SectionTitle
              title="Muat Turun Ringkasan Bulanan"
              caption={'Format sama dengan dokumen Laporan Usrah 2026 (General): jadual setiap tingkatan, bulan di baris, kumpulan di lajur (FF1, NB1, X = tiada usrah).'}
            />
            <Card>
              <SaveShareButtons
                kind="file"
                variant="secondary"
                webLabel="Muat Turun Ringkasan (.xlsx)"
                nativeCaption={'Pantauan Usrah ' + tahun + ' (.xlsx)'}
                busy={exportingBulanan}
                onPress={(mode) => void exportBulanan(mode)}
              />
            </Card>
            <View className="mt-4" />
            <SectionTitle
              title="Muat Turun Kehadiran Usrah (Format PIC)"
              caption={'Sama seperti Google Sheet "Kehadiran Usrah": satu helaian setiap sekolah dan tingkatan, kehadiran Fikrah/Bonding setiap mad’u mengikut bulan, serta kehadiran tamrin (TAQ, Tampenor, QTC).'}
            />
            <Card>
              <SaveShareButtons
                kind="file"
                variant="secondary"
                webLabel="Muat Turun Kehadiran (.xlsx)"
                nativeCaption={'Kehadiran Usrah ' + tahun + ' (.xlsx)'}
                busy={exportingGrid}
                onPress={(mode) => void exportGrid(mode)}
              />
            </Card>
          </View>

          <View style={sebelah ? { flex: 1 } : undefined}>
            <SectionTitle
              title="Muat Turun Laporan"
              caption="Ringkasan sesi dan kehadiran terperinci, boleh ditapis ikut bulan/tahun (.xlsx)."
            />
            <Card>
              <View className="gap-4">
                <View className="flex-row items-start gap-3">
                  <View className="flex-1">
                    <PickerField
                      label="Bulan"
                      value={monthFilter}
                      options={MONTH_FILTER_OPTIONS}
                      onChange={(v) => setMonthFilter(v ?? ALL_MONTHS)}
                      clearable={false}
                    />
                  </View>
                  <View className="flex-1">
                    <TextField
                      label="Tahun"
                      placeholder="Semua Tahun"
                      value={yearFilter}
                      onChangeText={(value) => setYearFilter(value.replace(/[^\d]/g, '').slice(0, 4))}
                      keyboardType="number-pad"
                    />
                  </View>
                </View>
                <SaveShareButtons
                  kind="file"
                  variant="secondary"
                  webLabel="Muat Turun Laporan (.xlsx)"
                  nativeCaption="Laporan Usrah Sekolah (.xlsx)"
                  busy={exporting}
                  onPress={(mode) => void exportAll(mode)}
                />
              </View>
            </Card>
          </View>
          </View>
        </View>
      </Screen>

      <SesiSheet sesiId={sesiBuka?.id ?? null} tajuk={sesiBuka?.tajuk ?? ''} naqib={sesiBuka?.naqib ?? []} kod={sesiBuka?.kod} dikesan={sesiBuka?.dikesan} ditulis={sesiBuka?.ditulis} catatan={sesiBuka?.catatan} padanan={sesiBuka?.padanan}
        onSunting={canEdit && sesiBuka ? () => { const b = sesiBuka; setSesiBuka(null); router.push({ pathname: '/(app)/admin/usrah-session-form', params: { groupId: b.groupId, id: b.id } }); } : undefined}
        onClose={() => setSesiBuka(null)} />

    </>
  );
}
