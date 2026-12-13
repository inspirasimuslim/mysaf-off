import { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormModal } from '@/components/ui/form-modal';
import { LoadingScreen } from '@/components/ui/loading-screen';
import { toMalayErrorVerbose } from '@/lib/errors';
import { fetchMembersForPicker } from '@/lib/members';
import { fetchAttendanceCandidates, fetchSession, fetchSessionPencatat, fetchSessionTetamu, type AttendanceCandidate, type SessionTetamu } from '@/lib/perkaderan';
import { fetchSilibus } from '@/lib/perkaderan-program';
import type { UsrahSession } from '@/types/database';

type Props = {
  /** Sesi yang dibuka; `null` = tutup. */
  sesiId: string | null;
  /** Cth "T4 K1 · SMKA FALAHIAH". */
  tajuk: string;
  /** Nama pendek naqib kumpulan. */
  naqib: string[];
  /** Kod yang dipaparkan dalam jadual (cth "F2"); `dikesan` = diteka daripada tajuk, bukan ditulis naqib. */
  kod?: string;
  dikesan?: boolean;
  /** Kod tulisan naqib yang diganti kerana tidak sepadan dengan tajuk. */
  ditulis?: string | null;
  /** Penerangan kod (cth kod berawalan diutamakan atau tajuk diajar awal). */
  catatan?: string | null;
  /** Baris silibus yang padan dengan kod (sesi tanpa silibus dipilih). */
  padanan?: string[];
  /** Bila diberi, butang Sunting sesi dipaparkan (hanya untuk yang berhak); sheet ditutup dahulu oleh pemanggil. */
  onSunting?: () => void;
  onClose: () => void;
};

type Data = {
  session: UsrahSession;
  silibus: string[];
  roster: AttendanceCandidate[] | null;
  /** Senarai mad'u aktif kumpulan SEKARANG — untuk sesi lama yang hanya merekod bilangan hadir. */
  madu: string[];
  tetamu: SessionTetamu[];
  /** Naqib yang HADIR pada sesi ini: pencatat sesi + rakan naqib yang ditanda hadir (sesi lama). Kosong = tidak direkod. */
  naqibHadir: string[];
};

