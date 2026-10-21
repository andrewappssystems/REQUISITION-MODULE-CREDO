/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html','./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          50:  '#eef1f8',
          100: '#d8e0ef',
          200: '#b0c0df',
          300: '#7e97c8',
          400: '#4d6eb0',
          500: '#2d4f8f',
          600: '#1B3A6B',  // primary
          700: '#162f57',
          800: '#122443',
          900: '#0e1b33',
        }
      },
      fontFamily: {
        sans: ['Inter','system-ui','sans-serif']
      }
    }
  },
  plugins: []
}
