import { View, type ViewProps } from 'react-native';

type Props = ViewProps & { tone?: 'surface' | 'primary' | 'accent'; className?: string };

export function Card({ tone = 'surface', className = '', children, ...rest }: Props) {
  const toneClass = tone === 'primary' ? 'bg-primary' : tone === 'accent' ? 'bg-accent' : 'bg-surface';
  return (
    <View
      className={`rounded-card p-card ${toneClass} ${className}`}
      style={{
        shadowColor: '#000',
        shadowOpacity: tone === 'surface' ? 0.045 : 0.08,
        shadowRadius: 22,
        shadowOffset: { width: 0, height: 10 },
        elevation: tone === 'surface' ? 2 : 3,
      }}
      {...rest}>
      {children}
    </View>
  );
}
