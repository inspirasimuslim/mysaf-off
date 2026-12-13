import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { PosterCarousel, type PosterItem } from '@/components/poster-carousel';
import { ScreenHeader } from '@/components/screen-header';
import { UsrahStrip } from '@/components/usrah-strip';
import { Card } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { fetchVisibleAnnouncements } from '@/lib/announcements';
import { displayName, useAuth } from '@/lib/auth-context';
import { fetchMyMemberLinked } from '@/lib/members';
import { usePermissions } from '@/lib/permissions';
import { fetchUpcomingEvents } from '@/lib/usrah-events';
import { fetchYuranSummary, ringgit, type YuranSummary } from '@/lib/yuran';
import { shortDateRangeLabel, type Announcement, type UpcomingEvent } from '@/types/database';

type Banner = { tone: 'positive' | 'info' | 'negative'; message: string } | null;

export default function DashboardScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const { isAdmin } = usePermissions();
  const [banner, setBanner] = useState<Banner>(null);
  const [events, setEvents] = useState<UpcomingEvent[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [yuran, setYuran] = useState<YuranSummary | null>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    void (async () => { try { const rows = await fetchUpcomingEvents(); if (active) setEvents(rows); } catch { if (active) setEvents([]); } })();
    void (async () => { try { const rows = await fetchVisibleAnnouncements(); if (active) setAnnouncements(rows); } catch { if (active) setAnnouncements([]); } })();
    void (async () => {
      const userId = user?.id ?? null; if (!userId) return;
      try { const member = await fetchMyMemberLinked(userId); if (!active || !member) return; const summary = await fetchYuranSummary(member.id); if (active) setYuran(summary); }
      catch { if (active) setYuran(null); }
    })();
    return () => { active = false; };
  }, [user?.id]));

  const eventItems: PosterItem[] = events.map((event) => ({ id: event.id, title: event.name, caption: shortDateRangeLabel(event.start_date, event.end_date), posterUrl: event.poster_url }));
  const announcementItems: PosterItem[] = announcements.map((row) => ({ id: row.id, title: row.title, caption: new Date(row.created_at).toLocaleDateString('ms-MY'), posterUrl: row.poster_url }));

  return (
    <Screen padTop={false}>
      <ScreenHeader
        eyebrow="Assalamualaikum,"
        title={displayName(user)}
        subtitle="Ruang peribadi MYSAFF"
        action={isAdmin() ? { icon: 'shield-half-outline', label: 'Hub Admin', onPress: () => router.push('/(app)/admin') } : undefined}
        onBellPress={() => setBanner({ tone: 'info', message: 'Tiada notifikasi baharu buat masa ini.' })}
      />

      <View className="gap-7 px-gutter pt-5">
        {banner ? <Notice tone={banner.tone} message={banner.message} /> : null}

        <View className="pt-2">
          <Text className="text-[15px] font-medium text-ink-muted">Ringkasan anda</Text>
          <Text className="mt-1 text-[34px] font-bold leading-10 tracking-[-1.3px] text-ink">Semua yang penting,
          <Text className="text-accent"> satu tempat.</Text></Text>
        </View>

        <YuranCard summary={yuran} onPress={() => router.push('/(app)/yuran')} />

        <UsrahStrip userId={user?.id ?? null} />

        {eventItems.length > 0 ? (
          <PosterCarousel title="Program & Usrah" caption="Aktiviti akan datang" items={eventItems} onPress={(id) => router.push({ pathname: '/(app)/event-info', params: { id } })} />
        ) : null}

        {announcementItems.length > 0 ? (
          <PosterCarousel title="Pengumuman" caption="Maklumat terkini daripada MYSAFF" items={announcementItems} onPress={(id) => router.push({ pathname: '/(app)/announcement-info', params: { id } })} />
        ) : null}
      </View>
    </Screen>
  );
}

function YuranCard({ summary, onPress }: { summary: YuranSummary | null; onPress: () => void }) {
  const settled = summary !== null && summary.tertunggak === 0;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Status yuran" onPress={onPress} className="active:opacity-80">
      <Card tone={settled ? 'accent' : 'surface'} className="overflow-hidden">
        <View className="flex-row items-start justify-between">
          <View className="flex-1">
            <View className="flex-row items-center gap-2">
              <View className={`h-8 w-8 items-center justify-center rounded-pill ${settled ? 'bg-white/15' : 'bg-primary-soft'}`}>
                <Ionicons name="wallet-outline" size={16} color={settled ? '#FFFFFF' : '#1D1D1F'} />
              </View>
              <Text className={`text-[14px] font-semibold ${settled ? 'text-white/75' : 'text-ink-muted'}`}>Status Yuran</Text>
            </View>
            {summary === null ? <Text className={`mt-6 text-stat-lg font-bold ${settled ? 'text-white' : 'text-ink-faint'}`}>—</Text> : settled ? <Text className="mt-6 text-stat-lg font-bold text-white">Lunas</Text> : <Text className="mt-6 text-stat-lg font-bold text-negative">{ringgit(summary.tertunggak)}</Text>}
            <Text className={`mt-1 text-[14px] ${settled ? 'text-white/70' : 'text-ink-muted'}`}>{summary === null ? 'Memuatkan status…' : settled ? (summary.kredit > 0 ? `Kredit ${ringgit(summary.kredit)}` : 'Tiada tunggakan') : 'Tertunggak'}</Text>
          </View>
          <View className={`h-10 w-10 items-center justify-center rounded-pill ${settled ? 'bg-white/10' : 'bg-primary-soft'}`}>
            <Ionicons name="arrow-up-right" size={19} color={settled ? '#FFFFFF' : '#1D1D1F'} />
          </View>
        </View>
      </Card>
    </Pressable>
  );
}
