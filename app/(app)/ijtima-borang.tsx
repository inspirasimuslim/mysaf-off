import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { ScreenHeader } from '@/components/screen-header';
import { Button } from '@/components/ui/button';
import { DateTimeField } from '@/components/ui/date-time-field';
import { LoadingScreen } from '@/components/ui/loading-screen';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { toMalayErrorVerbose } from '@/lib/errors';
import { pickImages } from '@/lib/image-upload';
import {
  MAX_GAMBAR_IG,
  fetchIjtimaContext,
  fetchIjtimaList,
  ijtimaError,
  labelGenerasi,
  newId,
  saveIjtima,
  uploadIjtimaPhoto,
} from '@/lib/ijtima';
import { useGoBack } from '@/lib/navigation';
import { useColors } from '@/lib/theme';

const DIGITS = /[^0-9]/g;

function hariIni(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
}

/**
 * Borang laporan IG — medan sama seperti Google Form lama + bahagian gambar acara
 * (disimpan dalam Google Drive). `id` param = sunting laporan sedia ada (rais generasi itu atau
 * admin LPG); tanpa `id` = laporan baharu untuk `generasi`.
 *
 * Gambar dimuat naik SELEPAS laporan disimpan (laporan perlu wujud dahulu). Jika sesetengah gambar
 * gagal, laporan kekal tersimpan dan hanya gambar yang gagal kekal dalam senarai untuk dicuba lagi.
 */
