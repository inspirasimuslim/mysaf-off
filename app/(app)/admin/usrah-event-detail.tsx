import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { EventExtraInfoEditor } from '@/components/event-extra-info-editor';
import { EventQrCard } from '@/components/event-qr-card';
import { ZoomablePoster } from '@/components/zoomable-poster';
import { useIsDesktop } from '@/lib/use-desktop';
import { LocationPicker } from '@/components/location-picker';
import { SaveShareButtons } from '@/components/save-share-buttons';
import { ScreenHeader } from '@/components/screen-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DateTimeField } from '@/components/ui/date-time-field';
import { EmptyState } from '@/components/ui/empty-state';
import { FormModal } from '@/components/ui/form-modal';
import { LoadingScreen } from '@/components/ui/loading-screen';
import { Notice } from '@/components/ui/notice';
import { PickerField } from '@/components/ui/picker-field';
import { Screen } from '@/components/ui/screen';
import { SectionTitle } from '@/components/ui/section-title';
import { Segmented } from '@/components/ui/segmented';
import { StepperField } from '@/components/ui/stepper-field';
import { TextField } from '@/components/ui/text-field';
import { ToggleRow } from '@/components/ui/toggle-row';
import { EventNotificationToggles, EVENT_NOTI_DEFAULT, type EventNotiValue } from '@/components/event-notification-toggles';
import { ToastBanner } from '@/components/ui/toast';
import { useProgramAccess, useUsrahKawasanAccess } from '@/lib/department-access';
import { toMalayError } from '@/lib/errors';
import {
  EMPTY_EXTRA_DRAFT,
  draftFromInfo,
  fetchEventExtraInfo,
  saveEventExtraInfo,
  type ExtraInfoDraft,
} from '@/lib/event-extra-info';
import { deliveryMessage, type DeliveryMode } from '@/lib/file-delivery';
import { pickImage } from '@/lib/image-upload';
import { useGoBack } from '@/lib/navigation';
import { downloadRsvpList, fetchRsvpSummary, type RsvpSummary } from '@/lib/rsvp';
import { fetchUsrahEvent, updateUsrahEvent, uploadEventPoster } from '@/lib/usrah-events';
import {
  EVENT_MODE_LABEL,
  EVENT_MODE_OPTIONS,
  EVENT_TYPE_LABEL,
  MONTH_NAMES,
  MONTH_OPTIONS,
  USRAH_EVENT_STATUS_LABEL,
  dateRangeLabel,
  timeLabel,
  timeRangeLabel,
  usrahEventStatus,
  type EventMode,
  type UsrahEvent,
} from '@/types/database';
import { fmtDateTime } from '@/lib/format-date';

type Banner = { tone: 'positive' | 'info' | 'negative'; message: string } | null;

const STATUS_TONE = { aktif: 'positive', tamat: 'neutral', nonaktif: 'warn' } as const;

