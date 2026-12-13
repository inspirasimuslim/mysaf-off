import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";

import { NoAccessScreen } from "@/components/no-access";
import { SesiSheet } from "@/components/perkaderan-sesi-sheet";
import { ScreenHeader } from "@/components/screen-header";
import { EmptyState } from "@/components/ui/empty-state";
import { FormModal } from "@/components/ui/form-modal";
import { LoadingScreen } from "@/components/ui/loading-screen";
import { PickerField } from "@/components/ui/picker-field";
import { Notice } from "@/components/ui/notice";
import { Screen } from "@/components/ui/screen";
import { TextField } from "@/components/ui/text-field";
import { usePerkaderanUsrahAccess } from "@/lib/department-access";
import { toMalayErrorVerbose } from "@/lib/errors";
import { fmtDate } from "@/lib/format-date";
import { useGoBack } from "@/lib/navigation";
import { useIsDesktop } from "@/lib/use-desktop";
import { fetchMadU } from "@/lib/perkaderan";
import {
  fetchDbNaqib,
  fetchDbSesi,
  rankNaqib,
  singkatTingkatan,
  type DbNaqibRank,
  type DbSesi,
} from "@/lib/perkaderan-database";
import { kesanKodSesi } from "@/lib/perkaderan-fikrah-kod";
import { namaPendek } from "@/lib/perkaderan-pantauan";
import { sekolahLabel } from "@/lib/perkaderan-program";
import { toWhatsAppNumber } from "@/lib/phone";
import type { UsrahMadU } from "@/types/database";

const PINGAT = ["#C9A227", "#9CA3AF", "#B0763C"];

