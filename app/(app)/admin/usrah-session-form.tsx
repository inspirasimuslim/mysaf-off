import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { ScreenHeader } from '@/components/screen-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DateTimeField } from '@/components/ui/date-time-field';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadingScreen } from '@/components/ui/loading-screen';
import { PickerField } from '@/components/ui/picker-field';
import { Screen } from '@/components/ui/screen';
import { Segmented } from '@/components/ui/segmented';
import { SectionTitle } from '@/components/ui/section-title';
import { SelectRow } from '@/components/ui/select-row';
import { TextField } from '@/components/ui/text-field';
import { ToggleRow } from '@/components/ui/toggle-row';
import { ToastBanner } from '@/components/ui/toast';
import { usePerkaderanUsrahAccess } from '@/lib/department-access';
import { errorCode, toMalayErrorVerbose } from '@/lib/errors';
import { silibusDilaksanakan } from '@/lib/perkaderan-fikrah-kod';
import { namaPendek } from '@/lib/perkaderan-pantauan';
import { fetchSilibusKumpulan, fetchSilibusScope, type SilibusRow } from '@/lib/perkaderan-program';
import { useGoBack } from '@/lib/navigation';
import { sesiFlash } from '@/lib/sesi-flash';
import {
  createSession,
  fetchAttendanceCandidates,
  fetchKumpulanRekod,
  fetchMyMemberId,
  fetchSession,
  fetchSesiRingkas,
  fetchTidakHadir,
  saveAttendance,
  saveTidakHadir,
  updateSession,
  type AttendanceCandidate,
  type KumpulanRekod,
  type SesiRingkas,
} from '@/lib/perkaderan';
import { usePermissions } from '@/lib/permissions';
import { generationLabel, TINGKATAN_OPTIONS } from '@/types/database';
import { fmtDate } from '@/lib/format-date';

type Banner = { tone: 'positive' | 'info' | 'negative'; message: string } | null;

function today(): string {
  const now = new Date();
  return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
}

