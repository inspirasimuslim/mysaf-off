import { namaTajuk } from "@/lib/nama-format";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { ScreenHeader } from "@/components/screen-header";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DateTimeField } from "@/components/ui/date-time-field";
import { LoadingScreen } from "@/components/ui/loading-screen";
import { Notice } from "@/components/ui/notice";
import { Screen } from "@/components/ui/screen";
import { TextField } from "@/components/ui/text-field";
import { toMalayErrorVerbose } from "@/lib/errors";
import { driveImageSource, getPhotoAccessToken } from "@/lib/event-photos";
import { pickImages } from "@/lib/image-upload";
import {
  MAX_GAMBAR_IG,
  deleteIjtimaPhoto,
  fetchIjtimaContext,
  fetchIjtimaHadir,
  fetchIjtimaList,
  fetchIjtimaMembers,
  fetchIjtimaPhotos,
  ijtimaError,
  labelGenerasi,
  newId,
  saveIjtima,
  tambahHari,
  uploadIjtimaPhoto,
  type IjtimaMember,
  type IjtimaPhoto,
} from "@/lib/ijtima";
import { useGoBack } from "@/lib/navigation";
import { useColors } from "@/lib/theme";

function hariIni(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate())
  );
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
  const { id: editId, generasi: generasiParam } = useLocalSearchParams<{
    id?: string;
    generasi?: string;
  }>();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  const [reportId, setReportId] = useState("");
  const [generasi, setGenerasi] = useState("");
  const [existing, setExisting] = useState<IjtimaPhoto[]>([]);
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<IjtimaPhoto | null>(null);
  const existingPhotos = existing.length;
  const [nama, setNama] = useState("");
  const [ahliList, setAhliList] = useState<IjtimaMember[]>([]);
  const [hadir, setHadir] = useState<Set<string>>(new Set());
  const [lokasi, setLokasi] = useState("");
  const [tarikh, setTarikh] = useState(hariIni());
  const [tarikhAkhir, setTarikhAkhir] = useState(tambahHari(hariIni(), 1));
  const [ringkasan, setRingkasan] = useState("");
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
        if (!report || !report.boleh_sunting)
          throw new Error(
            "Laporan tidak dijumpai atau anda tiada kebenaran menyuntingnya.",
          );
        setReportId(report.id);
        setGenerasi(report.generasi);
        {
          const rows = await fetchIjtimaPhotos(report.id);
          setExisting(rows);
          setDriveToken(
            rows.length > 0
              ? await getPhotoAccessToken().catch(() => null)
              : null,
          );
        }
        setNama(report.nama_pelapor);
        const [semua, hadirRows] = await Promise.all([
          fetchIjtimaMembers(report.generasi),
          fetchIjtimaHadir(report.id),
        ]);
        setAhliList(semua);
        setHadir(new Set(hadirRows.map((m) => m.member_id)));
        setLokasi(report.lokasi);
        setTarikh(report.tarikh);
        setTarikhAkhir(report.tarikh_akhir);
        setRingkasan(report.ringkasan);
      } else {
        const contexts = await fetchIjtimaContext();
        const ctx =
          contexts.find((c) => c.generasi === generasiParam) ?? contexts[0];
        if (!ctx)
          throw new Error(
            "Profil anda tiada generasi, jadi laporan IG tidak boleh dihantar.",
          );
        setReportId(newId());
        setGenerasi(ctx.generasi);
        setExisting([]);
        setDriveToken(null);
        setNama(ctx.nama);
        setAhliList(await fetchIjtimaMembers(ctx.generasi));
        setHadir(new Set());
        setLokasi("");
        setTarikh(hariIni());
        setTarikhAkhir(tambahHari(hariIni(), 1));
        setRingkasan("");
      }
    } catch (caught) {
      setError(toMalayErrorVerbose(caught, "Gagal memuatkan borang."));
      setGenerasi("");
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

  const confirmDeleteExisting = async () => {
    if (!pendingDelete || busy) return;
    setBusy(true);
    try {
      await deleteIjtimaPhoto(pendingDelete.id);
      setExisting((current) =>
        current.filter((item) => item.id !== pendingDelete.id),
      );
      setInfo("Gambar dipadam.");
    } catch (caught) {
      setError(toMalayErrorVerbose(caught, "Gagal memadam gambar."));
    } finally {
      setPendingDelete(null);
      setBusy(false);
    }
  };

  const baki = MAX_GAMBAR_IG - existingPhotos - photos.length;

  const addPhotos = async () => {
    if (busy || baki <= 0) return;
    try {
      const uris = await pickImages(Math.min(10, baki));
      if (uris.length > 0)
        setPhotos((current) =>
          [...current, ...uris].slice(0, MAX_GAMBAR_IG - existingPhotos),
        );
    } catch (caught) {
      setError(toMalayErrorVerbose(caught, "Gagal memilih gambar."));
    }
  };

  const submit = async () => {
    if (busy) return;
    setError(null);
    setInfo(null);

    if (hadir.size < 1)
      return setError(
        "Sila tandakan sekurang-kurangnya seorang ahli yang hadir.",
      );
    if (lokasi.trim().length < 2) return setError("Sila isi lokasi.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tarikh))
      return setError("Sila isi tarikh (dd-mm-yyyy).");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tarikhAkhir))
      return setError("Sila isi tarikh akhir (dd-mm-yyyy).");
    if (tarikhAkhir < tarikh)
      return setError("Tarikh akhir tidak boleh sebelum tarikh mula.");
    if (ringkasan.trim().length < 10)
      return setError("Ringkasan program terlalu pendek.");

    setBusy(true);
    try {
      await saveIjtima({
        id: reportId,
        generasi,
        lokasi: lokasi.trim(),
        tarikh,
        tarikh_akhir: tarikhAkhir,
        ringkasan: ringkasan.trim(),
        hadir: [...hadir],
      });
    } catch (caught) {
      setError(ijtimaError(caught, "Gagal menyimpan laporan."));
      setBusy(false);
      return;
    }

    // Laporan sudah tersimpan; muat naik gambar satu demi satu (elak beban Edge Function).
    const remaining = [...photos];
    let failed = 0;
    for (const [index, uri] of photos.entries()) {
      setProgress(
        "Memuat naik gambar " +
          (index + 1) +
          " daripada " +
          photos.length +
          "…",
      );
      try {
        await uploadIjtimaPhoto(reportId, uri);
        remaining.splice(remaining.indexOf(uri), 1);
      } catch {
        failed++;
      }
    }
    setProgress(null);
    try {
      const rows = await fetchIjtimaPhotos(reportId);
      setExisting(rows);
      if (rows.length > 0)
        setDriveToken(await getPhotoAccessToken().catch(() => null));
    } catch {
      // senarai gambar akan dimuat semula bila borang dibuka lagi
    }
    setPhotos(remaining);
    setBusy(false);

    if (failed > 0) {
      setInfo(
        "Laporan telah disimpan, tetapi " +
          failed +
          " gambar gagal dimuat naik. Tekan Simpan semula untuk mencuba gambar yang tinggal.",
      );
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
          <Notice tone="negative" message={error ?? "Borang tidak tersedia."} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen padTop={false}>
      <ScreenHeader
        eyebrow="Ijtima' Generasi"
        title={editId ? "Sunting Laporan IG" : "Laporan IG"}
        subtitle={"Generasi " + labelGenerasi(generasi)}
        onBackPress={goBack}
      />

      <View className="gap-3 px-gutter pb-10 pt-3">
        {error ? <Notice tone="negative" message={error} /> : null}
        {info ? <Notice tone="warn" message={info} /> : null}

        <Text className="text-sm text-ink-muted">
          <Text className="font-semibold text-ink">{nama}</Text>
          {"  ·  Generasi " +
            labelGenerasi(generasi) +
            "  ·  " +
            ahliList.length +
            " ahli"}
        </Text>

        <TextField
          compact
          label="Lokasi"
          value={lokasi}
          onChangeText={setLokasi}
          placeholder="Contoh: Homestay Indah, Shah Alam, Selangor"
          maxLength={200}
          editable={!busy}
        />

        <View className="flex-row" style={{ gap: 10 }}>
          <View className="flex-1">
            <DateTimeField
              compact
              label="Tarikh mula"
              mode="date"
              value={tarikh}
              onChange={(value) => {
                setTarikh(value);
                // IG biasanya 2 hari 1 malam: tarikh akhir = keesokan hari (boleh diubah).
                if (/^\d{4}-\d{2}-\d{2}$/.test(value))
                  setTarikhAkhir(tambahHari(value, 1));
              }}
              disabled={busy}
            />
          </View>
          <View className="flex-1">
            <DateTimeField
              compact
              label="Tarikh akhir"
              mode="date"
              value={tarikhAkhir}
              onChange={setTarikhAkhir}
              disabled={busy}
            />
          </View>
        </View>

        <TextField
          compact
          label="Ringkasan program dan isu yang dibincangkan"
          value={ringkasan}
          onChangeText={setRingkasan}
          multiline
          maxLength={4000}
          editable={!busy}
        />

        <View className="gap-2">
          <View className="flex-row items-end justify-between">
            <Text className="text-sm font-medium text-ink-muted">
              Kehadiran
            </Text>
            <View className="flex-row items-center" style={{ gap: 14 }}>
              <Text className="text-sm font-semibold text-ink">
                {hadir.size}
                <Text className="font-normal text-ink-muted">
                  {" "}
                  / {ahliList.length} hadir
                </Text>
              </Text>
              {ahliList.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  hitSlop={8}
                  onPress={() =>
                    setHadir(
                      hadir.size === ahliList.length
                        ? new Set()
                        : new Set(ahliList.map((m) => m.member_id)),
                    )
                  }
                  className="active:opacity-60"
                >
                  <Text className="text-sm font-semibold text-primary">
                    {hadir.size === ahliList.length
                      ? "Kosongkan"
                      : "Pilih semua"}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          <View className="overflow-hidden rounded-field border border-line bg-surface">
            <View className="flex-row items-center border-b border-line bg-background px-3 py-2">
              <Text className="w-8 text-xs font-semibold text-ink-muted">
                Bil.
              </Text>
              <Text className="flex-1 text-xs font-semibold text-ink-muted">
                Nama
              </Text>
              <Text className="w-12 text-center text-xs font-semibold text-ink-muted">
                Hadir
              </Text>
            </View>
            <ScrollView nestedScrollEnabled style={{ maxHeight: 380 }}>
              {ahliList.map((m, index) => {
                const on = hadir.has(m.member_id);
                return (
                  <Pressable
                    key={m.member_id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    disabled={busy}
                    onPress={() =>
                      setHadir((current) => {
                        const next = new Set(current);
                        if (next.has(m.member_id)) next.delete(m.member_id);
                        else next.add(m.member_id);
                        return next;
                      })
                    }
                    className={`flex-row items-center px-3 py-2 active:opacity-70 ${index > 0 ? "border-t border-line" : ""}`}
                  >
                    <Text className="w-8 text-xs text-ink-muted">
                      {index + 1}
                    </Text>
                    <Text
                      className={`flex-1 pr-2 text-sm ${on ? "font-medium text-ink" : "text-ink"}`}
                      numberOfLines={2}
                    >
                      {namaTajuk(m.nama)}
                    </Text>
                    <View className="w-12 items-center">
                      <Ionicons
                        name={on ? "checkbox" : "square-outline"}
                        size={20}
                        color={on ? colors.primary : colors.inkMuted}
                      />
                    </View>
                  </Pressable>
                );
              })}
              {ahliList.length === 0 ? (
                <Text className="p-3 text-sm text-ink-muted">
                  Tiada ahli berdaftar untuk generasi ini.
                </Text>
              ) : null}
            </ScrollView>
          </View>
        </View>

        <View className="gap-2">
          <View className="flex-row items-center justify-between">
            <Text className="text-sm font-medium text-ink-muted">
              Gambar ({existingPhotos + photos.length}/{MAX_GAMBAR_IG})
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={busy || baki <= 0}
              hitSlop={8}
              onPress={() => void addPhotos()}
              className={baki <= 0 ? "opacity-40" : "active:opacity-60"}
            >
              <Text className="text-sm font-semibold text-primary">
                + Tambah gambar
              </Text>
            </Pressable>
          </View>
          {existing.length > 0 ? (
            <View className="gap-1">
              <Text className="text-xs text-ink-muted">
                {existing.length} gambar sudah dimuat naik. Ketik ikon tong
                sampah untuk memadam.
              </Text>
              <View className="flex-row flex-wrap" style={{ gap: 6 }}>
                {existing.map((photo) => (
                  <View
                    key={photo.id}
                    style={{ width: "23.5%", aspectRatio: 1 }}
                    className="overflow-hidden rounded-field bg-background"
                  >
                    {driveToken ? (
                      <Image
                        source={driveImageSource(
                          photo.drive_file_id,
                          driveToken,
                        )}
                        style={{ width: "100%", height: "100%" }}
                        contentFit="cover"
                      />
                    ) : null}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Padam gambar"
                      disabled={busy}
                      onPress={() => setPendingDelete(photo)}
                      hitSlop={8}
                      className="absolute right-1 top-1 rounded-pill bg-black/60 p-1"
                    >
                      <Ionicons name="trash-outline" size={14} color="#fff" />
                    </Pressable>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
          {photos.length > 0 ? (
            <View className="flex-row flex-wrap" style={{ gap: 6 }}>
              {photos.map((uri) => (
                <View
                  key={uri}
                  style={{ width: "23.5%", aspectRatio: 1 }}
                  className="overflow-hidden rounded-field bg-background"
                >
                  <Image
                    source={{ uri }}
                    style={{ width: "100%", height: "100%" }}
                    contentFit="cover"
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Buang gambar"
                    disabled={busy}
                    onPress={() =>
                      setPhotos((current) =>
                        current.filter((item) => item !== uri),
                      )
                    }
                    hitSlop={8}
                    className="absolute right-1 top-1 rounded-pill bg-black/60 p-0.5"
                  >
                    <Ionicons name="close" size={14} color="#fff" />
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        {progress ? (
          <Text className="text-sm text-ink-muted">{progress}</Text>
        ) : null}
        <Button
          label={editId ? "Simpan Perubahan" : "Hantar Laporan"}
          loading={busy}
          onPress={() => void submit()}
        />
      </View>

      <ConfirmDialog
        visible={pendingDelete !== null}
        title="Padam gambar?"
        message="Gambar ini akan dipadam kekal daripada Google Drive."
        confirmLabel="Padam"
        destructive
        busy={busy}
        onConfirm={() => void confirmDeleteExisting()}
        onCancel={() => setPendingDelete(null)}
      />
    </Screen>
  );
}
