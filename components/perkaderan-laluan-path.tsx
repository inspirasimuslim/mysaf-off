import { Ionicons } from '@expo/vector-icons';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import {
  bezaHari,
  LALUAN_TAHAP,
  tarikhPendek,
  type Laluan,
  type LaluanJenis,
  type LaluanTahap,
} from '@/lib/perkaderan-laluan';
import { useColors } from '@/lib/theme';

/**
 * Laluan ke Tamrin 3K bagi satu generasi: TAQ -> Tampenor -> QTC -> Kuiz 3K -> SPM -> Tamrin 3K -> Ahli.
 * Desktop melintang, telefon menegak. Gelang di setiap stesen = mad'u yang sudah menyelesaikan tahap itu;
 * landasan antara stesen terisi mengikut berapa ramai yang sudah melepasinya, jadi laluan itu sendiri menunjukkan
 * di mana kohort tersangkut.
 *
 * Ukuran sengaja tetap supaya garis landasan jatuh tepat di tengah gelang: desktop semua graf berpusat pada y = 51,
 * telefon semua graf berpusat pada x = 41.
 */

type Keadaan = 'selesai' | 'berjalan' | 'akan_datang' | 'belum';

const KEADAAN_TEKS: Record<Keadaan, string> = {
  selesai: 'Semua selesai',
  berjalan: 'Telah berlangsung',
  akan_datang: 'Akan datang',
  belum: 'Belum dijadual',
};

// Desktop (lajur): tahap = 8 padding + 1 sempadan + gelang 84 -> pusat 51 dari atas.
const D_PUSAT = 51;
const D_GELANG = 84;
const D_SPM = 52;
const D_MATLAMAT = 64;
// Telefon (baris): rel 60 lebar, padding 10 + sempadan 1 -> pusat x = 41; graf bermula pada y = 11.
const M_REL = 60;
const M_PAD = 10;
const M_PUSAT_X = 41;
const M_ATAS = 11;
const M_GELANG = 60;
const M_SPM = 44;
const M_MATLAMAT = 52;
const TEBAL = 4;

export function keadaanTahap(t: LaluanTahap): Keadaan {
  if (t.jumlah > 0 && t.selesai >= t.jumlah) return 'selesai';
  if (t.status === 'telah_berlangsung') return 'berjalan';
  if (t.status === 'akan_datang') return 'akan_datang';
  return 'belum';
}

/** Nilai yang bergerak dari nilai semasa ke sasaran. Menghormati tetapan "kurangkan gerakan". */
function useTween(target: number, duration = 900): number {
  const [value, setValue] = useState(0);
  const dari = useRef(0);
  useEffect(() => {
    let raf = 0;
    let dibatal = false;
    const jalan = () => {
      const mula = Date.now();
      const asal = dari.current;
      const langkah = () => {
        if (dibatal) return;
        const t = Math.min(1, (Date.now() - mula) / duration);
        const lembut = 1 - Math.pow(1 - t, 3);
        const seterusnya = asal + (target - asal) * lembut;
        dari.current = seterusnya;
        setValue(seterusnya);
        if (t < 1) raf = requestAnimationFrame(langkah);
      };
      raf = requestAnimationFrame(langkah);
    };
    AccessibilityInfo.isReduceMotionEnabled()
      .then((kurang) => {
        if (dibatal) return;
        if (kurang) {
          dari.current = target;
          setValue(target);
        } else jalan();
      })
      .catch(() => {
        if (!dibatal) jalan();
      });
    return () => {
      dibatal = true;
      cancelAnimationFrame(raf);
    };
  }, [target, duration]);
  return value;
}

function Ring({
  size,
  stroke,
  pct,
  warna,
  landasan,
  putus = false,
  children,
}: {
  size: number;
  stroke: number;
  pct: number;
  warna: string;
  landasan: string;
  putus?: boolean;
  children?: ReactNode;
}) {
  const p = useTween(Math.max(0, Math.min(1, pct)));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const tengah = size / 2;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle
          cx={tengah}
          cy={tengah}
          r={r}
          stroke={landasan}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={putus ? [3, 5] : undefined}
        />
        {p > 0.001 ? (
          <Circle
            cx={tengah}
            cy={tengah}
            r={r}
            stroke={warna}
            strokeWidth={stroke}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={[c * p, c]}
            rotation={-90}
            origin={tengah + ', ' + tengah}
          />
        ) : null}
      </Svg>
      {children}
    </View>
  );
}