function tarikhPenuh(value: string): string {
  const d = new Date(value + 'T00:00:00');
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString('ms-MY', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function tarikhPendek(value: string): string {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString('ms-MY', { day: 'numeric', month: 'short', year: 'numeric' });
}

async function muat(id: string): Promise<Data> {
  const [session, silibusRows] = await Promise.all([fetchSession(id), fetchSilibus()]);
  if (!session) throw new Error('Sesi tidak dijumpai.');
  // Sesi import lama hanya ada bilangan hadir/jumlah (tiada senarai nama).
  const rekodSahaja = session.jumlah_rekod != null && session.hadir_rekod != null;
  const [pencatat, ahliPicker] = await Promise.all([
    fetchSessionPencatat(session.group_id).catch(() => ({}) as Record<string, string>),
    session.partner_naqib_member_id && session.partner_naqib_hadir ? fetchMembersForPicker().catch(() => []) : Promise.resolve([]),
  ]);
  const naqibHadir = [
    pencatat[session.id],
    session.partner_naqib_member_id && session.partner_naqib_hadir ? ahliPicker.find((a) => a.id === session.partner_naqib_member_id)?.full_name : undefined,
  ].filter((n, i, arr): n is string => Boolean(n) && arr.indexOf(n) === i);
  const [roster, madu, tetamu] = await Promise.all([
    rekodSahaja ? Promise.resolve(null) : fetchAttendanceCandidates(session.group_id, session.id),
    rekodSahaja
      ? fetchAttendanceCandidates(session.group_id, null).then((r) => r.map((x) => x.nama).sort((a, b) => a.localeCompare(b)))
      : Promise.resolve([] as string[]),
    fetchSessionTetamu(session.id).catch(() => [] as SessionTetamu[]),
  ]);
  const silibus = (session.silibus_ids ?? [])
    .map((sid) => silibusRows.find((r) => r.id === sid))
    .filter((r): r is NonNullable<typeof r> => Boolean(r))
    .map((r) => 'F' + r.urutan + ' · ' + r.tajuk);
  return { session, silibus, roster, madu, tetamu, naqibHadir };
}

function Baris({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row items-start gap-3">
      <Text className="w-20 text-xs text-ink-muted">{label}</Text>
      <Text className="flex-1 text-sm text-ink">{value}</Text>
    </View>
  );
}

function Senarai({ judul, nama, muted = false }: { judul: string; nama: string[]; muted?: boolean }) {
  return (
    <View className="gap-1">
      <Text className="text-xs font-semibold text-ink-muted">{judul + ' (' + nama.length + ')'}</Text>
      {nama.length === 0 ? (
        <Text className="text-sm text-ink-faint">Tiada.</Text>
      ) : (
        nama.map((n, i) => (
          <View key={i + n} className="flex-row gap-2">
            <Text className="w-6 text-xs text-ink-faint">{i + 1}</Text>
            <Text className={'flex-1 text-sm ' + (muted ? 'text-ink-muted' : 'text-ink')}>{n}</Text>
          </View>
        ))
      )}
    </View>
  );
}

/** Isi helaian — dipasang semula (`key`) bagi setiap sesi supaya keadaan muat tidak perlu ditetapkan dalam effect. */
function Isi({
  sesiId,
  naqib,
  kod,
  dikesan,
  ditulis,
  catatan,
  padanan,
}: {
  sesiId: string;
  naqib: string[];
  kod?: string;
  dikesan?: boolean;
  ditulis?: string | null;
  catatan?: string | null;
  padanan?: string[];
}) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    muat(sesiId)
      .then((d) => active && setData(d))
      .catch((caught) => active && setError(toMalayErrorVerbose(caught, 'Gagal memuatkan butiran sesi.')));
    return () => {
      active = false;
    };
  }, [sesiId]);

  const hadir = useMemo(() => (data?.roster ?? []).filter((r) => r.hadir).map((r) => r.nama), [data]);
  const tidakHadir = useMemo(() => (data?.roster ?? []).filter((r) => !r.hadir).map((r) => r.nama), [data]);

  if (error) return <Text className="text-sm text-negative">{error}</Text>;
  if (!data) return <LoadingScreen />;

  const { session, silibus, roster, madu, tetamu, naqibHadir } = data;
  const masa = [session.masa_mula, session.masa_tamat].map((m) => (m ?? '').slice(0, 5)).filter(Boolean).join(' – ');
  const rekodSahaja = roster === null;

  return (
    <View className="gap-3">
      <View className="flex-row flex-wrap items-center gap-2">
        <Badge label={session.jenis === 'bonding' ? 'Bonding' : 'Fikrah'} tone={session.jenis === 'bonding' ? 'neutral' : 'positive'} />
        <Text className="flex-1 text-sm font-semibold text-ink">{tarikhPenuh(session.session_date)}</Text>
      </View>

      <View className="gap-1.5">
        {naqib.length > 0 ? <Baris label="Naqib kumpulan" value={naqib.join(', ')} /> : null}
        <Baris label="Naqib hadir" value={naqibHadir.length > 0 ? naqibHadir.join(', ') : 'Tidak direkod'} />
        {session.location_text ? <Baris label="Tempat" value={session.location_text} /> : null}
        {masa ? <Baris label="Masa" value={masa} /> : null}
        {silibus.map((s) => (
          <Baris key={s} label="Silibus" value={s} />
        ))}
        {(padanan ?? []).map((p) => (
          <Baris key={p} label="Silibus" value={p + ' (padanan kod)'} />
        ))}
        {kod ? (
          <Baris
            label="Kod"
            value={
              kod +
              (catatan
                ? ' — ' + catatan + (ditulis ? ' (naqib tulis ' + ditulis + ')' : '')
                : dikesan
                  ? ' — diambil daripada tajuk' + (ditulis ? ' (naqib tulis ' + ditulis + ')' : '')
                  : '')
            }
          />
        ) : null}
        {session.topik ? <Baris label="Tajuk" value={session.topik} /> : null}
        {session.refleksi ? <Baris label="Ulasan" value={session.refleksi} /> : null}
        <Baris label="Direkod" value={tarikhPendek(session.created_at)} />
      </View>

      <View className="gap-2 border-t border-line pt-3">
        {rekodSahaja ? (
          <>
            <Text className="text-sm font-semibold text-ink">
              Kehadiran: {session.hadir_rekod}/{session.jumlah_rekod} mad&apos;u
            </Text>
            <Text className="text-xs text-ink-muted">
              Laporan lama hanya merekod bilangan hadir — nama yang hadir pada sesi ini tidak disimpan. Di bawah ialah senarai mad&apos;u kumpulan sekarang.
            </Text>
            <Senarai judul="Mad'u kumpulan" nama={madu} />
          </>
        ) : (
          <>
            <Text className="text-sm font-semibold text-ink">
              Kehadiran: {hadir.length}/{hadir.length + tidakHadir.length} mad&apos;u
            </Text>
            <Senarai judul="Hadir" nama={hadir} />
            <Senarai judul="Tidak hadir" nama={tidakHadir} muted />
          </>
        )}
        {tetamu.length > 0 ? <Senarai judul="Tetamu" nama={tetamu.map((t) => t.nama)} /> : null}
      </View>
    </View>
  );
}

/** Butiran satu sesi usrah (view-only): tarikh, tempat, silibus, ulasan, senarai mad'u hadir / tidak hadir. */
export function SesiSheet({ sesiId, tajuk, naqib, kod, dikesan, ditulis, catatan, padanan, onSunting, onClose }: Props) {
  return (
    <FormModal
      visible={sesiId !== null}
      title={tajuk}
      description="Butiran sesi usrah"
      onClose={onClose}
      footer={onSunting && sesiId ? <Button label="Sunting sesi" variant="secondary" onPress={onSunting} /> : undefined}>
      {sesiId ? <Isi key={sesiId} sesiId={sesiId} naqib={naqib} kod={kod} dikesan={dikesan} ditulis={ditulis} catatan={catatan} padanan={padanan} /> : null}
    </FormModal>
  );
}
