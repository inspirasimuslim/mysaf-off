import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';

import { SesiSheet } from '@/components/perkaderan-sesi-sheet';
import { SaveShareButtons } from '@/components/save-share-buttons';
import { ScreenHeader } from '@/components/screen-header';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { FormModal } from '@/components/ui/form-modal';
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
import { downloadPerkaderanReport } from '@/lib/perkaderan-report';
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
const W_GRUP = 64;
const W_BLN = 66;
const TABLE_W = W_GRUP + W_BLN * 12 + 16;
const DESK_GRUP = 72;
const DESK_SESI = 56;

type SesiBuka = { id: string; tajuk: string; naqib: string[] };

/** Satu sel -> senarai sesi (kod yang sama sesi digabung: "F1+F2"), mengekalkan susunan. */
function sesiDalamSel(sel: SelBulan[]): { sesiId: string; kod: string; jenis: 'fikrah' | 'bonding' }[] {
  const peta = new Map<string, SelBulan[]>();
  for (const x of sel) peta.set(x.sesiId, [...(peta.get(x.sesiId) ?? []), x]);
  return [...peta.entries()].map(([sesiId, list]) => ({ sesiId, kod: list.map((x) => x.kod).join('+'), jenis: list[0]!.jenis }));
}

const jumlahSesi = (bulan: (SelBulan[] | null)[]) => bulan.reduce((n, sel) => n + (sel ? new Set(sel.map((x) => x.sesiId)).size : 0), 0);

/** Kod sesi yang boleh diketik -> butiran sesi. */
function Kod({ kod, jenis, besar, onPress }: { kod: string; jenis: 'fikrah' | 'bonding'; besar: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={'Butiran sesi ' + kod}
      hitSlop={4}
      onPress={onPress}
      className={
        (besar ? 'px-2.5 py-1 ' : 'px-1.5 py-0.5 ') +
        'rounded-field border active:opacity-60 ' +
        (jenis === 'bonding' ? 'border-line bg-surface' : 'border-transparent bg-primary-tint')
      }>
      <Text className={(besar ? 'text-xs ' : 'text-[11px] ') + 'font-semibold text-primary'}>{kod}</Text>
    </Pressable>
  );
}

/**
 * Pantauan Usrah Sekolah: jadual BULANAN (Jan–Dis) setiap kumpulan — "Tiada" jika tidak berusrah bulan itu,
 * jika ada: kod Fikrah yang dibuat (F1, F2 ...). Ketuk nombor kumpulan -> nama naqib + generasi (ketuk nama -> sejarah sesi).
 */
