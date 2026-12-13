import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { GroupFormModal, sortSekolah, type GroupFormInitial, type GroupFormResult, type TakenSlot } from '@/components/perkaderan-group-form';
import { ScreenHeader } from '@/components/screen-header';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { FormModal } from '@/components/ui/form-modal';
import { IconAction } from '@/components/ui/icon-action';
import { IconButton } from '@/components/ui/icon-button';
import { LoadingScreen } from '@/components/ui/loading-screen';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { ToastBanner } from '@/components/ui/toast';
import { usePerkaderanUsrahAccess } from '@/lib/department-access';
import { toMalayErrorVerbose } from '@/lib/errors';
import { fetchMembersForPicker } from '@/lib/members';
import { useGoBack } from '@/lib/navigation';
import { addSekolah, fetchSekolahList, fetchSlots, removeSekolah, type PerkaderanSekolah, type PerkaderanSlot } from '@/lib/perkaderan';
import { namaPendek } from '@/lib/perkaderan-pantauan';
import { useColors } from '@/lib/theme';
import { useIsDesktop } from '@/lib/use-desktop';
import type { MemberPickerRow } from '@/types/database';

type Banner = { tone: 'positive' | 'info' | 'negative'; message: string } | null;
type Group = PerkaderanSlot & { sekolah: string };

// Warna pudar setiap tingkatan (lut sinar, sesuai tema cerah/gelap) — sama dengan Pantauan Usrah Sekolah.
const TINGKATAN_WARNA: Record<string, string> = {
  'Tingkatan 3': 'rgba(245, 158, 11, 0.16)',
  'Tingkatan 4': 'rgba(59, 130, 246, 0.14)',
  'Tingkatan 5': 'rgba(16, 185, 129, 0.16)',
};

/** Dua perkataan pertama nama pendek: "Muhammad Alif Fahmi" -> "Muhammad Alif". */
const namaTile = (n: string): string => namaPendek(n).split(/\s+/).slice(0, 2).join(' ');
const naqibNames = (g: PerkaderanSlot): string[] =>
  [g.naqib_nama, g.partner_nama, ...(g.tambahan_nama ? g.tambahan_nama.split(' & ') : [])].filter((n): n is string => Boolean(n));

/**
 * Urus Kumpulan (Lajnah Perkaderan) — tambah kumpulan usrah sekolah, lantik naqib/naqibah dan isi nama mad'u.
 * Setiap kumpulan ialah satu tile: ketik tile untuk butiran kumpulan, ketik ikon pensel untuk edit.
 */
