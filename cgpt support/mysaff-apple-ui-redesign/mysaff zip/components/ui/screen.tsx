import { ScrollView, View, type ViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const MAX_CONTENT_WIDTH = 760;

type Props = ViewProps & { scroll?: boolean; padTop?: boolean; className?: string };

/** Canvas global MYSAFF: neutral Apple-like background, generous whitespace, centered on web/tablet. */
export function Screen({ scroll = true, padTop = true, className = '', children, ...rest }: Props) {
  const insets = useSafeAreaInsets();
  const paddingTop = padTop ? insets.top + 12 : 0;
  const body = (
    <View className="w-full self-center" style={{ maxWidth: MAX_CONTENT_WIDTH, paddingTop }} {...rest}>
      {children}
    </View>
  );

  if (!scroll) return <View className={`flex-1 items-center bg-background ${className}`}>{body}</View>;
  return (
    <ScrollView
      className={`flex-1 bg-background ${className}`}
      contentContainerStyle={{ alignItems: 'center', paddingBottom: 48 }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}>
      {body}
    </ScrollView>
  );
}
