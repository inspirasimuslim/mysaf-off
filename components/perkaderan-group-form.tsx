import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { FormModal } from '@/components/ui/form-modal';
import { MemberPickerField } from '@/components/ui/member-picker-field';
import { Notice } from '@/components/ui/notice';
import { PickerField } from '@/components/ui/picker-field';
import { TextField } from '@/components/ui/text-field';
import { toMalayErrorVerbose } from '@/lib/errors';
import { addMadUBulk, assignSlot, type PerkaderanSekolah } from '@/lib/perkaderan';
import { namaPendek } from '@/lib/perkaderan-pantauan';
import { TINGKATAN_OPTIONS, type MemberPickerRow } from '@/types/database';

const NO_OPTIONS = Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: 'K' + (i + 1) }));
/** 'Tingkatan 4' -> 'T4' (nilai kekal 'Tingkatan 4' untuk pangkalan data). */
const TINGKATAN_PENDEK = TINGKATAN_OPTIONS.map((o) => ({ value: o.value, label: o.value.replace('Tingkatan ', 'T') }));

const sekolahRank = (nama: string) => (nama.includes('FALAHIAH') ? 0 : nama.includes('NAIM') ? 1 : 2);

/** Falahiah dahulu, kemudian Naim, kemudian selebihnya ikut abjad. */
export const sortSekolah = (list: PerkaderanSekolah[]) =>
  [...list].sort((x, y) => sekolahRank(x.nama) - sekolahRank(y.nama) || x.nama.localeCompare(y.nama));

/** Kumpulan sedia ada dalam bentuk ringkas — untuk mengenal pasti nombor kumpulan yang sudah diambil. */
export type TakenSlot = { sekolah: string; tingkatan: string; no: number; naqib: string };

/** Nilai awal borang. Mod edit: kumpulan sedia ada; mod baharu: cadangan sekolah/tingkatan/nombor sahaja. */
export type GroupFormInitial = {
  sekolah: string | null;
  tingkatan: string;
  no: number;
  naqibId: string | null;
  partnerId: string | null;
  tambahanIds: string[];
};

export type GroupFormResult = { groupId: string; tone: 'positive' | 'negative'; message: string };

type Props = {
  visible: boolean;
  mode: 'new' | 'edit';
  initial: GroupFormInitial;
  sekolahList: PerkaderanSekolah[];
  takenSlots: TakenSlot[];
  candidates: MemberPickerRow[];
  onClose: () => void;
  onSaved: (result: GroupFormResult) => void;
};

/**
 * Borang kumpulan usrah sekolah: sekolah, tingkatan, nombor kumpulan, sehingga 4 naqib/naqibah dan nama mad'u.
 * Dikongsi oleh skrin Urus Kumpulan (tile) dan butiran kumpulan. Mod edit mengunci sekolah/tingkatan/nombor
 * (kunci kumpulan); nama mad'u yang dimasukkan ditambah kepada senarai sedia ada, nama yang sudah ada dilangkau.
 */
