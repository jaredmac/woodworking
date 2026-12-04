/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        wood: {
          50: '#FAF6F0',
          100: '#F4ECE1',
          200: '#E6D5C3',
          300: '#D4B89B',
          400: '#B88B63',
          500: '#94663B',
          600: '#754D27',
          700: '#5A381A',
          800: '#422710',
          900: '#2A1708',
        }
      }
    },
  },
  plugins: [],
}
