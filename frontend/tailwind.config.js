/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        bg: {
          primary: 'rgb(var(--bg-primary) / <alpha-value>)',
          secondary: 'rgb(var(--bg-secondary) / <alpha-value>)',
          card: 'rgb(var(--bg-card) / <alpha-value>)',
          panel: 'rgb(var(--bg-panel) / <alpha-value>)',
          hover: 'rgb(var(--bg-hover) / <alpha-value>)',
        },
        border: {
          subtle: 'rgb(var(--border-subtle) / <alpha-value>)',
          DEFAULT: 'rgb(var(--border-default) / <alpha-value>)',
          focus: 'rgb(var(--border-focus) / <alpha-value>)',
        },
        text: {
          primary: 'rgb(var(--text-primary) / <alpha-value>)',
          secondary: 'rgb(var(--text-secondary) / <alpha-value>)',
          muted: 'rgb(var(--text-muted) / <alpha-value>)',
        },
        trade: {
          buy: 'rgb(var(--trade-buy) / <alpha-value>)',
          'buy-hover': 'rgb(var(--trade-buy-hover) / <alpha-value>)',
          'buy-subtle': 'rgba(14, 203, 129, 0.12)',
          sell: 'rgb(var(--trade-sell) / <alpha-value>)',
          'sell-hover': 'rgb(var(--trade-sell-hover) / <alpha-value>)',
          'sell-subtle': 'rgba(246, 70, 93, 0.12)',
        },
        accent: {
          gold: 'rgb(var(--accent-gold) / <alpha-value>)',
          'gold-hover': 'rgb(var(--accent-gold-hover) / <alpha-value>)',
          'gold-subtle': 'rgba(240, 185, 11, 0.12)',
          white: '#F8FAFC',
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      }
    },
  },
  plugins: [],
}
