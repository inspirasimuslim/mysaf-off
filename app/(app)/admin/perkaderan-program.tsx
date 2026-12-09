import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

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
import { Screen } from '@/components/ui/screen';
import { SectionTitle } from '@/components/ui/section-title';
import { TabBar } from '@/components/ui/tab-bar';
import { TextField } from '@/components/ui/text-field';
import { DateTimeField } from '@/components/ui/date-time-field';
import { ToggleRow } from '@/components/ui/toggle-row';
import { PickerField } from '@/components/ui/picker-field';
import { usePerkaderanAccess } from '@/lib/department-access';
import { toMalayErrorVerbose } from '@/lib/errors';
import { useGoBack } from '@/lib/navigation';
import {
  deleteTamrin,
  TAMRIN_LAIN_OPTIONS,
  TAMRIN_UTAMA,
  TAMRIN_UTAMA_JENIS,
  fetchTamrinHadirCounts,
  deleteUjian,
  fetchUjian,
  saveUjian,
  type PerkaderanUjian,
  fetchPrograms,
  fetchTamrin,
  saveProgram,
  saveTamrin,
  type PerkaderanProgram,
  type PerkaderanTamrin,
} from '@/lib/perkaderan-program';
import { usePermissions } from '@/lib/permissions';

type Banner = { tone: 'positive' | 'negative'; message: string } | null;

function dateLabel(value: string): string {
  const d = new Date(value + 'T00:00:00');
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString('ms-MY', { day: 'numeric', month: 'short', year: 'numeric' });
}

function todayIso(): string {
  const n = new Date();
  return n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0');
}

/**
 * Program Pra-Keahlian + jadual tamrin. Admin LAJNAH PERKADERAN (can_edit) / Super Admin
 * menyunting; naqib hanya melihat jadual dan merekod kehadiran tamrin.
 */
