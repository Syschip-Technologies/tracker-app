import { AbsoluteFill, interpolate, random, useCurrentFrame, useVideoConfig } from 'remotion';
import { color } from '../theme';

// Dark canvas with the landing hero's faint top glow and a sparse life-in-weeks dot field that lights slowly.
export const Backdrop = ({ dots = true }: { dots?: boolean }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const step = 26;
  const cols = Math.ceil(width / step);
  const rows = Math.ceil(height / step);
  const lit = dots
    ? Array.from({ length: 140 }, (_, i) => {
      const at = Math.floor(random(`t${i}`) * 900);
      const life = interpolate(frame, [at, at + 20, at + 120, at + 160], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
      return { x: Math.floor(random(`x${i}`) * cols) * step, y: Math.floor(random(`y${i}`) * rows) * step, o: life * 0.5 };
    })
    : [];
  return (
    <AbsoluteFill style={{ background: color.bg }}>
      <AbsoluteFill style={{ background: 'radial-gradient(70% 50% at 50% -10%, rgba(59,130,246,0.18), transparent 70%)' }} />
      {dots ? (
        <svg width={width} height={height} style={{ position: 'absolute', inset: 0 }}>
          <defs>
            <pattern id="grid" width={step} height={step} patternUnits="userSpaceOnUse">
              <circle cx={step / 2} cy={step / 2} r={1.6} fill="rgba(255,255,255,0.06)" />
            </pattern>
          </defs>
          <rect width={width} height={height} fill="url(#grid)" />
          {lit.map((d, i) => <circle key={i} cx={d.x + step / 2} cy={d.y + step / 2} r={2.4} fill={color.primaryB} opacity={d.o} />)}
        </svg>
      ) : null}
    </AbsoluteFill>
  );
};
