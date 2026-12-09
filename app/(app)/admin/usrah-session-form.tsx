import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { ScreenHeader } from '@/components/screen-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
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
import { usePerkaderanAccess } from '@/lib/department-access';
import { errorCode, toMalayErrorVerbose } from '@/lib/errors';
import { silibusDilaksanakan } from '@/lib/perkaderan-fikrah-kod';
import { namaPendek } from '@/lib/perkaderan-pantauan';
import { fetchSilibusKumpulan, fetchSilibusScope, type SilibusRow } from '@/lib/perkaderan-program';
import { fetchMembersForPicker } from '@/lib/members';
import { useGoBack } from '@/lib/navigation';
import { sesiFlash } from '@/lib/sesi-flash';
import {
  cariMaduLain,
  createSession,
  fetchAttendanceCandidates,
  fetchGroup,
  fetchMyGroups,
  fetchMyMemberId,
  fetchSession,
  fetchSessionTetamu,
  fetchSesiFikrahKumpulan,
  saveAttendance,
  saveSessionTetamu,
  updateSession,
  type AttendanceCandidate,
  type MaduLainHasil,
} from '@/lib/perkaderan';
import { usePermissions } from '@/lib/permissions';
import { generationLabel, TINGKATAN_OPTIONS, type UsrahGroup } from '@/types/database';

type Banner = { tone: 'positive' | 'info' | 'negative'; message: string } | null;

function today(): string {
  const now = new Date();
  return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
}