export default function PerkaderanProgramScreen() {
  const router = useRouter();
  const goBack = useGoBack();
  const { loading: permLoading, isSuperAdmin } = usePermissions();
  const { loading: accessLoading, canEdit } = usePerkaderanAccess();
  const mayEdit = isSuperAdmin() || canEdit;

  const [programs, setPrograms] = useState<PerkaderanProgram[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tamrin, setTamrin] = useState<PerkaderanTamrin[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [ujian, setUjian] = useState<PerkaderanUjian[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<Banner>(null);
  const selectedRef = useRef<string | null>(null);
  const loadedRef = useRef(false);

  // Tab = satu program (satu tahun). Lalai: program aktif (tahun tertinggi).
  const program = programs.find((p) => p.id === selectedId) ?? null;

  const load = useCallback(async (wanted: string | null, silent: boolean) => {
    if (!silent) setLoading(true);
    try {
      const list = await fetchPrograms();
      setPrograms(list);
      const current = list.find((p) => p.id === wanted) ?? list.find((p) => p.aktif) ?? list[0] ?? null;
      selectedRef.current = current?.id ?? null;
      setSelectedId(current?.id ?? null);
      if (current) {
        const t = await fetchTamrin(current.id);
        setTamrin(t);
        setCounts(await fetchTamrinHadirCounts(t.map((x) => x.id)));
        setUjian(await fetchUjian(current.id));
      } else {
        setTamrin([]);
        setCounts({});
        setUjian([]);
      }
      loadedRef.current = true;
    } catch (caught) {
      setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal memuatkan program.') });
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (permLoading || accessLoading) return;
      void load(selectedRef.current, loadedRef.current);
    }, [accessLoading, load, permLoading]),
  );

  // --- Program (satu setahun) ---
  const [progOpen, setProgOpen] = useState(false);
  const [progTahun, setProgTahun] = useState('');
  const [progNama, setProgNama] = useState('');
  const [progSasaran, setProgSasaran] = useState('');
  const [progAktif, setProgAktif] = useState(true);
  const [progEditId, setProgEditId] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const openProgram = (p: PerkaderanProgram | null) => {
    setProgEditId(p?.id);
    setProgTahun(p ? String(p.tahun) : '');
    setProgNama(p?.nama ?? '');
    setProgSasaran(p ? String(p.sasaran_usrah) : '0');
    setProgAktif(p?.aktif ?? true);
    setProgOpen(true);
  };

  const submitProgram = async () => {
    const tahun = Number(progTahun);
    const sasaran = Number(progSasaran || '0');
    if (!Number.isInteger(tahun) || tahun < 2000 || tahun > 2100 || !Number.isInteger(sasaran) || sasaran < 0 || sasaran > 200) {
      setBanner({ tone: 'negative', message: 'Isi tahun (cth 2026) dan sasaran usrah (0–200).' });
      return;
    }
    if (!progEditId && programs.some((p) => p.tahun === tahun)) {
      setBanner({ tone: 'negative', message: 'Tahun ' + tahun + ' sudah ada.' });
      return;
    }
    setBusy(true);
    try {
      await saveProgram({ id: progEditId, tahun, nama: progNama.trim() || 'Pra-Keahlian ' + tahun, sasaran_usrah: sasaran, aktif: progAktif });
      setProgOpen(false);
      setBanner({ tone: 'positive', message: 'Program ' + tahun + ' disimpan.' });
      const saved = (await fetchPrograms()).find((p) => p.tahun === tahun);
      await load(saved?.id ?? selectedRef.current, true);
    } catch (caught) {
      setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal menyimpan program.') });
    } finally {
      setBusy(false);
    }
  };

  // --- Tamrin ---
  // TAQ/Tampenor/QTC: nama tetap (ikut jenis), hanya tarikh + lokasi. Jenis lain: nama + jenis bebas.
  const [tOpen, setTOpen] = useState(false);
  const [tId, setTId] = useState<string | undefined>();
  const [tNama, setTNama] = useState('');
  const [tTarikh, setTTarikh] = useState(todayIso());
  const [tLokasi, setTLokasi] = useState('');
  const [tJenis, setTJenis] = useState('kuiz_3k');
  const [pendingDelete, setPendingDelete] = useState<PerkaderanTamrin | null>(null);

  const utama = TAMRIN_UTAMA.find((u) => u.jenis === tJenis) ?? null;

  const openTamrin = (jenis: string | null, t: PerkaderanTamrin | null) => {
    setTId(t?.id);
    setTJenis(t?.jenis ?? jenis ?? 'kuiz_3k');
    setTNama(t?.nama ?? '');
    setTTarikh(t?.tarikh ?? todayIso());
    setTLokasi(t?.lokasi ?? '');
    setTOpen(true);
  };

  const submitTamrin = async () => {
    if (!program) return;
    const nama = utama ? utama.nama : tNama.trim();
    if (!nama) return;
    setBusy(true);
    try {
      await saveTamrin({ id: tId, program_id: program.id, nama, tarikh: tTarikh, lokasi: tLokasi, jenis: tJenis });
      setTOpen(false);
      setBanner({ tone: 'positive', message: nama + ' ' + program.tahun + ' disimpan.' });
      await load(program.id, true);
    } catch (caught) {
      setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal menyimpan tamrin.') });
    } finally {
      setBusy(false);
    }
  };

  // --- Ujian ---
  const [uOpen, setUOpen] = useState(false);
  const [uId, setUId] = useState<string | undefined>();
  const [uNama, setUNama] = useState('');
  const [uTarikh, setUTarikh] = useState(todayIso());
  const [uPenuh, setUPenuh] = useState('100');
  const [uLulus, setULulus] = useState('50');
  const [pendingDeleteUjian, setPendingDeleteUjian] = useState<PerkaderanUjian | null>(null);

  const openUjian = (u: PerkaderanUjian | null) => {
    setUId(u?.id);
    setUNama(u?.nama ?? '');
    setUTarikh(u?.tarikh ?? todayIso());
    setUPenuh(u ? String(u.markah_penuh) : '100');
    setULulus(u ? String(u.markah_lulus) : '50');
    setUOpen(true);
  };

  const submitUjian = async () => {
    const penuh = Number(uPenuh.replace(',', '.'));
    const lulus = Number(uLulus.replace(',', '.'));
    if (!program || !uNama.trim() || !(penuh > 0 && penuh <= 1000) || !(lulus >= 0 && lulus <= penuh)) {
      setBanner({ tone: 'negative', message: 'Isi nama ujian; markah penuh 1–1000 dan markah lulus tidak melebihi markah penuh.' });
      return;
    }
    setBusy(true);
    try {
      await saveUjian({ id: uId, program_id: program.id, nama: uNama, tarikh: uTarikh, markah_penuh: penuh, markah_lulus: lulus });
      setUOpen(false);
      setBanner({ tone: 'positive', message: 'Ujian disimpan.' });
      await load(selectedRef.current, true);
    } catch (caught) {
      setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal menyimpan ujian.') });
    } finally {
      setBusy(false);
    }
  };

  const confirmDeleteUjian = async () => {
    if (!pendingDeleteUjian) return;
    setBusy(true);
    try {
      await deleteUjian(pendingDeleteUjian.id);
      setPendingDeleteUjian(null);
      setBanner({ tone: 'positive', message: 'Ujian dipadam beserta markahnya.' });
      await load(selectedRef.current, true);
    } catch (caught) {
      setPendingDeleteUjian(null);
      setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal memadam ujian.') });
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setBusy(true);
    try {
      await deleteTamrin(pendingDelete.id);
      setPendingDelete(null);
      setBanner({ tone: 'positive', message: 'Tamrin dipadam beserta rekod kehadirannya.' });
      await load(selectedRef.current, true);
    } catch (caught) {
      setPendingDelete(null);
      setBanner({ tone: 'negative', message: toMalayErrorVerbose(caught, 'Gagal memadam tamrin.') });
    } finally {
      setBusy(false);
    }
  };

  if (permLoading || accessLoading || loading) return <LoadingScreen />;

  return (
    <>
      <Screen padTop={false}>
        <ScreenHeader title="Program & Tamrin" onBackPress={goBack} />
        <View className="gap-4 px-gutter pb-10">
          {banner ? <Notice tone={banner.tone} message={banner.message} /> : null}

          {/* Tab ikut tahun */}
          <View className="flex-row items-center gap-2">
            <View className="flex-1">
              {programs.length > 0 ? (
                <TabBar value={selectedId ?? programs[0]?.id ?? ''} options={programs.map((p) => ({ value: p.id, label: String(p.tahun) }))} onChange={(id) => void load(id, true)} />
              ) : null}
            </View>
            {mayEdit ? <IconButton icon="add" accessibilityLabel="Tambah tahun" onPress={() => openProgram(null)} /> : null}
          </View>

          {!program ? (
            <EmptyState
              icon="calendar-outline"
              title="Belum ada program"
              description={mayEdit ? 'Tekan + untuk menambah tahun (cth 2026), kemudian jadualkan TAQ, Tampenor dan QTC.' : 'Admin Lajnah Perkaderan belum menetapkan program.'}
            />
          ) : (
            <>
              <Card className="p-3">
                <View className="flex-row items-center gap-3">
                  <View className="flex-1">
                    <Text className="text-sm font-bold text-ink">{program.nama}</Text>
                    <Text className="text-xs text-ink-muted">
                      Sasaran {program.sasaran_usrah} sesi usrah{program.aktif ? ' · aktif' : ' · tidak aktif'}
                    </Text>
                  </View>
                  {mayEdit ? <IconAction icon="create-outline" accessibilityLabel="Sunting program" onPress={() => openProgram(program)} /> : null}
                </View>
              </Card>

              <View className="gap-2">
                <SectionTitle title={'Tamrin ' + program.tahun} />
                {TAMRIN_UTAMA.map((u) => {
                  const t = tamrin.find((x) => x.jenis === u.jenis) ?? null;
                  return (
                    <Card key={u.jenis} className="gap-2 p-3">
                      <View className="flex-row items-center gap-3">
                        <View className="flex-1">
                          <Text className="text-base font-bold text-ink">
                            {u.nama} <Text className="text-xs font-normal text-ink-muted">{u.penuh}</Text>
                          </Text>
                          <Text className="text-xs text-ink-muted">
                            {t
                              ? (t.tarikh_dianggar ? 'Tarikh belum ditetapkan' : dateLabel(t.tarikh)) + (t.lokasi ? ' · ' + t.lokasi : '') + ' · ' + (counts[t.id] ?? 0) + ' hadir'
                              : 'Belum dijadualkan'}
                          </Text>
                        </View>
                        {t && mayEdit ? (
                          <>
                            <IconAction icon="create-outline" accessibilityLabel={'Sunting ' + u.nama} onPress={() => openTamrin(u.jenis, t)} />
                            <IconAction icon="trash-outline" tone="danger" accessibilityLabel={'Padam ' + u.nama} onPress={() => setPendingDelete(t)} />
                          </>
                        ) : null}
                      </View>
                      {t ? (
                        <Button
                          label="Rekod Kehadiran"
                          variant="secondary"
                          size="sm"
                          onPress={() => router.push({ pathname: '/(app)/admin/perkaderan-tamrin', params: { id: t.id } })}
                        />
                      ) : mayEdit ? (
                        <Button label="Jadualkan" variant="secondary" size="sm" onPress={() => openTamrin(u.jenis, null)} />
                      ) : null}
                    </Card>
                  );
                })}

                {tamrin
                  .filter((t) => !TAMRIN_UTAMA_JENIS.includes(t.jenis))
                  .map((t) => (
                    <Card key={t.id} className="gap-2 p-3">
                      <View className="flex-row items-center gap-3">
                        <View className="flex-1">
                          <Text className="text-base font-bold text-ink">{t.nama}</Text>
                          <Text className="text-xs text-ink-muted">
                            {TAMRIN_LAIN_OPTIONS.find((o) => o.value === t.jenis)?.label ?? 'Tamrin'} · {t.tarikh_dianggar ? 'Tarikh belum ditetapkan' : dateLabel(t.tarikh)}
                            {t.lokasi ? ' · ' + t.lokasi : ''} · {counts[t.id] ?? 0} hadir
                          </Text>
                        </View>
                        {mayEdit ? (
                          <>
                            <IconAction icon="create-outline" accessibilityLabel="Sunting tamrin" onPress={() => openTamrin(null, t)} />
                            <IconAction icon="trash-outline" tone="danger" accessibilityLabel="Padam tamrin" onPress={() => setPendingDelete(t)} />
                          </>
                        ) : null}
                      </View>
                      <Button
                        label="Rekod Kehadiran"
                        variant="secondary"
                        size="sm"
                        onPress={() => router.push({ pathname: '/(app)/admin/perkaderan-tamrin', params: { id: t.id } })}
                      />
                    </Card>
                  ))}
                {mayEdit ? (
                  <Pressable accessibilityRole="button" hitSlop={8} onPress={() => openTamrin(null, null)} className="self-start py-1 active:opacity-60">
                    <Text className="text-xs font-semibold text-primary">+ Tamrin lain (Kuiz 3K, Tamrin 3K...)</Text>
                  </Pressable>
                ) : null}
              </View>
            </>
          )}

          {program ? (
            <View className="gap-3">
              <SectionTitle title="Ujian" caption="Markah dimasukkan oleh Lajnah Perkaderan; markah lulus ditetapkan di sini." />
              {ujian.length === 0 ? <Text className="text-sm text-ink-muted">Belum ada ujian.</Text> : null}
              {ujian.map((u) => (
                <Card key={u.id}>
                  <View className="flex-row items-center gap-3">
                    <View className="flex-1">
                      <Text className="text-base font-semibold text-ink">{u.nama}</Text>
                      <Text className="text-xs text-ink-muted">
                        {dateLabel(u.tarikh)} · penuh {u.markah_penuh} · lulus {u.markah_lulus}
                      </Text>
                    </View>
                    {mayEdit ? (
                      <>
                        <IconButton icon="create-outline" accessibilityLabel="Sunting ujian" onPress={() => openUjian(u)} />
                        <IconButton icon="trash-outline" accessibilityLabel="Padam ujian" onPress={() => setPendingDeleteUjian(u)} />
                      </>
                    ) : null}
                  </View>
                  <View className="mt-3">
                    <Button
                      label="Masukkan Markah"
                      variant="secondary"
                      onPress={() => router.push({ pathname: '/(app)/admin/perkaderan-ujian', params: { id: u.id, program: program.id } })}
                    />
                  </View>
                </Card>
              ))}
              {mayEdit ? <Button label="Tambah Ujian" onPress={() => openUjian(null)} /> : null}
            </View>
          ) : null}
        </View>
      </Screen>

      <FormModal
        visible={progOpen}
        title={progEditId ? 'Sunting Program' : 'Tambah Tahun'}
        dismissable={!busy}
        onClose={() => setProgOpen(false)}
        footer={<Button label="Simpan" loading={busy} disabled={busy} onPress={() => void submitProgram()} />}>
        <TextField label="Tahun" value={progTahun} onChangeText={setProgTahun} keyboardType="number-pad" placeholder="cth 2026" editable={!busy} />
        <TextField label="Nama program (pilihan)" value={progNama} onChangeText={setProgNama} placeholder={progTahun ? 'Pra-Keahlian ' + progTahun : 'Pra-Keahlian'} editable={!busy} />
        <TextField label="Sasaran bilangan sesi usrah" value={progSasaran} onChangeText={setProgSasaran} keyboardType="number-pad" editable={!busy} />
        <ToggleRow icon="flag-outline" title="Program aktif" value={progAktif} onValueChange={setProgAktif} />
      </FormModal>

      <FormModal
        visible={tOpen}
        title={(tId ? 'Sunting ' : 'Jadualkan ') + (utama ? utama.nama + (program ? ' ' + program.tahun : '') : 'Tamrin')}
        dismissable={!busy}
        onClose={() => setTOpen(false)}
        footer={<Button label="Simpan" loading={busy} disabled={busy || (!utama && !tNama.trim())} onPress={() => void submitTamrin()} />}>
        {utama ? null : (
          <>
            <TextField label="Nama tamrin" value={tNama} onChangeText={setTNama} editable={!busy} />
            <PickerField label="Jenis" value={tJenis} options={TAMRIN_LAIN_OPTIONS} onChange={(v) => setTJenis(v ?? 'lain')} clearable={false} disabled={busy} />
          </>
        )}
        <DateTimeField label="Tarikh" mode="date" value={tTarikh} onChange={setTTarikh} />
        <TextField label="Lokasi (pilihan)" value={tLokasi} onChangeText={setTLokasi} editable={!busy} />
      </FormModal>

      <FormModal
        visible={uOpen}
        title={uId ? 'Sunting Ujian' : 'Tambah Ujian'}
        dismissable={!busy}
        onClose={() => setUOpen(false)}
        footer={<Button label="Simpan" loading={busy} disabled={busy || !uNama.trim()} onPress={() => void submitUjian()} />}>
        <TextField label="Nama ujian" value={uNama} onChangeText={setUNama} editable={!busy} />
        <DateTimeField label="Tarikh" mode="date" value={uTarikh} onChange={setUTarikh} />
        <TextField label="Markah penuh" value={uPenuh} onChangeText={setUPenuh} keyboardType="decimal-pad" editable={!busy} />
        <TextField label="Markah lulus" value={uLulus} onChangeText={setULulus} keyboardType="decimal-pad" editable={!busy} />
      </FormModal>

      <ConfirmDialog
        visible={pendingDeleteUjian !== null}
        title="Padam ujian?"
        message={(pendingDeleteUjian?.nama ?? '') + ' dan semua markahnya akan dipadam.'}
        confirmLabel="Padam"
        destructive
        busy={busy}
        onConfirm={() => void confirmDeleteUjian()}
        onCancel={() => setPendingDeleteUjian(null)}
      />

      <ConfirmDialog
        visible={pendingDelete !== null}
        title="Padam tamrin?"
        message={(pendingDelete?.nama ?? '') + ' dan semua rekod kehadirannya akan dipadam.'}
        confirmLabel="Padam"
        destructive
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}
