import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';

import { LaluanButiran } from '@/components/perkaderan-laluan-detail';
import { keadaanTahap, LaluanPath } from '@/components/perkaderan-laluan-path';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChipGroup } from '@/components/ui/chip-group';
import { FormModal } from '@/components/ui/form-modal';
import { Notice } from '@/components/ui/notice';
import { OptionalDateField } from '@/components/ui/optional-date-field';
import { TextField } from '@/components/ui/text-field';
import { ToggleRow } from '@/components/ui/toggle-row';
import { toMalayErrorVerbose } from '@/lib/errors';
import {
  bezaHari,
  fetchLaluan,
  fetchLaluanRanking,
  fetchLaluanSenarai,
  generasiBerikutnya,
  LALUAN_TAHAP,
  simpanLaluan,
  tahapNama,
  tarikhPendek,
  type Laluan,
  type LaluanJenis,
  type LaluanRankingRow,
  type LaluanSenaraiRow,
} from '@/lib/perkaderan-laluan';
import { sekolahLabel } from '@/lib/perkaderan-program';
import { useColors } from '@/lib/theme';
import { useIsDesktop } from '@/lib/use-desktop';

function tingkatanTeks(n: number): string {
  if (n >= 6) return 'Selepas Ting. 5';
  if (n <= 0) return 'Belum Ting. 1';
  return 'Ting. ' + n;
}

/** Tahap pertama yang belum disiapkan semua mad'u (selain yang pilihan) - titik semasa laluan. */
function tahapSemasa(laluan: Laluan): LaluanJenis | null {
  const belum = laluan.tahap.find((t) => t.wajib && keadaanTahap(t) !== 'selesai');
  return (belum ?? laluan.tahap.find((t) => t.wajib) ?? laluan.tahap[0])?.jenis ?? null;
}

/** Tamrin terdekat yang tarikhnya sudah pasti dan belum berlalu. */
function tamrinSeterusnya(laluan: Laluan): { nama: string; tarikh: string; baki: number } | null {
  let terdekat: { nama: string; tarikh: string; baki: number } | null = null;
  for (const tahap of laluan.tahap) {
    for (const t of tahap.tamrin) {
      if (t.tarikh_dianggar || t.tarikh < laluan.hari_ini) continue;
      if (!terdekat || t.tarikh < terdekat.tarikh) {
        terdekat = { nama: t.nama, tarikh: t.tarikh, baki: bezaHari(laluan.hari_ini, t.tarikh) };
      }
    }
  }
  return terdekat;
}

/**
 * Laluan ke Tamrin 3K ikut generasi (migration 199): suis generasi, laluan tahap demi tahap, butiran hadir / belum / digugur,
 * ranking semasa dan tetapan. Hanya admin Lajnah Perkaderan / Super Admin (RPC menolak orang lain); `canEdit` membuka tindakan tulis.
 */
