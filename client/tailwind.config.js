import colors from 'tailwindcss/colors';

// Darken foreground utilities without changing backgrounds, borders or rings.
const darkerText = (hex) => `#${hex.slice(1).match(/../g).map((channel) =>
  Math.round(parseInt(channel, 16) * 0.86).toString(16).padStart(2, '0')
).join('')}`;
const textPalette = Object.fromEntries(
  ['slate', 'gray', 'zinc', 'neutral', 'stone', 'red', 'orange', 'amber', 'yellow',
    'lime', 'green', 'emerald', 'teal', 'cyan', 'sky', 'blue', 'indigo', 'violet',
    'purple', 'fuchsia', 'pink', 'rose'].map((name) => [name,
    Object.fromEntries(Object.entries(colors[name])
      .filter(([shade]) => Number(shade) >= 400)
      .map(([shade, hex]) => [shade, darkerText(hex)])),
  ])
);

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      textColor: textPalette,
      fontWeight: {
        light: '400',
        normal: '500',
        medium: '600',
        semibold: '650',
        bold: '750',
      },
      colors: {
        navy: {
          50: '#f2f6fb',
          100: '#e2ebf5',
          200: '#c3d5e8',
          300: '#94b3d3',
          400: '#5e89b5',
          500: '#3b6a99',
          600: '#2b527c',
          700: '#234265',
          800: '#1a3150',
          900: '#0b2545',
          950: '#061627',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Arial',
          'sans-serif',
        ],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [require('daisyui')],
  daisyui: {
    logs: false,
    themes: [
      {
        invoiceguard: {
          primary: '#0b2545',
          'primary-content': '#ffffff',
          secondary: '#2b527c',
          'secondary-content': '#ffffff',
          accent: '#0e7490',
          'accent-content': '#ffffff',
          neutral: '#1a3150',
          'neutral-content': '#e6eef8',
          'base-100': '#ffffff',
          'base-200': '#f4f7fb',
          'base-300': '#e2e8f0',
          'base-content': '#0f172a',
          info: '#0369a1',
          success: '#15803d',
          warning: '#b45309',
          error: '#b91c1c',
        },
      },
    ],
  },
};