/** Landasan antara dua stesen: mendatar (desktop) atau menegak (telefon). Mengisi ruang yang diberi. */
function Landasan({ pct, mendatar, warna, landasan }: { pct: number; mendatar: boolean; warna: string; landasan: string }) {
  const p = useTween(Math.max(0, Math.min(1, pct)), 1100);
  if (mendatar) {
    return (
      <View style={{ flex: 1, height: TEBAL, borderRadius: TEBAL, backgroundColor: landasan, overflow: 'hidden' }}>
        <View style={{ width: `${p * 100}%`, height: TEBAL, backgroundColor: warna, borderRadius: TEBAL }} />
      </View>
    );
  }
  return (
    <View style={{ flex: 1, width: TEBAL, borderRadius: TEBAL, backgroundColor: landasan, overflow: 'hidden' }}>
      <View style={{ height: `${p * 100}%`, width: TEBAL, backgroundColor: warna, borderRadius: TEBAL }} />
    </View>
  );
}

type Item =
  | { jenis: 'tahap'; tahap: LaluanTahap; fraksi: number }
  | { jenis: 'spm'; fraksi: number }
  | { jenis: 'matlamat'; fraksi: number };

function bina(laluan: Laluan): Item[] {
  const bahagi = (a: number, b: number) => (b > 0 ? a / b : 0);
  const items: Item[] = [];
  for (const meta of LALUAN_TAHAP) {
    const tahap = laluan.tahap.find((t) => t.jenis === meta.jenis);
    if (!tahap) continue;
    if (meta.jenis === 'tamrin_3k') items.push({ jenis: 'spm', fraksi: bahagi(laluan.layak, laluan.madu) });
    items.push({ jenis: 'tahap', tahap, fraksi: bahagi(tahap.selesai, tahap.jumlah) });
  }
  items.push({ jenis: 'matlamat', fraksi: 0 });
  return items;
}

function ringkasTarikh(t: LaluanTahap): string {
  const pertama = t.tamrin[0];
  if (!pertama) return 'Belum ada tarikh';
  const teks = tarikhPendek(pertama.tarikh) + (pertama.tarikh_dianggar ? ' (anggaran)' : '');
  return t.tamrin.length > 1 ? teks + ' +' + (t.tamrin.length - 1) : teks;
}

function gabunganTahap(t: LaluanTahap): string[] {
  return [...new Set(t.tamrin.flatMap((x) => x.gabungan))].sort();
}

function useWarna() {
  const colors = useColors();
  const warnaKeadaan: Record<Keadaan, string> = {
    selesai: colors.positive,
    berjalan: colors.primary,
    akan_datang: colors.warn,
    belum: colors.inkFaint,
  };
  return { colors, warnaKeadaan };
}

/** Bekas graf: desktop = lajur (graf di atas, teks di bawah); telefon = baris (rel kiri + teks). */
function Susun({ mendatar, atas = 0, children, graf }: { mendatar: boolean; atas?: number; children: ReactNode; graf: ReactNode }) {
  if (mendatar) {
    return (
      <View style={{ alignItems: 'center', gap: 8, paddingTop: atas }}>
        {graf}
        {children}
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 4 }}>
      <View style={{ width: M_REL, alignItems: 'center' }}>{graf}</View>
      <View style={{ flex: 1, paddingTop: 4, gap: 2 }}>{children}</View>
    </View>
  );
}