export default function IjtimaBorangScreen() {
  const goBack = useGoBack();
  const colors = useColors();
  const { id: editId, generasi: generasiParam } = useLocalSearchParams<{ id?: string; generasi?: string }>();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  const [reportId, setReportId] = useState('');
  const [generasi, setGenerasi] = useState('');
  const [existingPhotos, setExistingPhotos] = useState(0);
  const [nama, setNama] = useState('');
  const [bilAhli, setBilAhli] = useState('');
  const [bilHadir, setBilHadir] = useState('');
  const [lokasi, setLokasi] = useState('');
  const [tarikh, setTarikh] = useState(hariIni());
  const [tempoh, setTempoh] = useState('');
  const [ringkasan, setRingkasan] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setInfo(null);
    setProgress(null);
    setPhotos([]);
    try {
      if (editId) {
        const rows = await fetchIjtimaList();
        const report = rows.find((r) => r.id === editId);
        if (!report || !report.boleh_sunting) throw new Error('Laporan tidak dijumpai atau anda tiada kebenaran menyuntingnya.');
        setReportId(report.id);
        setGenerasi(report.generasi);
        setExistingPhotos(report.jumlah_gambar);
        setNama(report.nama_pelapor);
        setBilAhli(String(report.bil_ahli));
        setBilHadir(String(report.bil_hadir));
        setLokasi(report.lokasi);
        setTarikh(report.tarikh);
        setTempoh(report.tempoh);
        setRingkasan(report.ringkasan);
      } else {
        const contexts = await fetchIjtimaContext();
        const ctx = contexts.find((c) => c.generasi === generasiParam) ?? contexts[0];
        if (!ctx) throw new Error('Hanya Rais/Raisah Generasi boleh menghantar laporan IG.');
        setReportId(newId());
        setGenerasi(ctx.generasi);
        setExistingPhotos(0);
        setNama(ctx.nama);
        setBilAhli(ctx.bil_ahli_dicadang > 0 ? String(ctx.bil_ahli_dicadang) : '');
        setBilHadir('');
        setLokasi('');
        setTarikh(hariIni());
        setTempoh('');
        setRingkasan('');
      }
    } catch (caught) {
      setError(toMalayErrorVerbose(caught, 'Gagal memuatkan borang.'));
      setGenerasi('');
    } finally {
      setLoading(false);
    }
  }, [editId, generasiParam]);

  // Skrin tab tersembunyi kekal terpasang -> tetapkan semula borang setiap kali difokus.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const baki = MAX_GAMBAR_IG - existingPhotos - photos.length;

  const addPhotos = async () => {
    if (busy || baki <= 0) return;
    try {
      const uris = await pickImages(Math.min(10, baki));
      if (uris.length > 0) setPhotos((current) => [...current, ...uris].slice(0, MAX_GAMBAR_IG - existingPhotos));
    } catch (caught) {
      setError(toMalayErrorVerbose(caught, 'Gagal memilih gambar.'));
    }
  };

  const submit = async () => {
    if (busy) return;
    setError(null);
    setInfo(null);

    const ahli = Number(bilAhli);
    const hadir = Number(bilHadir);
    if (nama.trim().length < 2) return setError('Sila isi nama penuh.');
    if (!bilAhli || ahli < 1) return setError('Sila isi bilangan ahli generasi.');
    if (bilHadir === '') return setError('Sila isi bilangan ahli yang hadir.');
    if (hadir > ahli) return setError('Bilangan yang hadir tidak boleh melebihi bilangan ahli generasi.');
    if (lokasi.trim().length < 2) return setError('Sila isi lokasi.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tarikh)) return setError('Sila isi tarikh (dd-mm-yyyy).');
    if (tempoh.trim().length < 2) return setError('Sila isi tempoh program.');
    if (ringkasan.trim().length < 10) return setError('Ringkasan program terlalu pendek.');

    setBusy(true);
    try {
      await saveIjtima({
        id: reportId,
        generasi,
        nama: nama.trim(),
        bil_ahli: ahli,
        bil_hadir: hadir,
        lokasi: lokasi.trim(),
        tarikh,
        tempoh: tempoh.trim(),
        ringkasan: ringkasan.trim(),
      });
    } catch (caught) {
      setError(ijtimaError(caught, 'Gagal menyimpan laporan.'));
      setBusy(false);
      return;
    }

    // Laporan sudah tersimpan; muat naik gambar satu demi satu (elak beban Edge Function).
    const remaining = [...photos];
    let failed = 0;
    for (const [index, uri] of photos.entries()) {
      setProgress('Memuat naik gambar ' + (index + 1) + ' daripada ' + photos.length + '…');
      try {
        await uploadIjtimaPhoto(reportId, uri);
        remaining.splice(remaining.indexOf(uri), 1);
        setExistingPhotos((count) => count + 1);
      } catch {
        failed++;
      }
    }
    setProgress(null);
    setPhotos(remaining);
    setBusy(false);

    if (failed > 0) {
      setInfo('Laporan telah disimpan, tetapi ' + failed + ' gambar gagal dimuat naik. Tekan Simpan semula untuk mencuba gambar yang tinggal.');
      return;
    }
    goBack();
  };

  if (loading) return <LoadingScreen />;

  if (!generasi) {
    return (
      <Screen padTop={false}>
        <ScreenHeader title="Laporan IG" onBackPress={goBack} />
        <View className="px-gutter pt-4">
          <Notice tone="negative" message={error ?? 'Borang tidak tersedia.'} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen padTop={false}>
      <ScreenHeader
        eyebrow="Ijtima' Generasi"
        title={editId ? 'Sunting Laporan IG' : 'Laporan IG'}
        subtitle={'Generasi ' + labelGenerasi(generasi)}
        onBackPress={goBack}
      />

      <View className="gap-4 px-gutter pb-10 pt-4">
        {error ? <Notice tone="negative" message={error} /> : null}
        {info ? <Notice tone="warn" message={info} /> : null}

        <TextField label="Nama penuh *" value={nama} onChangeText={setNama} maxLength={120} editable={!busy} />
        <TextField label="Generasi" value={labelGenerasi(generasi)} editable={false} />
        <TextField
          label="Bilangan ahli generasi *"
          value={bilAhli}
          onChangeText={(value) => setBilAhli(value.replace(DIGITS, ''))}
          keyboardType="number-pad"
          maxLength={4}
          editable={!busy}
        />
        <TextField
          label="Bilangan ahli yang hadir *"
          value={bilHadir}
          onChangeText={(value) => setBilHadir(value.replace(DIGITS, ''))}
          keyboardType="number-pad"
          maxLength={4}
          editable={!busy}
        />
        <TextField
          label="Lokasi *"
          value={lokasi}
          onChangeText={setLokasi}
          placeholder="Contoh: Homestay Indah, Shah Alam, Selangor"
          maxLength={200}
          editable={!busy}
        />
        <DateTimeField label="Tarikh *" mode="date" value={tarikh} onChange={setTarikh} disabled={busy} />
        <TextField
          label="Tempoh *"
          value={tempoh}
          onChangeText={setTempoh}
          placeholder="Contoh: 2 Hari Satu Malam (13 - 14 Dis 2026)"
          maxLength={120}
          editable={!busy}
        />
        <TextField
          label="Ringkasan perjalanan program (acara program secara ringkas dan isu yang dibincangkan) *"
          value={ringkasan}
          onChangeText={setRingkasan}
          multiline
          maxLength={4000}
          editable={!busy}
        />

        <View className="gap-2">
          <Text className="text-sm font-medium text-ink-muted">
            Gambar acara ({existingPhotos + photos.length}/{MAX_GAMBAR_IG})
          </Text>
          {existingPhotos > 0 ? (
            <Text className="text-xs text-ink-muted">{existingPhotos} gambar sudah dimuat naik. Untuk melihat atau memadamnya, buka laporan dari senarai.</Text>
          ) : null}
          <View className="flex-row flex-wrap" style={{ gap: 6 }}>
            {photos.map((uri) => (
              <View key={uri} style={{ width: '32%', aspectRatio: 1 }} className="overflow-hidden rounded-field bg-background">
                <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Buang gambar"
                  disabled={busy}
                  onPress={() => setPhotos((current) => current.filter((item) => item !== uri))}
                  hitSlop={8}
                  className="absolute right-1 top-1 rounded-pill bg-black/60 p-1">
                  <Ionicons name="close" size={16} color="#fff" />
                </Pressable>
              </View>
            ))}
          </View>
          <Button label="+ Pilih Gambar" variant="secondary" onPress={() => void addPhotos()} disabled={busy || baki <= 0} />
          <Text className="text-xs text-ink-muted">Gambar disimpan dalam Google Drive i-MAN dan hanya boleh dilihat oleh Rais/Raisah generasi dan admin Lajnah Pembangunan Generasi.</Text>
        </View>

        {progress ? <Text className="text-sm text-ink-muted" style={{ color: colors.inkMuted }}>{progress}</Text> : null}
        <Button label={editId ? 'Simpan Perubahan' : 'Hantar Laporan'} loading={busy} onPress={() => void submit()} />
      </View>
    </Screen>
  );
}
