/** @type {import('tailwindcss').Config} */
// Nachtwald: tiefes Waldgrün, Naturpapier, Erdtöne, eine Akzentfarbe (Ton/Terrakotta).
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: { DEFAULT: '#F6F1E6', 50: '#FFFDF8', 100: '#FBF7EE', 200: '#F6F1E6', 300: '#EEE6D5', 400: '#E2D7C0' },
        forest: {
          50: '#EEF2EE', 100: '#DCE4DD', 200: '#B9C8BC', 300: '#8FA595', 400: '#65806E',
          500: '#4A6455', 600: '#3A5146', 700: '#2C3D35', 800: '#22302A', 900: '#18221D',
        },
        clay: {
          50: '#FBF1EA', 100: '#F5E0D3', 200: '#EBC2A8', 300: '#DD9C76', 400: '#CB7748',
          500: '#B9562F', 600: '#A0461F', 700: '#83381B', 800: '#682E18',
        },
        ochre: { 50: '#FAF4E2', 100: '#F3E7C4', 400: '#C9A446', 500: '#AF8A2C', 700: '#7A5F1C' },
        water: { 100: '#DCE9EF', 400: '#7DAFC6', 500: '#5B8FA8', 700: '#3D6A80' },
        // Bestandsnamen bleiben nutzbar, neu abgestimmt auf die Nachtwald-Welt.
        sage: {
          50: '#F4F3EC', 100: '#E9E8DC', 200: '#D8D8C8', 300: '#B9BDA8', 400: '#959D84',
          500: '#778068', 600: '#5E6652', 700: '#4A5142', 800: '#3A4035', 900: '#22302A',
        },
        earth: {
          50: '#FAF6F1', 100: '#F0E6D6', 200: '#E0CCAB', 300: '#CDAC7B', 400: '#BE9258',
          500: '#B07F45', 600: '#9A683A', 700: '#7E5131', 800: '#69432E', 900: '#5A3A29',
        },
        moss: {
          50: '#EEF4EE', 100: '#DCE9DC', 200: '#BDD3BE', 300: '#93B596', 400: '#66926B',
          500: '#467550', 600: '#2F5B3D', 700: '#274A33', 800: '#213C2B', 900: '#1B3023',
        },
        cream: { 50: '#FBF7EE', 100: '#F6F1E6', 200: '#EEE6D5', 300: '#E2D7C0' },
      },
      fontFamily: {
        display: ['"DM Serif Display"', 'Georgia', 'serif'],
        body: ['"Inter Variable"', 'Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(34,48,42,.05), 0 8px 24px -12px rgba(34,48,42,.18)',
        lift: '0 2px 4px rgba(34,48,42,.08), 0 18px 40px -16px rgba(34,48,42,.35)',
        bar: '0 -1px 0 rgba(34,48,42,.06), 0 -12px 32px -18px rgba(34,48,42,.25)',
      },
      borderRadius: { '4xl': '2rem' },
    },
  },
  plugins: [],
}
