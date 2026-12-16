/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        obsidian: {
          950: '#09090B',
          900: '#0F1014',
          850: '#121318',
          800: '#181A22',
          700: '#242733',
        },
        vault: {
          accent: '#E4E4E7',
          gold: '#F5B942',
          emerald: '#34D399',
          sky: '#38BDF8',
          amber: '#FBBF24',
          rose: '#FB7185',
        },
      },
      fontFamily: {
        sans: [
          '"Plus Jakarta Sans"',
          'Inter',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'sans-serif',
        ],
      },
      boxShadow: {
        'card-idle': '0 8px 24px -8px rgba(0, 0, 0, 0.72)',
        'card-stage1': '0 14px 32px -10px rgba(0, 0, 0, 0.85)',
        'card-stage2': '0 26px 56px -12px rgba(0, 0, 0, 0.94)',
      },
      keyframes: {
        'fade-in-up': {
          '0%': { opacity: '0', transform: 'translateY(10px) scale(0.98)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        'sheet-up': {
          '0%': { opacity: '0', transform: 'translateY(32px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'fade-in-up': 'fade-in-up 240ms cubic-bezier(0.22, 1, 0.36, 1) forwards',
        'sheet-up': 'sheet-up 280ms cubic-bezier(0.22, 1, 0.36, 1) forwards',
      },
    },
  },
  plugins: [],
};
