import type { ReactNode } from 'react';
import { color, font } from '../theme';

// A generic modern phone (not a specific trademarked device): rounded body, thin bezel, screen at the
// capture's 1170:2532 aspect. `width` is the screen width in px.
export const PHONE_ASPECT = 2532 / 1170;
export const Phone = ({ width, children }: { width: number; children: ReactNode }) => {
  const bezel = width * 0.035;
  const radius = width * 0.13;
  return (
    <div style={{ width: width + bezel * 2, height: width * PHONE_ASPECT + bezel * 2, padding: bezel, borderRadius: radius + bezel, background: '#050506', boxShadow: `0 0 0 1.5px ${color.line2}, 0 40px 120px rgba(0,0,0,0.6), 0 0 80px rgba(59,130,246,0.10)` }}>
      <div style={{ position: 'relative', width, height: width * PHONE_ASPECT, borderRadius: radius, overflow: 'hidden', background: color.bg }}>
        {children}
      </div>
    </div>
  );
};

// Minimal browser window: one bar with three dots and the address, then the page at 16:10.
export const BROWSER_BAR = 0.034;
export const Browser = ({ width, height, children }: { width: number; height: number; children: ReactNode }) => {
  const bar = Math.round(width * BROWSER_BAR);
  return (
    <div style={{ width, height: height + bar, borderRadius: width * 0.012, overflow: 'hidden', background: color.surface, boxShadow: `0 0 0 1.5px ${color.line2}, 0 40px 120px rgba(0,0,0,0.55)` }}>
      <div style={{ height: bar, display: 'flex', alignItems: 'center', gap: bar * 0.22, padding: `0 ${bar * 0.5}px`, background: color.bg2, borderBottom: `1px solid ${color.line}` }}>
        {[0, 1, 2].map((i) => <span key={i} style={{ width: bar * 0.26, height: bar * 0.26, borderRadius: '50%', background: 'rgba(255,255,255,0.14)' }} />)}
        <span style={{ marginLeft: bar * 0.6, padding: `${bar * 0.1}px ${bar * 0.5}px`, borderRadius: bar, background: 'rgba(255,255,255,0.05)', fontFamily: font.text, fontSize: bar * 0.38, color: color.t2 }}>allmydays.co/app</span>
      </div>
      <div style={{ position: 'relative', width, height, overflow: 'hidden' }}>{children}</div>
    </div>
  );
};
