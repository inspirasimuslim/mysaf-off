import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChipGroup } from '@/components/ui/chip-group';
import { DateTimeField } from '@/components/ui/date-time-field';
import { FormModal } from '@/components/ui/form-modal';
import { Notice } from '@/components/ui/notice';
import { TabBar } from '@/components/ui/tab-bar';
import { TextField } from '@/components/ui/text-field';
import { toMalayErrorVerbose } from '@/lib/errors';
import {
  fetchLaluanHadir,
  gugurkanHadir,
  jadualkanTamrinLaluan,
  LALUAN_TAHAP,
  pulihkanHadir,
  tarikhPendek,
  type Laluan,
  type LaluanHadirRow,
  type LaluanSenaraiRow,
  type LaluanTahap,
  type LaluanTamrin,
} from '@/lib/perkaderan-laluan';
import { sekolahLabel } from '@/lib/perkaderan-program';
import { useColors } from '@/lib/theme';
import { useIsDesktop } from '@/lib/use-desktop';

type Tab = 'hadir' | 'belum' | 'digugur';

function hariIni(): string {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function kumpulanLabel(row: { tingkatan: string | null; no_kumpulan: number | null }): string {
  const t = row.tingkatan ? row.tingkatan.replace('Tingkatan ', 'T') : '';
  return (t + (row.no_kumpulan ? ' K' + row.no_kumpulan : '')).trim();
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
  const colors = useColors();
  const meta = LALUAN_TAHAP.find((t) => t.jenis === tahap.jenis);

  const [rows, setRows] = useState<LaluanHadirRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('hadir');
  const [cari, setCari] = useState('');

  const [jadual, setJadual] = useState<{ tamrin: LaluanTamrin | null } | null>(null);
  const [gugur, setGugur] = useState<LaluanHadirRow | null>(null);
  const [sibuk, setSibuk] = useState<string | null>(null);
  const [ralatTindakan, setRalatTindakan] = useState<string | null>(null);

  const muat = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await fetchLaluanHadir(laluan.generasi, tahap.jenis));
    } catch (caught) {
      setError(toMalayErrorVerbose(caught, 'Gagal memuatkan senarai mad’u.'));
    } finally {
      setLoading(false);
    }
  }, [laluan.generasi, tahap.jenis]);

  useEffect(() => {
    void muat();
    // `laluan` berubah (objek baharu) selepas setiap tindakan tulis - muat semula senarai bersama-sama.
  }, [muat, laluan]);

  const kiraan = useMemo(
    () => ({
      hadir: rows.filter((r) => r.hadir).length,
      digugur: rows.filter((r) => r.digugur).length,
      belum: rows.filter((r) => !r.hadir && !r.digugur).length,
    }),
    [rows],
  );

  const kumpulan = useMemo(() => {
    const q = cari.trim().toLowerCase();
    const tapis = rows.filter((r) => {
      if (tab === 'hadir' ? !r.hadir : tab === 'digugur' ? !r.digugur : r.hadir || r.digugur) return false;
      return q === '' || r.nama.toLowerCase().includes(q);
    });
    const peta = new Map<string, LaluanHadirRow[]>();
    for (const r of tapis) peta.set(r.sekolah, [...(peta.get(r.sekolah) ?? []), r]);
    return [...peta.entries()];
  }, [rows, tab, cari]);

  const pulih = async (row: LaluanHadirRow) => {
    if (!row.gugur_tamrin_id) return;
    setSibuk(row.mad_u_id);
    setRalatTindakan(null);
    try {
      await pulihkanHadir(row.gugur_tamrin_id, row.mad_u_id);
      onChanged();
    } catch (caught) {
      setRalatTindakan(toMalayErrorVerbose(caught, 'Gagal memulihkan kehadiran.'));
    } finally {
      setSibuk(null);
    }
  };

  const tabs: { value: Tab; label: string }[] = [
    { value: 'hadir', label: 'Hadir (' + kiraan.hadir + ')' },
    { value: 'belum', label: 'Belum (' + kiraan.belum + ')' },
    ...(kiraan.digugur > 0 ? [{ value: 'digugur' as Tab, label: 'Digugur (' + kiraan.digugur + ')' }] : []),
  ];

  return (
    <View className={'gap-4 rounded-card border border-line bg-surface ' + (desktop ? 'p-card' : 'p-3')}>
      <View className="flex-row flex-wrap items-start justify-between gap-2">
        <View style={{ flexShrink: 1 }}>
          <Text className="text-base font-bold text-ink">{(meta?.nama ?? tahap.jenis) + ' — ' + (meta?.penuh ?? '')}</Text>
          <Text className="mt-0.5 text-xs text-ink-muted">
            {tahap.jenis === 'tamrin_3k'
              ? 'Saringan akhir - yang hadir dikira lulus dan layak dilantik ahli'
              : tahap.wajib
                ? 'Wajib untuk layak ke Tamrin 3K'
                : 'Pilihan - tidak menghalang kelayakan'}
          </Text>
        </View>
        {/* Satu tamrin sahaja bagi setiap (generasi, tahap) - bila sudah ada, guna "Sunting jadual" pada kadnya. */}
        {canEdit && tahap.tamrin.length === 0 ? (
          <Button label="Jadualkan" size="sm" variant="secondary" onPress={() => setJadual({ tamrin: null })} />
        ) : null}
      </View>

      {tahap.tamrin.length === 0 ? (
        <Notice
          tone="info"
          message={
            'Belum ada tamrin ' +
            (meta?.nama ?? '') +
            ' dijadualkan untuk ' +
            laluan.generasi +
            '. Mad’u yang pernah menghadirinya pada tahun lain tetap dikira.'
          }
        />
      ) : (
        <View className="gap-2">
          {tahap.tamrin.map((t) => (
            <View key={t.id} className="gap-2 rounded-card border border-line bg-background p-3">
              <View className="flex-row flex-wrap items-center justify-between gap-2">
                <Text className="flex-shrink text-sm font-bold text-ink">{t.nama}</Text>
                <View className="flex-row flex-wrap items-center gap-2">
                  {t.gabungan.length > 0 ? <Badge label={'Gabungan ' + t.gabungan.join(' & ')} tone="info" /> : null}
                  {t.tarikh_dianggar ? <Badge label="Tarikh anggaran" tone="warn" /> : null}
                </View>
              </View>
              <Text className="text-xs text-ink-muted">
                {tarikhPendek(t.tarikh) + (t.lokasi ? '  ·  ' + t.lokasi : '  ·  lokasi belum ditetapkan')}
              </Text>
              <Text className="text-xs text-ink-muted">
                {t.hadir + ' mad’u ' + laluan.generasi + ' hadir' + (t.digugur > 0 ? ', ' + t.digugur + ' digugurkan' : '')}
              </Text>
              <View className="flex-row flex-wrap gap-2">
                <Button
                  label="Kehadiran"
                  size="sm"
                  variant="ghost"
                  onPress={() => router.push({ pathname: '/(app)/admin/perkaderan-tamrin', params: { id: t.id } })}
                />
                {canEdit ? <Button label="Sunting jadual" size="sm" variant="ghost" onPress={() => setJadual({ tamrin: t })} /> : null}
              </View>
            </View>
          ))}
        </View>
      )}

      <View className="gap-3">
        <TabBar value={tab} options={tabs} onChange={setTab} />
        <TextField label="Cari nama mad’u" compact value={cari} onChangeText={setCari} autoCapitalize="none" />
        <Text className="text-xs text-ink-muted">
          Setiap yang hadir dikira lulus. Admin boleh menggugurkan kehadiran dengan sebab, dan memulihkannya kemudian.
        </Text>

        {ralatTindakan ? <Notice tone="negative" message={ralatTindakan} /> : null}
        {error ? <Notice tone="negative" message={error} /> : null}

        {loading ? (
          <View className="items-center py-6">
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : kumpulan.length === 0 ? (
          <Text className="py-4 text-center text-sm text-ink-muted">
            {cari.trim() ? 'Tiada nama sepadan.' : tab === 'hadir' ? 'Belum ada yang hadir.' : tab === 'belum' ? 'Semua sudah hadir.' : 'Tiada kehadiran digugurkan.'}
          </Text>
        ) : (
          <Bungkus desktop={desktop}>
          {kumpulan.map(([sekolah, senaraiSekolah]) => (
            <View key={sekolah} className="gap-1">
              <Text className="text-sm font-bold text-ink">{sekolahLabel(sekolah) + ' (' + senaraiSekolah.length + ')'}</Text>
              {senaraiSekolah.map((r) => (
                <View key={r.mad_u_id} className="flex-row flex-wrap items-center gap-x-2 border-t border-line py-2">
                  <View style={{ flex: 1, minWidth: 180 }}>
                    <Text className="text-sm text-ink" numberOfLines={2}>
                      {r.nama}
                    </Text>
                    <Text className="text-xs text-ink-muted" numberOfLines={2}>
                      {kumpulanLabel(r) +
                        (r.hadir && r.tamrin_nama ? '  ·  ' + r.tamrin_nama + ', ' + tarikhPendek(r.tamrin_tarikh) : '') +
                        (r.digugur && r.sebab ? '  ·  Sebab: ' + r.sebab : '')}
                    </Text>
                  </View>
                  {canEdit && r.hadir && r.tamrin_id ? (
                    <Button label="Gugurkan" size="sm" variant="ghost" onPress={() => setGugur(r)} />
                  ) : null}
                  {canEdit && r.digugur ? (
                    <Button label="Pulihkan" size="sm" variant="ghost" loading={sibuk === r.mad_u_id} onPress={() => void pulih(r)} />
                  ) : null}
                </View>
              ))}
            </View>
          ))}
          </Bungkus>
        )}
      </View>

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
      {gugur ? (
        <GugurModal
          row={gugur}
          tahapNama={meta?.nama ?? tahap.jenis}
          onClose={() => setGugur(null)}
          onSaved={() => {
            setGugur(null);
            onChanged();
          }}
        />
      ) : null}
    </View>
  );
}

