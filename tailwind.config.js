/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    fontFamily: {
      sans: ['-apple-system', 'BlinkMacSystemFont', 'Inter', 'Segoe UI', 'system-ui', 'sans-serif'],
      mono: ['ui-monospace', 'SF Mono', 'Menlo', 'Consolas', 'monospace'],
    },
    extend: {
      colors: {
        rail: 'var(--rail)',
        page: 'var(--page)',
        card: 'var(--card)',
        raised: 'var(--raised)',
        hover: 'var(--hover)',
        line: 'var(--line)',
        fg: { DEFAULT: 'var(--fg)', 2: 'var(--fg-2)', 3: 'var(--fg-3)' },
        accent: 'var(--accent)',
        select: 'var(--select)',
        danger: 'var(--danger)',
        ok: 'var(--ok)',
      },
      borderRadius: { sm: '4px', DEFAULT: '8px', md: '8px', lg: '12px', xl: '16px' },
      transitionTimingFunction: { out: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    },
  },
  plugins: [],
};
