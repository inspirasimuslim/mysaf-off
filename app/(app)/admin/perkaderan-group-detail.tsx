import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { GroupFormModal, type GroupFormInitial, type GroupFormResult, type TakenSlot } from '@/components/perkaderan-group-form';
import { ScreenHeader } from '@/components/screen-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { FormModal } from '@/components/ui/form-modal';
import { IconAction } from '@/components/ui/icon-action';
import { IconButton } from '@/components/ui/icon-button';
import { LoadingScreen } from '@/components/ui/loading-screen';
import { Notice } from '@/components/ui/notice';
import { PickerField } from '@/components/ui/picker-field';
import { Screen } from '@/components/ui/screen';
import { SectionTitle } from '@/components/ui/section-title';
import { TextField } from '@/components/ui/text-field';
import { ToastBanner } from '@/components/ui/toast';
import { usePerkaderanAccess } from '@/lib/department-access';
import { toMalayErrorVerbose } from '@/lib/errors';
import { fetchMembersForPicker } from '@/lib/members';
import { useGoBack } from '@/lib/navigation';
import {
  addMadU,
  setMadUAsas,
  updateMadU,
  deleteOrArchiveGroup,
  deleteSession,
  fetchGroup,
  fetchMadU,
  fetchMyMemberId,
  fetchSessions,
  padamMadUKekal,
  fetchSekolahList,
  removeMadU,
  type PerkaderanSekolah,
} from '@/lib/perkaderan';
import { usePermissions } from '@/lib/permissions';
import { TINGKATAN_OPTIONS, type MemberPickerRow, type Option, type UsrahGroup, type UsrahMadU, type UsrahSession } from '@/types/database';

type Banner = { tone: 'positive' | 'info' | 'negative'; message: string } | null;

