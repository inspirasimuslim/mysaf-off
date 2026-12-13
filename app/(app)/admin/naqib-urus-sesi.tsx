import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { ScreenHeader } from '@/components/screen-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { FormModal } from '@/components/ui/form-modal';
import { LoadingScreen } from '@/components/ui/loading-screen';
import { Notice } from '@/components/ui/notice';
import { PickerField } from '@/components/ui/picker-field';
import { Screen } from '@/components/ui/screen';
import { toMalayErrorVerbose } from '@/lib/errors';
import { useGoBack } from '@/lib/navigation';
import {
  fetchAttendanceCandidates,
  fetchAttendanceCounts,
  fetchMadU,
  fetchMyGroups,
  fetchKumpulanRekod,
  fetchSessionPencatat,
  fetchSessions,
  fetchTidakHadir,
  type AttendanceCandidate,
  type KumpulanRekod,
} from '@/lib/perkaderan';
import { fetchSilibus, type SilibusRow } from '@/lib/perkaderan-program';
import { sesiFlash } from '@/lib/sesi-flash';
import type { UsrahGroup, UsrahSession } from '@/types/database';
import { fmtDateWeekday } from '@/lib/format-date';
import { generationLabel } from '@/types/database';
import { namaPendek } from '@/lib/perkaderan-pantauan';

function dateLabel(value: string): string {
  const parsed = new Date(value + 'T00:00:00');
  if (Number.isNaN(parsed.getTime())) return value;
  return fmtDateWeekday(parsed);
}

function groupLabel(group: UsrahGroup): string {
  const ting = group.tingkatan ? group.tingkatan.replace('Tingkatan ', 'T') : null;
  return [group.sekolah, ting, group.no_kumpulan ? 'K' + group.no_kumpulan : null].filter(Boolean).join(' · ');
}

/**
 * Urus Sesi Usrah (panel naqib) - satu halaman: butang "Rekod Sesi Baharu" di atas dan sejarah sesi di bawah.
 * Sejarah VIEW-ONLY (butiran setiap sesi, bilangan hadir berbanding jumlah mad'u, senarai hadir / tidak hadir bila ditekan).
 * Selepas borang sesi disimpan ia terus kembali ke sini (`kembali=urus-sesi`) dan senarai dimuat semula.
 */
