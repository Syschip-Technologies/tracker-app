import type { ReactNode } from 'react';
import { color } from '../theme';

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
