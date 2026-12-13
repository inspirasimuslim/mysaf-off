import { namaTajuk } from "@/lib/nama-format";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useCallback, useEffect, useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormModal } from "@/components/ui/form-modal";
import { Notice } from "@/components/ui/notice";
import { toMalayErrorVerbose } from "@/lib/errors";
import { driveImageSource, getPhotoAccessToken } from "@/lib/event-photos";
import {
  deleteIjtimaPhoto,
  fetchIjtimaHadir,
  fetchIjtimaPhotos,
  labelGenerasi,
  peratusHadir,
  tarikhIG,
  type IjtimaMember,
  type IjtimaPhoto,
  type IjtimaReport,
} from "@/lib/ijtima";
import { useColors } from "@/lib/theme";

type Props = {
  report: IjtimaReport | null;
  /** 'info' = maklumat penuh sahaja; 'galeri' = gambar sahaja; lalai = kedua-duanya. */
  bahagian?: "semua" | "info" | "galeri";
  onClose: () => void;
  /** Dipaparkan hanya bila `report.boleh_sunting`. */
  onEdit?: (report: IjtimaReport) => void;
  /** Dipanggil selepas gambar dipadam supaya senarai (jumlah gambar) dimuat semula. */
  onChanged?: () => void;
};

/**
 * Butiran satu laporan IG + galeri gambar (Google Drive) — dikongsi oleh skrin rais dan
 * Rumusan IG admin. Token Drive diminta hanya bila ada gambar (sama seperti Album).
 */
