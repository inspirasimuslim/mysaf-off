import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { ScreenHeader } from '@/components/screen-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { FormModal } from '@/components/ui/form-modal';
import { LoadingScreen } from '@/components/ui/loading-screen';
import { Notice } from '@/components/ui/notice';
import { PickerField } from '@/components/ui/picker-field';
import { Screen } from '@/components/ui/screen';
import { toMalayErrorVerbose } from '@/lib/errors';
import { fmtDate } from '@/lib/format-date';
import { useGoBack } from '@/lib/navigation';
import { namaPendek } from '@/lib/perkaderan-pantauan';
import { deleteSesiSendiri, fetchKumpulanRekod, fetchSesiLaporanLain, type KumpulanRekod, type SesiLaporanLain } from '@/lib/perkaderan';
import { sesiFlash } from '@/lib/sesi-flash';
import { generationLabel } from '@/types/database';

function label(sekolah: string, tingkatan: string | null, no: number | null): string {
  return [sekolah, tingkatan ? tingkatan.replace('Tingkatan ', 'T') : null, no ? 'K' + no : null].filter(Boolean).join(' · ');
}

/**
 * Kumpulan Usrah Lain — naqib/naqibah hanya MENGHANTAR laporan untuk kumpulan lain. Kumpulan dipastikan betul dengan memilih
 * sekolah, tingkatan, kumpulan dan nama naqib. Sejarah laporan yang dihantar sendiri dipapar di bawah (boleh sunting/padam).
 */
