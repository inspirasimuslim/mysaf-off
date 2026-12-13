import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/notice";
import { PickerField } from "@/components/ui/picker-field";
import { TextField } from "@/components/ui/text-field";
import { toMalayErrorVerbose } from "@/lib/errors";
import { namaTajuk } from "@/lib/nama-format";
import { namaPendek } from "@/lib/perkaderan-pantauan";
import { singkatTingkatan } from "@/lib/perkaderan-database";
import { sekolahLabel } from "@/lib/perkaderan-program";
import {
  fetchRumusanMadU,
  rankMadU,
  type RumusanMadURank,
} from "@/lib/perkaderan-rumusan-madu";
import { useIsDesktop } from "@/lib/use-desktop";

const PINGAT = ["#C9A227", "#9CA3AF", "#B0763C"];

function Kedudukan({ rank, mata }: { rank: number; mata: number }) {
  const pingat = rank <= 3 && mata > 0;
  return (
    <View
      style={{
        width: 24,
        height: 24,
        borderRadius: 12,
        backgroundColor: pingat ? PINGAT[rank - 1] : "transparent",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text
        className={`text-xs font-bold ${pingat ? "text-white" : "text-ink-muted"}`}
      >
        {rank}
      </Text>
    </View>
  );
}

const kunciKumpulan = (r: RumusanMadURank) =>
  r.sekolah + "|" + r.tingkatan + "|" + (r.no_kumpulan ?? 0);
const namaNaqib = (r: RumusanMadURank) => r.naqib.map(namaPendek).join(" & ");

/**
 * Rumusan Mad'u (Statistik Perkaderan): semua mad'u aktif program semasa disusun ikut ranking (mata = usrah dihadiri + TAQ + Tampenor + QTC).
 * Kedudukan dikira atas SEMUA mad'u, jadi menapis tidak mengubah nombor kedudukan.
 */
export function RumusanMadU() {
  const desktop = useIsDesktop();
  const [rows, setRows] = useState<RumusanMadURank[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [carian, setCarian] = useState("");
  const [sekolah, setSekolah] = useState<string | null>(null);
  const [tingkatan, setTingkatan] = useState<string | null>(null);
  const [kumpulan, setKumpulan] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(rankMadU(await fetchRumusanMadU()));
    } catch (caught) {
      setError(toMalayErrorVerbose(caught, "Gagal memuatkan rumusan mad’u."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- muatan awal, sama corak skrin Perkaderan lain
    void load();
  }, [load]);

  const sekolahOpsyen = useMemo(
    () => [...new Set(rows.map((r) => r.sekolah))].sort(),
    [rows],
  );
  const tingkatanOpsyen = useMemo(
    () =>
      [
        ...new Set(
          rows
            .filter((r) => !sekolah || r.sekolah === sekolah)
            .map((r) => r.tingkatan),
        ),
      ]
        .sort()
        .reverse(),
    [rows, sekolah],
  );
  // Pilihan kumpulan memaparkan nama naqib/naqibah bersama, dan menyempit mengikut sekolah + tingkatan.
  const kumpulanOpsyen = useMemo(() => {
    const peta = new Map<string, { label: string; urut: string }>();
    rows
      .filter(
        (r) =>
          (!sekolah || r.sekolah === sekolah) &&
          (!tingkatan || r.tingkatan === tingkatan),
      )
      .forEach((r) => {
        const kunci = kunciKumpulan(r);
        if (peta.has(kunci)) return;
        const awalan =
          (sekolah ? "" : sekolahLabel(r.sekolah) + " ") +
          (tingkatan ? "" : singkatTingkatan(r.tingkatan) + " ") +
          "K" +
          (r.no_kumpulan ?? "?");
        const naqib = namaNaqib(r);
        peta.set(kunci, {
          label: naqib ? awalan + " · " + naqib : awalan,
          urut:
            r.sekolah +
            r.tingkatan +
            String(r.no_kumpulan ?? 0).padStart(3, "0"),
        });
      });
    return [...peta.entries()]
      .sort((a, b) => a[1].urut.localeCompare(b[1].urut))
      .map(([value, v]) => ({ value, label: v.label }));
  }, [rows, sekolah, tingkatan]);

  const q = carian.trim().toLowerCase();
  const shown = useMemo(
    () =>
      rows.filter(
        (r) =>
          (!q || r.nama.toLowerCase().includes(q)) &&
          (!sekolah || r.sekolah === sekolah) &&
          (!tingkatan || r.tingkatan === tingkatan) &&
          (!kumpulan || kunciKumpulan(r) === kumpulan),
      ),
    [rows, q, sekolah, tingkatan, kumpulan],
  );
  const bolehKosong = q || sekolah || tingkatan || kumpulan;

  const col = desktop
    ? {
        nama: { flex: 4, minWidth: 0 },
        sekolah: { flex: 2, minWidth: 0 },
        tkt: { width: 56 },
        kump: { width: 56 },
        naqib: { flex: 3, minWidth: 0 },
        num: { width: 76 },
      }
    : {
        nama: { width: 170 },
        sekolah: { width: 90 },
        tkt: { width: 40 },
        kump: { width: 40 },
        naqib: { width: 170 },
        num: { width: 62 },
      };
  const kepala = "text-xs font-semibold text-ink-muted";

  return (
    <View style={{ width: "100%" }}>
      <View className="gap-2 pt-1">
        <View className={desktop ? "flex-row items-center gap-3" : "gap-2"}>
          <View style={desktop ? { width: 240 } : undefined}>
            <TextField
              label="Carian nama mad’u"
              value={carian}
              onChangeText={setCarian}
              placeholder="Cari nama mad’u"
              autoCapitalize="none"
              compact
              hideLabel
            />
          </View>
          <View
            className="flex-row gap-2"
            style={desktop ? { width: 640 } : undefined}
          >
            <View style={{ flex: 3 }}>
              <PickerField
                compact
                label="Sekolah"
                placeholder="Sekolah"
                clearLabel="Semua sekolah"
                value={sekolah}
                options={sekolahOpsyen.map((v) => ({
                  value: v,
                  label: sekolahLabel(v),
                }))}
                onChange={(v) => {
                  setSekolah(v);
                  setTingkatan(null);
                  setKumpulan(null);
                }}
              />
            </View>
            <View style={{ flex: 2 }}>
              <PickerField
                compact
                label="Tingkatan"
                placeholder="Tingkatan"
                clearLabel="Semua tingkatan"
                value={tingkatan}
                options={tingkatanOpsyen.map((v) => ({
                  value: v,
                  label: singkatTingkatan(v),
                }))}
                onChange={(v) => {
                  setTingkatan(v);
                  setKumpulan(null);
                }}
              />
            </View>
            <View style={{ flex: 4 }}>
              <PickerField
                compact
                label="Kumpulan"
                placeholder="Kumpulan"
                clearLabel="Semua kumpulan"
                value={kumpulan}
                options={kumpulanOpsyen}
                onChange={setKumpulan}
              />
            </View>
          </View>
        </View>

        <View className="flex-row items-center justify-between">
          <Text className="text-xs text-ink-muted">
            {shown.length +
              " / " +
              rows.length +
              " mad’u · ikut ranking (usrah + tamrin)"}
          </Text>
          {bolehKosong ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setCarian("");
                setSekolah(null);
                setTingkatan(null);
                setKumpulan(null);
              }}
            >
              <Text className="text-xs font-semibold text-primary">
                Kosongkan
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <View className="gap-3 pb-6 pt-2">
        {error ? <Notice tone="negative" message={error} /> : null}
        {loading ? (
          <Text className="py-6 text-center text-sm text-ink-muted">
            Memuatkan…
          </Text>
        ) : shown.length === 0 && !error ? (
          <EmptyState
            icon="search-outline"
            title="Tiada padanan"
            description="Tiada mad’u menepati tapisan ini."
          />
        ) : (
          <ScrollView
            horizontal={!desktop}
            scrollEnabled={!desktop}
            showsHorizontalScrollIndicator
            contentContainerStyle={desktop ? { flexGrow: 1 } : undefined}
          >
            <View
              className="rounded-card border border-line bg-surface"
              style={desktop ? { flex: 1 } : { minWidth: 700 }}
            >
              <View
                className={`flex-row items-center gap-2 border-b border-line bg-background px-3 ${desktop ? "py-2.5" : "py-1.5"}`}
              >
                <View style={{ width: 24 }} />
                <Text className={kepala} style={col.nama}>
                  Nama
                </Text>
                <Text className={kepala} style={col.sekolah}>
                  Sekolah
                </Text>
                <Text className={`text-center ${kepala}`} style={col.tkt}>
                  Ting.
                </Text>
                <Text className={`text-center ${kepala}`} style={col.kump}>
                  Kump.
                </Text>
                <Text className={kepala} style={col.naqib}>
                  Naqib/Naqibah
                </Text>
                <Text className={`text-center ${kepala}`} style={col.num}>
                  Usrah
                </Text>
                <Text className={`text-center ${kepala}`} style={col.num}>
                  Tamrin
                </Text>
                <Text className={`text-center ${kepala}`} style={col.num}>
                  Mata
                </Text>
              </View>
              {shown.map((r) => (
                <View
                  key={r.mad_u_id}
                  className={`flex-row items-center gap-2 border-t border-line px-3 ${desktop ? "py-2.5" : "py-1.5"}`}
                >
                  <Kedudukan rank={r.rank} mata={r.mata} />
                  <Text
                    className="text-sm font-semibold text-ink"
                    style={col.nama}
                  >
                    {namaTajuk(r.nama)}
                  </Text>
                  <Text className="text-xs text-ink-muted" style={col.sekolah}>
                    {sekolahLabel(r.sekolah)}
                  </Text>
                  <Text
                    className="text-center text-xs text-ink-muted"
                    style={col.tkt}
                  >
                    {singkatTingkatan(r.tingkatan)}
                  </Text>
                  <Text
                    className="text-center text-xs text-ink-muted"
                    style={col.kump}
                  >
                    {r.no_kumpulan ? "K" + r.no_kumpulan : "–"}
                  </Text>
                  <Text className="text-xs text-ink" style={col.naqib}>
                    {namaNaqib(r) || "–"}
                  </Text>
                  <Text
                    className="text-center text-sm text-ink"
                    style={col.num}
                  >
                    {r.usrah_hadir + "/" + r.usrah_jumlah}
                  </Text>
                  <Text
                    className="text-center text-sm text-ink"
                    style={col.num}
                  >
                    {r.tamrin + "/3"}
                  </Text>
                  <Text
                    className="text-center text-sm font-bold text-primary"
                    style={col.num}
                  >
                    {r.mata}
                  </Text>
                </View>
              ))}
            </View>
          </ScrollView>
        )}
      </View>
    </View>
  );
}
