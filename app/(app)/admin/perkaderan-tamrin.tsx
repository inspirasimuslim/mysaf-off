import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { SaveShareButtons } from "@/components/save-share-buttons";
import { ScreenHeader } from "@/components/screen-header";
import { IconAction } from "@/components/ui/icon-action";
import { LoadingScreen } from "@/components/ui/loading-screen";
import { Notice } from "@/components/ui/notice";
import { Screen } from "@/components/ui/screen";
import { TextField } from "@/components/ui/text-field";
import { toMalayErrorVerbose } from "@/lib/errors";
import { deliveryMessage, type DeliveryMode } from "@/lib/file-delivery";
import { useGoBack } from "@/lib/navigation";
import {
  cariMadUTamrin,
  downloadTamrinHadir,
  fetchTamrinHadir,
  fetchTamrinInfo,
  fetchTamrinTidakHadir,
  sekolahLabel,
  tandaTamrin,
  type TamrinCariRow,
  type TamrinInfo,
  type TamrinMadU,
} from "@/lib/perkaderan-program";
import { useColors } from "@/lib/theme";

/** "T4 K1" — tingkatan dan kumpulan dipendekkan; sekolah dibezakan dengan lencana berwarna. */
function kumpulanLabel(m: TamrinMadU): string {
  return (
    (m.tingkatan ? "T" + m.tingkatan.replace("Tingkatan ", "") : "") +
    (m.no_kumpulan ? " K" + m.no_kumpulan : "")
  );
}

/** Warna tetap bagi setiap sekolah (ikut nama, jadi sama di setiap skrin dan tidak berubah bila senarai berubah). */
const WARNA_SEKOLAH = [
  "#2F6B4F",
  "#2B5C8A",
  "#8A5A12",
  "#7A3E6B",
  "#5B6B2F",
  "#8A3B3B",
];
function warnaSekolah(sekolah: string): string {
  let h = 0;
  for (let i = 0; i < sekolah.length; i++)
    h = (h * 31 + sekolah.charCodeAt(i)) >>> 0;
  return WARNA_SEKOLAH[h % WARNA_SEKOLAH.length]!;
}

function LencanaSekolah({ sekolah }: { sekolah: string }) {
  return (
    <View
      style={{
        backgroundColor: warnaSekolah(sekolah),
        borderRadius: 999,
        paddingHorizontal: 8,
        paddingVertical: 2,
        alignSelf: "flex-start",
      }}
    >
      <Text
        style={{ color: "#FFFFFF", fontSize: 10, fontWeight: "700" }}
        numberOfLines={1}
      >
        {sekolahLabel(sekolah)}
      </Text>
    </View>
  );
}

/**
 * Rekod kehadiran satu tamrin (TAQ/Tampenor/QTC bagi satu tahun). Admin Lajnah Perkaderan / Super Admin sahaja.
 * Cari nama dalam SEMUA mad'u, tanda — setiap tanda disimpan terus. Senarai yang sudah direkod dipapar di bawah.
 */
