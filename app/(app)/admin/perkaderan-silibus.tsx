import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { NoAccessScreen } from '@/components/no-access';
import { ScreenHeader } from '@/components/screen-header';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormModal } from '@/components/ui/form-modal';
import { IconButton } from '@/components/ui/icon-button';
import { LoadingScreen } from '@/components/ui/loading-screen';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { PickerField } from '@/components/ui/picker-field';
import { Segmented } from '@/components/ui/segmented';
import { TextField } from '@/components/ui/text-field';
import { usePerkaderanUsrahAccess } from '@/lib/department-access';
import { toMalayErrorVerbose } from '@/lib/errors';
import { useGoBack } from '@/lib/navigation';
import { fetchSekolahList, type PerkaderanSekolah } from '@/lib/perkaderan';
import { deleteSilibus, fetchSilibusScope, salinSilibusLalai, saveSilibus, type SilibusRow } from '@/lib/perkaderan-program';
import { usePermissions } from '@/lib/permissions';
import { TINGKATAN_OPTIONS } from '@/types/database';

/**
 * Senarai Fikrah rasmi setiap tingkatan. Admin Lajnah Perkaderan / Super Admin sahaja menyunting; naqib memilih daripadanya dalam laporan sesi.
 * Skop: "Semua sekolah" (lalai) atau satu sekolah. Jika sesebuah sekolah ada senarai sendiri bagi satu tingkatan, senarai itu
 * MENGGANTIKAN senarai lalai untuk kumpulan sekolah tersebut; jika tiada, senarai lalai dipakai.
 */
