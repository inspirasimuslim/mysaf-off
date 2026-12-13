/** MYSAFF — Apple-inspired design tokens. Backend/data layer kekal tidak disentuh. */
export const Colors = {
  primary: '#1D1D1F',
  primaryDark: '#000000',
  primaryMid: '#424245',
  primarySoft: '#F2F2F7',
  primaryTint: '#F7F7F8',

  accent: '#0F5132',
  accentDark: '#0A3A23',
  accentSoft: '#E8F2ED',

  background: '#F5F5F7',
  surface: '#FFFFFF',
  ink: '#1D1D1F',
  inkMuted: '#6E6E73',
  inkFaint: '#A1A1A6',
  line: '#D2D2D7',

  positive: '#1D7A46',
  positiveSoft: '#EAF5EE',
  negative: '#C62828',
  negativeSoft: '#FDECEC',
  warn: '#B45309',
  warnSoft: '#FFF4E5',
  info: '#2563EB',
  infoSoft: '#EDF3FF',
  white: '#FFFFFF',
} as const;

export const Radius = {
  field: 14,
  card: 24,
  pill: 999,
} as const;

export const Spacing = {
  gutter: 22,
  card: 22,
} as const;

export type ColorName = keyof typeof Colors;