export default function UsrahEventDetailScreen() {
  const goBack = useGoBack();
  const router = useRouter();
  /**
   * `posterError` / `extraError`: dihantar oleh skrin cipta bila acara tercipta tetapi poster
   * (atau maklumat tambahan) gagal disimpan.
   */
  const isWide = useIsDesktop();
  const { id, posterError, extraError } = useLocalSearchParams<{ id?: string; posterError?: string; extraError?: string }>();
  /*
    Kebenaran diambil daripada KEDUA-DUA department kerana skrin ini melayan
    kedua-dua jenis acara, dan baris yang dimuatkan sendiri yang menentukan yang
    mana terpakai. RLS sudah menghalang bacaan silang jenis, jadi semakan di sini
    hanya menentukan sama ada butang sunting dipapar.
  */
  const usrahAccess = useUsrahKawasanAccess();
  const programAccess = useProgramAccess();
  const accessLoading = usrahAccess.loading || programAccess.loading;
  const canView = usrahAccess.canView || programAccess.canView;

  const [event, setEvent] = useState<UsrahEvent | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<Banner>(null);
  const [busy, setBusy] = useState(false);

  // --- Maklumat tambahan (penerangan + poster lain) ---------------------------
  const [extra, setExtra] = useState<ExtraInfoDraft>(EMPTY_EXTRA_DRAFT);
  /** Poster tambahan yang sedang tersimpan — untuk membuang fail yang digantikan/dibuang. */
  const [extraSavedUrls, setExtraSavedUrls] = useState<string[]>([]);
  const [extraBusy, setExtraBusy] = useState(false);

  // --- Suntingan asas ---------------------------------------------------------
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [locationText, setLocationText] = useState('');
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [radius, setRadius] = useState(100);
  const [eventMode, setEventMode] = useState<EventMode>('bersemuka');
  const [gantiUsrah, setGantiUsrah] = useState(false);
  const [bermalam, setBermalam] = useState(false);
  const [noti, setNoti] = useState<EventNotiValue>(EVENT_NOTI_DEFAULT);
  const [gantiYear, setGantiYear] = useState('');
  const [gantiMonth, setGantiMonth] = useState<string | null>(null);

  const hydrate = useCallback((row: UsrahEvent) => {
    setEvent(row);
    setName(row.name);
    setStartDate(row.start_date);
    setEndDate(row.end_date);
    setStartTime(timeLabel(row.start_time));
    setEndTime(timeLabel(row.end_time));
    setLocationText(row.location_text ?? '');
    setCoords(row.latitude !== null && row.longitude !== null ? { latitude: Number(row.latitude), longitude: Number(row.longitude) } : null);
    setRadius(row.geofence_radius_meters);
    setEventMode(row.event_mode);
    setGantiUsrah(row.ganti_usrah);
    setBermalam(row.bermalam);
    setNoti({ baharu: row.noti_baharu, peringatan: row.noti_peringatan, perubahan: row.noti_perubahan });
    setGantiYear(row.ganti_usrah_year ? String(row.ganti_usrah_year) : '');
    setGantiMonth(row.ganti_usrah_month ? String(row.ganti_usrah_month) : null);
  }, []);

  useEffect(() => {
    if (accessLoading || !canView || !id) return;
    let active = true;

    void (async () => {
      setLoading(true);
      try {
        const row = await fetchUsrahEvent(id);
        if (active && row) hydrate(row);
        else if (active) setEvent(null);
      } catch (caught) {
        if (active) setBanner({ tone: 'negative', message: toMalayError(caught, 'Gagal memuatkan program.') });
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [accessLoading, canView, hydrate, id]);

  const save = useCallback(async () => {
    if (!event || busy) return;

    setBanner(null);
    setBusy(true);
    try {
      hydrate(
        await updateUsrahEvent(event.id, {
          name: name.trim(),
          start_date: startDate,
          end_date: endDate,
          start_time: startTime,
          end_time: endTime,
          location_text: locationText.trim() || null,
          latitude: coords?.latitude ?? null,
          longitude: coords?.longitude ?? null,
          geofence_radius_meters: radius,
          // Pelayan membaca nilai TERKINI pada setiap imbasan — tukar berkesan serta-merta.
          event_mode: eventMode,
          bermalam,
          noti_baharu: noti.baharu,
          noti_peringatan: noti.peringatan,
          noti_perubahan: noti.perubahan,
          // Program sahaja. Kehadiran yang SUDAH direkod tidak berubah bila ini ditukar.
          ...(event.event_type === 'program'
            ? {
                ganti_usrah: gantiUsrah,
                ganti_usrah_year: gantiUsrah ? Number.parseInt(gantiYear, 10) : null,
                ganti_usrah_month: gantiUsrah && gantiMonth ? Number.parseInt(gantiMonth, 10) : null,
              }
            : {}),
        }),
      );
      setBanner({ tone: 'positive', message: 'Perubahan telah disimpan.' });
    } catch (caught) {
      setBanner({ tone: 'negative', message: toMalayError(caught, 'Gagal menyimpan perubahan.') });
    } finally {
      setBusy(false);
    }
  }, [
    busy,
    coords,
    radius,
    endDate,
    endTime,
    event,
    eventMode,
    gantiMonth,
    gantiUsrah,
    gantiYear,
    bermalam,
    noti,
    hydrate,
    locationText,
    name,
    startDate,
    startTime,
  ]);

  /** Program ganti usrah wajib tahun (2000–2100) DAN bulan — butang Simpan dikunci selagi tidak lengkap. */
  const parsedGantiYear = Number.parseInt(gantiYear, 10);
  const gantiValid =
    !event ||
    event.event_type !== 'program' ||
    !gantiUsrah ||
    (Number.isFinite(parsedGantiYear) && parsedGantiYear >= 2000 && parsedGantiYear <= 2100 && gantiMonth !== null);

  // --- RSVP -------------------------------------------------------------------
  const [rsvp, setRsvp] = useState<RsvpSummary | null>(null);
  /** RSVP disorok: hanya dipapar dalam helaian bila admin menekan "Lihat RSVP". */
  const [rsvpModalOpen, setRsvpModalOpen] = useState(false);
  const [rsvpBusy, setRsvpBusy] = useState<DeliveryMode | null>(null);
  const eventId = event?.id;

  // Butang "Maklumat Tambahan" melompat ke bahagiannya: kedudukan diukur dengan onLayout.
  const [containerY, setContainerY] = useState(0);
  const [extraY, setExtraY] = useState(0);
  const [scrollTarget, setScrollTarget] = useState<{ y: number; token: number } | undefined>(undefined);
  const jumpToExtra = useCallback(() => {
    setScrollTarget((previous) => ({ y: Math.max(0, containerY + extraY - 12), token: (previous?.token ?? 0) + 1 }));
  }, [containerY, extraY]);

  useEffect(() => {
    if (!eventId) return;
    let active = true;

    // Ringkasan ialah maklumat tambahan: kegagalannya tidak menghalang skrin.
    fetchRsvpSummary(eventId)
      .then((summary) => active && setRsvp(summary))
      .catch(() => active && setRsvp(null));

    return () => {
      active = false;
    };
  }, [eventId]);

  const downloadRsvp = useCallback(
    async (mode: DeliveryMode) => {
      if (!event || rsvpBusy) return;

      setBanner(null);
      setRsvpBusy(mode);
      try {
        const report = await downloadRsvpList(event.id, event.name, mode);
        setBanner({
          tone: report.result === 'cancelled' ? 'info' : 'positive',
          message: deliveryMessage(report.result, report.fileName, report.rows + ' respon'),
        });
      } catch (caught) {
        setBanner({ tone: 'negative', message: toMalayError(caught, 'Gagal menjana senarai RSVP.') });
      } finally {
        setRsvpBusy(null);
        // Mesej hasil dipapar di halaman, di belakang helaian — tutup supaya ia kelihatan.
        setRsvpModalOpen(false);
      }
    },
    [event, rsvpBusy],
  );

  // Dimuat selepas acara ada; gagal membaca (cth. belum ada) = togel tutup, bukan skrin rosak.
  const extraEventId = event?.id;
  useEffect(() => {
    if (!extraEventId) return;
    let active = true;
    fetchEventExtraInfo(extraEventId)
      .then((info) => {
        if (!active) return;
        setExtra(draftFromInfo(info));
        setExtraSavedUrls(info?.poster_urls ?? []);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [extraEventId]);

  const saveExtra = useCallback(async () => {
    if (!event || extraBusy) return;

    setBanner(null);
    setExtraBusy(true);
    try {
      await saveEventExtraInfo(event.id, extra, extraSavedUrls);
      const fresh = await fetchEventExtraInfo(event.id);
      setExtra(draftFromInfo(fresh));
      setExtraSavedUrls(fresh?.poster_urls ?? []);
      setBanner({ tone: 'positive', message: 'Maklumat tambahan telah disimpan.' });
    } catch (caught) {
      setBanner({ tone: 'negative', message: toMalayError(caught, 'Gagal menyimpan maklumat tambahan.') });
    } finally {
      setExtraBusy(false);
    }
  }, [event, extra, extraBusy, extraSavedUrls]);

  const changePoster = useCallback(async () => {
    if (!event || busy) return;

    setBanner(null);
    setBusy(true);
    try {
      const uri = await pickImage();
      if (!uri) return;

      const url = await uploadEventPoster(event.id, uri);
      setEvent({ ...event, poster_url: url });
      setBanner({ tone: 'positive', message: 'Poster telah dikemas kini.' });
    } catch (caught) {
      setBanner({ tone: 'negative', message: toMalayError(caught, 'Gagal memuat naik poster.') });
    } finally {
      setBusy(false);
    }
  }, [busy, event]);

  if (accessLoading || loading) return <LoadingScreen />;

  if (!canView) {
    return (
      <Screen padTop={false}>
        <ScreenHeader title="Butiran Program" onBackPress={goBack} />
        <View className="px-gutter">
          <EmptyState
            icon="lock-closed-outline"
            title="Tiada akses"
            description="Butiran acara memerlukan kebenaran melihat pada LAJNAH TARBIAH (usrah) atau JABATAN SETIAUSAHA (program)."
          />
        </View>
      </Screen>
    );
  }

  if (!event) {
    return (
      <Screen padTop={false}>
        <ScreenHeader title="Butiran Program" onBackPress={goBack} />
        <View className="px-gutter">
          <EmptyState
            icon="alert-circle-outline"
            title="Program tidak dijumpai"
            description="Program ini mungkin telah dipadam. Kembali ke senarai dan cuba lagi."
          />
        </View>
      </Screen>
    );
  }

  const status = usrahEventStatus(event);

  // Jenis baris yang dimuatkan yang menentukan department mana berkuasa ke
  // atasnya — bukan kebenaran yang admin ini kebetulan pegang paling banyak.
  const canEdit = event.event_type === 'usrah' ? usrahAccess.canEdit : programAccess.canEdit;

  const hasExtraSection = canEdit || extra.enabled;

  /** Butang tindakan padat — dua sebaris. Dipapar kepada semua yang boleh melihat acara. */
  const actionButtons = (
    <View className="flex-row flex-wrap gap-3">
      <View className="min-w-[45%] flex-1">
        <Button
          label="Kehadiran Live"
          variant="secondary"
          size="sm"
          // Paparan besar untuk laptop/projektor semasa program berlangsung.
          onPress={() => router.push({ pathname: '/(app)/admin/event-attendance-live', params: { id: event.id } })}
        />
      </View>
      <View className="min-w-[45%] flex-1">
        <Button
          label="Album Gambar"
          variant="secondary"
          size="sm"
          // Album: crowd-sourced (semua ahli boleh sumbang), bukan admin sahaja.
          onPress={() => router.push({ pathname: '/(app)/event-album', params: { event_id: event.id } })}
        />
      </View>
      <View className="min-w-[45%] flex-1">
        <Button label="Lihat RSVP" variant="secondary" size="sm" onPress={() => setRsvpModalOpen(true)} />
      </View>
      {hasExtraSection ? (
        <View className="min-w-[45%] flex-1">
          <Button label="Maklumat Tambahan" variant="secondary" size="sm" onPress={jumpToExtra} />
        </View>
      ) : null}
    </View>
  );

  return (
    <Screen padTop={false} scrollTarget={scrollTarget}>
      <ScreenHeader
        eyebrow="Panel Admin"
        title={event.name}
        subtitle={
          EVENT_TYPE_LABEL[event.event_type] +
          ' · ' +
          dateRangeLabel(event.start_date, event.end_date) +
          ' · ' +
          timeRangeLabel(event.start_time, event.end_time)
        }
        onBackPress={goBack}
      />

      <View className="gap-6 px-gutter pt-6" onLayout={(e) => setContainerY(e.nativeEvent.layout.y)}>
        {banner ? <ToastBanner tone={banner.tone} message={banner.message} /> : null}

        {/* Hilang sendiri sebaik poster berjaya dimuat naik semula. */}
        {posterError && !event.poster_url ? (
          <Notice
            tone="warn"
            message={
              'Poster gagal dimuat naik, tetapi ' +
              EVENT_TYPE_LABEL[event.event_type].toLowerCase() +
              ' berjaya dicipta dan kod QR di bawah sudah sah. Cuba muat naik poster semula di bahagian Poster. Punca: ' +
              posterError
            }
          />
        ) : null}

        {extraError ? (
          <Notice
            tone="warn"
            message={
              EVENT_TYPE_LABEL[event.event_type] +
              ' berjaya dicipta, tetapi maklumat tambahan gagal disimpan. Cuba lagi di bahagian Maklumat Tambahan. Punca: ' +
              extraError
            }
          />
        ) : null}

        {/* --- Poster (kiri, penuh 3:4) + Kod QR (kanan) --------------------- */}
        <View className="flex-row items-start gap-3">
          <View style={isWide ? { width: 300, flexGrow: 0, flexShrink: 0 } : { flex: 1 }}>
        <View>
          {event.poster_url ? (
            <ZoomablePoster uri={event.poster_url} label={'Poster ' + event.name} />
          ) : (
            <Text className="text-sm text-ink-muted">Tiada poster dimuat naik.</Text>
          )}

          {canEdit ? (
            <View className="pt-3">
              <Button
                label={event.poster_url ? 'Tukar Poster' : 'Muat Naik Poster'}
                variant="secondary"
                loading={busy}
                disabled={busy}
                onPress={() => void changePoster()}
              />
            </View>
          ) : null}
        </View>

          </View>
          <View style={{ flex: 1 }}>
        <View className="gap-3">
          <EventQrCard
            stacked={isWide ? false : true}
            token={event.qr_token}
            eventName={event.name}
            subtitle={'Sah sehingga ' + fmtDateTime(event.valid_until)}
            dimmed={!event.qr_enabled || status !== 'aktif'}>
            <View className="flex-row flex-wrap items-center gap-2">
              <Badge label={USRAH_EVENT_STATUS_LABEL[status]} tone={STATUS_TONE[status]} />
              {/* Jenis kehadiran: menentukan sama ada geofence menghalang atau melabel. */}
              <Badge
                label={EVENT_MODE_LABEL[event.event_mode]}
                tone={event.event_mode === 'hibrid' ? 'info' : 'primary'}
              />
              {event.bermalam ? <Badge label="Bermalam" tone="warn" /> : null}
              {event.event_type === 'program' ? (
                <Badge
                  label={
                    event.ganti_usrah && event.ganti_usrah_month && event.ganti_usrah_year
                      ? 'Ganti Usrah: Ya (' + (MONTH_NAMES[event.ganti_usrah_month - 1] ?? '') + ' ' + event.ganti_usrah_year + ')'
                      : 'Ganti Usrah: Tidak'
                  }
                  tone={event.ganti_usrah ? 'warn' : 'neutral'}
                />
              ) : null}
              {!event.qr_enabled ? <Badge label="Kod QR dimatikan" tone="warn" /> : null}
            </View>
          </EventQrCard>

          {status !== 'aktif' ? (
            <Notice
              tone="warn"
              message="Kod ini tidak lagi menerima kehadiran kerana program sudah tamat tempoh atau dimatikan."
            />
          ) : null}
        </View>

          </View>
        </View>

        {canEdit ? (
          /* --- Suntingan: medan, kemudian satu kumpulan tindakan, Simpan paling bawah. --- */
          <View>
            <SectionTitle
              title="Sunting Maklumat"
              caption="Menukar tarikh atau masa TAMAT mengira semula tetingkap sah."
            />
            <View className="gap-3">
              <TextField
                label={event.event_type === 'usrah' ? 'Nama sesi' : 'Nama program'}
                value={name}
                onChangeText={setName}
                editable={!busy}
                autoCapitalize="sentences"
                autoCorrect={false}
              />
              {/* Mula di kiri, tamat di kanan — sama seperti skrin cipta. */}
              <View className="flex-row items-start gap-3">
                <View className="flex-1">
                  <DateTimeField label="Tarikh mula" mode="date" value={startDate} onChange={setStartDate} disabled={busy} />
                </View>
                <View className="flex-1">
                  <DateTimeField label="Tarikh tamat" mode="date" value={endDate} onChange={setEndDate} disabled={busy} />
                </View>
              </View>
              <View className="flex-row items-start gap-3">
                <View className="flex-1">
                  <DateTimeField label="Masa mula" mode="time" value={startTime} onChange={setStartTime} disabled={busy} />
                </View>
                <View className="flex-1">
                  <DateTimeField label="Masa tamat" mode="time" value={endTime} onChange={setEndTime} disabled={busy} />
                </View>
              </View>
              {event.event_type === 'program' ? (
                <>
                  <ToggleRow
                    icon="swap-horizontal-outline"
                    title="Ganti Usrah"
                    subtitle={
                      !gantiUsrah
                        ? 'Kehadiran program ini boleh dikira sebagai kehadiran Usrah bagi bulan yang dipilih.'
                        : gantiValid && gantiMonth
                          ? 'Dikira sebagai kehadiran Usrah bulan ' +
                            (MONTH_NAMES[Number.parseInt(gantiMonth, 10) - 1] ?? '') +
                            ' ' +
                            parsedGantiYear +
                            '. Kehadiran yang sudah direkod tidak berubah.'
                          : 'Pilih tahun dan bulan usrah yang digantikan.'
                    }
                    value={gantiUsrah}
                    onValueChange={setGantiUsrah}
                    disabled={busy}
                  />
                  {gantiUsrah ? (
                    <View className="flex-row items-start gap-3">
                      <View className="flex-1">
                        <TextField
                          label="Tahun"
                          placeholder="Contoh: 2026"
                          value={gantiYear}
                          onChangeText={(value) => setGantiYear(value.replace(/[^\d]/g, '').slice(0, 4))}
                          editable={!busy}
                          keyboardType="number-pad"
                          error={gantiYear.length > 0 && !gantiValid ? 'Antara 2000 dan 2100.' : null}
                        />
                      </View>
                      <View className="flex-1">
                        <PickerField
                          label="Bulan"
                          value={gantiMonth}
                          options={MONTH_OPTIONS}
                          onChange={setGantiMonth}
                          disabled={busy}
                          clearable={false}
                        />
                      </View>
                    </View>
                  ) : null}
                </>
              ) : null}
              <TextField
                label="Lokasi"
                value={locationText}
                onChangeText={setLocationText}
                editable={!busy}
                autoCapitalize="sentences"
                autoCorrect={false}
              />
              {/* Pin tanpa nama: ahli nampak "Ditandakan pada peta" sahaja — ingatkan admin. */}
              {coords && !locationText.trim() ? (
                <Notice tone="info" message="Pin sudah ditetapkan tetapi nama lokasi kosong. Taip nama tempat di atas supaya ahli nampak lokasi sebenar." />
              ) : null}
              {/* Satu-satunya peta: boleh disunting (carian, pin, koordinat). Tiada pratonton gambar berasingan. */}
              <View>
                <Text className="mb-1.5 text-xs text-ink-muted">
                  Geofence: imbasan dalam radius dilabel Bersemuka; di luar radius dilabel Online. Geofence tidak menolak kehadiran.
                </Text>
                <LocationPicker
                  latitude={coords?.latitude ?? null}
                  longitude={coords?.longitude ?? null}
                  radiusMeters={radius}
                  onChange={setCoords}
                  onPlaceSelected={setLocationText}
                  disabled={busy}
                />
              </View>
              <StepperField
                label="Radius geofence (10–5000 m)"
                value={radius}
                onChange={setRadius}
                step={10}
                min={10}
                max={5000}
                suffix="m"
                disabled={busy}
              />

              {/* --- Satu kumpulan: suis, butang padat, kemudian Simpan penuh lebar --- */}
              <View className="gap-3 pt-3">
                <ToggleRow
                  icon="bed-outline"
                  title="Bermalam"
                  subtitle={bermalam ? 'Ahli yang mengesahkan hadir diwajibkan bermalam.' : 'Tidak bermalam.'}
                  value={bermalam}
                  onValueChange={setBermalam}
                  disabled={busy}
                />
                <Segmented
                  label="Jenis kehadiran"
                  value={eventMode}
                  options={EVENT_MODE_OPTIONS}
                  onChange={setEventMode}
                  disabled={busy}
                />
                <Text className="-mt-1 text-xs text-ink-muted">
                  {eventMode === 'bersemuka'
                    ? 'Imbasan dari luar radius geofence ditolak.'
                    : 'Imbasan dari mana-mana lokasi diterima; luar radius dilabel Online.'}
                </Text>
                <EventNotificationToggles value={noti} onChange={setNoti} disabled={busy} showNew={false} />
                {actionButtons}
                <Button
                  label="Simpan Perubahan"
                  loading={busy}
                  disabled={busy || !name.trim() || !gantiValid}
                  onPress={() => void save()}
                />
              </View>
            </View>
          </View>
        ) : (
          <>
            {/* Pelihat sahaja: ringkasan teks lokasi (tanpa gambar peta) dan butang padat. */}
            <View>
              <SectionTitle title="Lokasi" />
              <Card>
                <View className="gap-2">
                  <Line label="Lokasi" value={event.location_text ?? 'Tiada'} />
                  <Line
                    label="Koordinat"
                    value={
                      event.latitude !== null && event.longitude !== null
                        ? Number(event.latitude).toFixed(6) + ', ' + Number(event.longitude).toFixed(6)
                        : 'Tiada pin'
                    }
                  />
                  <Line label="Radius" value={event.geofence_radius_meters + ' meter'} />
                </View>
              </Card>
            </View>
            {actionButtons}
          </>
        )}

        {/* --- Maklumat Tambahan: paling bawah; butang "Maklumat Tambahan" melompat ke sini. --- */}
        <View className="pb-8" onLayout={(e) => setExtraY(e.nativeEvent.layout.y)}>
          {hasExtraSection ? (
            <>
              <SectionTitle title="Maklumat Tambahan" />
              <EventExtraInfoEditor value={extra} onChange={setExtra} disabled={!canEdit || extraBusy} />
              {canEdit ? (
                <View className="pt-3">
                  <Button
                    label="Simpan Maklumat Tambahan"
                    variant="secondary"
                    loading={extraBusy}
                    disabled={extraBusy}
                    onPress={() => void saveExtra()}
                  />
                </View>
              ) : null}
            </>
          ) : null}
        </View>
      </View>

      {/* --- RSVP: disorok; dibuka melalui butang "Lihat RSVP". ------------------- */}
      <FormModal
        visible={rsvpModalOpen}
        title="RSVP Ahli"
        description={event.name}
        dismissable={!rsvpBusy}
        onClose={() => setRsvpModalOpen(false)}
      >
        <View className="gap-4">
          <Card>
            <View className="gap-4">
              <View className="flex-row">
                <RsvpStat value={rsvp?.hadir} label="Akan Hadir" />
                <RsvpStat value={rsvp?.tidak_hadir} label="Tidak Hadir" />
                <RsvpStat value={rsvp?.belum} label="Belum Respon" />
              </View>
              {rsvp ? (
                <Text className="text-center text-xs text-ink-muted">
                  {'Anak dibawa: ' + rsvp.anak + ' · Jumlah makan: ' + (rsvp.hadir + rsvp.anak) + ' · Bermalam: ' + (rsvp.ahli_bermalam + rsvp.anak_bermalam) + ' (' + rsvp.ahli_bermalam + ' ahli, ' + rsvp.anak_bermalam + ' anak)'}
                </Text>
              ) : (
                <Text className="text-center text-xs text-ink-muted">Ringkasan RSVP tidak dapat dimuatkan.</Text>
              )}
              <Text className="text-center text-xs text-ink-muted">
                Belum respon dikira terhadap semua ahli aktif yang mempunyai akaun.
              </Text>
            </View>
          </Card>
          <SaveShareButtons
            kind="file"
            variant="secondary"
            webLabel="Muat Turun Senarai RSVP"
            nativeCaption="Senarai RSVP (.xlsx)"
            busy={rsvpBusy}
            onPress={(mode) => void downloadRsvp(mode)}
          />
        </View>
      </FormModal>
    </Screen>
  );
}

function RsvpStat({ value, label }: { value: number | undefined; label: string }) {
  return (
    <View className="flex-1 items-center">
      <Text className="text-2xl font-bold text-ink" style={{ fontVariant: ['tabular-nums'] }}>
        {value ?? '–'}
      </Text>
      <Text className="mt-0.5 text-xs text-ink-muted">{label}</Text>
    </View>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row items-center justify-between gap-4">
      <Text className="flex-1 text-sm text-ink-muted">{label}</Text>
      <Text className="text-base font-semibold text-ink">{value}</Text>
    </View>
  );
}