export default function PerkaderanSilibusScreen() {
  const goBack = useGoBack();
  const { loading: permLoading, isSuperAdmin } = usePermissions();
  const { loading: accessLoading, canEdit } = usePerkaderanUsrahAccess();
  const mayEdit = isSuperAdmin() || canEdit;

  const [tingkatan, setTingkatan] = useState<string>('Tingkatan 3');
  const [skop, setSkop] = useState<string | null>(null); // null = semua sekolah (lalai)
  const [sekolahList, setSekolahList] = useState<PerkaderanSekolah[]>([]);
  const [rows, setRows] = useState<SilibusRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ tone: 'positive' | 'negative'; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | undefined>();
  const [urutan, setUrutan] = useState('');
  const [tajuk, setTajuk] = useState('');
  const [pendingDelete, setPendingDelete] = useState<SilibusRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, scoped] = await Promise.all([fetchSekolahList(), fetchSilibusScope(skop, tingkatan)]);
      setSekolahList(list);
      setRows(scoped);
    } catch (caught) {
      setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal memuatkan silibus.') });
    } finally {
      setLoading(false);
    }
  }, [skop, tingkatan]);

  useFocusEffect(
    useCallback(() => {
      if (permLoading || accessLoading) return;
      void load();
    }, [accessLoading, load, permLoading]),
  );

  const openForm = (row: SilibusRow | null) => {
    setEditId(row?.id);
    setUrutan(row ? String(row.urutan) : String((rows[rows.length - 1]?.urutan ?? 0) + 1));
    setTajuk(row?.tajuk ?? '');
    setOpen(true);
  };

  const submit = async () => {
    const n = Number(urutan);
    if (!tajuk.trim() || !Number.isInteger(n) || n < 1 || n > 30) {
      setBanner({ tone: 'negative', message: 'Isi tajuk dan nombor Fikrah (1–30).' });
      return;
    }
    setBusy(true);
    try {
      await saveSilibus({ id: editId, sekolah: skop, tingkatan, urutan: n, tajuk });
      setOpen(false);
      setBanner({ tone: 'positive', message: 'Silibus disimpan.' });
      await load();
    } catch (caught) {
      setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal menyimpan. Nombor Fikrah mungkin sudah digunakan.') });
    } finally {
      setBusy(false);
    }
  };

  const salinLalai = async () => {
    if (!skop) return;
    setBusy(true);
    try {
      const n = await salinSilibusLalai(skop, tingkatan);
      setBanner(
        n > 0
          ? { tone: 'positive', message: n + ' Fikrah disalin daripada senarai lalai. Sunting mengikut keperluan ' + skop + '.' }
          : { tone: 'negative', message: 'Senarai lalai ' + tingkatan + ' masih kosong. Isi dahulu pada skop "Semua sekolah".' },
      );
      await load();
    } catch (caught) {
      setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal menyalin senarai lalai.') });
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setBusy(true);
    try {
      await deleteSilibus(pendingDelete.id);
      setPendingDelete(null);
      await load();
    } catch (caught) {
      setPendingDelete(null);
      setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal memadam.') });
    } finally {
      setBusy(false);
    }
  };

  if (permLoading || accessLoading) return <LoadingScreen />;
  if (!mayEdit) return <NoAccessScreen title="Silibus Fikrah" description="Hanya untuk admin Lajnah Perkaderan." />;

  return (
    <>
      <Screen padTop={false}>
        <ScreenHeader title="Silibus Fikrah" onBackPress={goBack} />
        <View className="gap-3 px-gutter pb-10">
          {banner ? <Notice tone={banner.tone} message={banner.message} /> : null}
          <PickerField
            label="Sekolah"
            value={skop ?? ''}
            options={[{ value: '', label: 'Semua sekolah (senarai lalai)' }, ...sekolahList.map((x) => ({ value: x.nama, label: x.nama }))]}
            onChange={(next) => setSkop(next ? next : null)}
            clearable={false}
          />
          <Segmented label="Tingkatan" value={tingkatan} options={TINGKATAN_OPTIONS} onChange={setTingkatan} />
          {skop ? (
            <Text className="text-xs text-ink-muted">
              {rows.length > 0
                ? 'Senarai khusus ' + skop + ' ini MENGGANTIKAN senarai lalai bagi kumpulan ' + tingkatan + ' sekolah tersebut.'
                : skop + ' belum ada senarai khusus untuk ' + tingkatan + ': kumpulannya guna senarai lalai. Salin senarai lalai jika mahu menyuntingnya khusus untuk sekolah ini.'}
            </Text>
          ) : (
            <Text className="text-xs text-ink-muted">Senarai lalai dipakai oleh semua sekolah yang tiada senarai khusus.</Text>
          )}
          {loading ? <LoadingScreen /> : null}
          {!loading && rows.length === 0 ? <Text className="text-sm text-ink-muted">Belum ada Fikrah untuk skop dan tingkatan ini.</Text> : null}
          {rows.length > 0 ? (
            <View className="overflow-hidden rounded-xl border border-line bg-surface">
              {rows.map((row, i) => (
                <View key={row.id} className={'flex-row items-center gap-2 px-3 py-1.5 ' + (i > 0 ? 'border-t border-line' : '')}>
                  <Text className="flex-1 text-sm text-ink">
                    F{row.urutan} · {row.tajuk}
                  </Text>
                  <IconButton icon="create-outline" accessibilityLabel="Sunting Fikrah" onPress={() => openForm(row)} />
                  <IconButton icon="trash-outline" accessibilityLabel="Padam Fikrah" onPress={() => setPendingDelete(row)} />
                </View>
              ))}
            </View>
          ) : null}
          <Button label="+ Tambah Fikrah" onPress={() => openForm(null)} />
          {skop && rows.length === 0 ? <Button label="Salin senarai lalai" variant="secondary" loading={busy} disabled={busy} onPress={() => void salinLalai()} /> : null}
        </View>
      </Screen>

      <FormModal
        visible={open}
        title={editId ? 'Sunting Fikrah' : 'Tambah Fikrah'}
        dismissable={!busy}
        onClose={() => setOpen(false)}
        footer={<Button label="Simpan" loading={busy} disabled={busy || !tajuk.trim()} onPress={() => void submit()} />}>
        <TextField label="Nombor Fikrah" value={urutan} onChangeText={setUrutan} keyboardType="number-pad" editable={!busy} />
        <TextField label="Tajuk" value={tajuk} onChangeText={setTajuk} editable={!busy} autoCapitalize="words" />
      </FormModal>

      <ConfirmDialog
        visible={pendingDelete !== null}
        title="Padam Fikrah?"
        message={'F' + (pendingDelete?.urutan ?? '') + ' akan dibuang daripada senarai. Sesi lama yang merujuknya kekal, tetapi tajuknya tidak lagi dipapar.'}
        confirmLabel="Padam"
        destructive
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}