function Kedudukan({ rank, jumlah }: { rank: number; jumlah: number }) {
  const pingat = rank <= 3 && jumlah > 0;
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

type Sheet =
  | { jenis: "madu"; naqib: DbNaqibRank }
  | { jenis: "sesi"; naqib: DbNaqibRank; sesi: "fikrah" | "bonding" }
  | null;

/**
 * Database keseluruhan naqib/naqibah (dari Statistik Perkaderan). Satu baris setiap naqib per kumpulan - naqib yang tidak hadir
 * sesi tidak dikira (`perkaderan_db_hadir`). Kosongkan semua tapisan = semua senarai, disusun ikut ranking (jumlah sesi F + B).
 * Kedudukan dikira atas SEMUA naqib, jadi menapis tidak mengubah nombor kedudukan.
 */
export default function PerkaderanDatabaseScreen() {
  const goBack = useGoBack();
  const desktop = useIsDesktop();
  const access = usePerkaderanUsrahAccess();
  const ready = !access.loading && access.canView;

  const [rows, setRows] = useState<DbNaqibRank[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [carian, setCarian] = useState("");
  const [sekolah, setSekolah] = useState<string | null>(null);
  const [tingkatan, setTingkatan] = useState<string | null>(null);
  const [kumpulan, setKumpulan] = useState<number | null>(null);

  const [sheet, setSheet] = useState<Sheet>(null);
  const [madu, setMadu] = useState<UsrahMadU[] | null>(null);
  const [sesiList, setSesiList] = useState<DbSesi[] | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [sesiBuka, setSesiBuka] = useState<{
    id: string;
    tajuk: string;
    naqib: string;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(rankNaqib(await fetchDbNaqib()));
    } catch (caught) {
      setError(toMalayErrorVerbose(caught, "Gagal memuatkan database naqib."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- muatan awal, sama corak skrin Perkaderan lain
    if (ready) void load();
  }, [ready, load]);

  const sekolahOpsyen = useMemo(
    () => [...new Set(rows.map((r) => r.sekolah))].sort(),
    [rows],
  );
  // Pilihan Tingkatan/Kumpulan menyempit mengikut pilihan sebelumnya supaya tiada kombinasi kosong.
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
  const kumpulanOpsyen = useMemo(
    () =>
      [
        ...new Set(
          rows
            .filter(
              (r) =>
                (!sekolah || r.sekolah === sekolah) &&
                (!tingkatan || r.tingkatan === tingkatan),
            )
            .map((r) => r.no_kumpulan),
        ),
      ]
        .filter((n): n is number => n != null)
        .sort((a, b) => a - b),
    [rows, sekolah, tingkatan],
  );

  const q = carian.trim().toLowerCase();
  const shown = useMemo(
    () =>
      rows.filter(
        (r) =>
          (!q || r.nama.toLowerCase().includes(q)) &&
          (!sekolah || r.sekolah === sekolah) &&
          (!tingkatan || r.tingkatan === tingkatan) &&
          (kumpulan == null || r.no_kumpulan === kumpulan),
      ),
    [rows, q, sekolah, tingkatan, kumpulan],
  );
  const bolehKosong = q || sekolah || tingkatan || kumpulan != null;

  const bukaMadu = async (naqib: DbNaqibRank) => {
    setSheet({ jenis: "madu", naqib });
    setMadu(null);
    setSheetError(null);
    try {
      setMadu(await fetchMadU(naqib.group_id));
    } catch (caught) {
      setSheetError(
        toMalayErrorVerbose(caught, "Gagal memuatkan senarai mad’u."),
      );
    }
  };

  const bukaSesi = async (naqib: DbNaqibRank, jenis: "fikrah" | "bonding") => {
    setSheet({ jenis: "sesi", naqib, sesi: jenis });
    setSesiList(null);
    setSheetError(null);
    try {
      setSesiList(await fetchDbSesi(naqib.group_id, naqib.naqib_id, jenis));
    } catch (caught) {
      setSheetError(
        toMalayErrorVerbose(caught, "Gagal memuatkan senarai sesi."),
      );
    }
  };

  const hubungi = (naqib: DbNaqibRank) => {
    const nombor = toWhatsAppNumber(naqib.no_tel);
    if (nombor) void Linking.openURL("https://wa.me/" + nombor);
  };

  if (access.loading) return <LoadingScreen />;
  if (!access.canView) {
    return (
      <NoAccessScreen
        title="Database Keseluruhan"
        description="Senarai ini khusus untuk admin Lajnah Perkaderan - MT atau Jabatan Usrah."
      />
    );
  }

  const tajukKumpulan = (n: DbNaqibRank) =>
    sekolahLabel(n.sekolah) +
    " · " +
    singkatTingkatan(n.tingkatan) +
    (n.no_kumpulan ? " K" + n.no_kumpulan : "");
  const pilihan = sheet?.naqib ?? null;
  const col = desktop
    ? {
        nama: { flex: 3, minWidth: 0 },
        kump: { flex: 2, minWidth: 0 },
        num: { width: 72 },
        sesi: { width: 80 },
        kecil: { width: 56 },
      }
    : {
        nama: { width: 170 },
        kump: { width: 84 },
        num: { width: 44 },
        sesi: { width: 58 },
        kecil: { width: 32 },
      };

  return (
    <>
      <Screen padTop={false} wide>
        <ScreenHeader
          eyebrow="Statistik Perkaderan"
          title="Database Keseluruhan"
          subtitle="Naqib/naqibah, kekerapan usrah dan mad’u"
          onBackPress={goBack}
        />

        <View className="gap-2 px-gutter pt-4">
          <View className={desktop ? "flex-row items-center gap-3" : "gap-2"}>
            <View style={desktop ? { width: 240 } : undefined}>
              <TextField
                label="Carian nama naqib"
                value={carian}
                onChangeText={setCarian}
                placeholder="Cari nama naqib"
                autoCapitalize="none"
                compact
              />
            </View>
            <View
              className="flex-row gap-2"
              style={desktop ? { width: 560 } : undefined}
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
              <View style={{ flex: 2 }}>
                <PickerField
                  compact
                  label="Kumpulan"
                  placeholder="Kumpulan"
                  clearLabel="Semua kumpulan"
                  value={kumpulan == null ? null : String(kumpulan)}
                  options={kumpulanOpsyen.map((n) => ({
                    value: String(n),
                    label: "K" + n,
                  }))}
                  onChange={(v) => setKumpulan(v == null ? null : Number(v))}
                />
              </View>
            </View>
          </View>

          <View className="flex-row items-center justify-between">
            <Text className="text-xs text-ink-muted">
              {shown.length +
                " / " +
                rows.length +
                " naqib · ikut ranking (Fikrah + Bonding)"}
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

        <View className="gap-3 px-gutter pb-10 pt-2">
          {error ? <Notice tone="negative" message={error} /> : null}
          {loading ? (
            <LoadingScreen />
          ) : shown.length === 0 && !error ? (
            <EmptyState
              icon="search-outline"
              title="Tiada padanan"
              description="Tiada naqib/naqibah menepati tapisan ini."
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
                style={desktop ? { flex: 1 } : { minWidth: 560 }}
              >
                <View
                  className={`flex-row items-center gap-2 border-b border-line bg-background px-3 ${desktop ? "py-2.5" : "py-1.5"}`}
                >
                  <View style={{ width: 24 }} />
                  <Text
                    className="text-xs font-semibold text-ink-muted"
                    style={col.nama}
                  >
                    Naqib/Naqibah
                  </Text>
                  <Text
                    className="text-xs font-semibold text-ink-muted"
                    style={col.kump}
                  >
                    Kumpulan
                  </Text>
                  <Text
                    className="text-center text-xs font-semibold text-ink-muted"
                    style={col.num}
                  >
                    Usrah
                  </Text>
                  <Text
                    className="text-center text-xs font-semibold text-ink-muted"
                    style={col.num}
                  >
                    Mad’u
                  </Text>
                  <Text
                    className="text-center text-xs font-semibold text-ink-muted"
                    style={col.sesi}
                  >
                    Fikrah
                  </Text>
                  <Text
                    className="text-center text-xs font-semibold text-ink-muted"
                    style={col.sesi}
                  >
                    Bonding
                  </Text>
                  <View style={col.kecil} />
                </View>
                {shown.map((n) => {
                  const nombor = toWhatsAppNumber(n.no_tel);
                  return (
                    <View
                      key={n.group_id + n.naqib_id}
                      className={`flex-row items-center gap-2 border-t border-line px-3 ${desktop ? "py-2.5" : "py-1.5"}`}
                    >
                      <Kedudukan rank={n.rank} jumlah={n.jumlah} />
                      <Text
                        className="text-sm font-semibold text-ink"
                        style={col.nama}
                      >
                        {namaPendek(n.nama) +
                          (n.generasi ? " (" + n.generasi + ")" : "")}
                      </Text>
                      <Text className="text-xs text-ink-muted" style={col.kump}>
                        {sekolahLabel(n.sekolah) +
                          " " +
                          singkatTingkatan(n.tingkatan) +
                          (n.no_kumpulan ? " K" + n.no_kumpulan : "")}
                      </Text>
                      <Text
                        className="text-center text-sm font-bold text-ink"
                        style={col.num}
                      >
                        {n.jumlah}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={"Mad’u " + n.mad_u}
                        onPress={() => void bukaMadu(n)}
                        style={col.num}
                        className="items-center rounded-pill bg-primary-tint py-0.5"
                      >
                        <Text className="text-sm font-bold text-primary">
                          {n.mad_u}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={"Sesi Fikrah " + n.sesi_f}
                        onPress={() => void bukaSesi(n, "fikrah")}
                        style={col.sesi}
                        className="items-center rounded-pill bg-primary-tint py-0.5"
                      >
                        <Text className="text-sm font-bold text-primary">
                          {n.sesi_f}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={"Sesi Bonding " + n.sesi_b}
                        onPress={() => void bukaSesi(n, "bonding")}
                        style={col.sesi}
                        className="items-center rounded-pill bg-primary-tint py-0.5"
                      >
                        <Text className="text-sm font-bold text-primary">
                          {n.sesi_b}
                        </Text>
                      </Pressable>
                      <View style={col.kecil} className="items-center">
                        {nombor ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={
                              "WhatsApp " + namaPendek(n.nama)
                            }
                            onPress={() => hubungi(n)}
                            hitSlop={6}
                          >
                            <Ionicons
                              name="logo-whatsapp"
                              size={20}
                              color="#16A34A"
                            />
                          </Pressable>
                        ) : (
                          <Text className="text-xs text-ink-faint">–</Text>
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          )}
        </View>
      </Screen>

      <FormModal
        visible={sheet?.jenis === "madu"}
        title={pilihan ? "Mad’u · " + tajukKumpulan(pilihan) : "Mad’u"}
        description={
          pilihan ? "Kumpulan " + namaPendek(pilihan.nama) : undefined
        }
        onClose={() => setSheet(null)}
      >
        {sheetError ? <Notice tone="negative" message={sheetError} /> : null}
        {madu === null && !sheetError ? (
          <Text className="text-sm text-ink-muted">Memuatkan…</Text>
        ) : null}
        {madu?.length === 0 ? (
          <Text className="text-sm text-ink-muted">Tiada mad’u aktif.</Text>
        ) : null}
        {madu?.map((m, i) => (
          <View
            key={m.id}
            className="flex-row items-baseline gap-2 border-t border-line py-2"
          >
            <Text className="w-6 text-xs text-ink-muted">{i + 1}</Text>
            <Text className="flex-1 text-sm text-ink">{m.nama}</Text>
            <Text className="text-xs text-ink-muted">
              {[singkatTingkatan(m.tingkatan), m.kelas]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>
        ))}
      </FormModal>

      <FormModal
        visible={sheet?.jenis === "sesi"}
        title={
          sheet?.jenis === "sesi"
            ? sheet.sesi === "fikrah"
              ? "Sesi Fikrah (F)"
              : "Sesi Bonding (B)"
            : ""
        }
        description={
          pilihan
            ? namaPendek(pilihan.nama) + " · " + tajukKumpulan(pilihan)
            : undefined
        }
        onClose={() => setSheet(null)}
      >
        {sheetError ? <Notice tone="negative" message={sheetError} /> : null}
        {sesiList === null && !sheetError ? (
          <Text className="text-sm text-ink-muted">Memuatkan…</Text>
        ) : null}
        {sesiList?.length === 0 ? (
          <Text className="text-sm text-ink-muted">Tiada sesi.</Text>
        ) : null}
        {sesiList?.map((s) => {
          const kod =
            (s.silibus_ids?.length ?? 0) > 0
              ? null
              : kesanKodSesi(s.topik, s.jenis, s.tingkatan)
                  .map((k) => k.kod)
                  .join(" ");
          return (
            <Pressable
              key={s.sesi_id}
              accessibilityRole="button"
              onPress={() => {
                if (!pilihan) return;
                setSesiBuka({
                  id: s.sesi_id,
                  tajuk: tajukKumpulan(pilihan),
                  naqib: pilihan.nama,
                });
                setSheet(null);
              }}
              className="gap-0.5 border-t border-line py-2.5"
            >
              <View className="flex-row items-baseline justify-between gap-2">
                <Text className="text-sm font-semibold text-ink">
                  {fmtDate(new Date(s.tarikh + "T00:00:00"))}
                </Text>
                {kod ? (
                  <Text className="text-xs font-bold text-primary">{kod}</Text>
                ) : null}
              </View>
              {s.topik ? (
                <Text className="text-sm text-ink" numberOfLines={2}>
                  {s.topik}
                </Text>
              ) : null}
              <Text className="text-xs text-ink-muted">
                {s.lokasi ? s.lokasi + " · " : ""}Ketik untuk butiran
              </Text>
            </Pressable>
          );
        })}
      </FormModal>

      <SesiSheet
        sesiId={sesiBuka?.id ?? null}
        tajuk={sesiBuka?.tajuk ?? ""}
        naqib={sesiBuka ? [namaPendek(sesiBuka.naqib)] : []}
        onClose={() => setSesiBuka(null)}
      />
    </>
  );
}
