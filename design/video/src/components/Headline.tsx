import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { color, font } from '../theme';

type Props = {
  lead: string;
  accent?: string;
  sub?: string;
  size: number;
  align?: 'left' | 'center';
  delay?: number; // frames
  exitAt?: number; // frame (relative) when it fades out
  maxWidth?: number;
};

// Two-tone headline like the landing chapters: lead in ink, the second phrase in the upright accent blue.
// Words rise in one after another; the sub line follows; everything fades together at exitAt.
export const Headline = ({ lead, accent, sub, size, align = 'left', delay = 0, exitAt, maxWidth }: Props) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const words = [...lead.split(' ').map((w) => ({ w, accent: false })), ...(accent ? accent.split(' ').map((w) => ({ w, accent: true })) : [])];
  const exit = exitAt === undefined ? 1 : interpolate(frame, [exitAt, exitAt + 10], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const subIn = spring({ frame: frame - delay - words.length * 3 - 8, fps, config: { damping: 200 } });
  return (
    <div style={{ textAlign: align, maxWidth, opacity: exit }}>
      <div style={{ fontFamily: font.display, fontSize: size, fontWeight: 500, lineHeight: 1.06, letterSpacing: '-0.02em', color: color.t1 }}>
        {words.map(({ w, accent: isAccent }, i) => {
          const p = spring({ frame: frame - delay - i * 3, fps, config: { damping: 200, mass: 0.6 } });
          const breakBefore = isAccent && i > 0 && !words[i - 1].accent;
          return (
            <span key={i}>
              {breakBefore ? <br /> : i > 0 ? ' ' : null}
              <span style={{ display: 'inline-block', opacity: p, transform: `translateY(${(1 - p) * size * 0.35}px)`, color: isAccent ? color.accentText : color.t1, fontWeight: isAccent ? 400 : 500 }}>{w}</span>
            </span>
          );
        })}
      </div>
      {sub ? (
        <div style={{ marginTop: size * 0.42, fontFamily: font.text, fontSize: size * 0.34, lineHeight: 1.35, color: color.t2, opacity: subIn, transform: `translateY(${(1 - subIn) * 12}px)` }}>{sub}</div>
      ) : null}
    </div>
  );
};
