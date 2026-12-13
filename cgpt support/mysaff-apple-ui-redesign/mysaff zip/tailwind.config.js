/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,jsx,ts,tsx}', './components/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        primary: { DEFAULT: '#1D1D1F', dark: '#000000', mid: '#424245', soft: '#F2F2F7', tint: '#F7F7F8' },
        accent: { DEFAULT: '#0F5132', dark: '#0A3A23', soft: '#E8F2ED' },
        background: '#F5F5F7', surface: '#FFFFFF',
        ink: { DEFAULT: '#1D1D1F', muted: '#6E6E73', faint: '#A1A1A6' },
        line: '#D2D2D7',
        positive: { DEFAULT: '#1D7A46', soft: '#EAF5EE' },
        negative: { DEFAULT: '#C62828', soft: '#FDECEC' },
        warn: { DEFAULT: '#B45309', soft: '#FFF4E5' },
        info: { DEFAULT: '#2563EB', soft: '#EDF3FF' },
      },
      borderRadius: { card: '24px', field: '14px', pill: '999px' },
      fontSize: {
        stat: ['34px', { lineHeight: '38px', letterSpacing: '-0.8px' }],
        'stat-lg': ['46px', { lineHeight: '50px', letterSpacing: '-1.4px' }],
        hero: ['42px', { lineHeight: '46px', letterSpacing: '-1.6px' }],
      },
      spacing: { gutter: '22px', card: '22px' },
    },
  },
  plugins: [],
};