/** 'YYYY-MM-DD' → '12 Sep 2026'. */
function dateLabel(value: string): string {
  const parsed = new Date(value + 'T00:00:00');
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString('ms-MY', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Pilihan rasmi, ditambah nilai semasa sebagai "(tidak dikenali)" jika ia di luar senarai. */
function withUnrecognised(options: Option<string>[], current: string | null): Option<string>[] {
  if (!current || options.some((option) => option.value === current)) return options;
  return [...options, { value: current, label: current + ' (tidak dikenali)' }];
}

/** Tarikh padam automatik = 6 bulan selepas dinyahaktifkan (DD/MM/YYYY). */
function purgeDateLabel(inactiveIso: string): string {
  const d = new Date(inactiveIso);
  d.setMonth(d.getMonth() + 6);
  const pad = (n: number) => String(n).padStart(2, '0');
  return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
}

export default function PerkaderanGroupDetailScreen() {
  const router = useRouter();
  const goBack = useGoBack();
  const { id, created } = useLocalSearchParams<{ id?: string; created?: string }>();
  const { loading: permissionsLoading, isSuperAdmin } = usePermissions();
  const { loading: accessLoading, canEdit: departmentCanEdit } = usePerkaderanAccess();

  const [group, setGroup] = useState<UsrahGroup | null>(null);
  const [madU, setMadU] = useState<UsrahMadU[]>([]);
  const [madUInactive, setMadUInactive] = useState<UsrahMadU[]>([]);
  const [sessions, setSessions] = useState<UsrahSession[]>([]);
  const [memberCandidates, setMemberCandidates] = useState<MemberPickerRow[]>([]);
  const [sekolahList, setSekolahList] = useState<PerkaderanSekolah[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<Banner>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [groupRow, madURows, sessionRows, myMemberId, pickerRows, sekolahRows] = await Promise.all([
        fetchGroup(id),
        fetchMadU(id, true),
        fetchSessions(id),
        fetchMyMemberId(),
        fetchMembersForPicker(),
        fetchSekolahList(),
      ]);
      setGroup(groupRow);
      setSekolahList(sekolahRows);
      setMadU(madURows.filter((mu) => mu.is_active));
      setMadUInactive(madURows.filter((mu) => !mu.is_active));
      setSessions(sessionRows);
      setMemberCandidates(pickerRows);
      setIsOwner(Boolean(groupRow && myMemberId && groupRow.naqib_member_id === myMemberId));
    } catch (caught) {
      setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal memuatkan kumpulan.') });
    } finally {
      setLoading(false);
    }
  }, [id]);

  /*
    `useFocusEffect` dan bukan `useEffect` sahaja — skrin ini kembali fokus
    selepas naqib mencipta sesi/mad'u di skrin lain dan menekan "kembali".
    React Navigation TIDAK memasang semula komponen ini (ia kekal dalam
    stack), jadi `useEffect` biasa hanya berjalan SEKALI dan tidak pernah
    tahu data sudah berubah — memaparkan senarai lapuk selama-lamanya.
  */
  useFocusEffect(
    useCallback(() => {
      if (permissionsLoading || accessLoading) return;
      void load();
    }, [accessLoading, load, permissionsLoading]),
  );

  /*
    `created=1` dihantar oleh `usrah-group-create.tsx` — dibaca SEKALI sahaja
    (bukan `useFocusEffect`) dan parameter dibuang serta-merta selepas itu,
    supaya notis tidak muncul semula setiap kali skrin ini kembali fokus.
  */
  useEffect(() => {
    if (created !== '1') return;
    setBanner({ tone: 'positive', message: 'Kumpulan berjaya dicipta.' });
    router.setParams({ created: undefined });
  }, [created, router]);

  const canEdit = isSuperAdmin() || departmentCanEdit || isOwner;
  /** Tetapan kumpulan (partner, mad'u): admin Lajnah Perkaderan / Super Admin sahaja — naqib tidak boleh. */
  const canPurge = isSuperAdmin() || departmentCanEdit;

  const partnerName = useCallback(
    (memberId: string | null) => (memberId ? memberCandidates.find((row) => row.id === memberId)?.full_name ?? 'Ahli' : null),
    [memberCandidates],
  );

  // --- Edit kumpulan (sekolah, tingkatan, nombor terkunci; naqib + tambah mad'u) -----
  const [editingGroup, setEditingGroup] = useState(false);
  const naqibGroupIds = useCallback(
    (g: UsrahGroup): { id: string; peranan: string }[] => [
      { id: g.naqib_member_id, peranan: 'Naqib utama' },
      ...(g.default_partner_naqib_member_id ? [{ id: g.default_partner_naqib_member_id, peranan: 'Naqib kedua' }] : []),
      ...(g.naqib_tambahan ?? []).map((id, i) => ({ id, peranan: 'Naqib tambahan ' + (i + 1) })),
    ],
    [],
  );
  const formInitial: GroupFormInitial | null = group
    ? {
        sekolah: group.sekolah,
        tingkatan: group.tingkatan ?? 'Tingkatan 4',
        no: group.no_kumpulan ?? 1,
        naqibId: group.naqib_member_id,
        partnerId: group.default_partner_naqib_member_id,
        tambahanIds: group.naqib_tambahan ?? [],
      }
    : null;
  // Borang edit hanya menyemak kumpulan lain apabila mod baharu; pada mod edit senarai ini tidak digunakan.
  const takenSlots: TakenSlot[] = [];

  const onGroupSaved = useCallback(
    (result: GroupFormResult) => {
      setEditingGroup(false);
      setBanner({ tone: result.tone, message: result.message });
      void load();
    },
    [load],
  );

  // --- Tambah mad'u ----------------------------------------------------------
  const [addingMadU, setAddingMadU] = useState(false);
  const [madUNama, setMadUNama] = useState('');
  const [madUTingkatan, setMadUTingkatan] = useState<string | null>(null);
  const [madUKelas, setMadUKelas] = useState('');
  const [madUTel, setMadUTel] = useState('');
  const [madUBusy, setMadUBusy] = useState(false);
  const [editingMadUId, setEditingMadUId] = useState<string | null>(null);
  // Rekod usrah sebelum garis import (hadir / jumlah) — hanya admin boleh betulkan.
  const [asasHadir, setAsasHadir] = useState('');
  const [asasJumlah, setAsasJumlah] = useState('');
  const [asasAsal, setAsasAsal] = useState<{ hadir: number; jumlah: number } | null>(null);

  const openAddMadU = useCallback(() => {
    setBanner(null);
    setEditingMadUId(null);
    setMadUNama('');
    setMadUTingkatan(null);
    setMadUKelas('');
    setMadUTel('');
    setAsasHadir('');
    setAsasJumlah('');
    setAsasAsal(null);
    setAddingMadU(true);
  }, []);

  const openEditMadU = useCallback((mu: UsrahMadU) => {
    setBanner(null);
    setEditingMadUId(mu.id);
    setMadUNama(mu.nama);
    setMadUTingkatan(mu.tingkatan);
    setMadUKelas(mu.kelas ?? '');
    setMadUTel(mu.no_tel ?? '');
    const h = mu.usrah_import_hadir ?? 0;
    const j = mu.usrah_import_jumlah ?? 0;
    setAsasHadir(String(h));
    setAsasJumlah(String(j));
    setAsasAsal({ hadir: h, jumlah: j });
    setAddingMadU(true);
  }, []);

  const submitMadU = useCallback(async () => {
    if (!group || !madUNama.trim() || madUBusy) return;

    // Semak rekod asas dahulu supaya tiada simpanan separuh jalan jika nilainya tidak sah.
    const asasH = Number(asasHadir);
    const asasJ = Number(asasJumlah);
    const asasBerubah = Boolean(editingMadUId && canPurge && asasAsal && (asasH !== asasAsal.hadir || asasJ !== asasAsal.jumlah));
    if (asasBerubah && (!Number.isInteger(asasH) || !Number.isInteger(asasJ) || asasH < 0 || asasJ < 0 || asasH > asasJ || asasJ > 40)) {
      setBanner({ tone: 'negative', message: 'Rekod usrah terdahulu: hadir mesti nombor bulat antara 0 dan jumlah (maksimum 40).' });
      return;
    }

    setMadUBusy(true);
    try {
      if (editingMadUId) {
        await updateMadU(editingMadUId, madUNama, madUTingkatan, madUKelas, madUTel);
        if (asasBerubah) await setMadUAsas(editingMadUId, asasH, asasJ);
      } else await addMadU(group.id, madUNama, madUTingkatan, madUKelas, madUTel);
      setAddingMadU(false);
      await load();
      setBanner({ tone: 'positive', message: editingMadUId ? 'Butiran ' + madUNama.trim() + ' dikemas kini.' : madUNama.trim() + " berjaya ditambah ke senarai mad'u." });
    } catch (caught) {
      setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, "Gagal menambah mad'u.") });
    } finally {
      setMadUBusy(false);
    }
  }, [asasAsal, asasHadir, asasJumlah, canPurge, editingMadUId, group, load, madUBusy, madUKelas, madUNama, madUTel, madUTingkatan]);

  const [pendingRemoveMadU, setPendingRemoveMadU] = useState<UsrahMadU | null>(null);
  const [removeMadUBusy, setRemoveMadUBusy] = useState(false);

  const confirmRemoveMadU = useCallback(async () => {
    if (!pendingRemoveMadU || removeMadUBusy) return;

    const target = pendingRemoveMadU;
    setRemoveMadUBusy(true);
    try {
      await removeMadU(target.id);
      setPendingRemoveMadU(null);
      await load();
      setBanner({ tone: 'positive', message: target.nama + ' berjaya dibuang daripada senarai aktif.' });
    } catch (caught) {
      setPendingRemoveMadU(null);
      setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, "Gagal membuang mad'u.") });
    } finally {
      setRemoveMadUBusy(false);
    }
  }, [load, pendingRemoveMadU, removeMadUBusy]);

  // --- Padam kekal mad'u (admin) ---------------------------------------------
  const [pendingPurge, setPendingPurge] = useState<UsrahMadU | null>(null);
  const [purgeBusy, setPurgeBusy] = useState(false);

  const confirmPurge = useCallback(async () => {
    if (!pendingPurge || purgeBusy) return;

    const target = pendingPurge;
    setPurgeBusy(true);
    try {
      await padamMadUKekal(target.id);
      setPendingPurge(null);
      await load();
      setBanner({ tone: 'positive', message: "Rekod " + target.nama + " dipadam kekal." });
    } catch (caught) {
      setPendingPurge(null);
      setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, "Gagal memadam rekod mad'u.") });
    } finally {
      setPurgeBusy(false);
    }
  }, [load, pendingPurge, purgeBusy]);

  // --- Padam sesi ------------------------------------------------------------
  const [pendingRemoveSession, setPendingRemoveSession] = useState<UsrahSession | null>(null);
  const [removeSessionBusy, setRemoveSessionBusy] = useState(false);

  const confirmRemoveSession = useCallback(async () => {
    if (!pendingRemoveSession || removeSessionBusy) return;

    setRemoveSessionBusy(true);
    try {
      await deleteSession(pendingRemoveSession.id);
      setPendingRemoveSession(null);
      await load();
      setBanner({ tone: 'positive', message: 'Sesi berjaya dipadam.' });
    } catch (caught) {
      setPendingRemoveSession(null);
      setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal memadam sesi.') });
    } finally {
      setRemoveSessionBusy(false);
    }
  }, [load, pendingRemoveSession, removeSessionBusy]);

  // --- Padam/Arkib kumpulan ----------------------------------------------------
  const [confirmingRemoveGroup, setConfirmingRemoveGroup] = useState(false);
  const [removeGroupBusy, setRemoveGroupBusy] = useState(false);
  /*
    Kumpulan itu sendiri hilang/berubah selepas tindakan ini — teruskan
    memapar mad'u/sesi lampau tidak masuk akal. Papar keadaan pengesahan
    khusus dengan notis JELAS dan biarkan pengguna sendiri tekan kembali,
    dan bukan `goBack()` serta-merta (yang menghilangkan notis sebelum
    sempat dilihat).
  */
  const [groupRemoved, setGroupRemoved] = useState<'deleted' | 'archived' | null>(null);

  const confirmRemoveGroup = useCallback(async () => {
    if (!group || removeGroupBusy) return;

    setRemoveGroupBusy(true);
    try {
      const result = await deleteOrArchiveGroup(group.id);
      setConfirmingRemoveGroup(false);
      setGroupRemoved(result.outcome);
    } catch (caught) {
      setConfirmingRemoveGroup(false);
      setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal memadam/mengarkibkan kumpulan.') });
    } finally {
      setRemoveGroupBusy(false);
    }
  }, [group, removeGroupBusy]);

  if (permissionsLoading || accessLoading || loading) return <LoadingScreen />;

  if (groupRemoved) {
    return (
      <Screen padTop={false}>
        <ScreenHeader title="Kumpulan Usrah" onBackPress={goBack} />
        <View className="gap-6 px-gutter">
          <Notice
            tone="positive"
            message={groupRemoved === 'deleted' ? 'Kumpulan berjaya dipadam.' : 'Kumpulan berjaya diarkibkan.'}
          />
          <Button label="Kembali" onPress={goBack} />
        </View>
      </Screen>
    );
  }

  if (!group) {
    return (
      <Screen padTop={false}>
        <ScreenHeader title="Kumpulan Usrah" onBackPress={goBack} />
        <View className="px-gutter">
          <EmptyState
            icon="alert-circle-outline"
            title="Kumpulan tidak dijumpai"
            description="Kumpulan ini mungkin tiada, atau anda tiada kebenaran melihatnya."
          />
        </View>
      </Screen>
    );
  }

  /** "SMKA FALAHIAH T4 K1" — nama sekolah terus, tingkatan/kumpulan dipendekkan. */
  const ringkasanKumpulan =
    group.tingkatan && group.no_kumpulan
      ? group.sekolah + ' T' + group.tingkatan.replace('Tingkatan ', '') + ' K' + group.no_kumpulan
      : group.group_name;

  return (
    <>
      <Screen padTop={false}>
        <ScreenHeader eyebrow={canPurge ? 'Urus Kumpulan' : 'Panel Naqib'} title={ringkasanKumpulan} onBackPress={goBack} />

        <View className="gap-6 px-gutter pt-6">
          {banner ? <ToastBanner tone={banner.tone} message={banner.message} /> : null}

          {/* --- Maklumat kumpulan (padat) ----------------------------------- */}
          {/* Edit menyimpan melalui kunci (sekolah, tingkatan, nombor): hanya untuk kumpulan aktif yang ada kunci penuh,
              supaya tidak tertimpa kumpulan lain yang memegang kunci yang sama. */}
          <Card className="gap-2 p-3">
            <View className="flex-row items-center gap-2">
              <Text className="flex-1 text-sm font-bold text-ink" numberOfLines={1}>
                {ringkasanKumpulan}
              </Text>
              <Text className="text-xs text-ink-muted">{madU.length} mad&apos;u</Text>
              {canPurge && group.is_active && group.tingkatan && group.no_kumpulan ? (
                <IconAction icon="create-outline" accessibilityLabel="Edit kumpulan" onPress={() => setEditingGroup(true)} />
              ) : null}
            </View>
            <View className="gap-0.5 border-t border-line pt-2">
              {naqibGroupIds(group).map((n) => (
                <View key={n.id + n.peranan} className="flex-row items-baseline gap-2">
                  <Text className="flex-1 text-sm text-ink" numberOfLines={1}>
                    {partnerName(n.id) ?? 'Ahli'}
                  </Text>
                  <Text className="text-[11px] text-ink-muted">{n.peranan}</Text>
                </View>
              ))}
            </View>
          </Card>

          {/* --- Mad'u (padat: satu bekas, satu baris setiap mad'u) ---------- */}
          <View className="gap-2">
            <View className="flex-row items-center justify-between">
              <Text className="text-sm font-bold text-ink">Mad&apos;u ({madU.length})</Text>
              {canPurge ? (
                <Pressable accessibilityRole="button" hitSlop={8} onPress={openAddMadU} className="active:opacity-60">
                  <Text className="text-sm font-semibold text-primary">+ Tambah</Text>
                </Pressable>
              ) : null}
            </View>

            {madU.length === 0 ? (
              <Text className="rounded-field border border-line bg-surface px-3 py-3 text-sm text-ink-muted">
                {canPurge ? "Belum ada mad'u. Tekan + Tambah." : "Lajnah Perkaderan akan menetapkan mad'u kumpulan ini."}
              </Text>
            ) : (
              <View className="overflow-hidden rounded-field border border-line bg-surface">
                {madU.map((mu, i) => {
                  const kecil = [mu.tingkatan ? 'T' + mu.tingkatan.replace('Tingkatan ', '') : null, mu.kelas, mu.no_tel].filter(Boolean).join(' · ');
                  return (
                    <View key={mu.id} className={'flex-row items-center gap-2 px-3 py-1.5 ' + (i > 0 ? 'border-t border-line' : '')}>
                      <Text className="w-5 text-xs text-ink-faint">{i + 1}</Text>
                      <View className="flex-1">
                        <Text className="text-sm text-ink" numberOfLines={1}>
                          {mu.nama}
                        </Text>
                        {kecil ? (
                          <Text className="text-[11px] text-ink-muted" numberOfLines={1}>
                            {kecil}
                          </Text>
                        ) : null}
                      </View>
                      {canPurge ? <IconAction icon="create-outline" size={16} accessibilityLabel={'Sunting ' + mu.nama} onPress={() => openEditMadU(mu)} /> : null}
                      {canPurge ? (
                        <IconAction icon="person-remove-outline" size={16} tone="danger" accessibilityLabel={'Buang ' + mu.nama} onPress={() => setPendingRemoveMadU(mu)} />
                      ) : null}
                    </View>
                  );
                })}
              </View>
            )}
            <Text className="text-[11px] text-ink-faint">Mad&apos;u yang dibuang dipadam kekal automatik selepas 6 bulan.</Text>
          </View>

          {canPurge && madUInactive.length > 0 ? (
            <View className="gap-2">
              <Text className="text-sm font-bold text-ink">Tidak aktif ({madUInactive.length})</Text>
              <View className="overflow-hidden rounded-field border border-line bg-surface">
                {madUInactive.map((mu, i) => (
                  <View key={mu.id} className={'flex-row items-center gap-2 px-3 py-1.5 ' + (i > 0 ? 'border-t border-line' : '')}>
                    <View className="flex-1">
                      <Text className="text-sm text-ink" numberOfLines={1}>
                        {mu.nama}
                      </Text>
                      <Text className="text-[11px] text-ink-muted" numberOfLines={1}>
                        {mu.nyahaktif_at ? 'Dipadam automatik ' + purgeDateLabel(mu.nyahaktif_at) : 'Tidak aktif'}
                      </Text>
                    </View>
                    <IconAction icon="trash-outline" size={16} tone="danger" accessibilityLabel={'Padam kekal ' + mu.nama} onPress={() => setPendingPurge(mu)} />
                  </View>
                ))}
              </View>
              <Text className="text-[11px] text-ink-faint">Dipadam kekal 6 bulan selepas dinyahaktifkan; boleh dipadam serta-merta.</Text>
            </View>
          ) : null}

          {/* --- Sesi ---------------------------------------------------------- */}
          <View className="pb-8">
            <SectionTitle title={'Sesi (' + sessions.length + ')'} caption="Tersusun terkini dahulu." />

            {canEdit ? (
              <View className="pb-3">
                <Button
                  label="+ Sesi Baharu"
                  onPress={() =>
                    router.push({ pathname: '/(app)/admin/usrah-session-form', params: { groupId: group.id } })
                  }
                />
              </View>
            ) : null}

            {sessions.length === 0 ? (
              <EmptyState icon="calendar-outline" title="Belum ada sesi" description="Cipta sesi usrah pertama kumpulan ini." />
            ) : (
              <View className="gap-2">
                {sessions.map((s) => (
                  <View key={s.id} className="flex-row items-center gap-2 rounded-card border border-line bg-surface p-card">
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        router.push({ pathname: '/(app)/admin/usrah-session-form', params: { groupId: group.id, id: s.id } })
                      }
                      className="flex-1 active:opacity-70">
                      <Text className="text-base font-semibold text-ink">{dateLabel(s.session_date)}</Text>
                      <Text className="mt-0.5 text-sm text-ink-muted">
                        {s.topik || 'Tiada topik'}
                        {s.location_text ? ' · ' + s.location_text : ''}
                      </Text>
                      {s.partner_naqib_member_id ? (
                        <Text className="mt-0.5 text-xs text-ink-faint">
                          Partner Naqib: {partnerName(s.partner_naqib_member_id)} · {s.partner_naqib_hadir ? 'Hadir' : 'Tidak Hadir'}
                        </Text>
                      ) : null}
                    </Pressable>
                    {canEdit ? (
                      <IconButton
                        icon="trash-outline"
                        tone="danger"
                        accessibilityLabel={'Padam sesi ' + dateLabel(s.session_date)}
                        onPress={() => setPendingRemoveSession(s)}
                      />
                    ) : null}
                  </View>
                ))}
              </View>
            )}
          </View>

          {/* --- Padam kumpulan -------------------------------------------- */}
          {canEdit ? (
            <View className="pb-8">
              <SectionTitle
                title="Zon Bahaya"
                caption={
                  sessions.length > 0
                    ? 'Kumpulan ini ada sejarah sesi — akan DIARKIBKAN (bukan dipadam terus) untuk kekalkan rekod.'
                    : 'Kumpulan ini kosong (tiada sesi) — boleh dipadam terus.'
                }
              />
              <Button
                label="Padam Kumpulan Ini"
                variant="danger"
                onPress={() => setConfirmingRemoveGroup(true)}
              />
            </View>
          ) : null}
        </View>
      </Screen>

      {formInitial ? (
        <GroupFormModal
          visible={editingGroup}
          mode="edit"
          initial={formInitial}
          sekolahList={sekolahList}
          takenSlots={takenSlots}
          candidates={memberCandidates}
          onClose={() => setEditingGroup(false)}
          onSaved={onGroupSaved}
        />
      ) : null}

      <FormModal
        visible={addingMadU}
        title={editingMadUId ? "Sunting Mad'u" : "Tambah Mad'u"}
        dismissable={!madUBusy}
        onClose={() => setAddingMadU(false)}
        footer={
          <Button label={editingMadUId ? 'Simpan' : 'Tambah'} loading={madUBusy} disabled={madUBusy || !madUNama.trim()} onPress={() => void submitMadU()} />
        }>
        <TextField label="Nama" value={madUNama} onChangeText={setMadUNama} editable={!madUBusy} autoCapitalize="words" />
        <PickerField
          label="Tingkatan"
          value={madUTingkatan}
          options={withUnrecognised(TINGKATAN_OPTIONS, madUTingkatan)}
          onChange={setMadUTingkatan}
          disabled={madUBusy}
        />
        <TextField label="Kelas (pilihan)" value={madUKelas} onChangeText={setMadUKelas} editable={!madUBusy} autoCapitalize="words" />
        <TextField label="No. telefon (pilihan)" value={madUTel} onChangeText={setMadUTel} editable={!madUBusy} keyboardType="phone-pad" />
        {editingMadUId && canPurge ? (
          <View className="gap-2">
            <Text className="text-sm font-semibold text-ink">Rekod usrah sebelum sistem ini (diimport)</Text>
            <View className="flex-row gap-3">
              <View className="flex-1">
                <TextField label="Hadir" value={asasHadir} onChangeText={setAsasHadir} editable={!madUBusy} keyboardType="number-pad" />
              </View>
              <View className="flex-1">
                <TextField label="Jumlah sesi" value={asasJumlah} onChangeText={setAsasJumlah} editable={!madUBusy} keyboardType="number-pad" />
              </View>
            </View>
            <Text className="text-xs text-ink-muted">Hanya untuk membetulkan data import (hingga 30 Nov 2026). Sesi baharu direkod naqib dalam aplikasi dan dikira berasingan.</Text>
          </View>
        ) : null}
      </FormModal>

      <ConfirmDialog
        visible={pendingRemoveMadU !== null}
        title="Buang mad'u?"
        message={(pendingRemoveMadU?.nama ?? '') + ' akan dinyahaktifkan dan dipadam kekal secara automatik selepas 6 bulan, termasuk rekod kehadirannya.'}
        confirmLabel="Buang"
        destructive
        busy={removeMadUBusy}
        onConfirm={() => void confirmRemoveMadU()}
        onCancel={() => setPendingRemoveMadU(null)}
      />

      <ConfirmDialog
        visible={pendingPurge !== null}
        title="Padam kekal?"
        message={(pendingPurge?.nama ?? '') + " akan dipadam KEKAL beserta rekod kehadirannya. Tindakan ini tidak boleh dibatalkan."}
        confirmLabel="Padam Kekal"
        destructive
        busy={purgeBusy}
        onConfirm={() => void confirmPurge()}
        onCancel={() => setPendingPurge(null)}
      />

      <ConfirmDialog
        visible={pendingRemoveSession !== null}
        title="Padam sesi ini?"
        message="Rekod kehadiran sesi ini akan turut dipadam. Tindakan ini tidak boleh dibatalkan."
        confirmLabel="Padam Sesi"
        destructive
        busy={removeSessionBusy}
        onConfirm={() => void confirmRemoveSession()}
        onCancel={() => setPendingRemoveSession(null)}
      />

      <ConfirmDialog
        visible={confirmingRemoveGroup}
        title={sessions.length > 0 ? 'Arkibkan kumpulan ini?' : 'Padam kumpulan ini?'}
        message={
          sessions.length > 0
            ? 'Kumpulan ini ada sejarah sesi, ia akan diarkibkan (bukan dipadam terus) untuk kekalkan rekod. Ia tidak akan muncul lagi dalam senarai aktif.'
            : 'Kumpulan ini kosong (tiada sesi) dan akan dipadam terus. Tindakan ini tidak boleh dibatalkan.'
        }
        confirmLabel={sessions.length > 0 ? 'Arkibkan Kumpulan' : 'Padam Kumpulan'}
        destructive
        busy={removeGroupBusy}
        onConfirm={() => void confirmRemoveGroup()}
        onCancel={() => setConfirmingRemoveGroup(false)}
      />
    </>
  );
}
