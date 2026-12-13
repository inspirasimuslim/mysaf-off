import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { ScreenHeader } from '@/components/screen-header';
import { Screen } from '@/components/ui/screen';
import { fetchBantuanPerluTindakan } from '@/lib/bantuan';
import { fetchCounselMemberUnread } from '@/lib/counseling';
import { fetchFeedbackMemberUnread } from '@/lib/feedback-chat';
import { fetchIjtimaContext } from '@/lib/ijtima';
import { useColors } from '@/lib/theme';

type IconName = keyof typeof Ionicons.glyphMap;

const COLUMNS = 3;

/**
 * Tab Direktori — grid jubin 3 lajur (nisbah 3:2) ke Zakat, Kaunseling, Album, Dokumen, Bisnes, Baitul Muslim, NGO Rasmi dan Maklum Balas.
 *
 * Label "Koleksi Dokumen" (dan bukan "Arkib") supaya tidak sama dengan nama tab.
 */
export default function ArkibHubScreen() {
  const router = useRouter();
  const [perluTindakan, setPerluTindakan] = useState(0);
  const [feedbackUnread, setFeedbackUnread] = useState(0);
  const [counselUnread, setCounselUnread] = useState(0);
  const [isRais, setIsRais] = useState(false);

  // Lencana ringkas: notifikasi ahli untuk permohonan zakat (keputusan baharu / maklumat tambahan).
  useFocusEffect(
    useCallback(() => {
      let active = true;
      fetchBantuanPerluTindakan()
        .then((count) => active && setPerluTindakan(count))
        .catch(() => undefined);
      fetchFeedbackMemberUnread()
        .then((count) => active && setFeedbackUnread(count))
        .catch(() => undefined);
      fetchCounselMemberUnread()
        .then((count) => active && setCounselUnread(count))
        .catch(() => undefined);
      // Jubin IG untuk semua ahli yang ada generasi (migration 208, 213).
      fetchIjtimaContext()
        .then((rows) => active && setIsRais(rows.length > 0))
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, []),
  );

  // Susunan (3 lajur): Zakat · Kaunseling · Baitul Muslim / Bisnes Ahli · NGO Rasmi · Pencapaian Akademik · Maklum Balas / Ciri-ciri MySAFF · Album · Dokumen.
  const tiles: TileProps[] = [
    {
      icon: 'hand-left-outline',
      title: 'Permohonan Bantuan Zakat',
      badge: perluTindakan,
      onPress: () => router.push('/(app)/bantuan'),
    },
    { icon: 'heart-circle-outline', title: 'Bantuan Kaunseling', badge: counselUnread, onPress: () => router.push('/(app)/kaunseling') },
    {
      icon: 'heart-outline',
      title: 'Majlis Baitul Muslim',
      onPress: () => router.push('/(app)/baitul-muslim'),
    },
    { icon: 'storefront-outline', title: 'Bisnes Ahli', onPress: () => router.push('/(app)/bisnes-ahli') },
    { icon: 'people-circle-outline', title: 'NGO Rasmi', onPress: () => router.push('/(app)/ngo') },
    { icon: 'school-outline', title: 'Pencapaian Akademik', onPress: () => router.push('/(app)/phd') },
    { icon: 'chatbubble-ellipses-outline', title: 'Maklum Balas', badge: feedbackUnread, onPress: () => router.push('/(app)/maklum-balas') },
    ...(isRais ? [{ icon: 'people-circle-outline' as IconName, title: "Ijtima' Generasi", onPress: () => router.push('/(app)/ijtima-generasi') }] : []),
    { icon: 'sparkles-outline', title: 'Ciri-ciri MySAFF', onPress: () => router.push('/(app)/features') },
    { icon: 'images-outline', title: 'Album', onPress: () => router.push('/(app)/album') },
    { icon: 'folder-open-outline', title: 'Koleksi Dokumen', onPress: () => router.push('/(app)/document-library') },
  ];

  // Tiga jubin sebaris; baris terakhir dilapik dengan ruang kosong supaya lebar jubin sama.
  const rows: (TileProps | null)[][] = [];
  for (let i = 0; i < tiles.length; i += COLUMNS) {
    const row: (TileProps | null)[] = tiles.slice(i, i + COLUMNS);
    while (row.length < COLUMNS) row.push(null);
    rows.push(row);
  }

  return (
    <Screen padTop={false}>
      <ScreenHeader title="Direktori" />

      <View className="gap-3 px-gutter pb-8 pt-6">
        {rows.map((row, rowIndex) => (
          <View key={rowIndex} className="flex-row gap-3">
            {row.map((tile, colIndex) =>
              tile ? <HubTile key={tile.title} {...tile} /> : <View key={'kosong-' + colIndex} className="flex-1" />,
            )}
          </View>
        ))}
      </View>
    </Screen>
  );
}

type TileProps = {
  icon: IconName;
  title: string;
  /** Bilangan notifikasi baharu; lencana dipapar bila > 0. */
  badge?: number;
  onPress: () => void;
};

/** Jubin 3:2 — ikon dalam bulatan lembut, tajuk di bawah, lencana di sudut. */
function HubTile({ icon, title, badge = 0, onPress }: TileProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge > 0 ? title + ', ' + badge + ' notifikasi baharu' : title}
      onPress={onPress}
      className="flex-1 active:opacity-70">
      <View
        className="items-center justify-center gap-2 rounded-card border border-line bg-surface px-2"
        style={{
          aspectRatio: 3 / 2,
          shadowColor: '#0F5132',
          shadowOpacity: 0.05,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 4 },
          elevation: 1,
        }}>
        <View className="h-10 w-10 items-center justify-center rounded-xl bg-primary-soft">
          <Ionicons name={icon} size={22} color={colors.primary} />
        </View>
        <Text numberOfLines={2} className="text-center text-xs font-bold leading-4 text-ink">
          {title}
        </Text>
        {badge > 0 ? (
          <View className="absolute right-2 top-2 h-5 min-w-5 items-center justify-center rounded-full bg-negative px-1">
            <Text className="text-[11px] font-bold text-white">{badge > 9 ? '9+' : badge}</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}