function TahapNod({
  tahap,
  fraksi,
  mendatar,
  dipilih,
  onPress,
}: {
  tahap: LaluanTahap;
  fraksi: number;
  mendatar: boolean;
  dipilih: boolean;
  onPress: () => void;
}) {
  const { colors, warnaKeadaan } = useWarna();
  const meta = LALUAN_TAHAP.find((t) => t.jenis === tahap.jenis);
  const keadaan = keadaanTahap(tahap);
  const warna = warnaKeadaan[keadaan];
  const saiz = mendatar ? D_GELANG : M_GELANG;
  const gabung = gabunganTahap(tahap);
  // Tamrin 3K ialah matlamat laluan, bukan tahap pilihan walaupun bukan prasyarat dirinya sendiri.
  const pilihan = !tahap.wajib && tahap.jenis !== 'tamrin_3k';
  const rata = mendatar ? 'center' : 'left';

  const label =
    (meta?.nama ?? tahap.jenis) +
    ', ' +
    tahap.selesai +
    ' daripada ' +
    tahap.jumlah +
    ' selesai, ' +
    KEADAAN_TEKS[keadaan].toLowerCase();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: dipilih }}
      onPress={onPress}
      className={`rounded-card border active:opacity-80 ${dipilih ? 'border-primary bg-primary-soft' : 'border-transparent'}`}
      style={{ padding: mendatar ? 8 : M_PAD, width: '100%' }}>
      <Susun
        mendatar={mendatar}
        graf={
          <Ring size={saiz} stroke={mendatar ? 7 : 6} pct={fraksi} warna={warna} landasan={colors.line} putus={pilihan && keadaan === 'belum'}>
            {keadaan === 'selesai' ? (
              <Ionicons name="checkmark" size={mendatar ? 30 : 24} color={warna} />
            ) : (
              <View style={{ alignItems: 'center' }}>
                <Text style={{ color: colors.ink, fontSize: mendatar ? 20 : 16, fontWeight: '800', lineHeight: mendatar ? 22 : 18 }}>
                  {tahap.selesai}
                </Text>
                <Text style={{ color: colors.inkMuted, fontSize: 10, lineHeight: 12 }}>{'/' + tahap.jumlah}</Text>
              </View>
            )}
          </Ring>
        }>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: mendatar ? 'center' : 'flex-start', gap: 6 }}>
          <Text className="text-base font-bold text-ink">{meta?.nama ?? tahap.jenis}</Text>
          {pilihan ? <Text className="text-xs text-ink-muted">pilihan</Text> : null}
        </View>
        <Text style={{ color: warna, fontSize: 12, fontWeight: '700', textAlign: rata }}>{KEADAAN_TEKS[keadaan]}</Text>
        <Text className="text-xs text-ink-muted" style={{ textAlign: rata }}>
          {ringkasTarikh(tahap)}
        </Text>
        {gabung.length > 0 ? (
          <Text className="text-xs text-ink-muted" style={{ textAlign: rata }}>
            {'Bersama ' + gabung.join(', ')}
          </Text>
        ) : null}
      </Susun>
    </Pressable>
  );
}

