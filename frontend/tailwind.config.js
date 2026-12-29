/** @type {import('tailwindcss').Config} */
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        canvas: token('canvas'),
        surface: token('surface'),
        sunken: token('sunken'),
        ink: token('ink'),
        body: token('body'),
        muted: token('muted'),
        line: token('line'),
        'line-strong': token('line-strong'),
        brand: { DEFAULT: token('brand'), strong: token('brand-strong'), soft: token('brand-soft') },
        // The four scoring factors always use the same colours (blue, violet, teal, plum)...
        factor: { skill: token('f-skill'), workload: token('f-workload'), availability: token('f-availability'), deadline: token('f-deadline') },
        // ...and green, amber and red are reserved for status and warnings.
        ok: { DEFAULT: token('ok'), soft: token('ok-soft') },
        warn: { DEFAULT: token('warn'), soft: token('warn-soft') },
        danger: { DEFAULT: token('danger'), soft: token('danger-soft') },
        critical: token('critical'),
      },
      // Words in green or amber use the darker text tone (see index.css); fills keep --ok and --warn.
      textColor: {
        ok: { DEFAULT: token('ok-text'), soft: token('ok-soft') },
        warn: { DEFAULT: token('warn-text'), soft: token('warn-soft') },
      },
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        display: ['"Bricolage Grotesque Variable"', '"IBM Plex Sans"', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem' }],
      },
      borderRadius: {
        control: '0.5rem',
        card: '0.625rem',
        panel: '0.875rem',
      },
      boxShadow: {
        panel: '0 1px 2px rgb(var(--shadow) / 0.05)',
        raised: '0 4px 14px -2px rgb(var(--shadow) / 0.10), 0 2px 4px -2px rgb(var(--shadow) / 0.06)',
        overlay: '0 20px 48px -12px rgb(var(--shadow) / 0.28), 0 4px 12px -4px rgb(var(--shadow) / 0.12)',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'pop-in': { from: { opacity: '0', transform: 'translateY(6px) scale(0.98)' }, to: { opacity: '1', transform: 'translateY(0) scale(1)' } },
        'slide-in': { from: { opacity: '0', transform: 'translateX(16px)' }, to: { opacity: '1', transform: 'translateX(0)' } },
        grow: { from: { transform: 'scaleX(0)' }, to: { transform: 'scaleX(1)' } },
      },
      animation: {
        'fade-in': 'fade-in 150ms ease-out',
        'pop-in': 'pop-in 160ms ease-out',
        'slide-in': 'slide-in 180ms ease-out',
        grow: 'grow 700ms cubic-bezier(0.2, 0.8, 0.2, 1) both',
      },
    },
  },
  plugins: [],
};
