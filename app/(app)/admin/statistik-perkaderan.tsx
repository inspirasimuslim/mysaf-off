import { useState } from "react";
import { Text, View } from "react-native";

import { AnalisaPanels } from "@/components/perkaderan-analisa-panels";
import { LaluanPanels } from "@/components/perkaderan-laluan-panel";
import { PrestasiPanels } from "@/components/perkaderan-prestasi-panels";
import { RumusanMadU } from "@/components/perkaderan-rumusan-madu";
import { RumusanNaqib } from "@/components/perkaderan-rumusan-naqib";
import { NoAccessScreen } from "@/components/no-access";
import {
  MonthColumns,
  Panel,
  StatShell,
  SummaryStrip,
  ValueBars,
} from "@/components/stat-charts";
import { LoadingScreen } from "@/components/ui/loading-screen";
import { TabBar } from "@/components/ui/tab-bar";
import { usePerkaderanMTAccess } from "@/lib/department-access";
import { sekolahLabel } from "@/lib/perkaderan-program";
import {
  programUntukTahun,
  usePerkaderanProgram,
} from "@/lib/perkaderan-tahun";
import { useStat, type PerkaderanStat } from "@/lib/statistik";

type Tab =
  | "ringkasan"
  | "analisa"
  | "prestasi"
  | "rumusan-naqib"
  | "rumusan-madu"
  | "laluan";
const TABS: { value: Tab; label: string }[] = [
  { value: "rumusan-naqib", label: "Rumusan\nNaqib/Naqibah" },
  { value: "rumusan-madu", label: "Rumusan\nMad’u" },
  { value: "ringkasan", label: "Ringkasan" },
  { value: "analisa", label: "Analisa\nUsrah" },
  { value: "prestasi", label: "Prestasi\nPra-Keahlian" },
  { value: "laluan", label: "Laluan\n3K" },
];

// Tab yang tidak bergantung pada tahun (keadaan semasa): bar tahun dan ringkasan atas disorokkan.
const SENYAP_TAHUN: Tab[] = ["laluan", "rumusan-naqib", "rumusan-madu"];

/**
 * Statistik Perkaderan — tab: Ringkasan (naqib mengikut sekolah, kekerapan usrah; `stat_perkaderan()`),
 * Analisa Usrah (liputan bulan dan kehadiran setiap kumpulan), Prestasi Pra-Keahlian (kehadiran usrah/tamrin dan ujian mad'u) dan
 * Laluan 3K (laluan satu generasi dari TAQ hingga Tamrin 3K; tidak bergantung pada tahun, jadi bar tahun disorokkan).
 * Tahun diambil daripada program tahun itu, jadi tahun baharu muncul sendiri bila programnya ditambah.
 */