export default function PerkaderanTamrinScreen() {
  const goBack = useGoBack();
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id?: string }>();

  const [info, setInfo] = useState<TamrinInfo | null>(null);
  const [hadirList, setHadirList] = useState<TamrinMadU[]>([]);
  const [belumList, setBelumList] = useState<TamrinMadU[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<TamrinCariRow[]>([]);
  const [searching, setSearching] = useState(false);
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [banner, setBanner] = useState<{
    tone: "positive" | "negative" | "info";
    message: string;
  } | null>(null);
  const [exporting, setExporting] = useState<DeliveryMode | null>(null);

  const term = q.trim();
  const showResults = term.length >= 2;

  const loadHadir = useCallback(async () => {
    if (!id) return;
    const [i, list, belum] = await Promise.all([
      fetchTamrinInfo(id),
      fetchTamrinHadir(id),
      fetchTamrinTidakHadir(id),
    ]);
    setInfo(i);
    setHadirList(list);
    setBelumList(belum);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      loadHadir()
        .catch(
          (caught) =>
            active &&
            setBanner({
              tone: "negative",
              message: toMalayErrorVerbose(
                caught,
                "Gagal memuatkan kehadiran.",
              ),
            }),
        )
        .finally(() => active && setLoading(false));
      return () => {
        active = false;
      };
    }, [loadHadir]),
  );

  // Carian (tangguh 300ms; jawapan lapuk dibuang). Hasil lama disorok bila kata kunci terlalu pendek.
  useEffect(() => {
    if (!id || term.length < 2) return;
    let active = true;
    const timer = setTimeout(() => {
      setSearching(true);
      cariMadUTamrin(id, term)
        .then((rows) => active && setResults(rows))
        .catch(
          (caught) =>
            active &&
            setBanner({
              tone: "negative",
              message: toMalayErrorVerbose(caught, "Gagal mencari."),
            }),
        )
        .finally(() => active && setSearching(false));
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id, term]);

  const toggle = async (m: TamrinMadU, hadir: boolean) => {
    if (!id || pending.has(m.mad_u_id)) return;
    setBanner(null);
    setPending((prev) => new Set(prev).add(m.mad_u_id));
    // Papar serta-merta; dipulihkan jika gagal disimpan.
    setResults((prev) =>
      prev.map((r) => (r.mad_u_id === m.mad_u_id ? { ...r, hadir } : r)),
    );
    setHadirList((prev) =>
      hadir
        ? [m, ...prev.filter((x) => x.mad_u_id !== m.mad_u_id)]
        : prev.filter((x) => x.mad_u_id !== m.mad_u_id),
    );
    setBelumList((prev) =>
      hadir
        ? prev.filter((x) => x.mad_u_id !== m.mad_u_id)
        : prev.some((x) => x.mad_u_id === m.mad_u_id)
          ? prev
          : [...prev, m],
    );
    try {
      await tandaTamrin(id, m.mad_u_id, hadir);
    } catch (caught) {
      setResults((prev) =>
        prev.map((r) =>
          r.mad_u_id === m.mad_u_id ? { ...r, hadir: !hadir } : r,
        ),
      );
      await loadHadir().catch(() => undefined);
      setBanner({
        tone: "negative",
        message: toMalayErrorVerbose(caught, "Gagal menyimpan. Cuba lagi."),
      });
    } finally {
      setPending((prev) => {
        const next = new Set(prev);
        next.delete(m.mad_u_id);
        return next;
      });
    }
  };

  // Senarai direkod dikumpul ikut sekolah (susunan sekolah, tingkatan, kumpulan, nama).
  const ikutSekolah = useMemo(() => {
    const peta = new Map<string, TamrinMadU[]>();
    for (const m of hadirList) {
      const arr = peta.get(m.sekolah) ?? [];
      arr.push(m);
      peta.set(m.sekolah, arr);
    }
    return [...peta.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([sekolah, list]) => ({
        sekolah,
        list: [...list].sort(
          (a, b) =>
            (a.tingkatan ?? "").localeCompare(b.tingkatan ?? "") ||
            (a.no_kumpulan ?? 0) - (b.no_kumpulan ?? 0) ||
            a.nama.localeCompare(b.nama),
        ),
      }));
  }, [hadirList]);

  const belumIkutSekolah = useMemo(() => {
    const peta = new Map<string, TamrinMadU[]>();
    for (const m of belumList) {
      const arr = peta.get(m.sekolah) ?? [];
      arr.push(m);
      peta.set(m.sekolah, arr);
    }
    return [...peta.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([sekolah, list]) => ({
        sekolah,
        list: [...list].sort(
          (a, b) =>
            (a.tingkatan ?? "").localeCompare(b.tingkatan ?? "") ||
            (a.no_kumpulan ?? 0) - (b.no_kumpulan ?? 0) ||
            a.nama.localeCompare(b.nama),
        ),
      }));
  }, [belumList]);

  const exportHadir = async (mode: DeliveryMode) => {
    if (exporting || hadirList.length === 0) return;
    setBanner(null);
    setExporting(mode);
    try {
      const report = await downloadTamrinHadir(hadirList, info, mode);
      setBanner({
        tone: report.result === "cancelled" ? "info" : "positive",
        message: deliveryMessage(
          report.result,
          report.fileName,
          report.rows + " mad'u",
        ),
      });
    } catch (caught) {
      setBanner({
        tone: "negative",
        message: toMalayErrorVerbose(caught, "Gagal menjana fail."),
      });
    } finally {
      setExporting(null);
    }
  };

  if (loading) return <LoadingScreen />;

  const tajuk = info
    ? info.nama + (info.tahun ? " " + info.tahun : "")
    : "Kehadiran Tamrin";

  return (
    <Screen padTop={false}>
      <ScreenHeader
        eyebrow="Kehadiran Tamrin"
        title={tajuk}
        onBackPress={goBack}
      />
      <View className="gap-3 px-gutter pb-10 pt-4">
        {banner ? <Notice tone={banner.tone} message={banner.message} /> : null}

        <TextField
          label="Cari nama mad'u"
          value={q}
          onChangeText={setQ}
          placeholder="Taip sekurang-kurangnya 2 huruf"
          autoCapitalize="none"
          autoCorrect={false}
          topAnchored
        />

        {showResults ? (
          <View className="overflow-hidden rounded-field border border-line bg-surface">
            {searching && results.length === 0 ? (
              <Text className="px-3 py-3 text-sm text-ink-muted">
                Mencari...
              </Text>
            ) : results.length === 0 ? (
              <Text className="px-3 py-3 text-sm text-ink-muted">
                Tiada mad&apos;u dijumpai.
              </Text>
            ) : (
              results.map((r, i) => (
                <Pressable
                  key={r.mad_u_id}
                  accessibilityRole="checkbox"
                  accessibilityState={{
                    checked: r.hadir,
                    disabled: pending.has(r.mad_u_id),
                  }}
                  accessibilityLabel={r.nama}
                  onPress={() => void toggle(r, !r.hadir)}
                  className={
                    "flex-row items-center gap-3 px-3 py-2 active:opacity-70 " +
                    (i > 0 ? "border-t border-line" : "")
                  }
                >
                  <Ionicons
                    name={r.hadir ? "checkbox" : "square-outline"}
                    size={24}
                    color={r.hadir ? colors.primary : colors.inkMuted}
                  />
                  <View className="flex-1 gap-0.5">
                    <Text className="text-sm text-ink" numberOfLines={1}>
                      {r.nama}
                    </Text>
                    <View className="flex-row items-center gap-2">
                      <LencanaSekolah sekolah={r.sekolah} />
                      <Text
                        className="text-[11px] text-ink-muted"
                        numberOfLines={1}
                      >
                        {kumpulanLabel(r)}
                      </Text>
                    </View>
                  </View>
                </Pressable>
              ))
            )}
          </View>
        ) : null}

        <View className="gap-3 pt-1">
          <Text className="text-sm font-bold text-ink">
            Telah direkod ({hadirList.length})
          </Text>

          {ikutSekolah.length > 0 ? (
            <View className="flex-row flex-wrap gap-2">
              {ikutSekolah.map((g) => (
                <View
                  key={g.sekolah}
                  className="flex-row items-center gap-2 rounded-pill border border-line bg-surface py-1 pl-1 pr-3"
                >
                  <LencanaSekolah sekolah={g.sekolah} />
                  <Text className="text-sm font-bold text-ink">
                    {g.list.length}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          <SaveShareButtons
            kind="file"
            variant="secondary"
            disabled={hadirList.length === 0}
            webLabel="Muat Turun Senarai Hadir (.xlsx)"
            nativeCaption={"Senarai hadir " + tajuk + " (.xlsx)"}
            busy={exporting}
            onPress={(mode) => void exportHadir(mode)}
          />

          {hadirList.length === 0 ? (
            <Text className="rounded-field border border-line bg-surface px-3 py-3 text-sm text-ink-muted">
              Belum ada kehadiran direkod. Cari nama di atas dan tanda.
            </Text>
          ) : (
            ikutSekolah.map((g) => (
              <View
                key={g.sekolah}
                className="overflow-hidden rounded-field border border-line bg-surface"
              >
                <View
                  className="flex-row items-center justify-between border-b border-line bg-surface-muted px-3 py-2"
                  style={{
                    borderLeftWidth: 4,
                    borderLeftColor: warnaSekolah(g.sekolah),
                  }}
                >
                  <Text className="text-sm font-bold text-ink">
                    {sekolahLabel(g.sekolah)}
                  </Text>
                  <Text className="text-xs text-ink-muted">
                    {g.list.length + " hadir"}
                  </Text>
                </View>
                {g.list.map((m, i) => (
                  <View
                    key={m.mad_u_id}
                    className={
                      "flex-row items-center gap-2 px-3 py-1.5 " +
                      (i > 0 ? "border-t border-line" : "")
                    }
                  >
                    <Text className="w-7 text-xs text-ink-faint">{i + 1}</Text>
                    <View className="flex-1">
                      <Text className="text-sm text-ink" numberOfLines={1}>
                        {m.nama}
                      </Text>
                      <Text
                        className="text-[11px] text-ink-muted"
                        numberOfLines={1}
                      >
                        {kumpulanLabel(m)}
                      </Text>
                    </View>
                    <IconAction
                      icon="close-circle-outline"
                      size={20}
                      tone="danger"
                      disabled={pending.has(m.mad_u_id)}
                      accessibilityLabel={"Buang kehadiran " + m.nama}
                      onPress={() => void toggle(m, false)}
                    />
                  </View>
                ))}
              </View>
            ))
          )}
        </View>

        <View className="gap-3 pt-2">
          <Text className="text-sm font-bold text-ink">
            Belum hadir ({belumList.length})
          </Text>
          {belumList.length === 0 ? (
            <Text className="rounded-field border border-line bg-surface px-3 py-3 text-sm text-ink-muted">
              Semua mad&apos;u sudah direkod hadir.
            </Text>
          ) : (
            belumIkutSekolah.map((g) => (
              <View
                key={g.sekolah}
                className="overflow-hidden rounded-field border border-line bg-surface"
              >
                <View
                  className="flex-row items-center justify-between border-b border-line bg-surface-muted px-3 py-2"
                  style={{
                    borderLeftWidth: 4,
                    borderLeftColor: warnaSekolah(g.sekolah),
                  }}
                >
                  <Text className="text-sm font-bold text-ink">
                    {sekolahLabel(g.sekolah)}
                  </Text>
                  <Text className="text-xs text-ink-muted">
                    {g.list.length + " belum hadir"}
                  </Text>
                </View>
                {g.list.map((m, i) => (
                  <View
                    key={m.mad_u_id}
                    className={
                      "flex-row items-center gap-2 px-3 py-1.5 " +
                      (i > 0 ? "border-t border-line" : "")
                    }
                  >
                    <Text className="w-7 text-xs text-ink-faint">{i + 1}</Text>
                    <View className="flex-1">
                      <Text className="text-sm text-ink" numberOfLines={1}>
                        {m.nama}
                      </Text>
                      <Text
                        className="text-[11px] text-ink-muted"
                        numberOfLines={1}
                      >
                        {kumpulanLabel(m)}
                      </Text>
                    </View>
                    <IconAction
                      icon="checkmark-circle-outline"
                      size={20}
                      disabled={pending.has(m.mad_u_id)}
                      accessibilityLabel={"Tanda hadir " + m.nama}
                      onPress={() => void toggle(m, true)}
                    />
                  </View>
                ))}
              </View>
            ))
          )}
        </View>
      </View>
    </Screen>
  );
}
