import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { IjtimaDetailModal } from "@/components/ijtima-detail-modal";
import { ScreenHeader } from "@/components/screen-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingScreen } from "@/components/ui/loading-screen";
import { Notice } from "@/components/ui/notice";
import { Screen } from "@/components/ui/screen";
import { fmtDate } from "@/lib/format-date";
import { toMalayErrorVerbose } from "@/lib/errors";
import {
  fetchIjtimaContext,
  fetchIjtimaList,
  labelGenerasi,
  peratusHadir,
  tarikhIG,
  type IjtimaContext,
  type IjtimaReport,
} from "@/lib/ijtima";
import { dalamSesi, sesiIG } from "@/lib/ijtima-laporan";
import { useGoBack } from "@/lib/navigation";
import { useColors } from "@/lib/theme";

/** 'YYYY-MM-DD' + 2 tahun (IG wajib sekali setiap dua tahun). */
function tambahDuaTahun(tarikh: string): string {
  const year = Number(tarikh.slice(0, 4));
  return String(year + 2) + tarikh.slice(4);
}

/**
 * Ijtima' Generasi (IG) — untuk semua ahli generasi (migration 208, 213).
 * Senarai laporan generasi sendiri, hantar laporan baharu, sunting dan tambah gambar.
 */
export default function IjtimaGenerasiScreen() {
  const router = useRouter();
  const goBack = useGoBack();
  const colors = useColors();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [contexts, setContexts] = useState<IjtimaContext[]>([]);
  const [reports, setReports] = useState<IjtimaReport[]>([]);
  const [viewing, setViewing] = useState<IjtimaReport | null>(null);
  const sesi = sesiIG();

  const load = useCallback(async () => {
    setError(null);
    try {
      const [ctx, rows] = await Promise.all([
        fetchIjtimaContext(),
        fetchIjtimaList(),
      ]);
      setContexts(ctx);
      setReports(rows);
    } catch (caught) {
      setError(toMalayErrorVerbose(caught, "Gagal memuatkan laporan IG."));
    } finally {
      setLoading(false);
    }
  }, []);

  // Skrin tab tersembunyi kekal terpasang -> muat semula setiap kali difokus.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const openForm = (params: { id?: string; generasi?: string }) =>
    router.push({ pathname: "/(app)/ijtima-borang", params } as never);

  if (loading) return <LoadingScreen />;

  return (
    <>
      <Screen padTop={false}>
        <ScreenHeader
          eyebrow="Lajnah Pembangunan Generasi"
          title="Ijtima' Generasi"
          subtitle="Laporan IG generasi anda"
          onBackPress={goBack}
        />

        <View className="gap-4 px-gutter pb-10 pt-4">
          {error ? <Notice tone="negative" message={error} /> : null}

          {contexts.length === 0 && !error ? (
            <EmptyState
              icon="lock-closed-outline"
              title="Akses tidak tersedia"
              description="Laporan IG hanya boleh dihantar oleh ahli yang mempunyai generasi pada profilnya. Sila semak profil anda."
            />
          ) : null}

          {contexts.map((ctx) => {
            const latest = reports.find((r) => r.generasi === ctx.generasi);
            const sesiLaporan = dalamSesi(
              reports.filter((r) => r.generasi === ctx.generasi),
              sesi,
            )[0];
            const sudahSesi =
              dalamSesi(
                reports.filter((r) => r.generasi === ctx.generasi),
                sesi,
              ).length > 0;
            return (
              <Card key={ctx.generasi} className="gap-3">
                <View className="gap-1">
                  <Text className="text-lg font-semibold text-ink">
                    Generasi {labelGenerasi(ctx.generasi)} · IG Sesi{" "}
                    {sesi.label}
                  </Text>
                  <Text className="text-sm text-ink-muted">
                    {sudahSesi
                      ? "IG sesi ini sudah dilaporkan oleh " +
                        (sesiLaporan?.nama_pelapor ?? "") +
                        ". "
                      : "IG sesi ini belum dilaporkan. "}
                    {latest
                      ? "IG terakhir: " +
                        tarikhIG(latest) +
                        ". IG seterusnya selewat-lewatnya " +
                        fmtDate(tambahDuaTahun(latest.tarikh)) +
                        "."
                      : "Belum ada laporan IG. Setiap generasi wajib mengadakan IG sekali setiap dua tahun."}
                  </Text>
                </View>
                <Button
                  label="+ Hantar Laporan IG"
                  onPress={() => openForm({ generasi: ctx.generasi })}
                />
              </Card>
            );
          })}

          {reports.length > 0 ? (
            <Text className="text-sm font-semibold text-ink-muted">
              Laporan dihantar
            </Text>
          ) : null}
          {reports.map((report) => {
            const peratus = peratusHadir(report);
            return (
              <Pressable
                key={report.id}
                accessibilityRole="button"
                onPress={() => setViewing(report)}
                className="active:opacity-70"
              >
                <Card className="gap-1.5">
                  <View className="flex-row items-center justify-between">
                    <Text className="text-base font-semibold text-ink">
                      IG {labelGenerasi(report.generasi)} · {tarikhIG(report)}
                    </Text>
                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color={colors.inkMuted}
                    />
                  </View>
                  <Text className="text-xs text-ink-faint" numberOfLines={1}>
                    Dihantar oleh {report.nama_pelapor}
                  </Text>
                  <Text className="text-sm text-ink-muted" numberOfLines={1}>
                    {report.lokasi}
                  </Text>
                  <Text className="text-sm text-ink-muted">
                    Hadir {report.bil_hadir}/{report.bil_ahli}
                    {peratus !== null ? " (" + peratus + "%)" : ""} ·{" "}
                    {report.jumlah_gambar} gambar
                  </Text>
                </Card>
              </Pressable>
            );
          })}
        </View>
      </Screen>

      <IjtimaDetailModal
        report={viewing}
        onClose={() => setViewing(null)}
        onChanged={() => void load()}
        onEdit={(report) => {
          setViewing(null);
          openForm({ id: report.id });
        }}
      />
    </>
  );
}
