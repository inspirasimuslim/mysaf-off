import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { SesiSheet } from '@/components/perkaderan-sesi-sheet';
import { ScreenHeader } from '@/components/screen-header';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadingScreen } from '@/components/ui/loading-screen';
import { Screen } from '@/components/ui/screen';
import { SectionTitle } from '@/components/ui/section-title';
import { ToastBanner } from '@/components/ui/toast';
import { usePerkaderanAccess } from '@/lib/department-access';
import { toMalayErrorVerbose } from '@/lib/errors';
import { fetchMembersForPicker } from '@/lib/members';
import { useGoBack } from '@/lib/navigation';
import { fetchAttendanceCounts, fetchGroup, fetchMadU, fetchSessions } from '@/lib/perkaderan';
import { namaPendek } from '@/lib/perkaderan-pantauan';
import { usePermissions } from '@/lib/permissions';
import { generationLabel, type MemberPickerRow, type UsrahGroup, type UsrahMadU, type UsrahSession } from '@/types/database';

/** 'YYYY-MM-DD' -> '12 Sep 2026'. */
function tarikh(value: string): string {
  const d = new Date(value + 'T00:00:00');
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString('ms-MY', { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * Perjalanan usrah SATU kumpulan - paparan BACA SAHAJA (dibuka dari Pantauan Usrah Sekolah dengan mengetik K#).
 * Naqib (teks biasa, tiada pautan), senarai mad'u, senarai sesi. Ketik sesi -> butiran + kehadiran; mengubah apa-apa
 * hanya melalui butang `Sunting sesi` yang membuka borang sesi.
 */
export default function PerkaderanKumpulanInfoScreen() {
  const router = useRouter();
  const goBack = useGoBack();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { loading: permissionsLoading, isSuperAdmin } = usePermissions();
  const { loading: accessLoading, canEdit: departmentCanEdit } = usePerkaderanAccess();
  const canEdit = isSuperAdmin() || departmentCanEdit;

  const [group, setGroup] = useState<UsrahGroup | null>(null);
  const [madU, setMadU] = useState<UsrahMadU[]>([]);
  const [sessions, setSessions] = useState<UsrahSession[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [ahli, setAhli] = useState<MemberPickerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sesiBuka, setSesiBuka] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const [g, mu, ses, picker] = await Promise.all([fetchGroup(id), fetchMadU(id), fetchSessions(id), fetchMembersForPicker().catch(() => [] as MemberPickerRow[])]);
      setGroup(g);
      setMadU(mu);
      setSessions(ses);
      setAhli(picker);
      setCounts(await fetchAttendanceCounts(ses.map((s) => s.id)).catch(() => ({})));
      setError(null);
    } catch (caught) {
      setError(toMalayErrorVerbose(caught, 'Gagal memuatkan maklumat kumpulan.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  // Skrin tab/tindanan kekal terpasang: segar semula setiap kali difokus (cth selepas kembali dari borang Sunting).
  useFocusEffect(
    useCallback(() => {
      if (permissionsLoading || accessLoading) return;
      void load();
    }, [accessLoading, load, permissionsLoading]),
  );

  const naqib = useMemo(() => {
    if (!group) return [];
    const info = (memberId: string) => {
      const a = ahli.find((x) => x.id === memberId);
      return { nama: a?.full_name ?? 'Ahli', gen: a?.generasi ? generationLabel(a.generasi) : null };
    };
    return [
      { ...info(group.naqib_member_id), peranan: 'Naqib utama' },
      ...(group.default_partner_naqib_member_id ? [{ ...info(group.default_partner_naqib_member_id), peranan: 'Naqib kedua' }] : []),
      ...(group.naqib_tambahan ?? []).map((m, i) => ({ ...info(m), peranan: 'Naqib tambahan ' + (i + 1) })),
    ];
  }, [group, ahli]);

  if (permissionsLoading || accessLoading || loading) return <LoadingScreen />;

  if (!group) {
    return (
      <Screen padTop={false}>
        <ScreenHeader title="Kumpulan Usrah" onBackPress={goBack} />
        <View className="px-gutter">
          {error ? <ToastBanner tone="negative" message={error} /> : null}
          <EmptyState icon="alert-circle-outline" title="Kumpulan tidak dijumpai" description="Kumpulan ini mungkin tiada, atau anda tiada kebenaran melihatnya." />
        </View>
      </Screen>
    );
  }

  const ringkas =
    group.tingkatan && group.no_kumpulan ? 'T' + group.tingkatan.replace('Tingkatan ', '') + ' K' + group.no_kumpulan + ' · ' + group.sekolah : group.group_name;
  const tajukSesi = ringkas;
  const sesiTerpilih = sessions.find((s) => s.id === sesiBuka) ?? null;

  const hadirLabel = (s: UsrahSession): string => {
    if (s.hadir_rekod != null && s.jumlah_rekod != null) return s.hadir_rekod + '/' + s.jumlah_rekod + ' hadir';
    const n = counts[s.id] ?? 0;
    return n > 0 ? n + " mad'u hadir" : 'Kehadiran belum direkod';
  };

  return (
    <>
      <Screen padTop={false}>
        <ScreenHeader eyebrow="Pantauan Usrah Sekolah" title={ringkas} onBackPress={goBack} />

        <View className="gap-6 px-gutter pt-6 pb-8">
          {error ? <ToastBanner tone="negative" message={error} /> : null}

          <View className="gap-2">
            <Text className="text-sm font-bold text-ink">Naqib / Naqibah ({naqib.length})</Text>
            <Card className="gap-1.5 p-3">
              {naqib.map((n, i) => (
                <View key={n.peranan + i} className="flex-row items-baseline gap-2">
                  <Text className="flex-1 text-sm text-ink">
                    {namaPendek(n.nama)}
                    {n.gen ? <Text className="text-xs text-ink-muted">{'  ' + n.gen}</Text> : null}
                  </Text>
                  <Text className="text-[11px] text-ink-muted">{n.peranan}</Text>
                </View>
              ))}
            </Card>
          </View>

          <View className="gap-2">
            <Text className="text-sm font-bold text-ink">Mad&apos;u ({madU.length})</Text>
            {madU.length === 0 ? (
              <Text className="rounded-field border border-line bg-surface px-3 py-3 text-sm text-ink-muted">Belum ada mad&apos;u dalam kumpulan ini.</Text>
            ) : (
              <View className="overflow-hidden rounded-field border border-line bg-surface">
                {madU.map((mu, i) => {
                  const kecil = [mu.tingkatan ? 'T' + mu.tingkatan.replace('Tingkatan ', '') : null, mu.kelas].filter(Boolean).join(' · ');
                  return (
                    <View key={mu.id} className={'flex-row items-center gap-2 px-3 py-1.5 ' + (i > 0 ? 'border-t border-line' : '')}>
                      <Text className="w-5 text-xs text-ink-faint">{i + 1}</Text>
                      <Text className="flex-1 text-sm text-ink" numberOfLines={1}>
                        {mu.nama}
                      </Text>
                      {kecil ? <Text className="text-[11px] text-ink-muted">{kecil}</Text> : null}
                    </View>
                  );
                })}
              </View>
            )}
          </View>

          <View>
            <SectionTitle title={'Sesi usrah (' + sessions.length + ')'} caption="Ketuk sesi untuk lihat naqib hadir dan senarai mad'u hadir / tidak hadir. Terkini dahulu." />
            {sessions.length === 0 ? (
              <EmptyState icon="calendar-outline" title="Belum ada sesi" description="Sesi yang direkod akan muncul di sini." />
            ) : (
              <View className="gap-2">
                {sessions.map((s) => (
                  <Pressable
                    key={s.id}
                    accessibilityRole="button"
                    accessibilityLabel={'Butiran sesi ' + tarikh(s.session_date)}
                    onPress={() => setSesiBuka(s.id)}
                    className="gap-1 rounded-card border border-line bg-surface p-card active:opacity-70">
                    <View className="flex-row items-center gap-2">
                      <Text className="flex-1 text-base font-semibold text-ink">{tarikh(s.session_date)}</Text>
                      <Badge label={s.jenis === 'bonding' ? 'Bonding' : 'Fikrah'} tone={s.jenis === 'bonding' ? 'neutral' : 'positive'} />
                    </View>
                    {s.topik ? (
                      <Text className="text-sm text-ink-muted" numberOfLines={2}>
                        {s.topik}
                      </Text>
                    ) : null}
                    <Text className="text-xs text-ink-faint">{hadirLabel(s)}</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        </View>
      </Screen>

      <SesiSheet
        sesiId={sesiTerpilih?.id ?? null}
        tajuk={tajukSesi}
        naqib={naqib.map((n) => namaPendek(n.nama))}
        onSunting={
          canEdit && sesiTerpilih
            ? () => {
                const sesiId = sesiTerpilih.id;
                setSesiBuka(null);
                router.push({ pathname: '/(app)/admin/usrah-session-form', params: { groupId: group.id, id: sesiId } });
              }
            : undefined
        }
        onClose={() => setSesiBuka(null)}
      />
    </>
  );
}
