import type { CSSProperties, ReactNode } from 'react';
import { AbsoluteFill, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import type { VoLine } from '../filmTimeline';
import type { ResolvedShot } from '../shots';
import { color, font } from '../theme';
import { Media } from './Media';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

// Fades a scene in and out over `edge` frames, so adjacent scenes dip through the dark ground.
export const Fade = ({ length, edge = 7, children }: { length: number; edge?: number; children: ReactNode }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, edge, length - edge, length], [0, 1, 1, 0], clamp);
  return <AbsoluteFill style={{ opacity: o }}>{children}</AbsoluteFill>;
};

// Rises in on a soft spring, then drifts and pushes in slightly for the rest of the scene.
export const Rise = ({ delay = 0, from = 70, push = 0.03, style, children }: { delay?: number; from?: number; push?: number; style?: CSSProperties; children: ReactNode }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const p = spring({ frame: frame - delay, fps, config: { damping: 200, mass: 0.9 } });
  const drift = interpolate(frame, [0, durationInFrames], [0, 1], clamp);
  return (
    <div style={{ position: 'absolute', opacity: p, transform: `translateY(${(1 - p) * from - drift * 10}px) scale(${0.96 + 0.04 * p + push * drift})`, transformOrigin: '50% 40%', ...style }}>
      {children}
    </div>
  );
};

// Odometer date: a fixed day line over a year whose digits roll (down when going back in time). `rollAt` is the frame
// the roll starts; before it the `from` year shows.
export const DateRoller = ({ day, from, to, rollAt, size, align = 'center', note }: { day: string; from: number; to: number; rollAt: number; size: number; align?: 'left' | 'center'; note?: string }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const a = String(from);
  const b = String(to);
  const p = spring({ frame: frame - rollAt, fps, config: { damping: 14, mass: 0.9, stiffness: 90 } });
  const noteIn = spring({ frame: frame - rollAt - 14, fps, config: { damping: 200 } });
  const digitH = size * 1.05;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: align === 'center' ? 'center' : 'flex-start', gap: size * 0.12 }}>
      <div style={{ fontFamily: font.display, fontSize: size * 0.3, fontWeight: 500, letterSpacing: '0.16em', textTransform: 'uppercase', color: color.t2 }}>{day}</div>
      <div style={{ display: 'flex', fontFamily: font.display, fontSize: size, fontWeight: 600, letterSpacing: '-0.01em', color: color.t1, lineHeight: 1 }}>
        {[...a].map((d, i) => {
          if (d === b[i]) return <span key={i} style={{ height: digitH, display: 'inline-block' }}>{d}</span>;
          // The strip holds the old digit over the new one and scrolls so the new one lands in the window.
          const strip = [d, b[i]];
          return (
            <span key={i} style={{ height: digitH, overflow: 'hidden', display: 'inline-block', position: 'relative' }}>
              <span style={{ display: 'flex', flexDirection: 'column', transform: `translateY(${-p * digitH * (strip.length - 1)}px)` }}>
                {strip.map((s, k) => <span key={k} style={{ height: digitH, display: 'block', color: k === strip.length - 1 ? color.accentText : color.t1 }}>{s}</span>)}
              </span>
            </span>
          );
        })}
      </div>
      {note ? <div style={{ opacity: noteIn, fontFamily: font.text, fontSize: size * 0.24, color: color.accentText, letterSpacing: '0.02em' }}>{note}</div> : null}
    </div>
  );
};

// Clara's Life Setup input, made visible: her name, a waveform drawn from her real audio envelope, and her words as
// she says them. An editorial graphic beside the real recording screen, not app UI.
export const ClaraVoice = ({ line, at, width, label }: { line: VoLine; at: number; width: number; label: string }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const local = frame - at;
  const bars = 42;
  const env = line.envelope;
  const p = spring({ frame: frame - at + 8, fps, config: { damping: 200 } });
  const h = width * 0.16;
  return (
    <div style={{ width, opacity: p, transform: `translateY(${(1 - p) * 24}px)` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 18 }}>
        <span style={{ width: 12, height: 12, borderRadius: 6, background: '#ef4444', boxShadow: '0 0 18px rgba(239,68,68,0.7)', opacity: local >= 0 && local < line.duration * fps ? 1 : 0.35 }} />
        <span style={{ fontFamily: font.display, fontSize: width * 0.045, letterSpacing: '0.14em', textTransform: 'uppercase', color: color.t2 }}>{label}</span>
      </div>
      <Waveform envelope={env} local={local} bars={bars} height={h} gap={width * 0.008} />
      <div style={{ marginTop: 22, fontFamily: font.text, fontStyle: 'italic', fontSize: width * 0.062, lineHeight: 1.35, color: color.t1 }}>
        {'“'}
        {line.words.map((w, i) => {
          const q = spring({ frame: local - Math.round(w.start * fps) + 2, fps, config: { damping: 200, mass: 0.4 } });
          return <span key={i} style={{ opacity: 0.18 + 0.82 * q }}>{i > 0 ? ' ' : ''}{w.text}</span>;
        })}
        {'”'}
      </div>
    </div>
  );
};