/** Desktop: senarai panjang diskrol dalam kotak sendiri supaya bahagian di bawahnya (ranking) tidak tertolak jauh. Telefon: mengalir biasa. */
function Bungkus({ desktop, children }: { desktop: boolean; children: ReactNode }) {
  if (desktop) {
    return (
      <ScrollView style={{ maxHeight: 460 }} nestedScrollEnabled>
        <View className="gap-3">{children}</View>
      </ScrollView>
    );
  }
  return <View className="gap-3">{children}</View>;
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
  const [lokasi, setLokasi] = useState(tamrin?.lokasi ?? '');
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
      await jadualkanTamrinLaluan({ generasi: laluan.generasi, jenis: tahap.jenis, tarikh, lokasi, gabung });
      onSaved();
    } catch (caught) {
      setRalat(toMalayErrorVerbose(caught, 'Gagal menyimpan jadual.'));
    } finally {
      setSimpan(false);
    }
  };

  return (
    <FormModal
      visible
      centerOnDesktop
      dismissable={!simpan}
      title={(tamrin ? 'Sunting ' : 'Jadualkan ') + (meta?.nama ?? '') + ' ' + laluan.generasi}
      description="Tamrin dimasukkan ke program tahun tarikh itu. Pilih generasi lain jika tamrin ini digabungkan."
      onClose={onClose}
      footer={<Button label="Simpan jadual" loading={simpan} onPress={() => void hantar()} />}>
      <View className="gap-4">
        {ralat ? <Notice tone="negative" message={ralat} /> : null}
        <DateTimeField label="Tarikh tamrin" mode="date" value={tarikh} onChange={setTarikh} />
        <TextField label="Lokasi (pilihan)" value={lokasi} onChangeText={setLokasi} />
        {pilihan.length > 0 ? (
          <ChipGroup label="Digabungkan dengan generasi" values={gabung} options={pilihan} onChange={setGabung} />
        ) : null}
        <Text className="text-xs text-ink-muted">
          Secara lalai tamrin diadakan berasingan bagi setiap generasi. Hanya satu tamrin sejenis boleh wujud untuk satu generasi.
        </Text>
      </View>
    </FormModal>
  );
}

