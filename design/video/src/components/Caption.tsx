import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { VoLine } from '../filmTimeline';
import { color, font } from '../theme';

type Props = {
  line: VoLine;
  at: number; // frame (relative to the enclosing sequence) where the line's audio starts
  split?: number; // word index where the second phrase starts
  second?: 'accent' | 'sub'; // second phrase: same size in the accent blue, or a smaller grey sub line
  skip?: number; // leading words not shown (e.g. the brand name the logo already says)
  size: number;
  align?: 'left' | 'center';
  maxWidth?: number;
};

// Kinetic captions: every spoken word appears on its voice-over timing, so the film reads with the sound off and the
// words land with it on. Words hold their place before they appear, so lines never reflow.
export const Caption = ({ line, at, split, second = 'accent', skip = 0, size, align = 'left', maxWidth }: Props) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const words = line.words.slice(skip);
  const cut = split === undefined ? words.length : split - skip;
  const word = (w: (typeof words)[number], i: number, px: number, tone: string, weight: number) => {
    const p = spring({ frame: frame - at - Math.round(w.start * fps) + 3, fps, config: { damping: 200, mass: 0.5 } });
    return (
      <span key={i}>
        {i > 0 ? ' ' : null}
        <span style={{ display: 'inline-block', opacity: p, transform: `translateY(${(1 - p) * px * 0.3}px)`, color: tone, fontWeight: weight }}>{w.text}</span>
      </span>
    );
  };
  const lead = words.slice(0, cut);
  const rest = words.slice(cut);
  const subSize = Math.round(size * 0.42);
  return (
    <div style={{ textAlign: align, maxWidth }}>
      <div style={{ fontFamily: font.display, fontSize: size, lineHeight: 1.08, letterSpacing: '-0.02em' }}>
        {lead.map((w, i) => word(w, i, size, color.t1, 500))}
        {second === 'accent' && rest.length ? (
          <>
            <br />
            {rest.map((w, i) => word(w, i, size, color.accentText, 400))}
          </>
        ) : null}
      </div>
      {second === 'sub' && rest.length ? (
        <div style={{ marginTop: size * 0.4, fontFamily: font.text, fontSize: subSize, lineHeight: 1.35, color: color.t2 }}>
          {rest.map((w, i) => word(w, i, subSize, color.t2, 400))}
        </div>
      ) : null}
    </div>
  );
};