export default function NaqibUrusSesiScreen() {
  const goBack = useGoBack();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [groups, setGroups] = useState<UsrahGroup[]>([]);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<UsrahSession[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [totalMadU, setTotalMadU] = useState(0);
  const [silibus, setSilibus] = useState<SilibusRow[]>([]);
  /** Notis kejayaan daripada borang sesi (dibaca sekali setiap kali halaman difokus). */
  const [flash, setFlash] = useState<string | null>(null);
  /** Kumpulan dipilih, untuk bacaan dalam `useFocusEffect` (closure `[]` tidak nampak `groupId` terkini). */
  const groupIdRef = useRef<string | null>(null);

  /** Siapa yang menghantar setiap sesi (peta sesi -> nama) dan naqib kumpulan ini. */
  const [pencatat, setPencatat] = useState<Record<string, string>>({});
  const [kumpulanInfo, setKumpulanInfo] = useState<KumpulanRekod | null>(null);
  const [info, setInfo] = useState<UsrahSession | null>(null);
  const [infoSebab, setInfoSebab] = useState<Record<string, string>>({});
  const [infoRoster, setInfoRoster] = useState<AttendanceCandidate[] | null>(null);

  const [viewing, setViewing] = useState<UsrahSession | null>(null);
  const [roster, setRoster] = useState<AttendanceCandidate[] | null>(null);
  const [rosterError, setRosterError] = useState<string | null>(null);

  const loadGroup = useCallback(async (group: UsrahGroup) => {
    const [sessionRows, madU, silibusRows] = await Promise.all([
      fetchSessions(group.id),
      fetchMadU(group.id),
      fetchSilibus(group.tingkatan),
    ]);
    setSessions(sessionRows);
    setTotalMadU(madU.length);
    setSilibus(silibusRows);
    setCounts(await fetchAttendanceCounts(sessionRows.map((s) => s.id)));
    setPencatat(await fetchSessionPencatat(group.id).catch(() => ({})));
    setKumpulanInfo((await fetchKumpulanRekod().catch(() => [])).find((g) => g.group_id === group.id) ?? null);
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const baru = sesiFlash.ambil();
      setFlash(baru?.mesej ?? null);
      if (baru) groupIdRef.current = baru.groupId;
      setLoading(true);
      setError(null);
      fetchMyGroups()
        .then(async (mine) => {
          if (!active) return;
          setGroups(mine);
          const current = mine.find((g) => g.id === groupIdRef.current) ?? mine[0] ?? null;
          groupIdRef.current = current?.id ?? null;
          setGroupId(current?.id ?? null);
          if (current) await loadGroup(current);
        })
        .catch((caught) => active && setError(toMalayErrorVerbose(caught, 'Gagal memuatkan sejarah sesi.')))
        .finally(() => active && setLoading(false));
      return () => {
        active = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const pickGroup = useCallback(
    async (next: string | null) => {
      const group = groups.find((g) => g.id === next);
      if (!group) return;
      groupIdRef.current = group.id;
      setGroupId(group.id);
      setLoading(true);
      setError(null);
      try {
        await loadGroup(group);
      } catch (caught) {
        setError(toMalayErrorVerbose(caught, 'Gagal memuatkan sejarah sesi.'));
      } finally {
        setLoading(false);
      }
    },
    [groups, loadGroup],
  );

  const openAttendance = useCallback(async (session: UsrahSession) => {
    setViewing(session);
    setRoster(null);
    setRosterError(null);
    try {
      setRoster(await fetchAttendanceCandidates(session.group_id, session.id));
    } catch (caught) {
      setRosterError(toMalayErrorVerbose(caught, 'Gagal memuatkan kehadiran.'));
    }
  }, []);

  const bukaInfo = useCallback(async (session: UsrahSession) => {
    setInfo(session);
    setInfoRoster(null);
    setInfoSebab({});
    try {
      const [r, s] = await Promise.all([fetchAttendanceCandidates(session.group_id, session.id), fetchTidakHadir(session.id).catch(() => ({}) as Record<string, string>)]);
      setInfoRoster(r);
      setInfoSebab(s);
    } catch {
      setInfoRoster([]);
    }
  }, []);

  const namaNaqib = (id: string): string => {
    const n = kumpulanInfo?.naqib.find((x) => x.id === id);
    return n ? namaPendek(n.nama) + (n.gen ? ' ' + generationLabel(n.gen) : '') : 'Naqib';
  };
  /** Sesi dihantar oleh orang yang bukan naqib kumpulan ini. */
  const daripadaLain = (session: UsrahSession): boolean => {
    const nama = pencatat[session.id];
    return Boolean(nama) && !(kumpulanInfo?.naqib ?? []).some((n) => n.nama === nama);
  };

  const silibusCodes = useCallback(
    (session: UsrahSession): string[] =>
      (session.silibus_ids ?? [])
        .map((id) => silibus.find((row) => row.id === id))
        .filter((row): row is SilibusRow => Boolean(row))
        .map((row) => 'F' + row.urutan + ' · ' + row.tajuk),
    [silibus],
  );

  const group = groups.find((g) => g.id === groupId) ?? null;
  const hadirList = useMemo(() => (roster ?? []).filter((r) => r.hadir), [roster]);
  const tidakHadirList = useMemo(() => (roster ?? []).filter((r) => !r.hadir), [roster]);

  if (loading && groups.length === 0 && !error) return <LoadingScreen />;

  return (
    <>
      <Screen padTop={false}>
        <ScreenHeader eyebrow="Panel Naqib" title="Urus Sesi Usrah" subtitle={group ? groupLabel(group) : undefined} onBackPress={goBack} />

        <View className="gap-4 px-gutter pt-6 pb-8">
          {error ? <Text className="text-sm text-negative">{error}</Text> : null}
          {flash ? <Notice tone="positive" message={flash} /> : null}

          {group ? (
            <Button
              label="Rekod Sesi Baharu"
              onPress={() => router.push({ pathname: '/(app)/admin/usrah-session-form', params: { groupId: group.id, kembali: 'urus-sesi' } })}
            />
          ) : null}

          {groups.length > 1 ? (
            <PickerField
              label="Kumpulan"
              value={groupId}
              options={groups.map((g) => ({ value: g.id, label: groupLabel(g) }))}
              onChange={(next) => void pickGroup(next)}
            />
          ) : null}

          {!group ? (
            <EmptyState icon="people-outline" title="Tiada kumpulan" description="Anda belum ditetapkan kepada mana-mana kumpulan." />
          ) : loading ? (
            <LoadingScreen />
          ) : sessions.length === 0 ? (
            <EmptyState icon="calendar-outline" title="Belum ada sesi" description="Sesi yang anda rekod akan muncul di sini." />
          ) : (
            <View className="gap-3">
              <Text className="text-sm font-semibold text-ink-muted">Sejarah Sesi</Text>
              {sessions.map((session) => {
                const rekod = session.jumlah_rekod != null && session.hadir_rekod != null;
                const hadir = rekod ? (session.hadir_rekod as number) : (counts[session.id] ?? 0);
                const jumlah = rekod ? (session.jumlah_rekod as number) : totalMadU;
                const codes = silibusCodes(session);
                return (
                  <Card key={session.id}>
                    <View className="gap-2">
                      <View className="flex-row items-center justify-between gap-2">
                        <Text className="flex-1 text-base font-semibold text-ink">{dateLabel(session.session_date)}</Text>
                        {daripadaLain(session) ? <Badge label="Dilapor naqib lain" tone="warn" /> : null}
                        <Badge
                          label={session.jenis === 'bonding' ? 'Bonding' : 'Fikrah'}
                          tone={session.jenis === 'bonding' ? 'neutral' : 'positive'}
                        />
                      </View>
                      {session.location_text ? <Text className="text-sm text-ink-muted">Tempat: {session.location_text}</Text> : null}
                      {codes.map((code) => (
                        <Text key={code} className="text-sm text-ink">
                          {code}
                        </Text>
                      ))}
                      {session.topik ? <Text className="text-sm text-ink-muted">Tajuk: {session.topik}</Text> : null}
                      {session.refleksi ? <Text className="text-sm text-ink-muted">Ulasan: {session.refleksi}</Text> : null}
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void bukaInfo(session)}
                        className="self-start rounded-field border border-line bg-surface px-3 py-1.5 active:opacity-70">
                        <Text className="text-sm font-semibold text-primary">Info sesi →</Text>
                      </Pressable>
                      {rekod ? (
                        <Text className="text-sm font-semibold text-ink">
                          Kehadiran: {hadir}/{jumlah} mad&apos;u
                        </Text>
                      ) : (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => void openAttendance(session)}
                          className="self-start rounded-field border border-line bg-surface px-3 py-1.5 active:opacity-70">
                          <Text className="text-sm font-semibold text-primary">
                            Kehadiran: {hadir}/{jumlah} mad&apos;u →
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  </Card>
                );
              })}
            </View>
          )}
        </View>
      </Screen>

      <FormModal visible={info !== null} title={info ? dateLabel(info.session_date) : 'Info Sesi'} description="Maklumat penuh sesi usrah" onClose={() => setInfo(null)}>
        {info ? (
          <View className="gap-2">
            <Text className="text-sm text-ink">Dihantar oleh: <Text className="font-semibold">{pencatat[info.id] ?? 'Tidak direkod (sesi import)'}</Text></Text>
            <Text className="text-sm text-ink">Jenis: {info.jenis === 'bonding' ? 'Bonding' : 'Fikrah'}</Text>
            {info.location_text ? <Text className="text-sm text-ink">Tempat: {info.location_text}</Text> : null}
            {silibusCodes(info).map((code) => (
              <Text key={code} className="text-sm text-ink">{code}</Text>
            ))}
            {info.topik ? <Text className="text-sm text-ink">Tajuk: {info.topik}</Text> : null}
            {info.refleksi ? <Text className="text-sm text-ink">Ulasan: {info.refleksi}</Text> : null}
            {info.naqib_hadir_ids ? (
              <Text className="text-sm text-ink">Naqib hadir: {info.naqib_hadir_ids.length > 0 ? info.naqib_hadir_ids.map(namaNaqib).join(', ') : '-'}</Text>
            ) : null}
            {info.naqib_jemputan ? <Text className="text-sm text-ink">Naqib jemputan: {info.naqib_jemputan}</Text> : null}
            {infoRoster === null ? (
              <LoadingScreen />
            ) : (
              <View className="gap-1 pt-2">
                <Text className="text-xs font-semibold uppercase text-ink-faint">{'Hadir (' + infoRoster.filter((r) => r.hadir).length + ')'}</Text>
                {infoRoster.filter((r) => r.hadir).map((r) => (
                  <Text key={r.mad_u_id} className="text-base text-ink">{r.nama}</Text>
                ))}
                <Text className="pt-2 text-xs font-semibold uppercase text-ink-faint">{'Tidak hadir (' + infoRoster.filter((r) => !r.hadir).length + ')'}</Text>
                {infoRoster.filter((r) => !r.hadir).map((r) => (
                  <Text key={r.mad_u_id} className="text-base text-ink-muted">{r.nama + (infoSebab[r.mad_u_id] ? ' - ' + infoSebab[r.mad_u_id] : '')}</Text>
                ))}
              </View>
            )}
          </View>
        ) : null}
      </FormModal>

      <FormModal
        visible={viewing !== null}
        title={viewing ? dateLabel(viewing.session_date) : 'Kehadiran'}
        description="Senarai kehadiran mad'u"
        onClose={() => setViewing(null)}>
        {rosterError ? (
          <Text className="text-sm text-negative">{rosterError}</Text>
        ) : roster === null ? (
          <LoadingScreen />
        ) : (
          <View className="gap-4">
            <View>
              <Text className="text-xs font-semibold uppercase text-ink-faint">{'Hadir (' + hadirList.length + ')'}</Text>
              {hadirList.length === 0 ? (
                <Text className="mt-1 text-sm text-ink-muted">Tiada.</Text>
              ) : (
                hadirList.map((r) => (
                  <Text key={r.mad_u_id} className="mt-1 text-base text-ink">
                    {r.nama}
                  </Text>
                ))
              )}
            </View>
            <View>
              <Text className="text-xs font-semibold uppercase text-ink-faint">{'Tidak hadir (' + tidakHadirList.length + ')'}</Text>
              {tidakHadirList.length === 0 ? (
                <Text className="mt-1 text-sm text-ink-muted">Tiada.</Text>
              ) : (
                tidakHadirList.map((r) => (
                  <Text key={r.mad_u_id} className="mt-1 text-base text-ink-muted">
                    {r.nama}
                  </Text>
                ))
              )}
            </View>
          </View>
        )}
      </FormModal>
    </>
  );
}