function SpmNod({ laluan, mendatar }: { laluan: Laluan; mendatar: boolean }) {
  const { colors } = useWarna();
  const saiz = mendatar ? D_SPM : M_SPM;
  const baki = laluan.tarikh_spm ? bezaHari(laluan.hari_ini, laluan.tarikh_spm) : null;
  const sisa = baki === null ? null : baki > 0 ? baki + ' hari lagi' : baki === 0 ? 'Hari ini' : 'Sudah tamat';
  const rata = mendatar ? 'center' : 'left';
  const tarikh = laluan.tarikh_spm
    ? tarikhPendek(laluan.tarikh_spm) + (laluan.tarikh_spm_dianggar ? ' (anggaran)' : '')
    : 'Tarikh belum diputuskan';
  return (
    <View
      accessibilityLabel={'Peperiksaan SPM, ' + tarikh}
      style={{ padding: mendatar ? 4 : M_PAD, borderWidth: 1, borderColor: 'transparent', width: '100%' }}>
      <Susun
        mendatar={mendatar}
        atas={mendatar ? D_PUSAT - 1 - 4 - saiz / 2 : 0}
        graf={
          <View
            style={{
              width: saiz,
              height: saiz,
              borderRadius: saiz / 2,
              borderWidth: 2,
              borderStyle: 'dashed',
              borderColor: colors.inkFaint,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Ionicons name="create-outline" size={mendatar ? 22 : 20} color={colors.inkMuted} />
          </View>
        }>
        <Text className="text-sm font-bold text-ink-muted" style={{ textAlign: rata }}>
          SPM
        </Text>
        <Text className="text-xs text-ink-muted" style={{ textAlign: rata }}>
          {tarikh}
        </Text>
        {sisa ? (
          <Text className="text-xs text-ink-muted" style={{ textAlign: rata }}>
            {sisa}
          </Text>
        ) : null}
      </Susun>
    </View>
  );
}

function MatlamatNod({ laluan, mendatar }: { laluan: Laluan; mendatar: boolean }) {
  const { colors } = useWarna();
  const saiz = mendatar ? D_MATLAMAT : M_MATLAMAT;
  const ada = laluan.lulus_3k > 0;
  const rata = mendatar ? 'center' : 'left';
  return (
    <View
      accessibilityLabel={'Ahli ' + laluan.generasi + ', ' + laluan.lulus_3k + ' lulus Tamrin 3K'}
      style={{ padding: mendatar ? 4 : M_PAD, borderWidth: 1, borderColor: 'transparent', width: '100%' }}>
      <Susun
        mendatar={mendatar}
        atas={mendatar ? D_PUSAT - 1 - 4 - saiz / 2 : 0}
        graf={
          <View
            style={{
              width: saiz,
              height: saiz,
              borderRadius: saiz / 2,
              backgroundColor: ada ? colors.primary : colors.primarySoft,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Ionicons name="ribbon" size={mendatar ? 30 : 26} color={ada ? colors.white : colors.primary} />
          </View>
        }>
        <Text className="text-base font-bold text-ink" style={{ textAlign: rata }}>
          {'Ahli ' + laluan.generasi}
        </Text>
        <Text className="text-xs text-ink-muted" style={{ textAlign: rata }}>
          {laluan.lulus_3k + ' lulus Tamrin 3K'}
        </Text>
      </Susun>
    </View>
  );
}

/**
 * `terpilih` / `onPilih`: tahap yang dibuka butirannya. `butiranTelefon` dipaparkan terus di bawah stesen terpilih pada
 * telefon (di sebelah landasan); pada desktop pemanggil memaparkannya sendiri di bawah laluan.
 */
export function LaluanPath({
  laluan,
  desktop,
  terpilih,
  onPilih,
  butiranTelefon,
}: {
  laluan: Laluan;
  desktop: boolean;
  terpilih: LaluanJenis | null;
  onPilih: (jenis: LaluanJenis) => void;
  butiranTelefon?: ReactNode;
}) {
  const { colors, warnaKeadaan } = useWarna();
  const [lebar, setLebar] = useState(0);
  const items = bina(laluan);

  const warnaLandasan = (item: Item): string => (item.jenis === 'tahap' ? warnaKeadaan[keadaanTahap(item.tahap)] : colors.primary);

  if (desktop) {
    // Lebar bekas diukur; kandungan diberi lebar tetap (sekurang-kurangnya 832) supaya teks stesen membungkus, bukan melebarkan laluan.
    // Stesen berlebar tetap, landasan menyerap baki ruang.
    return (
      <View onLayout={(e) => setLebar(e.nativeEvent.layout.width)} style={{ width: '100%' }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ width: Math.max(832, lebar), flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 4 }}>
          {items.map((item, i) => {
            const akhir = i === items.length - 1;
            const kunci = item.jenis === 'tahap' ? item.tahap.jenis : item.jenis;
            return (
              <Fragment key={kunci}>
                <View style={{ width: item.jenis === 'tahap' ? 112 : 88 }}>
                  {item.jenis === 'tahap' ? (
                    <TahapNod
                      tahap={item.tahap}
                      fraksi={item.fraksi}
                      mendatar
                      dipilih={terpilih === item.tahap.jenis}
                      onPress={() => onPilih(item.tahap.jenis)}
                    />
                  ) : item.jenis === 'spm' ? (
                    <SpmNod laluan={laluan} mendatar />
                  ) : (
                    <MatlamatNod laluan={laluan} mendatar />
                  )}
                </View>
                {akhir ? null : (
                  // Semua graf berpusat pada D_PUSAT (+4 padding bekas); landasan separuh tebalnya di atas garis itu.
                  <View style={{ flex: 1, minWidth: 16, marginTop: D_PUSAT + 4 - TEBAL / 2 }}>
                    <Landasan mendatar pct={item.fraksi} warna={warnaLandasan(item)} landasan={colors.line} />
                  </View>
                )}
              </Fragment>
            );
          })}
        </View>
      </ScrollView>
      </View>
    );
  }

  return (
    <View>
      {items.map((item, i) => {
        const akhir = i === items.length - 1;
        const kunci = item.jenis === 'tahap' ? item.tahap.jenis : item.jenis;
        const dibuka = item.jenis === 'tahap' && terpilih === item.tahap.jenis;
        const grafTinggi = item.jenis === 'tahap' ? M_GELANG : item.jenis === 'spm' ? M_SPM : M_MATLAMAT;
        return (
          <View key={kunci} style={{ paddingBottom: 6 }}>
            {item.jenis === 'tahap' ? (
              <TahapNod tahap={item.tahap} fraksi={item.fraksi} mendatar={false} dipilih={dibuka} onPress={() => onPilih(item.tahap.jenis)} />
            ) : item.jenis === 'spm' ? (
              <SpmNod laluan={laluan} mendatar={false} />
            ) : (
              <MatlamatNod laluan={laluan} mendatar={false} />
            )}
            {akhir ? null : (
              // Dari bawah graf stesen ini hingga atas graf stesen seterusnya, melintasi sebelah kiri butiran yang dibuka.
              <View
                pointerEvents="none"
                style={{ position: 'absolute', left: M_PUSAT_X - TEBAL / 2, top: M_ATAS + grafTinggi + 3, bottom: -(M_ATAS - 3), width: TEBAL }}>
                <Landasan mendatar={false} pct={item.fraksi} warna={warnaLandasan(item)} landasan={colors.line} />
              </View>
            )}
            {dibuka && butiranTelefon ? <View style={{ marginLeft: M_PUSAT_X + 14, marginTop: 6 }}>{butiranTelefon}</View> : null}
          </View>
        );
      })}
    </View>
  );
}
