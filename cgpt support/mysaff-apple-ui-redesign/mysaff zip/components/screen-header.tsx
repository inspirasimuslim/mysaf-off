import { Ionicons } from '@expo/vector-icons';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/theme';

export type HeaderAction = { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void };
type Props = { title: string; eyebrow?: string; subtitle?: string; action?: HeaderAction; onBellPress?: () => void; onBackPress?: () => void };

/** Minimal header: putih/neutral canvas, typography-first, accent hanya untuk actions. */
export function ScreenHeader({ title, eyebrow, subtitle, action, onBellPress, onBackPress }: Props) {
  const insets = useSafeAreaInsets();
  return <View className="bg-background px-gutter pb-2" style={{ paddingTop: insets.top + 16 }}>
    <View className="flex-row items-center gap-3">
      {onBackPress ? <Pressable accessibilityRole="button" accessibilityLabel="Kembali" hitSlop={10} onPress={onBackPress} className="h-10 w-10 items-center justify-center rounded-pill bg-white active:opacity-60">
        <Ionicons name="chevron-back" size={21} color={Colors.ink} />
      </Pressable> : null}
      <View className="flex-1">
        {eyebrow ? <Text className="text-[13px] font-medium text-ink-muted">{eyebrow}</Text> : null}
        <Text className="mt-0.5 text-[30px] font-bold tracking-[-1px] text-ink" numberOfLines={1}>{title}</Text>
        {subtitle ? <Text className="mt-1 text-[14px] text-ink-muted" numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {action ? <Pressable accessibilityRole="button" accessibilityLabel={action.label} hitSlop={10} onPress={action.onPress} className="h-10 w-10 items-center justify-center rounded-pill bg-white active:opacity-60"><Ionicons name={action.icon} size={20} color={Colors.ink} /></Pressable> : null}
      {onBellPress ? <Pressable accessibilityRole="button" accessibilityLabel="Notifikasi" hitSlop={10} onPress={onBellPress} className="h-10 w-10 items-center justify-center rounded-pill bg-white active:opacity-60"><Ionicons name="notifications-outline" size={20} color={Colors.ink} /></Pressable> : null}
    </View>
  </View>;
}