export default function UrusKumpulanScreen() {
  const router = useRouter();
  const goBack = useGoBack();
  const { loading: accessLoading, canEdit } = usePerkaderanUsrahAccess();
  const desktop = useIsDesktop();
  const colors = useColors();

  const [sekolahList, setSekolahList] = useState<PerkaderanSekolah[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [candidates, setCandidates] = useState<MemberPickerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<Banner>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<'new' | 'edit'>('new');
  const [formInitial, setFormInitial] = useState<GroupFormInitial>({
    sekolah: null,
    tingkatan: 'Tingkatan 4',
    no: 1,
    naqibId: null,
    partnerId: null,
    tambahanIds: [],
  });

  const load = useCallback(async () => {
    try {
      const [list, members] = await Promise.all([fetchSekolahList(), fetchMembersForPicker()]);
      const perSekolah = await Promise.all(list.map((s) => fetchSlots(s.nama)));
      setSekolahList(list);
      setCandidates(members);
      setGroups(perSekolah.flatMap((slots, i) => slots.map((x) => ({ ...x, sekolah: list[i]!.nama }))));
    } catch (caught) {
      setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal memuatkan kumpulan.') });
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (accessLoading || !canEdit) return;
      void load();
    }, [accessLoading, canEdit, load]),
  );

  const takenSlots = useMemo<TakenSlot[]>(
    () => groups.map((g) => ({ sekolah: g.sekolah, tingkatan: g.tingkatan, no: g.no_kumpulan, naqib: g.naqib_nama })),
    [groups],
  );

  const openNew = useCallback(() => {
    setBanner(null);
    // Sekolah lalai = paling atas senarai (SMKA FALAHIAH); cadang nombor kumpulan kosong pertama.
    const top = sortSekolah(sekolahList)[0]?.nama ?? null;
    const tingkatan = 'Tingkatan 4';
    const used = new Set(groups.filter((x) => x.sekolah === top && x.tingkatan === tingkatan).map((x) => x.no_kumpulan));
    let no = 1;
    while (used.has(no) && no < 10) no += 1;
    setFormInitial({ sekolah: top, tingkatan, no, naqibId: null, partnerId: null, tambahanIds: [] });
    setFormMode('new');
    setFormOpen(true);
  }, [groups, sekolahList]);

  const openEdit = useCallback((g: Group) => {
    setBanner(null);
    setFormInitial({
      sekolah: g.sekolah,
      tingkatan: g.tingkatan,
      no: g.no_kumpulan,
      naqibId: g.naqib_id,
      partnerId: g.partner_id,
      tambahanIds: g.tambahan_ids ?? [],
    });
    setFormMode('edit');
    setFormOpen(true);
  }, []);

  const onSaved = useCallback(
    (result: GroupFormResult) => {
      setFormOpen(false);
      setBanner({ tone: result.tone, message: result.message });
      void load();
    },
    [load],
  );

  const openDetail = useCallback(
    (g: Group) => router.push({ pathname: '/(app)/admin/perkaderan-group-detail', params: { id: g.group_id } }),
    [router],
  );

  // --- Urus senarai sekolah ---
  const [managingSekolah, setManagingSekolah] = useState(false);
  const [newSekolah, setNewSekolah] = useState('');
  const [sekolahBusy, setSekolahBusy] = useState(false);

  const submitSekolah = useCallback(async () => {
    const nama = newSekolah.trim();
    if (nama.length < 2 || sekolahBusy) return;
    setSekolahBusy(true);
    try {
      await addSekolah(nama);
      setNewSekolah('');
      await load();
    } catch (caught) {
      setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal menambah sekolah. Nama mungkin sudah wujud.') });
    } finally {
      setSekolahBusy(false);
    }
  }, [load, newSekolah, sekolahBusy]);

  const dropSekolah = useCallback(
    async (row: PerkaderanSekolah) => {
      if (sekolahBusy) return;
      setSekolahBusy(true);
      try {
        await removeSekolah(row.id);
        await load();
      } catch (caught) {
        setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal membuang sekolah.') });
      } finally {
        setSekolahBusy(false);
      }
    },
    [load, sekolahBusy],
  );

  if (accessLoading || loading) return <LoadingScreen />;

  if (!canEdit) {
    return (
      <Screen padTop={false}>
        <ScreenHeader title="Urus Kumpulan" onBackPress={goBack} />
        <View className="px-gutter">
          <EmptyState
            icon="lock-closed-outline"
            title="Tiada akses"
            description="Mengurus kumpulan memerlukan kebenaran EDIT pada Lajnah Perkaderan (Jabatan Usrah atau MT)."
          />
        </View>
      </Screen>
    );
  }

  const bySekolah = sortSekolah(sekolahList)
    .map((s) => ({
      nama: s.nama,
      rows: groups
        .filter((g) => g.sekolah === s.nama)
        .sort((a, b) => a.tingkatan.localeCompare(b.tingkatan) || a.no_kumpulan - b.no_kumpulan),
    }))
    .filter((s) => s.rows.length > 0);

  // Tile padat: K1 + bilangan mad'u + pensel pada baris pertama; nama naqib (dua perkataan pertama) di bawah.
  const tile = (g: Group) => (
    <Pressable
      key={g.group_id}
      accessibilityRole="button"
      accessibilityLabel={'Butiran ' + g.sekolah + ' T' + g.tingkatan.replace('Tingkatan ', '') + ' K' + g.no_kumpulan}
      onPress={() => openDetail(g)}
      style={{ backgroundColor: TINGKATAN_WARNA[g.tingkatan], ...(desktop ? { width: 150 } : { width: '31.5%' }) }}
      className="gap-0.5 rounded-field border border-line px-2 py-1.5 active:opacity-80">
      <View className="flex-row items-center gap-1">
        <Text className="text-sm font-bold text-ink">K{g.no_kumpulan}</Text>
        <Ionicons name="people-outline" size={12} color={colors.inkMuted} />
        <Text className="flex-1 text-xs text-ink-muted">{g.madu}</Text>
        <IconAction icon="create-outline" size={16} accessibilityLabel={'Edit K' + g.no_kumpulan + ' T' + g.tingkatan.replace('Tingkatan ', '')} onPress={() => openEdit(g)} />
      </View>
      <Text className="text-[11px] leading-[14px] text-ink" numberOfLines={2}>
        {naqibNames(g).map(namaTile).join(', ')}
      </Text>
    </Pressable>
  );

  return (
    <>
      <Screen padTop={false} wide>
        <ScreenHeader eyebrow="Panel Admin" title="Urus Kumpulan" subtitle={groups.length + ' kumpulan'} onBackPress={goBack} />

        <View className="gap-3 px-gutter pt-4">
          {banner ? <ToastBanner tone={banner.tone} message={banner.message} /> : null}

          <Button label="+ Tambah Kumpulan" size="sm" onPress={openNew} />

          {bySekolah.length === 0 ? (
            <EmptyState icon="school-outline" title="Tiada kumpulan lagi" description="Tekan Tambah Kumpulan untuk memilih sekolah, melantik naqib dan mengisi nama mad'u." />
          ) : (
            bySekolah.map((s) => {
              const tingkatanList = [...new Set(s.rows.map((g) => g.tingkatan))].sort();
              return (
                <View key={s.nama} className="gap-1.5">
                  <View className="flex-row items-baseline gap-2">
                    <Text className="text-sm font-bold text-ink">{s.nama}</Text>
                    <Text className="text-xs text-ink-faint">{s.rows.length}</Text>
                  </View>
                  {tingkatanList.map((t) => (
                    <View key={t} className="flex-row items-start gap-2">
                      <Text className="w-6 pt-1.5 text-xs font-bold text-ink-muted">T{t.replace('Tingkatan ', '')}</Text>
                      <View className="flex-1 flex-row flex-wrap gap-1.5">{s.rows.filter((g) => g.tingkatan === t).map((g) => tile(g))}</View>
                    </View>
                  ))}
                </View>
              );
            })
          )}

          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setManagingSekolah(true)} className="self-start py-1 active:opacity-60">
            <Text className="text-xs font-semibold text-primary">Urus senarai sekolah</Text>
          </Pressable>
        </View>
      </Screen>

      <GroupFormModal
        visible={formOpen}
        mode={formMode}
        initial={formInitial}
        sekolahList={sekolahList}
        takenSlots={takenSlots}
        candidates={candidates}
        onClose={() => setFormOpen(false)}
        onSaved={onSaved}
      />

      <FormModal
        visible={managingSekolah}
        title="Senarai Sekolah"
        description="Tambah sekolah baharu atau buang yang tidak digunakan. Sekolah yang masih ada kumpulan aktif tidak boleh dibuang."
        dismissable={!sekolahBusy}
        onClose={() => setManagingSekolah(false)}>
        <TextField label="Nama sekolah baharu" value={newSekolah} onChangeText={setNewSekolah} autoCapitalize="characters" editable={!sekolahBusy} />
        <Button label="Tambah Sekolah" loading={sekolahBusy} disabled={sekolahBusy || newSekolah.trim().length < 2} onPress={() => void submitSekolah()} />
        <View className="mt-3 gap-2">
          {sekolahList.map((x) => (
            <View key={x.id} className="flex-row items-center gap-3 rounded-card border border-line p-3">
              <Text className="flex-1 text-sm text-ink">{x.nama}</Text>
              <IconButton icon="trash-outline" tone="danger" accessibilityLabel={'Buang ' + x.nama} onPress={() => void dropSekolah(x)} />
            </View>
          ))}
        </View>
      </FormModal>
    </>
  );
}