export default function NaqibKumpulanLainScreen() {
  const goBack = useGoBack();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [kumpulan, setKumpulan] = useState<KumpulanRekod[]>([]);
  const [sejarah, setSejarah] = useState<SesiLaporanLain[]>([]);

  const [pilih, setPilih] = useState(false);
  const [sekolah, setSekolah] = useState<string | null>(null);
  const [tingkatan, setTingkatan] = useState<string | null>(null);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [naqibId, setNaqibId] = useState<string | null>(null);

  const [padam, setPadam] = useState<SesiLaporanLain | null>(null);
  const [padamBusy, setPadamBusy] = useState(false);

  const load = useCallback(async () => {
    const [semua, rows] = await Promise.all([fetchKumpulanRekod(), fetchSesiLaporanLain()]);
    setKumpulan(semua.filter((g) => !g.sendiri));
    setSejarah(rows);
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const baru = sesiFlash.ambil();
      setFlash(baru?.mesej ?? null);
      setError(null);
      load()
        .catch((caught) => active && setError(toMalayErrorVerbose(caught, 'Gagal memuatkan kumpulan.')))
        .finally(() => active && setLoading(false));
      return () => {
        active = false;
      };
    }, [load]),
  );

  const sekolahOpts = useMemo(() => [...new Set(kumpulan.map((g) => g.sekolah))].sort().map((s) => ({ value: s, label: s })), [kumpulan]);
  const tingkatanOpts = useMemo(
    () =>
      [...new Set(kumpulan.filter((g) => g.sekolah === sekolah).map((g) => g.tingkatan ?? ''))]
        .filter(Boolean)
        .sort()
        .map((t) => ({ value: t, label: t.replace('Tingkatan ', 'T') })),
    [kumpulan, sekolah],
  );
  const kumpulanOpts = useMemo(
    () =>
      kumpulan
        .filter((g) => g.sekolah === sekolah && (g.tingkatan ?? '') === tingkatan)
        .sort((a, b) => (a.no_kumpulan ?? 0) - (b.no_kumpulan ?? 0))
        .map((g) => ({ value: g.group_id, label: g.no_kumpulan ? 'K' + g.no_kumpulan : 'Kumpulan' })),
    [kumpulan, sekolah, tingkatan],
  );
  const dipilih = kumpulan.find((g) => g.group_id === groupId) ?? null;
  const naqibOpts = (dipilih?.naqib ?? []).map((n) => ({ value: n.id, label: namaPendek(n.nama) + (n.gen ? ' ' + generationLabel(n.gen) : '') }));

  const bukaPilih = () => {
    setSekolah(null);
    setTingkatan(null);
    setGroupId(null);
    setNaqibId(null);
    setPilih(true);
  };

  const teruskan = () => {
    if (!groupId || !naqibId) return;
    setPilih(false);
    router.push({ pathname: '/(app)/admin/usrah-session-form', params: { groupId, kembali: 'kumpulan-lain' } });
  };

  const sahkanPadam = async () => {
    if (!padam) return;
    setPadamBusy(true);
    try {
      await deleteSesiSendiri(padam.id);
      setFlash('Laporan dipadam.');
      setPadam(null);
      await load();
    } catch (caught) {
      setError(toMalayErrorVerbose(caught, 'Gagal memadam laporan.'));
      setPadam(null);
    } finally {
      setPadamBusy(false);
    }
  };

  if (loading) return <LoadingScreen />;

  return (
    <>
      <Screen padTop={false}>
        <ScreenHeader eyebrow="Urus Kumpulan Usrah" title="Kumpulan Usrah Lain" subtitle="Hantar laporan untuk kumpulan lain" onBackPress={goBack} />
        <View className="gap-4 px-gutter pt-6 pb-8">
          {error ? <Text className="text-sm text-negative">{error}</Text> : null}
          {flash ? <Notice tone="positive" message={flash} /> : null}

          <Button label="Hantar Laporan Kumpulan Lain" onPress={bukaPilih} />

          <Text className="text-sm font-semibold text-ink-muted">Laporan yang saya hantar</Text>
          {sejarah.length === 0 ? (
            <EmptyState icon="document-text-outline" title="Belum ada laporan" description="Laporan yang anda hantar untuk kumpulan lain akan muncul di sini." />
          ) : (
            sejarah.map((s) => (
              <Card key={s.id}>
                <View className="gap-2">
                  <View className="flex-row items-center justify-between gap-2">
                    <Text className="flex-1 text-base font-semibold text-ink">{fmtDate(s.session_date)}</Text>
                    <Badge label={s.jenis === 'bonding' ? 'Bonding' : 'Fikrah'} tone={s.jenis === 'bonding' ? 'neutral' : 'positive'} />
                  </View>
                  <Text className="text-sm text-ink">{label(s.sekolah, s.tingkatan, s.no_kumpulan)}</Text>
                  {s.location_text ? <Text className="text-sm text-ink-muted">Tempat: {s.location_text}</Text> : null}
                  {s.topik ? <Text className="text-sm text-ink-muted">Tajuk: {s.topik}</Text> : null}
                  <View className="flex-row gap-3 pt-1">
                    <Button
                      label="Sunting"
                      variant="secondary"
                      onPress={() =>
                        router.push({ pathname: '/(app)/admin/usrah-session-form', params: { groupId: s.group_id, id: s.id, kembali: 'kumpulan-lain' } })
                      }
                    />
                    <Button label="Padam" variant="secondary" onPress={() => setPadam(s)} />
                  </View>
                </View>
              </Card>
            ))
          )}
        </View>
      </Screen>

      <FormModal visible={pilih} title="Pilih Kumpulan" description="Pastikan kumpulan yang dipilih betul sebelum menghantar laporan." onClose={() => setPilih(false)}>
        <View className="gap-3">
          <PickerField
            label="Sekolah"
            value={sekolah}
            options={sekolahOpts}
            onChange={(v) => {
              setSekolah(v);
              setTingkatan(null);
              setGroupId(null);
              setNaqibId(null);
            }}
          />
          <PickerField
            label="Tingkatan"
            value={tingkatan}
            options={tingkatanOpts}
            disabled={!sekolah}
            onChange={(v) => {
              setTingkatan(v);
              setGroupId(null);
              setNaqibId(null);
            }}
          />
          <PickerField
            label="Kumpulan"
            value={groupId}
            options={kumpulanOpts}
            disabled={!tingkatan}
            onChange={(v) => {
              setGroupId(v);
              setNaqibId(null);
            }}
          />
          <PickerField label="Nama naqib/naqibah kumpulan itu" value={naqibId} options={naqibOpts} disabled={!groupId} onChange={setNaqibId} />
          <Button label="Teruskan" disabled={!groupId || !naqibId} onPress={teruskan} />
        </View>
      </FormModal>

      <ConfirmDialog
        visible={padam !== null}
        title="Padam laporan?"
        message={padam ? 'Laporan ' + fmtDate(padam.session_date) + ' untuk ' + label(padam.sekolah, padam.tingkatan, padam.no_kumpulan) + ' akan dipadam beserta kehadirannya.' : ''}
        confirmLabel="Padam"
        destructive
        busy={padamBusy}
        onConfirm={() => void sahkanPadam()}
        onCancel={() => setPadam(null)}
      />
    </>
  );
}