export default function PerkaderanGroupsScreen() {
  const router = useRouter();
  const goBack = useGoBack();
  const { height } = useWindowDimensions();
  const desktop = useIsDesktop();
  const { loading: accessLoading, canView } = usePerkaderanAccess();

  const tahunIni = new Date().getFullYear();
  const bulanIni = new Date().getMonth();
  const [tahun, setTahun] = useState(tahunIni);
  const [tahunList, setTahunList] = useState<number[]>([tahunIni]);
  const tahunRef = useRef(tahunIni);
  const seqRef = useRef(0);
  const [sesiBuka, setSesiBuka] = useState<SesiBuka | null>(null);

  const [naqibs, setNaqibs] = useState<NaqibOverview[]>([]);
  const [slots, setSlots] = useState<{ sekolah: string; slots: PerkaderanSlot[] }[]>([]);
  const [bulanan, setBulanan] = useState<Map<string, (SelBulan[] | null)[]>>(new Map());
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<Banner>(null);
  const [exporting, setExporting] = useState<DeliveryMode | null>(null);
  const [exportingBulanan, setExportingBulanan] = useState<DeliveryMode | null>(null);
  const [detail, setDetail] = useState<GroupRow | null>(null);

  const [monthFilter, setMonthFilter] = useState(ALL_MONTHS);
  const [yearFilter, setYearFilter] = useState('');

  const load = useCallback(async () => {
    try {
      const [overview, sekolahList, sesi, tahunSenarai] = await Promise.all([
        fetchNaqibOverview(),
        fetchSekolahList(),
        fetchPantauanBulanan(tahunRef.current),
        fetchTahunSesi(),
      ]);
      setNaqibs(overview);
      setBulanan(sesi);
      setTahunList(tahunSenarai);
      const perSekolah = await Promise.all(
        sekolahList.map(async (x) => ({
          sekolah: x.nama,
          slots: await fetchSlots(x.nama),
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

  // Tukar tahun: hanya sesi dimuat semula (kumpulan/naqib tidak berubah ikut tahun).
  const pilihTahun = useCallback(async (y: number) => {
    tahunRef.current = y;
    setTahun(y);
    const seq = ++seqRef.current;
    try {
      const sesi = await fetchPantauanBulanan(y);
      if (seq === seqRef.current) setBulanan(sesi);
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

  const bukaSesi = (g: GroupRow, sesiId: string) =>
    setSesiBuka({ id: sesiId, tajuk: 'T' + g.tingkatan + ' K' + g.no + ' · ' + g.sekolah, naqib: g.people.map((p) => namaPendek(p.nama)) });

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
                  desktop
                    ? 'Ketuk kod sesi (cth F1) untuk lihat butiran sesi. Ketuk nama naqib untuk sejarah sesinya.'
                    : 'Ketuk kod sesi (cth F1) untuk lihat butiran. Ketuk nombor kumpulan untuk lihat naqib.'
                }
              />

              {tahunList.length > 1 ? (
                <TabBar value={String(tahun)} options={tahunList.map((y) => ({ value: String(y), label: String(y) }))} onChange={(v) => void pilihTahun(Number(v))} />
              ) : null}

              {desktop ? (
                <View className="gap-5">
                  {bySekolah.map(({ sekolah, rows }) => {
                    const tingkatanList = [...new Set(rows.map((g) => g.tingkatan))];
                    return (
                      <View key={sekolah} className="overflow-hidden rounded-card border border-line bg-surface">
                        <View className="flex-row items-baseline justify-between border-b border-line bg-primary-tint px-5 py-3">
                          <Text className="text-base font-bold text-ink">{sekolah}</Text>
                          <Text className="text-xs text-ink-muted">
                            {rows.length} kumpulan · {rows.reduce((n, g) => n + jumlahSesi(g.bulan), 0)} sesi
                          </Text>
                        </View>
                        <ScrollView horizontal showsHorizontalScrollIndicator nestedScrollEnabled contentContainerStyle={{ minWidth: '100%' }}>
                          <View style={{ flex: 1, minWidth: 1000 }}>
                            <View className="flex-row items-center px-5 py-2.5">
                              <Text style={{ width: DESK_GRUP }} className="text-xs font-semibold text-ink-muted">
                                Kumpulan
                              </Text>
                              <Text style={{ flex: 2, minWidth: 150 }} className="text-xs font-semibold text-ink-muted">
                                Naqib
                              </Text>
                              {BULAN_PENDEK.map((b) => (
                                <Text key={b} style={{ flex: 1, minWidth: 58 }} className="text-xs font-semibold text-ink-muted">
                                  {b}
                                </Text>
                              ))}
                              <Text style={{ width: DESK_SESI }} className="text-right text-xs font-semibold text-ink-muted">
                                Sesi
                              </Text>
                            </View>
                            {tingkatanList.map((t) => (
                              <View key={t}>
                                <View style={{ backgroundColor: TINGKATAN_WARNA[t] }} className="border-t border-line px-5 py-1.5">
                                  <Text className="text-xs font-bold text-ink">{'Tingkatan ' + t}</Text>
                                </View>
                                {rows
                                  .filter((g) => g.tingkatan === t)
                                  .map((g) => (
                                    <View key={g.groupId} className="flex-row items-center border-t border-line px-5 py-3">
                                      <Text style={{ width: DESK_GRUP }} className="text-sm font-bold text-ink">
                                        {'K' + g.no}
                                      </Text>
                                      <View style={{ flex: 2, minWidth: 150 }} className="gap-0.5 pr-3">
                                        {g.people.map((p) => (
                                          <Pressable
                                            key={p.id}
                                            accessibilityRole="button"
                                            onPress={() => router.push({ pathname: '/(app)/admin/naqib-session-history', params: { memberId: p.id, naqibName: p.nama } })}
                                            className="active:opacity-60">
                                            <Text className="text-sm text-ink" numberOfLines={1}>
                                              {namaPendek(p.nama)} <Text className="text-xs text-ink-muted">{p.gen}</Text>
                                            </Text>
                                          </Pressable>
                                        ))}
                                      </View>
                                      {BULAN_PENDEK.map((b, m) => {
                                        const sel = g.bulan[m];
                                        return (
                                          <View key={b} style={{ flex: 1, minWidth: 58 }} className="flex-row flex-wrap items-center gap-1 pr-1">
                                            {sel && sel.length > 0 ? (
                                              sesiDalamSel(sel).map((x) => <Kod key={x.sesiId} kod={x.kod} jenis={x.jenis} besar onPress={() => bukaSesi(g, x.sesiId)} />)
                                            ) : (
                                              <Text className="text-xs text-ink-faint">{akan(m) ? '' : 'Tiada'}</Text>
                                            )}
                                          </View>
                                        );
                                      })}
                                      <Text style={{ width: DESK_SESI }} className="text-right text-sm font-semibold text-ink">
                                        {jumlahSesi(g.bulan)}
                                      </Text>
                                    </View>
                                  ))}
                              </View>
                            ))}
                          </View>
                        </ScrollView>
                      </View>
                    );
                  })}
                </View>
              ) : (
                <View>
                  <View className="mb-2 flex-row gap-3">
                    {Object.entries(TINGKATAN_WARNA).map(([t, c]) => (
                      <View key={t} className="flex-row items-center gap-1.5">
                        <View style={{ backgroundColor: c }} className="h-3 w-3 rounded-sm border border-line" />
                        <Text className="text-xs text-ink-muted">{'Tingkatan ' + t}</Text>
                      </View>
                    ))}
                  </View>
                  <View className="overflow-hidden rounded-card border border-line bg-surface">
                    <ScrollView horizontal showsHorizontalScrollIndicator nestedScrollEnabled>
                      <View style={{ width: TABLE_W }}>
                        <View className="flex-row border-b border-line bg-primary-tint px-2 py-1.5">
                          <Text style={{ width: W_GRUP }} className="text-[11px] font-semibold text-ink-muted">
                            Kump.
                          </Text>
                          {BULAN_PENDEK.map((b) => (
                            <Text key={b} style={{ width: W_BLN }} className="text-[11px] font-semibold text-ink-muted">
                              {b}
                            </Text>
                          ))}
                        </View>
                        <ScrollView nestedScrollEnabled style={{ maxHeight: Math.max(320, height - 330) }}>
                          {groups.map((g, i) => (
                            <View key={g.groupId}>
                              {i === 0 || groups[i - 1]!.sekolah !== g.sekolah ? (
                                <Text className="bg-surface-muted px-2 py-1 text-xs font-bold text-ink">{g.sekolah}</Text>
                              ) : null}
                              <View style={{ backgroundColor: TINGKATAN_WARNA[g.tingkatan] }} className="flex-row items-center border-t border-line px-2 py-1">
                                <Pressable accessibilityRole="button" onPress={() => setDetail(g)} style={{ width: W_GRUP }} className="active:opacity-60">
                                  <Text className="text-xs font-semibold text-primary" numberOfLines={1}>
                                    {'T' + g.tingkatan + ' K' + g.no}
                                  </Text>
                                </Pressable>
                                {BULAN_PENDEK.map((b, m) => {
                                  const sel = g.bulan[m];
                                  return (
                                    <View key={b} style={{ width: W_BLN }} className="flex-row flex-wrap items-center gap-1 pr-1">
                                      {sel && sel.length > 0 ? (
                                        sesiDalamSel(sel).map((x) => <Kod key={x.sesiId} kod={x.kod} jenis={x.jenis} besar={false} onPress={() => bukaSesi(g, x.sesiId)} />)
                                      ) : (
                                        <Text className="text-[11px] text-ink-faint">{akan(m) ? '' : 'Tiada'}</Text>
                                      )}
                                    </View>
                                  );
                                })}
                              </View>
                            </View>
                          ))}
                        </ScrollView>
                      </View>
                    </ScrollView>
                  </View>
                </View>
              )}
            </View>
          )}

          <View>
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
          </View>

          <View className="pb-8">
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
      </Screen>

      <SesiSheet sesiId={sesiBuka?.id ?? null} tajuk={sesiBuka?.tajuk ?? ''} naqib={sesiBuka?.naqib ?? []} onClose={() => setSesiBuka(null)} />

      <FormModal
        visible={detail !== null}
        title={detail ? 'T' + detail.tingkatan + ' K' + detail.no + ' · ' + detail.sekolah : ''}
        dismissable
        onClose={() => setDetail(null)}
      >
        <View className="gap-2">
          {(detail?.people ?? []).map((p) => (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              onPress={() => {
                setDetail(null);
                router.push({
                  pathname: '/(app)/admin/naqib-session-history',
                  params: { memberId: p.id, naqibName: p.nama },
                });
              }}
              className="flex-row items-center justify-between rounded-card border border-line bg-surface px-3 py-2 active:opacity-70"
            >
              <Text className="flex-1 text-sm font-semibold text-ink">{p.nama}</Text>
              <Text className="text-sm text-ink-muted">{p.gen}</Text>
            </Pressable>
          ))}
          <Text className="text-xs text-ink-faint">Ketuk nama untuk lihat sejarah sesi naqib.</Text>
        </View>
      </FormModal>
    </>
  );
}