export default function StatistikPerkaderanScreen() {
  const access = usePerkaderanMTAccess();
  const { year, setYear, data, loading, error, reload } =
    useStat<PerkaderanStat>("stat_perkaderan", access.canView);
  const { programs } = usePerkaderanProgram(access.canView);
  const [tab, setTab] = useState<Tab>("ringkasan");
  const program = programUntukTahun(programs, year);

  if (access.loading) return <LoadingScreen />;
  if (!access.canView) {
    return (
      <NoAccessScreen
        title="Statistik Perkaderan"
        description="Statistik ini khusus untuk admin Lajnah Perkaderan - MT."
      />
    );
  }

  return (
    <StatShell
      eyebrow="Perkaderan"
      title="Statistik Perkaderan"
      subtitle="Naqib, kekerapan usrah, analisa kumpulan dan prestasi mad'u"
      year={year}
      onYear={setYear}
      hideYear={SENYAP_TAHUN.includes(tab)}
      data={data}
      loading={loading}
      error={error}
      onRetry={() => void reload()}
      summary={(stat) =>
        SENYAP_TAHUN.includes(tab) ? null : (
          <SummaryStrip
            items={[
              {
                value: String(stat.jumlah_naqib),
                label: "naqib/naqibah aktif",
              },
              { value: String(stat.sekolah.length), label: "sekolah" },
              { value: String(stat.jumlah_sesi), label: "sesi " + year },
            ]}
          />
        )
      }
    >
      {(stat) => (
        <>
          <View style={{ width: "100%" }}>
            <TabBar value={tab} options={TABS} onChange={setTab} />
          </View>

          {tab === "analisa" ? <AnalisaPanels program={program} /> : null}
          {tab === "prestasi" ? <PrestasiPanels program={program} /> : null}
          {tab === "rumusan-naqib" ? <RumusanNaqib /> : null}
          {tab === "rumusan-madu" ? <RumusanMadU /> : null}
          {tab === "laluan" ? <LaluanPanels canEdit={access.canEdit} /> : null}

          {tab === "ringkasan" ? (
            <>
              <Panel
                title="Kekerapan usrah mengikut bulan"
                caption={"Bilangan sesi direkod, " + year}
              >
                <MonthColumns
                  key={year}
                  year={year}
                  values={stat.sesi_bulanan.map((row) => row.sesi)}
                  format={(value) => value + " sesi"}
                />
              </Panel>

              <Panel
                title="Naqib/naqibah mengikut sekolah"
                caption="Keadaan semasa (tidak bergantung pada tahun)"
              >
                <ValueBars
                  sorted
                  rows={stat.sekolah.map((row) => ({
                    key: row.sekolah,
                    label: sekolahLabel(row.sekolah),
                    value: row.bilangan_naqib,
                  }))}
                  format={(value) => value + " orang"}
                />
              </Panel>

              <Panel
                full
                title="Naqib/naqibah dalam kumpulan masing-masing"
                caption="Setiap kumpulan disenaraikan dengan naqib/naqibah yang menguruskannya (utama, kedua dan tambahan)."
              >
                <View className="flex-row flex-wrap gap-x-6 gap-y-4">
                  {stat.sekolah.map((row) => (
                    <View
                      key={row.sekolah}
                      style={{ flexBasis: 280, flexGrow: 1 }}
                    >
                      <Text className="text-sm font-bold text-ink">
                        {sekolahLabel(row.sekolah) +
                          " (" +
                          row.bilangan_naqib +
                          " naqib)"}
                      </Text>
                      {row.kumpulan && row.kumpulan.length > 0
                        ? row.kumpulan.map((k) => (
                            <View key={k.nama} className="mt-2">
                              <View className="flex-row items-baseline justify-between gap-2">
                                <Text className="text-sm font-semibold text-ink">
                                  {(k.tingkatan
                                    ? k.tingkatan.replace("Tingkatan ", "T")
                                    : "") + (k.no ? " K" + k.no : "")}
                                </Text>
                                <Text className="text-xs text-ink-muted">
                                  {k.mad_u + " mad’u"}
                                </Text>
                              </View>
                              {k.naqib.map((n, index) => (
                                <Text
                                  key={n.nama + index}
                                  className="text-sm text-ink"
                                  numberOfLines={2}
                                >
                                  {n.nama +
                                    (n.peranan === "Utama"
                                      ? ""
                                      : " (" + n.peranan.toLowerCase() + ")")}
                                </Text>
                              ))}
                            </View>
                          ))
                        : row.naqib.map((naqib, index) => (
                            <View
                              key={naqib.nama + index}
                              className="mt-1 flex-row items-baseline gap-2"
                            >
                              <Text
                                className="flex-1 text-sm text-ink"
                                numberOfLines={2}
                              >
                                {naqib.nama}
                              </Text>
                              {naqib.kumpulan ? (
                                <Text className="text-xs text-ink-muted">
                                  {naqib.mad_u + " mad’u"}
                                </Text>
                              ) : null}
                            </View>
                          ))}
                    </View>
                  ))}
                </View>
              </Panel>
            </>
          ) : null}
        </>
      )}
    </StatShell>
  );
}