export function LaluanPanels({ canEdit }: { canEdit: boolean }) {
  const desktop = useIsDesktop();
  const colors = useColors();

  const [senarai, setSenarai] = useState<LaluanSenaraiRow[]>([]);
  const [generasi, setGenerasi] = useState<string | null>(null);
  const [laluan, setLaluan] = useState<Laluan | null>(null);
  // Pilihan pengguna diikat pada generasinya; selagi belum memilih, tahap semasa laluan dibuka.
  const [pilihan, setPilihan] = useState<{ gen: string; jenis: LaluanJenis | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tetapan, setTetapan] = useState<{ baharu: boolean } | null>(null);

  const muatSenarai = useCallback(async (pilih?: string) => {
    try {
      const rows = await fetchLaluanSenarai();
      setSenarai(rows);
      setGenerasi((semasa) => {
        if (pilih && rows.some((r) => r.generasi === pilih)) return pilih;
        if (semasa && rows.some((r) => r.generasi === semasa)) return semasa;
        return (rows.find((r) => r.aktif && r.madu > 0) ?? rows[0])?.generasi ?? null;
      });
      setError(null);
    } catch (caught) {
      setError(toMalayErrorVerbose(caught, 'Gagal memuatkan senarai laluan.'));
      setLoading(false);
    }
  }, []);

  const muatLaluan = useCallback(async (gen: string) => {
    try {
      setLaluan(await fetchLaluan(gen));
      setError(null);
    } catch (caught) {
      setError(toMalayErrorVerbose(caught, 'Gagal memuatkan laluan.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void muatSenarai();
  }, [muatSenarai]);

  useEffect(() => {
    if (generasi) void muatLaluan(generasi);
  }, [generasi, muatLaluan]);

  const muatSemula = useCallback(() => {
    void muatSenarai();
    if (generasi) void muatLaluan(generasi);
  }, [generasi, muatSenarai, muatLaluan]);

  const terpilih: LaluanJenis | null = laluan ? (pilihan && pilihan.gen === laluan.generasi ? pilihan.jenis : tahapSemasa(laluan)) : null;
  const tahapTerpilih = laluan?.tahap.find((t) => t.jenis === terpilih) ?? null;
  const seterusnya = laluan ? tamrinSeterusnya(laluan) : null;

  const butiran =
    laluan && tahapTerpilih ? (
      <LaluanButiran laluan={laluan} tahap={tahapTerpilih} senarai={senarai} canEdit={canEdit} onChanged={muatSemula} />
    ) : null;

  const togol = (jenis: LaluanJenis) => {
    if (laluan) setPilihan({ gen: laluan.generasi, jenis: terpilih === jenis ? null : jenis });
  };

  return (
    <View style={{ width: '100%', gap: 16 }}>
      <View className="rounded-card border border-line bg-surface p-card" style={{ gap: 12 }}>
        <View className="flex-row flex-wrap items-start justify-between gap-2">
          <View style={{ flexShrink: 1 }}>
            <Text className="text-base font-bold text-ink">Laluan ke Tamrin 3K</Text>
            <Text className="mt-0.5 text-xs text-ink-muted">
              Pilih generasi yang sedang berjalan. Setiap generasi melalui TAQ, Tampenor dan QTC sebelum Tamrin 3K.
            </Text>
          </View>
          {canEdit ? <Button label="Tetapan" size="sm" variant="secondary" onPress={() => setTetapan({ baharu: false })} /> : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
          {senarai.map((row) => {
            const aktifPilihan = row.generasi === generasi;
            return (
              <Pressable
                key={row.generasi}
                accessibilityRole="tab"
                accessibilityState={{ selected: aktifPilihan }}
                accessibilityLabel={row.generasi + ', ' + tingkatanTeks(row.tingkatan_semasa) + ', ' + row.madu + ' mad’u' + (row.aktif ? '' : ', tidak aktif')}
                onPress={() => setGenerasi(row.generasi)}
                className={`rounded-card border px-4 py-2 active:opacity-70 ${aktifPilihan ? 'border-primary bg-primary' : 'border-line bg-surface'}`}
                style={{ minWidth: 112, opacity: row.aktif || aktifPilihan ? 1 : 0.6 }}>
                <View className="flex-row items-center gap-2">
                  <View
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: row.aktif ? (aktifPilihan ? colors.white : colors.positive) : colors.inkFaint,
                    }}
                  />
                  <Text className={`text-lg font-extrabold ${aktifPilihan ? 'text-white' : 'text-ink'}`}>{row.generasi}</Text>
                </View>
                <Text className={`text-xs ${aktifPilihan ? 'text-white' : 'text-ink-muted'}`}>
                  {tingkatanTeks(row.tingkatan_semasa) + ' · ' + row.madu + ' mad’u'}
                </Text>
                {!row.aktif ? <Text className={`text-xs ${aktifPilihan ? 'text-white' : 'text-ink-muted'}`}>Tidak aktif</Text> : null}
              </Pressable>
            );
          })}
          {canEdit ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tambah laluan generasi baharu"
              onPress={() => setTetapan({ baharu: true })}
              className="items-center justify-center rounded-card border border-dashed border-line px-4 py-2 active:opacity-70"
              style={{ minWidth: 96 }}>
              <Text className="text-sm font-semibold text-primary">+ Laluan</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </View>

      {error ? <Notice tone="negative" message={error} /> : null}

      {loading && !laluan ? (
        <View className="items-center py-10">
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : null}

      {!loading && senarai.length === 0 && !error ? (
        <Notice tone="info" message={'Belum ada laluan didaftarkan.' + (canEdit ? ' Tekan "+ Laluan" untuk menambah generasi.' : '')} />
      ) : null}

      {laluan ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            <Kad nilai={String(laluan.madu)} label={'mad’u ' + laluan.generasi} nota={laluan.sekolah.map((s) => sekolahLabel(s.sekolah) + ' ' + s.madu).join(' · ')} />
            <Kad nilai={String(laluan.layak)} label="layak ke Tamrin 3K" nota={'Lengkap ' + laluan.prasyarat.map(tahapNama).join(', ')} />
            <Kad nilai={String(laluan.lulus_3k)} label="lulus Tamrin 3K" nota={laluan.lulus_3k > 0 ? 'Layak dilantik ahli' : 'Belum ada'} />
            <Kad nilai={tingkatanTeks(laluan.tingkatan_semasa).replace('Ting. ', 'T')} label="tingkatan semasa" nota="Mengikut tahun ini" />
          </View>

          {seterusnya || laluan.catatan || !laluan.aktif ? (
            <View style={{ gap: 8 }}>
              {!laluan.aktif ? <Notice tone="warn" message={'Laluan ' + laluan.generasi + ' ditanda tidak aktif.'} /> : null}
              {seterusnya ? (
                <Notice
                  tone="info"
                  message={
                    'Seterusnya: ' +
                    seterusnya.nama +
                    ' pada ' +
                    tarikhPendek(seterusnya.tarikh) +
                    (seterusnya.baki > 0 ? ' (' + seterusnya.baki + ' hari lagi)' : seterusnya.baki === 0 ? ' (hari ini)' : '')
                  }
                />
              ) : null}
              {laluan.catatan ? <Notice tone="info" message={'Catatan: ' + laluan.catatan} /> : null}
            </View>
          ) : null}

          <View className="rounded-card border border-line bg-surface p-card">
            <LaluanPath laluan={laluan} desktop={desktop} terpilih={terpilih} onPilih={togol} butiranTelefon={butiran} />
            {terpilih === null ? <Text className="mt-2 text-center text-xs text-ink-muted">Ketik satu tahap untuk melihat tamrin dan butang Kehadiran.</Text> : null}
          </View>

          {desktop ? butiran : null}

          <LaluanRanking laluan={laluan} />
        </>
      ) : null}

      {tetapan ? (
        <TetapanModal
          laluan={tetapan.baharu ? null : laluan}
          senarai={senarai}
          onClose={() => setTetapan(null)}
          onSaved={(gen) => {
            setTetapan(null);
            void muatSenarai(gen);
            if (gen === generasi) void muatLaluan(gen);
          }}
        />
      ) : null}
    </View>
  );
}

function Kad({ nilai, label, nota }: { nilai: string; label: string; nota?: string }) {
  return (
    <View className="rounded-card border border-line bg-surface p-3" style={{ flexGrow: 1, flexBasis: 150, minWidth: 140 }}>
      <Text className="text-2xl font-extrabold text-ink">{nilai}</Text>
      <Text className="text-sm font-semibold text-ink">{label}</Text>
      {nota ? (
        <Text className="mt-0.5 text-xs text-ink-muted" numberOfLines={2}>
          {nota}
        </Text>
      ) : null}
    </View>
  );
}

function Pil({ label, ok }: { label: string; ok: boolean }) {
  return (
    <View className={`rounded-pill px-2 py-0.5 ${ok ? 'bg-positive-soft' : 'bg-background'}`}>
      <Text className={`text-xs font-semibold ${ok ? 'text-positive' : 'text-ink-muted'}`}>{label}</Text>
    </View>
  );
}

/** Pangkat bersaing biasa: mata sama = pangkat sama, pangkat seterusnya melompat. */
function beriPangkat(rows: LaluanRankingRow[]): (LaluanRankingRow & { pangkat: number })[] {
  let sebelum: number | null = null;
  let pangkat = 0;
  return rows.map((r, i) => {
    if (r.mata !== sebelum) {
      pangkat = i + 1;
      sebelum = r.mata;
    }
    return { ...r, pangkat };
  });
}

function LaluanRanking({ laluan }: { laluan: Laluan }) {
  const colors = useColors();
  const [rows, setRows] = useState<LaluanRankingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [semua, setSemua] = useState(false);

  useEffect(() => {
    let batal = false;
    setLoading(true);
    fetchLaluanRanking(laluan.generasi)
      .then((r) => {
        if (!batal) {
          setRows(r);
          setError(null);
        }
      })
      .catch((caught) => {
        if (!batal) setError(toMalayErrorVerbose(caught, 'Gagal memuatkan ranking.'));
      })
      .finally(() => {
        if (!batal) setLoading(false);
      });
    return () => {
      batal = true;
    };
  }, [laluan]);

  const berpangkat = useMemo(() => beriPangkat(rows), [rows]);
  const dipapar = semua ? berpangkat : berpangkat.slice(0, 10);

  return (
    <View className="gap-3 rounded-card border border-line bg-surface p-card">
      <View>
        <Text className="text-base font-bold text-ink">{'Ranking semasa ' + laluan.generasi}</Text>
        <Text className="mt-0.5 text-xs text-ink-muted">
          1 usrah dihadiri, TAQ, Tampenor dan QTC masing-masing bernilai 1 mata. Kehadiran tamrin merentas tahun dikira.
        </Text>
      </View>
      {error ? <Notice tone="negative" message={error} /> : null}
      {loading ? (
        <ActivityIndicator color={colors.primary} />
      ) : dipapar.length === 0 ? (
        <Text className="py-3 text-center text-sm text-ink-muted">Belum ada mad’u dalam laluan ini.</Text>
      ) : (
        dipapar.map((r) => (
          <View key={r.mad_u_id} className="flex-row items-center gap-3 border-t border-line pt-2">
            <Text className="text-ink-muted" style={{ width: 28, textAlign: 'right', fontWeight: '700' }}>
              {r.pangkat}
            </Text>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text className="text-sm font-semibold text-ink" numberOfLines={2}>
                {r.nama}
              </Text>
              <Text className="text-xs text-ink-muted" numberOfLines={1}>
                {sekolahLabel(r.sekolah) + (r.no_kumpulan ? ' · K' + r.no_kumpulan : '') + ' · usrah ' + r.usrah_hadir + '/' + r.usrah_jumlah}
              </Text>
              <View className="mt-1 flex-row flex-wrap items-center gap-1">
                <Pil label="TAQ" ok={r.taq} />
                <Pil label="Tampenor" ok={r.tampenor} />
                <Pil label="QTC" ok={r.qtc} />
                {r.layak ? <Badge label="Layak" tone="positive" /> : null}
              </View>
            </View>
            <Text className="text-lg font-extrabold text-ink">{r.mata}</Text>
          </View>
        ))
      )}
      {berpangkat.length > 10 ? (
        <Button label={semua ? 'Tunjuk 10 teratas' : 'Tunjuk semua (' + berpangkat.length + ')'} size="sm" variant="ghost" onPress={() => setSemua((v) => !v)} />
      ) : null}
    </View>
  );
}

function TetapanModal({
  laluan,
  senarai,
  onClose,
  onSaved,
}: {
  laluan: Laluan | null;
  senarai: LaluanSenaraiRow[];
  onClose: () => void;
  onSaved: (generasi: string) => void;
}) {
  const baharu = laluan === null;
  const [gen, setGen] = useState(laluan?.generasi ?? generasiBerikutnya(senarai));
  const [aktif, setAktif] = useState(laluan?.aktif ?? true);
  const [spm, setSpm] = useState(laluan?.tarikh_spm ?? '');
  const [dianggar, setDianggar] = useState(laluan?.tarikh_spm_dianggar ?? true);
  const [prasyarat, setPrasyarat] = useState<LaluanJenis[]>(laluan?.prasyarat ?? ['taq', 'tampenor', 'qtc']);
  const [catatan, setCatatan] = useState(laluan?.catatan ?? '');
  const [simpan, setSimpan] = useState(false);
  const [ralat, setRalat] = useState<string | null>(null);

  const hantar = async () => {
    const kod = gen.trim().toLowerCase();
    setSimpan(true);
    setRalat(null);
    try {
      await simpanLaluan({
        generasi: kod,
        aktif,
        tarikh_spm: spm || null,
        tarikh_spm_dianggar: dianggar,
        catatan,
        prasyarat,
      });
      onSaved(kod);
    } catch (caught) {
      setRalat(toMalayErrorVerbose(caught, 'Gagal menyimpan tetapan laluan.'));
    } finally {
      setSimpan(false);
    }
  };

  return (
    <FormModal
      visible
      centerOnDesktop
      dismissable={!simpan}
      title={baharu ? 'Laluan generasi baharu' : 'Tetapan laluan ' + (laluan?.generasi ?? '')}
      description="Mad’u dimasukkan ke laluan secara automatik: generasi diterbitkan daripada tingkatan dan tahun kumpulan mereka."
      onClose={onClose}
      footer={<Button label="Simpan tetapan" loading={simpan} onPress={() => void hantar()} />}>
      <View className="gap-4">
        {ralat ? <Notice tone="negative" message={ralat} /> : null}
        {baharu ? <TextField label="Kod generasi" value={gen} onChangeText={setGen} autoCapitalize="none" placeholder="contoh: i31" /> : null}
        <ToggleRow
          icon="pulse-outline"
          title="Laluan sedang berjalan"
          subtitle="Matikan bagi generasi yang tidak lagi dipantau"
          value={aktif}
          onValueChange={setAktif}
        />
        <OptionalDateField label="Tarikh SPM (kosongkan jika belum diputuskan)" value={spm} onChange={setSpm} />
        {spm ? (
          <ToggleRow
            icon="help-circle-outline"
            title="Tarikh SPM masih anggaran"
            subtitle="Dipaparkan sebagai (anggaran) pada laluan"
            value={dianggar}
            onValueChange={setDianggar}
          />
        ) : null}
        <ChipGroup
          label="Tahap yang wajib sebelum layak ke Tamrin 3K"
          values={prasyarat}
          options={LALUAN_TAHAP.map((t) => ({ value: t.jenis, label: t.nama }))}
          onChange={setPrasyarat}
        />
        <TextField label="Catatan (pilihan)" value={catatan} onChangeText={setCatatan} multiline maxLength={500} />
      </View>
    </FormModal>
  );
}
