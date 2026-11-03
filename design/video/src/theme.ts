// Palette and type from the public site (app/assets/css/main.css --lp-*), so the film and the landing page match.
export const color = {
  bg: '#0a0a0c',
  bg2: '#111114',
  surface: '#17171b',
  line: 'rgba(255, 255, 255, 0.07)',
  line2: 'rgba(255, 255, 255, 0.12)',
  t1: '#f2f0eb',
  t2: '#9a978f',
  t3: '#5d5b56',
  primary: '#3b82f6',
  primaryB: '#60a5fa',
  accentText: '#7ea6f8'
} as const;

export const font = {
  display: "'Outfit', system-ui, sans-serif",
  text: "'Source Sans 3', system-ui, sans-serif"
} as const;

export const FPS = 30;
export const sec = (s: number) => Math.round(s * FPS);
