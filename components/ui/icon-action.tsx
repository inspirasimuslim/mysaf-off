import { Ionicons } from '@expo/vector-icons';
import { Pressable } from 'react-native';

import { useColors } from '@/lib/theme';

type Props = {
  icon: keyof typeof Ionicons.glyphMap;
  accessibilityLabel: string;
  onPress: () => void;
  tone?: 'default' | 'danger';
  size?: number;
  disabled?: boolean;
};

/** Ikon tindakan tanpa bingkai untuk baris senarai yang padat (cth sunting/buang). Kawasan sentuh dilebarkan dengan `hitSlop`. */
export function IconAction({ icon, accessibilityLabel, onPress, tone = 'default', size = 18, disabled = false }: Props) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={10}
      onPress={onPress}
      className={disabled ? 'opacity-40' : 'active:opacity-60'}>
      <Ionicons name={icon} size={size} color={tone === 'danger' ? colors.negative : colors.inkMuted} />
    </Pressable>
  );
}