// A voice made visible: bar i shows the level i frames ago, so the wave scrolls left as the line is spoken.
export const Waveform = ({ envelope, local, bars, height, gap }: { envelope: number[]; local: number; bars: number; height: number; gap: number }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap, height }}>
    {Array.from({ length: bars }, (_, i) => {
      const k = local - (bars - 1 - i);
      const v = k >= 0 && k < envelope.length ? envelope[k] : 0;
      return <span key={i} style={{ flex: 1, height: Math.max(4, v * height), borderRadius: 4, background: `rgba(126,166,248,${0.35 + 0.65 * v})` }} />;
    })}
  </div>
);

const PHOTOS = ['beach-friends-1', 'couple-1', 'dogs-1', 'cafe-1', 'graduation-2', 'christmas-1', 'friends-1', 'halloween-2', 'moving-house-1', 'dad-cooking', 'cheerlead', 'fishing', 'couple-2', 'brother-2'];

// A camera roll that never ends: columns of the persona's photos drift upward while they lose focus and colour.
export const PhotoDrift = ({ columns, box, fadeLeft = false }: { columns: number; box: { left: number; top: number; width: number; height: number }; fadeLeft?: boolean }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const gap = 18;
  const colW = (box.width - gap * (columns - 1)) / columns;
  const cellH = colW * 1.22;
  const t = interpolate(frame, [0, durationInFrames], [0, 1], clamp);
  const blur = interpolate(t, [0.3, 0.9], [0, 14], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const grey = interpolate(t, [0.25, 0.85], [0, 0.85], clamp);
  return (
    <div style={{ position: 'absolute', ...box, overflow: 'hidden', filter: `blur(${blur}px) grayscale(${grey}) brightness(${1 - grey * 0.45})` }}>
      {Array.from({ length: columns }, (_, c) => {
        const speed = 2.2 + (c % 3) * 0.6;
        const offset = (c % 2 ? -cellH * 0.45 : 0) - frame * speed;
        return (
          <div key={c} style={{ position: 'absolute', left: c * (colW + gap), top: offset, width: colW, display: 'flex', flexDirection: 'column', gap }}>
            {Array.from({ length: 8 }, (_, r) => {
              const name = PHOTOS[(c * 5 + r * 3) % PHOTOS.length];
              return <Img key={r} src={staticFile(`photos/${name}.jpg`)} style={{ width: colW, height: cellH, objectFit: 'cover', borderRadius: 20 }} />;
            })}
          </div>
        );
      })}
      <AbsoluteFill style={{ background: `linear-gradient(${color.bg} 0%, transparent 18%, transparent 82%, ${color.bg} 100%)` }} />
      {fadeLeft ? <AbsoluteFill style={{ background: `linear-gradient(90deg, ${color.bg} 0%, transparent 22%)` }} /> : null}
    </div>
  );
};

// A real UI crop (from an iPhone still), enlarged with a soft lift: a card the viewer can read.
export const Lifted = ({ shot, width, delay, style }: { shot: ResolvedShot; width: number; delay: number; style: CSSProperties }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const crop = shot.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const height = (width * crop.h * shot.height) / (crop.w * shot.width);
  const p = spring({ frame: frame - delay, fps, config: { damping: 18, mass: 0.8 } });
  return (
    <div style={{ position: 'absolute', width, height, borderRadius: width * 0.035, overflow: 'hidden', opacity: Math.min(1, p * 1.5), transform: `translateY(${(1 - p) * 40}px) scale(${0.92 + 0.08 * p})`, boxShadow: '0 50px 120px rgba(0,0,0,0.65), 0 0 0 1.5px rgba(255,255,255,0.10), 0 0 90px rgba(59,130,246,0.18)', ...style }}>
      <Media shot={shot} boxWidth={width} boxHeight={height} />
    </div>
  );
};

// The story spine: the vertical line and dots of My Story run down the frame as the film plays.
export const Spine = ({ x, marks, total }: { x: number; marks: number[]; total: number }) => {
  const frame = useCurrentFrame();
  const { height } = useVideoConfig();
  const y = interpolate(frame, [0, total], [0, height], clamp);
  return (
    <svg width={40} height={height} style={{ position: 'absolute', left: x - 20, top: 0 }}>
      <line x1={20} y1={0} x2={20} y2={y} stroke="rgba(126,166,248,0.22)" strokeWidth={2} />
      {marks.filter((m) => m <= frame).map((m, i) => {
        const my = (m / total) * height;
        const p = interpolate(frame, [m, m + 10], [0, 1], clamp);
        return <circle key={i} cx={20} cy={my} r={5 * p} fill={color.accentText} opacity={0.7} />;
      })}
      <circle cx={20} cy={y} r={6} fill={color.primaryB} />
    </svg>
  );
};