export default function UsrahSessionFormScreen() {
  const goBack = useGoBack();
  const router = useRouter();
  const { groupId: groupIdParam, id, kembali } = useLocalSearchParams<{ groupId?: string; id?: string; kembali?: string }>();
  const { loading: permissionsLoading, isSuperAdmin } = usePermissions();
  const { loading: accessLoading, canEdit: departmentCanEdit } = usePerkaderanAccess();

  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<Banner>(null);
  const [canEdit, setCanEdit] = useState(false);
  /** Kumpulan dipilih. Tanpa param `groupId` (naqib dari Hub), kumpulan dipilih daripada kumpulan sendiri. */
  const [groupId, setGroupId] = useState<string | undefined>(groupIdParam);
  const [myGroups, setMyGroups] = useState<UsrahGroup[]>([]);
  const [currentGroup, setCurrentGroup] = useState<UsrahGroup | null>(null);

  const [sessionDate, setSessionDate] = useState(today());
  const [locationText, setLocationText] = useState('');
  const [topik, setTopik] = useState('');
  const [jenis, setJenis] = useState<'fikrah' | 'bonding'>('fikrah');
  const [silibusIds, setSilibusIds] = useState<string[]>([]);
  const [silibusTingkatan, setSilibusTingkatan] = useState<string | null>(null);
  const [silibus, setSilibus] = useState<SilibusRow[]>([]);
  const [refleksi, setRefleksi] = useState('');
  const [partnerNaqibId, setPartnerNaqibId] = useState<string | null>(null);
  const [partnerHadir, setPartnerHadir] = useState(true);
  const [candidates, setCandidates] = useState<AttendanceCandidate[]>([]);
  const [present, setPresent] = useState<Set<string>>(new Set());
  const [silibusKhusus, setSilibusKhusus] = useState(false);
  /** Nama naqib kumpulan (utama, kedua, tambahan) untuk kad maklumat kumpulan. */
  const [naqibNama, setNaqibNama] = useState<string[]>([]);
  /** Sesi Fikrah lain kumpulan ini — asas menanda silibus yang telah dilaksanakan. */
  const [sesiLain, setSesiLain] = useState<{ topik: string | null; silibus_ids: string[] | null }[]>([]);

  // Tetamu: mad'u kumpulan lain (berdaftar) dan nama bebas (tidak berdaftar) yang turut hadir sesi ini.
  const [tetamuMadU, setTetamuMadU] = useState<{ mad_u_id: string; nama: string; butiran: string }[]>([]);
  const [tetamuNama, setTetamuNama] = useState<string[]>([]);
  const [cari, setCari] = useState('');
  const [hasilCari, setHasilCari] = useState<MaduLainHasil[]>([]);
  const [namaBaru, setNamaBaru] = useState('');

  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!groupId) {
      try {
        const mine = await fetchMyGroups();
        setMyGroups(mine);
        if (mine[0]) setGroupId(mine[0].id);
        else setLoading(false);
      } catch (caught) {
        setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal memuatkan kumpulan.') });
        setLoading(false);
      }
      return;
    }
    setLoading(true);
    try {
      if (!id && myGroups.length === 0) setMyGroups(await fetchMyGroups());
      const [group, myMemberId, session, attendanceCandidates, tetamu, ahli, sesiKumpulan] = await Promise.all([
        fetchGroup(groupId),
        fetchMyMemberId(),
        id ? fetchSession(id) : Promise.resolve(null),
        fetchAttendanceCandidates(groupId, id ?? null),
        id ? fetchSessionTetamu(id) : Promise.resolve([]),
        fetchMembersForPicker().catch(() => []),
        fetchSesiFikrahKumpulan(groupId, id ?? null).catch(() => []),
      ]);

      setCurrentGroup(group);
      setSesiLain(sesiKumpulan);
      if (group) {
        const ids = [group.naqib_member_id, group.default_partner_naqib_member_id, ...(group.naqib_tambahan ?? [])].filter((x): x is string => Boolean(x));
        const byId = new Map(ahli.map((a) => [a.id, a]));
        setNaqibNama(ids.map((i) => byId.get(i)).filter((a): a is NonNullable<typeof a> => Boolean(a)).map((a) => namaPendek(a.full_name) + (a.generasi ? ' ' + generationLabel(a.generasi) : '')));
      }
      setCanEdit(
        isSuperAdmin() ||
          departmentCanEdit ||
          Boolean(group && myMemberId && (group.naqib_member_id === myMemberId || group.default_partner_naqib_member_id === myMemberId || (group.naqib_tambahan ?? []).includes(myMemberId))),
      );

      if (session) {
        setSessionDate(session.session_date);
        setLocationText(session.location_text ?? '');
        setTopik(session.topik ?? '');
        setJenis(session.jenis ?? 'fikrah');
        setSilibusIds(session.silibus_ids ?? []);
        setRefleksi(session.refleksi ?? '');
        setPartnerNaqibId(session.partner_naqib_member_id);
        setPartnerHadir(session.partner_naqib_hadir);
      } else {
        // Sesi BAHARU — partner tidak lagi dipilih daripada borang (ditetapkan Lajnah pada kumpulan).
        setPartnerNaqibId(null);
        setPartnerHadir(true);
      }
      setTetamuMadU(tetamu.filter((t) => t.mad_u_id).map((t) => ({ mad_u_id: t.mad_u_id as string, nama: t.nama, butiran: '' })));
      setTetamuNama(tetamu.filter((t) => !t.mad_u_id).map((t) => t.nama));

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
        partner_naqib_member_id: partnerNaqibId,
        partner_naqib_hadir: partnerHadir,
      };
      const wasCreate = !id;
      const savedSession = id ? await updateSession(id, input) : await createSession(groupId, input);
      // Tukar kepada mod SUNTING serta-merta: jika kehadiran/tetamu gagal disimpan, tekan Simpan semula mengemas kini sesi SAMA
      // (bukan mencipta pendua).
      if (wasCreate) router.setParams({ id: savedSession.id });
      await saveAttendance(savedSession.id, [...present]);
      await saveSessionTetamu(savedSession.id, tetamuMadU.map((t) => t.mad_u_id), tetamuNama);
      if (wasCreate && kembali === 'urus-sesi') {
        // Naqib dari halaman Urus Sesi: terus kembali ke sana (senarai dimuat semula, notis kejayaan dipapar di sana).
        sesiFlash.set('Sesi berjaya direkod.', groupId);
        router.dismissTo('/(app)/admin/naqib-urus-sesi');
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
  }, [groupId, id, jenis, kembali, locationText, partnerHadir, partnerNaqibId, present, refleksi, router, saving, sessionDate, silibusIds, tetamuMadU, tetamuNama, topik]);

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

  // Carian mad'u kumpulan lain (tangguh 300ms, min 2 aksara; jawapan lapuk dibuang).
  useEffect(() => {
    const q = cari.trim();
    if (q.length < 2 || !groupId) {
      setHasilCari([]);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      cariMaduLain(groupId, q)
        .then((rows) => active && setHasilCari(rows))
        .catch(() => active && setHasilCari([]));
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [cari, groupId]);

  const tambahTetamuMadU = useCallback((row: MaduLainHasil) => {
    setTetamuMadU((cur) =>
      cur.some((t) => t.mad_u_id === row.mad_u_id)
        ? cur
        : [...cur, { mad_u_id: row.mad_u_id, nama: row.nama, butiran: [row.sekolah, row.tingkatan?.replace('Tingkatan ', 'T'), row.no_kumpulan ? 'K' + row.no_kumpulan : null].filter(Boolean).join(' · ') }],
    );
    setCari('');
    setHasilCari([]);
  }, []);

  const tambahTetamuNama = useCallback(() => {
    const nama = namaBaru.trim();
    if (nama.length < 2) return;
    setTetamuNama((cur) => (cur.some((n) => n.toLowerCase() === nama.toLowerCase()) ? cur : [...cur, nama]));
    setNamaBaru('');
  }, [namaBaru]);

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
            description="Menyunting sesi memerlukan kebenaran edit LAJNAH PERKADERAN atau menjadi naqib kumpulan ini."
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
              {!id && myGroups.length > 1 ? (
                <PickerField
                  label="Kumpulan"
                  value={groupId ?? null}
                  options={myGroups.map((g) => ({
                    value: g.id,
                    label: [g.sekolah, g.tingkatan ? g.tingkatan.replace('Tingkatan ', 'T') : null, g.no_kumpulan ? 'K' + g.no_kumpulan : null]
                      .filter(Boolean)
                      .join(' · '),
                  }))}
                  onChange={(next) => {
                    if (next && next !== groupId) {
                      setPresent(new Set());
                      setSilibusIds([]);
                      setGroupId(next);
                    }
                  }}
                  disabled={saving}
                />
              ) : null}
              <View className="flex-row flex-wrap gap-x-6 gap-y-1 rounded-card border border-line bg-surface p-card">
                <Text className="text-sm text-ink-muted">Sekolah: <Text className="font-semibold text-ink">{currentGroup.sekolah}</Text></Text>
                <Text className="text-sm text-ink-muted">Tingkatan: <Text className="font-semibold text-ink">{currentGroup.tingkatan ?? '-'}</Text></Text>
                <Text className="text-sm text-ink-muted">Kumpulan: <Text className="font-semibold text-ink">{currentGroup.no_kumpulan ?? '-'}</Text></Text>
                {naqibNama.length > 0 ? (
                  <Text className="w-full text-sm text-ink-muted">
                    Naqib/Naqibah:{' '}
                    <Text className="font-semibold text-ink">{naqibNama.join(', ')}</Text>
                  </Text>
                ) : null}
              </View>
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
                  <SelectRow
                    key={candidate.mad_u_id}
                    title={candidate.nama}
                    subtitle={candidate.tingkatan ?? undefined}
                    selected={present.has(candidate.mad_u_id)}
                    disabled={saving}
                    onPress={() => toggle(candidate.mad_u_id)}>
                    {candidate.removed ? <Badge label="Sudah dibuang daripada senarai aktif" tone="warn" /> : null}
                  </SelectRow>
                ))}
              </View>
            )}
          </View>

          <View className="gap-3">
            <SectionTitle
              title="Tetamu (pilihan)"
              caption="Mad'u dari kumpulan lain atau orang lain yang turut hadir sesi ini. Tidak dikira dalam kehadiran kumpulan; direkod sebagai penyertaan tambahan."
            />
            <TextField label="Cari mad'u kumpulan lain" value={cari} onChangeText={setCari} editable={!saving} autoCapitalize="words" />
            {hasilCari.map((row) => (
              <SelectRow
                key={row.mad_u_id}
                title={row.nama}
                subtitle={[row.sekolah, row.tingkatan?.replace('Tingkatan ', 'T'), row.no_kumpulan ? 'K' + row.no_kumpulan : null].filter(Boolean).join(' · ')}
                selected={false}
                disabled={saving}
                onPress={() => tambahTetamuMadU(row)}
              />
            ))}
            {cari.trim().length >= 2 && hasilCari.length === 0 ? <Text className="text-xs text-ink-muted">Tiada mad'u berdaftar dijumpai. Tambah sebagai nama di bawah.</Text> : null}
            <View className="flex-row items-end gap-3">
              <View className="flex-1">
                <TextField label="Nama tetamu tidak berdaftar" value={namaBaru} onChangeText={setNamaBaru} editable={!saving} autoCapitalize="words" />
              </View>
              <Button label="Tambah" variant="secondary" disabled={saving || namaBaru.trim().length < 2} onPress={tambahTetamuNama} />
            </View>
            {tetamuMadU.length + tetamuNama.length > 0 ? (
              <View className="gap-2">
                {tetamuMadU.map((t) => (
                  <View key={t.mad_u_id} className="flex-row items-center gap-2 rounded-card border border-line bg-surface px-3 py-2">
                    <View className="flex-1">
                      <Text className="text-sm font-semibold text-ink">{t.nama}</Text>
                      {t.butiran ? <Text className="text-xs text-ink-muted">{t.butiran}</Text> : null}
                    </View>
                    <IconButton icon="close-outline" accessibilityLabel={'Buang ' + t.nama} onPress={() => setTetamuMadU((cur) => cur.filter((x) => x.mad_u_id !== t.mad_u_id))} />
                  </View>
                ))}
                {tetamuNama.map((n) => (
                  <View key={n} className="flex-row items-center gap-2 rounded-card border border-line bg-surface px-3 py-2">
                    <View className="flex-1">
                      <Text className="text-sm font-semibold text-ink">{n}</Text>
                      <Text className="text-xs text-ink-muted">Tidak berdaftar</Text>
                    </View>
                    <IconButton icon="close-outline" accessibilityLabel={'Buang ' + n} onPress={() => setTetamuNama((cur) => cur.filter((x) => x !== n))} />
                  </View>
                ))}
              </View>
            ) : null}
          </View>

          <View className="pb-8">
            <Button label="Simpan Sesi" loading={saving} disabled={saving} onPress={() => void save()} />
          </View>
        </View>
      </Screen>

    </>
  );
}
