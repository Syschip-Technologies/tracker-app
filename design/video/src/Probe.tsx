import { AbsoluteFill, interpolate, staticFile, useCurrentFrame } from 'remotion';

const font = new FontFace('Outfit', `url(${staticFile('fonts/Outfit-latin.woff2')})`);
font.load().then((f) => document.fonts.add(f));

export const Probe = () => {
  const frame = useCurrentFrame();
  const y = interpolate(frame, [0, 30], [40, 0], { extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ background: '#0b0f17', color: '#f4f6fb', justifyContent: 'center', alignItems: 'center', fontFamily: 'Outfit' }}>
      <div style={{ fontSize: 120, transform: `translateY(${y}px)`, opacity: interpolate(frame, [0, 30], [0, 1]) }}>Your life, in chapters.</div>
    </AbsoluteFill>
  );
};
