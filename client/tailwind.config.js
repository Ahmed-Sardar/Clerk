/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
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
