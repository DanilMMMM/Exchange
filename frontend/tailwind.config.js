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
          primary: '#080A0D',     // Deep obsidian backdrop & 1px panel grid gaps
          secondary: '#0C0F14',   // Sub-headers, recessed bars & table headers
          card: '#111419',        // Main terminal work panels & cards
          panel: '#161A22',       // Inputs, segmented controls & elevated pills
          hover: '#1D222C',       // Clean subtle hover state
        },
        border: {
          subtle: '#191D24',
          DEFAULT: '#1E232B',     // Strict 1px fintech hairline divider
          focus: '#2F3744',
        },
        text: {
          primary: '#EAECEF',     // Crisp institutional silver-white
          secondary: '#7B8494',   // Clean muted slate secondary
          muted: '#555D6B',       // De-emphasized labels
        },
        trade: {
          buy: '#0ECB81',         // Emerald Buy / Long / Profit
          'buy-hover': '#0BB572',
          'buy-subtle': 'rgba(14, 203, 129, 0.12)',
          sell: '#F6465D',        // Crimson Sell / Short / Loss
          'sell-hover': '#E03850',
          'sell-subtle': 'rgba(246, 70, 93, 0.12)',
        },
        accent: {
          gold: '#F0B90B',        // Amber/Gold VIP & active focus accent
          'gold-hover': '#FCD535',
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