export function IjtimaDetailModal({
  report,
  bahagian = "semua",
  onClose,
  onEdit,
  onChanged,
}: Props) {
  const colors = useColors();
  const [photos, setPhotos] = useState<IjtimaPhoto[]>([]);
  const [hadir, setHadir] = useState<IjtimaMember[]>([]);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<IjtimaPhoto | null>(null);
  const [busy, setBusy] = useState(false);

  const reportId = report?.id ?? null;

  const load = useCallback(async () => {
    if (!reportId) return;
    setError(null);
    try {
      const [rows, hadirRows] = await Promise.all([
        fetchIjtimaPhotos(reportId),
        fetchIjtimaHadir(reportId),
      ]);
      setPhotos(rows);
      setHadir(hadirRows);
      if (rows.length > 0) setToken(await getPhotoAccessToken());
    } catch (caught) {
      setError(toMalayErrorVerbose(caught, "Gagal memuatkan gambar."));
    }
  }, [reportId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- tetapkan semula + muat awal bila laporan dibuka
    setPhotos([]);
    setHadir([]);
    setViewing(null);
    void load();
  }, [load]);

  const confirmDelete = async () => {
    if (!pendingDelete || busy) return;
    setBusy(true);
    try {
      await deleteIjtimaPhoto(pendingDelete.id);
      setPendingDelete(null);
      setViewing(null);
      await load();
      onChanged?.();
    } catch (caught) {
      setPendingDelete(null);
      setError(toMalayErrorVerbose(caught, "Gagal memadam gambar."));
    } finally {
      setBusy(false);
    }
  };

  const peratus = report ? peratusHadir(report) : null;
  const viewingPhoto = viewing !== null ? (photos[viewing] ?? null) : null;

  return (
    <>
      <FormModal
        visible={report !== null}
        title={
          report
            ? (bahagian === "galeri" ? "Galeri IG " : "IG ") +
              labelGenerasi(report.generasi) +
              " · " +
              tarikhIG(report)
            : ""
        }
        description={report ? report.lokasi : undefined}
        onClose={onClose}
      >
        {report ? (
          <View className="gap-4">
            {bahagian !== "galeri" ? (
              <>
                <View className="gap-1.5">
                  <Row label="Pelapor" value={report.nama_pelapor} />
                  <Row label="Tarikh" value={tarikhIG(report)} />
                  <Row
                    label="Kehadiran"
                    value={
                      report.bil_hadir +
                      " daripada " +
                      report.bil_ahli +
                      (peratus !== null ? " (" + peratus + "%)" : "")
                    }
                  />
                </View>

                <View className="gap-1">
                  <Text className="text-sm font-medium text-ink-muted">
                    Ringkasan program
                  </Text>
                  <Text className="text-base leading-6 text-ink">
                    {report.ringkasan}
                  </Text>
                </View>

                <View className="gap-1">
                  <Text className="text-sm font-medium text-ink-muted">
                    Ahli yang hadir ({hadir.length})
                  </Text>
                  {hadir.length === 0 ? (
                    <Text className="text-sm text-ink">-</Text>
                  ) : (
                    <View className="flex-row flex-wrap rounded-field border border-line bg-background px-3 py-2">
                      {[...hadir]
                        .sort((a, b) => a.nama.localeCompare(b.nama))
                        .map((m, i) => (
                          <View
                            key={m.member_id}
                            className="flex-row gap-2 py-1"
                            style={{
                              flexBasis: "50%",
                              flexGrow: 1,
                              minWidth: 200,
                            }}
                          >
                            <Text className="w-5 text-right text-xs text-ink-faint">
                              {i + 1}
                            </Text>
                            <Text className="flex-1 text-sm text-ink">
                              {namaTajuk(m.nama)}
                            </Text>
                          </View>
                        ))}
                    </View>
                  )}
                </View>
              </>
            ) : null}

            {bahagian !== "info" ? (
              <View className="gap-2">
                <Text className="text-sm font-medium text-ink-muted">
                  Gambar ({photos.length})
                </Text>
                {error ? <Notice tone="negative" message={error} /> : null}
                {photos.length === 0 && !error ? (
                  <Text className="text-sm text-ink-muted">
                    Tiada gambar dimuat naik.
                  </Text>
                ) : null}
                <View className="flex-row flex-wrap" style={{ gap: 6 }}>
                  {photos.map((photo, index) => (
                    <Pressable
                      key={photo.id}
                      accessibilityRole="button"
                      accessibilityLabel="Lihat gambar penuh"
                      onPress={() => setViewing(index)}
                      style={{ width: "32%", aspectRatio: 1 }}
                      className="overflow-hidden rounded-field bg-background active:opacity-70"
                    >
                      {token ? (
                        <Image
                          source={driveImageSource(photo.drive_file_id, token)}
                          style={{ width: "100%", height: "100%" }}
                          contentFit="cover"
                        />
                      ) : null}
                      {report.boleh_sunting ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Padam gambar"
                          hitSlop={8}
                          onPress={() => setPendingDelete(photo)}
                          className="absolute right-1 top-1 rounded-pill bg-black/60 p-1.5 active:opacity-70"
                        >
                          <Ionicons
                            name="trash-outline"
                            size={14}
                            color="#fff"
                          />
                        </Pressable>
                      ) : null}
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            {report.boleh_sunting && onEdit ? (
              <Button
                label="Sunting Laporan & Tambah Gambar"
                variant="secondary"
                onPress={() => onEdit(report)}
              />
            ) : null}
          </View>
        ) : null}
      </FormModal>

      <Modal
        visible={viewingPhoto !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setViewing(null)}
      >
        <View className="flex-1 items-center justify-center bg-black/90">
          {viewingPhoto && token ? (
            <Image
              source={driveImageSource(viewingPhoto.drive_file_id, token)}
              style={{ width: "100%", height: "78%" }}
              contentFit="contain"
            />
          ) : null}

          <View className="absolute left-0 right-0 top-12 flex-row items-center justify-between px-gutter">
            <Text className="text-sm font-semibold text-white">
              {viewing !== null ? viewing + 1 + " / " + photos.length : ""}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tutup"
              onPress={() => setViewing(null)}
              hitSlop={12}
            >
              <Ionicons name="close" size={28} color="#fff" />
            </Pressable>
          </View>

          <View className="absolute bottom-10 left-0 right-0 flex-row items-center justify-between px-gutter">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Gambar sebelumnya"
              hitSlop={12}
              disabled={viewing === 0}
              onPress={() =>
                setViewing((v) => (v === null || v === 0 ? v : v - 1))
              }
              style={{ opacity: viewing === 0 ? 0.3 : 1 }}
            >
              <Ionicons name="chevron-back" size={32} color="#fff" />
            </Pressable>
            {report?.boleh_sunting && viewingPhoto ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Padam gambar"
                hitSlop={12}
                onPress={() => setPendingDelete(viewingPhoto)}
              >
                <Ionicons
                  name="trash-outline"
                  size={26}
                  color={colors.negative}
                />
              </Pressable>
            ) : (
              <View />
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Gambar seterusnya"
              hitSlop={12}
              disabled={viewing === photos.length - 1}
              onPress={() =>
                setViewing((v) =>
                  v === null || v >= photos.length - 1 ? v : v + 1,
                )
              }
              style={{ opacity: viewing === photos.length - 1 ? 0.3 : 1 }}
            >
              <Ionicons name="chevron-forward" size={32} color="#fff" />
            </Pressable>
          </View>
        </View>

        <ConfirmDialog
          visible={pendingDelete !== null && viewing !== null}
          title="Padam gambar?"
          message="Gambar ini akan dipadam kekal daripada Google Drive."
          confirmLabel="Padam"
          destructive
          busy={busy}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setPendingDelete(null)}
        />
      </Modal>

      <ConfirmDialog
        visible={pendingDelete !== null && viewing === null}
        title="Padam gambar?"
        message="Gambar ini akan dipadam kekal daripada Google Drive."
        confirmLabel="Padam"
        destructive
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row gap-2">
      <Text className="w-24 text-sm text-ink-muted">{label}</Text>
      <Text className="flex-1 text-sm font-medium text-ink">{value}</Text>
    </View>
  );
}