export function GroupFormModal({ visible, mode, initial, sekolahList, takenSlots, candidates, onClose, onSaved }: Props) {
  const editing = mode === 'edit';
  const [sekolah, setSekolah] = useState<string | null>(null);
  const [tingkatan, setTingkatan] = useState<string | null>('Tingkatan 4');
  const [noKump, setNoKump] = useState<string | null>('1');
  const [naqibId, setNaqibId] = useState<string | null>(null);
  const [partnerId, setPartnerId] = useState<string | null>(null);
  const [naqib3Id, setNaqib3Id] = useState<string | null>(null);
  const [naqib4Id, setNaqib4Id] = useState<string | null>(null);
  const [naqibCount, setNaqibCount] = useState(1);
  const [madUText, setMadUText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Tetapkan semula setiap kali borang dibuka (nilai `initial` semasa pembukaan itu).
  useEffect(() => {
    if (!visible) return;
    setSekolah(initial.sekolah ?? sortSekolah(sekolahList)[0]?.nama ?? null);
    setTingkatan(initial.tingkatan);
    setNoKump(String(initial.no));
    setNaqibId(initial.naqibId);
    setPartnerId(initial.partnerId);
    setNaqib3Id(initial.tambahanIds[0] ?? null);
    setNaqib4Id(initial.tambahanIds[1] ?? null);
    setNaqibCount(initial.partnerId || initial.tambahanIds.length > 0 ? Math.min(4, 2 + initial.tambahanIds.length) : 1);
    setMadUText('');
    setError(null);
    setBusy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const taken = useMemo(
    () => takenSlots.find((x) => x.sekolah === sekolah && x.tingkatan === tingkatan && String(x.no) === noKump) ?? null,
    [takenSlots, sekolah, tingkatan, noKump],
  );
  const noOptions = useMemo(
    () =>
      NO_OPTIONS.map((o) => {
        const ada = takenSlots.find((x) => x.sekolah === sekolah && x.tingkatan === tingkatan && String(x.no) === o.value);
        return ada ? { ...o, label: o.label + ' — ' + namaPendek(ada.naqib) } : o;
      }),
    [takenSlots, sekolah, tingkatan],
  );
  /** Mod baharu pada nombor yang sudah diambil akan menimpa naqib kumpulan itu: dihalang, guna Edit. */
  const slotTaken = !editing && taken !== null;

  const submit = async () => {
    if (!sekolah || !tingkatan || !noKump || !naqibId || busy || slotTaken) return;
    const dipilih = [naqibId, naqibCount >= 2 ? partnerId : null, naqibCount >= 3 ? naqib3Id : null, naqibCount >= 4 ? naqib4Id : null].filter(
      (x): x is string => Boolean(x),
    );
    if (new Set(dipilih).size !== dipilih.length) {
      setError('Orang yang sama dipilih lebih daripada sekali. Pilih naqib/naqibah yang berbeza.');
      return;
    }
    setBusy(true);
    setError(null);
    let groupId: string;
    try {
      groupId = await assignSlot({
        sekolah,
        tingkatan,
        no: Number(noKump),
        naqibId,
        partnerId: naqibCount >= 2 ? partnerId : null,
        tambahanIds: [naqibCount >= 3 ? naqib3Id : null, naqibCount >= 4 ? naqib4Id : null].filter((x): x is string => Boolean(x)),
      });
    } catch (caught) {
      setError(toMalayErrorVerbose(caught, 'Gagal menyimpan kumpulan.'));
      setBusy(false);
      return;
    }

    const label = sekolah + ' T' + tingkatan.replace('Tingkatan ', '') + ' K' + noKump;
    const names = madUText.split('\n').map((n) => n.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean);
    let ditambah = 0;
    if (names.length > 0) {
      try {
        ditambah = await addMadUBulk(groupId, names, tingkatan);
      } catch (caught) {
        // Kumpulan sudah disimpan; hanya nama mad'u yang gagal. Beritahu dengan jelas supaya tidak disangka semuanya gagal.
        setBusy(false);
        onSaved({
          groupId,
          tone: 'negative',
          message: 'Kumpulan disimpan (' + label + '), tetapi nama mad\'u gagal ditambah: ' + toMalayErrorVerbose(caught, 'ralat tidak diketahui') + ' Buka butiran kumpulan untuk menambahnya.',
        });
        return;
      }
    }
    setBusy(false);
    onSaved({
      groupId,
      tone: 'positive',
      message:
        (editing ? 'Dikemas kini: ' : 'Kumpulan ditambah: ') + label + '.' +
        (names.length > 0
          ? ' ' + ditambah + " mad'u ditambah" + (ditambah < names.length ? ' (' + (names.length - ditambah) + ' dilangkau: nama sudah ada atau terlalu pendek)' : '') + '.'
          : ''),
    });
  };

  return (
    <FormModal
      visible={visible}
      title={editing ? 'Edit Kumpulan' : 'Tambah Kumpulan'}
      description={editing ? "Tukar naqib atau tambah mad'u. Sunting atau buang mad'u sedia ada dalam butiran kumpulan." : undefined}
      dismissable={!busy}
      onClose={onClose}
      footer={
        <Button
          label={editing ? 'Simpan' : 'Simpan Kumpulan'}
          size="sm"
          loading={busy}
          disabled={busy || !sekolah || !naqibId || slotTaken}
          onPress={() => void submit()}
        />
      }>
      {/* Sekolah (nama terus), tingkatan dan kumpulan dalam satu baris. */}
      <View className="flex-row gap-2">
        <View className="flex-1">
          <PickerField
            compact
            label="Sekolah"
            value={sekolah}
            options={sortSekolah(sekolahList).map((x) => ({ value: x.nama, label: x.nama }))}
            onChange={setSekolah}
            clearable={false}
            disabled={busy || editing}
          />
        </View>
        <View style={{ width: 68 }}>
          <PickerField compact label="Tingkatan" value={tingkatan} options={TINGKATAN_PENDEK} onChange={setTingkatan} clearable={false} disabled={busy || editing} />
        </View>
        <View style={{ width: 76 }}>
          <PickerField compact label="Kumpulan" value={noKump} options={noOptions} onChange={setNoKump} clearable={false} disabled={busy || editing} />
        </View>
      </View>
      {slotTaken ? (
        <Notice tone="negative" message={'K' + noKump + ' sudah ada (' + namaPendek(taken?.naqib ?? '') + '). Edit pada tile kumpulan itu, atau pilih nombor lain.'} />
      ) : null}
      <View className="gap-2">
        <MemberPickerField compact label="Naqib/Naqibah 1" value={naqibId} candidates={candidates} onChange={setNaqibId} placeholder="Naqib/Naqibah 1" disabled={busy} />
        {naqibCount >= 2 ? (
          <MemberPickerField compact label="Naqib/Naqibah 2" value={partnerId} candidates={candidates} onChange={setPartnerId} placeholder="Naqib/Naqibah 2" disabled={busy} />
        ) : null}
        {naqibCount >= 3 ? (
          <MemberPickerField compact label="Naqib/Naqibah 3" value={naqib3Id} candidates={candidates} onChange={setNaqib3Id} placeholder="Naqib/Naqibah 3" disabled={busy} />
        ) : null}
        {naqibCount >= 4 ? (
          <MemberPickerField compact label="Naqib/Naqibah 4" value={naqib4Id} candidates={candidates} onChange={setNaqib4Id} placeholder="Naqib/Naqibah 4" disabled={busy} />
        ) : null}
        {naqibCount < 4 ? (
          <Pressable accessibilityRole="button" disabled={busy} hitSlop={8} onPress={() => setNaqibCount((n) => Math.min(4, n + 1))} className="self-start active:opacity-60">
            <Text className="text-sm font-semibold text-primary">+ Naqib</Text>
          </Pressable>
        ) : null}
      </View>
      <TextField
        compact
        label={editing ? "Tambah mad'u (satu nama setiap baris)" : "Mad'u (satu nama setiap baris)"}
        value={madUText}
        onChangeText={setMadUText}
        multiline
        numberOfLines={4}
        autoCapitalize="words"
        editable={!busy}
      />
      {error ? <Notice tone="negative" message={error} /> : null}
    </FormModal>
  );
}