function GugurModal({
  row,
  tahapNama,
  onClose,
  onSaved,
}: {
  row: LaluanHadirRow;
  tahapNama: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [sebab, setSebab] = useState('');
  const [simpan, setSimpan] = useState(false);
  const [ralat, setRalat] = useState<string | null>(null);

  const hantar = async () => {
    if (!row.tamrin_id) return;
    setSimpan(true);
    setRalat(null);
    try {
      await gugurkanHadir(row.tamrin_id, row.mad_u_id, sebab);
      onSaved();
    } catch (caught) {
      setRalat(toMalayErrorVerbose(caught, 'Gagal menggugurkan kehadiran.'));
    } finally {
      setSimpan(false);
    }
  };

  return (
    <FormModal
      visible
      centerOnDesktop
      dismissable={!simpan}
      title="Gugurkan kehadiran"
      description={row.nama + ' tidak lagi dikira hadir ' + tahapNama + '. Kehadiran boleh dipulihkan kemudian.'}
      onClose={onClose}
      footer={<Button label="Gugurkan" variant="danger" loading={simpan} onPress={() => void hantar()} />}>
      <View className="gap-4">
        {ralat ? <Notice tone="negative" message={ralat} /> : null}
        <TextField
          label="Sebab (wajib)"
          value={sebab}
          onChangeText={setSebab}
          multiline
          maxLength={300}
          placeholder="Contoh: tidak menghabiskan sesi, isu disiplin"
        />
      </View>
    </FormModal>
  );
}