export default function UsrahSessionFormScreen() {
  const goBack = useGoBack();
  const router = useRouter();
  const { groupId: groupIdParam, id, kembali } = useLocalSearchParams<{ groupId?: string; id?: string; kembali?: string }>();
  const { loading: permissionsLoading, isSuperAdmin, isActiveNaqib } = usePermissions();
  const { loading: accessLoading, canEdit: departmentCanEdit } = usePerkaderanUsrahAccess();

  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<Banner>(null);
  const [canEdit, setCanEdit] = useState(false);
  /** Kumpulan dipilih. Tanpa param `groupId` (naqib dari Hub), kumpulan dipilih daripada kumpulan sendiri. */
  const [groupId, setGroupId] = useState<string | undefined>(groupIdParam);
  /** Semua kumpulan aktif (sendiri dahulu) — naqib boleh melapor untuk kumpulan lain. */
  const [semuaKumpulan, setSemuaKumpulan] = useState<KumpulanRekod[]>([]);
  const [currentGroup, setCurrentGroup] = useState<KumpulanRekod | null>(null);

  const [sessionDate, setSessionDate] = useState(today());
  const [locationText, setLocationText] = useState('');
  const [topik, setTopik] = useState('');
  const [jenis, setJenis] = useState<'fikrah' | 'bonding'>('fikrah');
  const [silibusIds, setSilibusIds] = useState<string[]>([]);
  const [silibusTingkatan, setSilibusTingkatan] = useState<string | null>(null);
  const [silibus, setSilibus] = useState<SilibusRow[]>([]);
  const [refleksi, setRefleksi] = useState('');
  const [naqibHadir, setNaqibHadir] = useState<Set<string>>(new Set());
  const [naqibJemputan, setNaqibJemputan] = useState('');
  const [sebab, setSebab] = useState<Record<string, string>>({});
  /** Sesi yang sudah dilapor untuk kumpulan ini (cegah pendua). */
  const [sesiSedia, setSesiSedia] = useState<SesiRingkas[]>([]);
  const [candidates, setCandidates] = useState<AttendanceCandidate[]>([]);
  const [present, setPresent] = useState<Set<string>>(new Set());
  const [silibusKhusus, setSilibusKhusus] = useState(false);
  /** Sesi Fikrah lain kumpulan ini — asas menanda silibus yang telah dilaksanakan. */
  const [sesiLain, setSesiLain] = useState<{ topik: string | null; silibus_ids: string[] | null }[]>([]);

  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [kumpulan, meId] = await Promise.all([fetchKumpulanRekod(), fetchMyMemberId()]);
      // Kumpulan sendiri dahulu.
      const tersusun = [...kumpulan].sort((x, y) => Number(y.sendiri) - Number(x.sendiri));
      setSemuaKumpulan(tersusun);
      const gid = groupId ?? tersusun[0]?.group_id;
      if (!gid) {
        setLoading(false);
        return;
      }
      if (gid !== groupId) setGroupId(gid);
      const group = tersusun.find((g) => g.group_id === gid) ?? null;
      const [session, attendanceCandidates, sesiKumpulan, tidakHadir] = await Promise.all([
        id ? fetchSession(id) : Promise.resolve(null),
        fetchAttendanceCandidates(gid, id ?? null),
        fetchSesiRingkas(gid).catch(() => [] as SesiRingkas[]),
        id ? fetchTidakHadir(id).catch(() => ({}) as Record<string, string>) : Promise.resolve({} as Record<string, string>),
      ]);

      setCurrentGroup(group);
      setSesiSedia(sesiKumpulan);
      setSesiLain(sesiKumpulan.filter((s) => s.jenis === 'fikrah' && s.id !== id));
      // Admin/Lajnah boleh sunting semua; naqib aktif boleh merekod untuk mana-mana kumpulan (server menyemak hak sunting sesi sedia ada).
      setCanEdit(isSuperAdmin() || departmentCanEdit || isActiveNaqib() || Boolean(group?.sendiri));

      if (session) {
        setSessionDate(session.session_date);
        setLocationText(session.location_text ?? '');
        setTopik(session.topik ?? '');
        setJenis(session.jenis ?? 'fikrah');
        setSilibusIds(session.silibus_ids ?? []);
        setRefleksi(session.refleksi ?? '');
        setNaqibHadir(new Set(session.naqib_hadir_ids ?? []));
        setNaqibJemputan(session.naqib_jemputan ?? '');
      } else {
        // Sesi BAHARU: tandakan diri sendiri hadir jika pemanggil ialah naqib kumpulan ini.
        setNaqibHadir(new Set(meId && group?.naqib.some((n) => n.id === meId) ? [meId] : []));
        setNaqibJemputan('');
      }
      setSebab(tidakHadir);

      setCandidates(attendanceCandidates);
      const sedia = attendanceCandidates.map((c) => c.tingkatan).find(Boolean) ?? null;
      setSilibusTingkatan(group?.tingkatan ?? sedia);
      setPresent(new Set(attendanceCandidates.filter((c) => c.hadir).map((c) => c.mad_u_id)));
    } catch (caught) {
      setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal memuatkan sesi.') });
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departmentCanEdit, groupId, id, isSuperAdmin]);

  useEffect(() => {
    if (permissionsLoading || accessLoading) return;
    void load();
  }, [accessLoading, load, permissionsLoading]);

  const toggle = useCallback((madUId: string) => {
    setPresent((current) => {
      const next = new Set(current);
      if (next.has(madUId)) next.delete(madUId);
      else next.add(madUId);
      return next;
    });
  }, []);

  /*
    Kekal pada skrin ini selepas simpan (bukan `goBack()` serta-merta) —
    admin/naqib patut nampak notis kejayaan yang jelas dengan mata sendiri.
    Sesi BAHARU: `router.setParams` menukar skrin ini kepada mod SUNTING bagi
    sesi yang baru dicipta (tanpa navigasi), supaya tekan "Simpan" sekali lagi
    mengemas kini baris SAMA dan bukan mencipta pendua.
  */
  const save = useCallback(async () => {
    if (!groupId || saving) return;

    // Semakan sebelum hantar — pelayan menyemak semula, tetapi mesej di sini lebih cepat dan jelas.
    const semak = (): string | null => {
      if (!sessionDate) return 'Pilih tarikh sesi.';
      if (sessionDate > today()) return 'Tarikh sesi tidak boleh pada masa hadapan. Rekod sesi selepas ia berlangsung.';
      if (!locationText.trim()) return 'Isi lokasi sesi.';
      if (jenis === 'fikrah' && silibusIds.length === 0 && !topik.trim()) {
        return 'Pilih silibus Fikrah yang dibincangkan (atau tulis topik jika tiada dalam senarai).';
      }
      if (present.size === 0) return "Tandakan sekurang-kurangnya seorang mad'u yang hadir.";
      if (naqibHadir.size === 0 && naqibJemputan.trim().length < 2) return 'Tandakan naqib/naqibah yang hadir, atau isi nama naqib/naqibah jemputan.';
      const pendua = sesiSedia.find((s) => s.id !== id && s.session_date === sessionDate && s.jenis === jenis);
      if (pendua) return 'Sesi ' + (jenis === 'fikrah' ? 'Fikrah' : 'Bonding') + ' pada ' + fmtDate(sessionDate) + ' sudah dilapor' + (pendua.pencatat ? ' oleh ' + namaPendek(pendua.pencatat) : '') + ' untuk kumpulan ini. Tidak boleh dilapor dua kali.';
      return null;
    };
    const masalah = semak();
    if (masalah) {
      setBanner({ tone: 'negative', message: masalah });
      return;
    }

    setBanner(null);
    setSaving(true);
    try {
      const input = {
        session_date: sessionDate,
        location_text: locationText.trim() || null,
        topik: topik.trim() || null,
        jenis,
        silibus_ids: jenis === 'fikrah' ? silibusIds : [],
        refleksi: refleksi.trim() || null,
        naqib_hadir_ids: [...naqibHadir],
        naqib_jemputan: naqibJemputan.trim() || null,
      };
      const wasCreate = !id;
      const savedSession = id ? await updateSession(id, input) : await createSession(groupId, input);
      // Tukar kepada mod SUNTING serta-merta: jika kehadiran/tetamu gagal disimpan, tekan Simpan semula mengemas kini sesi SAMA
      // (bukan mencipta pendua).
      if (wasCreate) router.setParams({ id: savedSession.id });
      await saveAttendance(savedSession.id, [...present]);
      await saveTidakHadir(
        savedSession.id,
        candidates.filter((c) => !present.has(c.mad_u_id)).map((c) => ({ mad_u_id: c.mad_u_id, sebab: sebab[c.mad_u_id] ?? '' })),
      );
      if (wasCreate && (kembali === 'urus-sesi' || kembali === 'kumpulan-lain')) {
        // Naqib dari halaman Urus Sesi: terus kembali ke sana (senarai dimuat semula, notis kejayaan dipapar di sana).
        sesiFlash.set('Sesi berjaya direkod.', groupId);
        router.dismissTo(kembali === 'kumpulan-lain' ? '/(app)/admin/naqib-kumpulan-lain' : '/(app)/admin/naqib-urus-sesi');
        return;
      }
      setBanner({ tone: 'positive', message: wasCreate ? 'Sesi berjaya direkod.' : 'Perubahan berjaya disimpan.' });
    } catch (caught) {
      const code = errorCode(caught);
      const message =
        code === '23505'
          ? 'Sesi jenis ini pada tarikh ini sudah direkod untuk kumpulan ini. Buka sesi itu dalam Sejarah Sesi, atau tukar tarikh/jenis.'
          : code === 'P0001'
            ? ((caught as { message?: string }).message ?? 'Gagal menyimpan sesi.')
            : toMalayErrorVerbose(caught, 'Gagal menyimpan sesi.');
      setBanner({ tone: 'negative', message });
    } finally {
      setSaving(false);
    }
  }, [candidates, groupId, id, jenis, kembali, locationText, naqibHadir, naqibJemputan, present, refleksi, router, saving, sebab, sesiSedia, sessionDate, silibusIds, topik]);

  // Silibus mengikut sekolah + tingkatan kumpulan (khusus sekolah jika ada, jika tidak senarai lalai).
  useEffect(() => {
    let active = true;
    const sekolah = currentGroup?.sekolah;
    const tingkatan = currentGroup?.tingkatan ?? silibusTingkatan;
    if (!tingkatan) {
      setSilibus([]);
      return;
    }
    const muat = sekolah && currentGroup?.tingkatan ? fetchSilibusKumpulan(sekolah, tingkatan) : fetchSilibusScope(null, tingkatan).then((rows) => rows.map((r) => ({ ...r, khusus: false })));
    muat
      .then((rows) => {
        if (!active) return;
        setSilibus(rows);
        setSilibusKhusus(rows.some((r) => r.khusus));
      })
      .catch(() => active && setSilibus([]));
    return () => {
      active = false;
    };
  }, [currentGroup?.sekolah, currentGroup?.tingkatan, silibusTingkatan]);

  const toggleSilibus = useCallback((silibusId: string) => {
    setSilibusIds((current) => (current.includes(silibusId) ? current.filter((x) => x !== silibusId) : [...current, silibusId]));
  }, []);

  // Silibus yang sudah dilaksanakan dalam sesi LAIN kumpulan ini (sesi yang sedang disunting dikecualikan oleh fetch).
  const siap = useMemo(() => silibusDilaksanakan(sesiLain, currentGroup?.tingkatan ?? silibusTingkatan, silibus), [sesiLain, currentGroup?.tingkatan, silibusTingkatan, silibus]);

  const semuaHadir = candidates.length > 0 && candidates.every((c) => present.has(c.mad_u_id));
  const setSemuaHadir = useCallback(
    (next: boolean) => setPresent(next ? new Set(candidates.map((c) => c.mad_u_id)) : new Set()),
    [candidates],
  );

  const hadirCount = present.size;
  const title = useMemo(() => (id ? 'Sunting Sesi' : 'Sesi Baharu'), [id]);

  if (permissionsLoading || accessLoading || loading) return <LoadingScreen />;

  if (!canEdit) {
    return (
      <Screen padTop={false}>
        <ScreenHeader title={title} onBackPress={goBack} />
        <View className="px-gutter">
          <EmptyState
            icon="lock-closed-outline"
            title="Tiada akses"
            description="Menyunting sesi memerlukan kebenaran edit Lajnah Perkaderan (Jabatan Usrah atau MT) atau menjadi naqib kumpulan ini."
          />
        </View>
      </Screen>
    );
  }

  return (
    <>
      <Screen padTop={false}>
        <ScreenHeader eyebrow="Panel Naqib" title={title} subtitle={hadirCount + " mad'u hadir ditanda"} onBackPress={goBack} />

        <View className="gap-6 px-gutter pt-6">
          {banner ? <ToastBanner tone={banner.tone} message={banner.message} /> : null}

          {currentGroup ? (
            <View className="gap-3">
              {!id && !groupIdParam && semuaKumpulan.filter((g) => g.sendiri).length > 1 ? (
                <PickerField
                  label="Kumpulan"
                  value={groupId ?? null}
                  options={semuaKumpulan.filter((g) => g.sendiri).map((g) => ({
                    value: g.group_id,
                    label:
                      [g.sekolah, g.tingkatan ? g.tingkatan.replace('Tingkatan ', 'T') : null, g.no_kumpulan ? 'K' + g.no_kumpulan : null].filter(Boolean).join(' · ') +
                      (g.sendiri ? ' (kumpulan saya)' : ''),
                  }))}
                  onChange={(next) => {
                    if (next && next !== groupId) {
                      setPresent(new Set());
                      setSilibusIds([]);
                      setSebab({});
                      setGroupId(next);
                    }
                  }}
                  disabled={saving}
                />
              ) : null}
              {!currentGroup.sendiri ? (
                <ToastBanner tone="info" message="Anda melapor untuk kumpulan lain. Pastikan sesi ini belum dilapor oleh naqib/naqibah kumpulan tersebut." />
              ) : null}
              <View className="flex-row flex-wrap gap-x-6 gap-y-1 rounded-card border border-line bg-surface p-card">
                <Text className="text-sm text-ink-muted">Sekolah: <Text className="font-semibold text-ink">{currentGroup.sekolah}</Text></Text>
                <Text className="text-sm text-ink-muted">Tingkatan: <Text className="font-semibold text-ink">{currentGroup.tingkatan ?? '-'}</Text></Text>
                <Text className="text-sm text-ink-muted">Kumpulan: <Text className="font-semibold text-ink">{currentGroup.no_kumpulan ?? '-'}</Text></Text>
              </View>
              {sesiSedia.length > 0 ? (
                <View className="gap-1 rounded-card border border-line bg-surface p-card">
                  <Text className="text-sm font-semibold text-ink">Sudah dilapor untuk kumpulan ini</Text>
                  {sesiSedia.slice(0, 6).map((s) => (
                    <Text key={s.id} className="text-xs text-ink-muted">
                      {fmtDate(s.session_date)} · {s.jenis === 'fikrah' ? 'Fikrah' : 'Bonding'}
                      {s.topik ? ' · ' + s.topik : ''}
                      {s.pencatat ? ' · oleh ' + namaPendek(s.pencatat) : ''}
                    </Text>
                  ))}
                  {sesiSedia.length > 6 ? <Text className="text-xs text-ink-muted">…dan {sesiSedia.length - 6} lagi</Text> : null}
                </View>
              ) : null}
            </View>
          ) : null}

          <View className="gap-3">
            <DateTimeField label="Tarikh sesi" mode="date" value={sessionDate} onChange={setSessionDate} disabled={saving} />
            <TextField label="Lokasi" value={locationText} onChangeText={setLocationText} editable={!saving} autoCapitalize="sentences" />
            <Segmented
              label="Jenis sesi"
              value={jenis}
              options={[
                { value: 'fikrah', label: 'Fikrah' },
                { value: 'bonding', label: 'Bonding' },
              ]}
              onChange={setJenis}
              disabled={saving}
            />
            {jenis === 'fikrah' ? (
              <View className="gap-2">
                {currentGroup?.tingkatan ? (
                  <Text className="text-sm font-semibold text-ink">
                    Silibus Fikrah — {currentGroup.sekolah}, {currentGroup.tingkatan}
                    {silibusKhusus ? ' (senarai khusus sekolah)' : ''}
                  </Text>
                ) : (
                  <PickerField
                    label="Silibus Fikrah (tingkatan)"
                    value={silibusTingkatan}
                    options={TINGKATAN_OPTIONS}
                    onChange={setSilibusTingkatan}
                    disabled={saving}
                  />
                )}
                {silibus.length === 0 ? (
                  <Text className="text-xs text-ink-muted">Senarai silibus belum ditetapkan. Tulis topik di bawah, atau minta admin Lajnah isi silibus.</Text>
                ) : (
                  silibus.map((row) => (
                    <SelectRow
                      key={row.id}
                      title={'F' + row.urutan + ' · ' + row.tajuk}
                      subtitle={siap.has(row.id) && !silibusIds.includes(row.id) ? 'Telah dilaksanakan' : undefined}
                      selected={silibusIds.includes(row.id)}
                      disabled={saving || (siap.has(row.id) && !silibusIds.includes(row.id))}
                      onPress={() => toggleSilibus(row.id)}
                    />
                  ))
                )}
                <Text className="text-xs text-ink-muted">
                  Pilih lebih daripada satu jika dua silibus digabungkan dalam satu sesi. Silibus yang telah dilaksanakan dikelabukan.
                </Text>
              </View>
            ) : null}
            <TextField label="Topik / catatan tajuk (pilihan)" value={topik} onChangeText={setTopik} editable={!saving} autoCapitalize="sentences" />
            <TextField
              label="Ulasan / refleksi naqib"
              value={refleksi}
              onChangeText={setRefleksi}
              editable={!saving}
              multiline
              autoCapitalize="sentences"
            />
          </View>

          <View className="gap-3">
            <SectionTitle title="Kehadiran Naqib/Naqibah" caption="Tandakan naqib/naqibah kumpulan yang hadir. Jika ada yang menggantikan, isi nama jemputan di bawah." />
            {(currentGroup?.naqib ?? []).map((n) => (
              <SelectRow
                key={n.id}
                title={namaPendek(n.nama) + (n.gen ? ' ' + generationLabel(n.gen) : '')}
                selected={naqibHadir.has(n.id)}
                disabled={saving}
                onPress={() =>
                  setNaqibHadir((cur) => {
                    const next = new Set(cur);
                    if (next.has(n.id)) next.delete(n.id);
                    else next.add(n.id);
                    return next;
                  })
                }
              />
            ))}
            <TextField label="Naqib/naqibah jemputan (jika ada)" value={naqibJemputan} onChangeText={setNaqibJemputan} editable={!saving} autoCapitalize="words" />
          </View>

          <View className="pb-8">
            <View className="mb-3 flex-row items-center justify-between gap-3">
              <SectionTitle
                title={"Kehadiran Mad'u"}
                caption={
                  id
                    ? "Mad'u yang sudah dibuang tetapi ada rekod hadir pada sesi ini kekal dipapar."
                    : "Mad'u aktif kumpulan ini."
                }
              />
            </View>


            {candidates.length > 0 ? (
              <View className="pb-3">
                <ToggleRow
                  icon="checkmark-done-outline"
                  title="Semua hadir"
                  subtitle="Hidupkan untuk tanda semua. Kemudian nyahtanda nama yang tidak hadir."
                  value={semuaHadir}
                  onValueChange={setSemuaHadir}
                  disabled={saving}
                />
              </View>
            ) : null}

            {candidates.length === 0 ? (
              <EmptyState icon="people-outline" title="Tiada mad'u" description="Lajnah Perkaderan akan menetapkan mad'u kumpulan ini." />
            ) : (
              <View className="gap-2">
                {candidates.map((candidate) => (
                  <View key={candidate.mad_u_id} className="gap-2">
                    <SelectRow
                      title={candidate.nama}
                      subtitle={candidate.tingkatan ?? undefined}
                      selected={present.has(candidate.mad_u_id)}
                      disabled={saving}
                      onPress={() => toggle(candidate.mad_u_id)}>
                      {candidate.removed ? <Badge label="Sudah dibuang daripada senarai aktif" tone="warn" /> : null}
                    </SelectRow>
                    {!present.has(candidate.mad_u_id) ? (
                      <TextField
                        label={'Sebab ' + candidate.nama + ' tidak hadir (pilihan)'}
                        value={sebab[candidate.mad_u_id] ?? ''}
                        onChangeText={(v) => setSebab((cur) => ({ ...cur, [candidate.mad_u_id]: v }))}
                        editable={!saving}
                        autoCapitalize="sentences"
                      />
                    ) : null}
                  </View>
                ))}
              </View>
            )}
          </View>

          <View className="pb-8">
            <Button label="Simpan Sesi" loading={saving} disabled={saving} onPress={() => void save()} />
          </View>
        </View>
      </Screen>

    </>
  );
}
