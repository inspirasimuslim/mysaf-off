import { useRouter } from "expo-router";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChipGroup } from "@/components/ui/chip-group";
import { DateTimeField } from "@/components/ui/date-time-field";
import { FormModal } from "@/components/ui/form-modal";
import { Notice } from "@/components/ui/notice";
import { TabBar } from "@/components/ui/tab-bar";
import { TextField } from "@/components/ui/text-field";
import { toMalayErrorVerbose } from "@/lib/errors";
import {
  jadualkanTamrinLaluan,
  LALUAN_TAHAP,
  tarikhPendek,
  type Laluan,
  type LaluanSenaraiRow,
  type LaluanTahap,
  type LaluanTamrin,
} from "@/lib/perkaderan-laluan";
import { sekolahLabel } from "@/lib/perkaderan-program";
import { useColors } from "@/lib/theme";
import { useIsDesktop } from "@/lib/use-desktop";

function hariIni(): string {
  const d = new Date();
  return (
    d.getFullYear() +
    "-" +
    String(d.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(d.getDate()).padStart(2, "0")
  );
}

/**
 * Butiran satu tahap pada laluan: tamrin berjadual (boleh gabungan), siapa yang hadir / belum / digugurkan.
 * "Hadir" bermaksud mad'u itu pernah menghadiri tamrin jenis ini (mana-mana tahun) - kehadiran tangguhan dikira.
 */
export function LaluanButiran({
  laluan,
  tahap,
  senarai,
  canEdit,
  onChanged,
}: {
  laluan: Laluan;
  tahap: LaluanTahap;
  senarai: LaluanSenaraiRow[];
  canEdit: boolean;
  onChanged: () => void;
}) {
  const router = useRouter();
  const desktop = useIsDesktop();
  const meta = LALUAN_TAHAP.find((t) => t.jenis === tahap.jenis);

  const [jadual, setJadual] = useState<{ tamrin: LaluanTamrin | null } | null>(
    null,
  );
  return (
    <View
      className={
        "gap-4 rounded-card border border-line bg-surface " +
        (desktop ? "p-card" : "p-3")
      }
    >
      <View className="flex-row flex-wrap items-start justify-between gap-2">
        <View style={{ flexShrink: 1 }}>
          <Text className="text-base font-bold text-ink">
            {(meta?.nama ?? tahap.jenis) + " — " + (meta?.penuh ?? "")}
          </Text>
          <Text className="mt-0.5 text-xs text-ink-muted">
            {tahap.jenis === "tamrin_3k"
              ? "Saringan akhir - yang hadir dikira lulus dan layak dilantik ahli"
              : tahap.wajib
                ? "Wajib untuk layak ke Tamrin 3K"
                : "Pilihan - tidak menghalang kelayakan"}
          </Text>
        </View>
        {/* Satu tamrin sahaja bagi setiap (generasi, tahap) - bila sudah ada, guna "Sunting jadual" pada kadnya. */}
        {canEdit && tahap.tamrin.length === 0 ? (
          <Button
            label="Jadualkan"
            size="sm"
            variant="secondary"
            onPress={() => setJadual({ tamrin: null })}
          />
        ) : null}
      </View>

      {tahap.tamrin.length === 0 ? (
        <Notice
          tone="info"
          message={
            "Belum ada tamrin " +
            (meta?.nama ?? "") +
            " dijadualkan untuk " +
            laluan.generasi +
            ". Mad’u yang pernah menghadirinya pada tahun lain tetap dikira."
          }
        />
      ) : (
        <View className="gap-2">
          {tahap.tamrin.map((t) => (
            <View
              key={t.id}
              className="gap-2 rounded-card border border-line bg-background p-3"
            >
              <View className="flex-row flex-wrap items-center justify-between gap-2">
                <Text className="flex-shrink text-sm font-bold text-ink">
                  {t.nama}
                </Text>
                <View className="flex-row flex-wrap items-center gap-2">
                  {t.gabungan.length > 0 ? (
                    <Badge
                      label={"Gabungan " + t.gabungan.join(" & ")}
                      tone="info"
                    />
                  ) : null}
                  {t.tarikh_dianggar ? (
                    <Badge label="Tarikh anggaran" tone="warn" />
                  ) : null}
                </View>
              </View>
              <Text className="text-xs text-ink-muted">
                {tarikhPendek(t.tarikh) +
                  (t.lokasi
                    ? "  ·  " + t.lokasi
                    : "  ·  lokasi belum ditetapkan")}
              </Text>
              <Text className="text-xs text-ink-muted">
                {t.hadir +
                  " mad’u " +
                  laluan.generasi +
                  " hadir" +
                  (t.digugur > 0 ? ", " + t.digugur + " digugurkan" : "")}
              </Text>
              <View className="flex-row flex-wrap gap-2">
                <Button
                  label="Kehadiran"
                  size="sm"
                  variant="ghost"
                  onPress={() =>
                    router.push({
                      pathname: "/(app)/admin/perkaderan-tamrin",
                      params: { id: t.id },
                    })
                  }
                />
                {canEdit ? (
                  <Button
                    label="Sunting jadual"
                    size="sm"
                    variant="ghost"
                    onPress={() => setJadual({ tamrin: t })}
                  />
                ) : null}
              </View>
            </View>
          ))}
        </View>
      )}

      {jadual ? (
        <JadualModal
          laluan={laluan}
          tahap={tahap}
          tamrin={jadual.tamrin}
          senarai={senarai}
          onClose={() => setJadual(null)}
          onSaved={() => {
            setJadual(null);
            onChanged();
          }}
        />
      ) : null}
    </View>
  );
}

function JadualModal({
  laluan,
  tahap,
  tamrin,
  senarai,
  onClose,
  onSaved,
}: {
  laluan: Laluan;
  tahap: LaluanTahap;
  tamrin: LaluanTamrin | null;
  senarai: LaluanSenaraiRow[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const meta = LALUAN_TAHAP.find((t) => t.jenis === tahap.jenis);
  const [tarikh, setTarikh] = useState(tamrin?.tarikh ?? hariIni());
  const [lokasi, setLokasi] = useState(tamrin?.lokasi ?? "");
  const [gabung, setGabung] = useState<string[]>(tamrin?.gabungan ?? []);
  const [simpan, setSimpan] = useState(false);
  const [ralat, setRalat] = useState<string | null>(null);

  const pilihan = senarai
    .filter((s) => s.generasi !== laluan.generasi)
    .map((s) => ({ value: s.generasi, label: s.generasi }));

  const hantar = async () => {
    setSimpan(true);
    setRalat(null);
    try {
      await jadualkanTamrinLaluan({
        generasi: laluan.generasi,
        jenis: tahap.jenis,
        tarikh,
        lokasi,
        gabung,
      });
      onSaved();
    } catch (caught) {
      setRalat(toMalayErrorVerbose(caught, "Gagal menyimpan jadual."));
    } finally {
      setSimpan(false);
    }
  };

  return (
    <FormModal
      visible
      centerOnDesktop
      dismissable={!simpan}
      title={
        (tamrin ? "Sunting " : "Jadualkan ") +
        (meta?.nama ?? "") +
        " " +
        laluan.generasi
      }
      description="Tamrin dimasukkan ke program tahun tarikh itu. Pilih generasi lain jika tamrin ini digabungkan."
      onClose={onClose}
      footer={
        <Button
          label="Simpan jadual"
          loading={simpan}
          onPress={() => void hantar()}
        />
      }
    >
      <View className="gap-4">
        {ralat ? <Notice tone="negative" message={ralat} /> : null}
        <DateTimeField
          label="Tarikh tamrin"
          mode="date"
          value={tarikh}
          onChange={setTarikh}
        />
        <TextField
          label="Lokasi (pilihan)"
          value={lokasi}
          onChangeText={setLokasi}
        />
        {pilihan.length > 0 ? (
          <ChipGroup
            label="Digabungkan dengan generasi"
            values={gabung}
            options={pilihan}
            onChange={setGabung}
          />
        ) : null}
        <Text className="text-xs text-ink-muted">
          Secara lalai tamrin diadakan berasingan bagi setiap generasi. Hanya
          satu tamrin sejenis boleh wujud untuk satu generasi.
        </Text>
      </View>
    </FormModal>
  );
}
