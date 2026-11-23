import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { VoLine } from '../filmTimeline';
import { color, font } from '../theme';

type Props = {
  line: VoLine;
  at: number; // frame (relative to the enclosing sequence) where the line's audio starts
  split?: number; // word index where the second phrase starts
  second?: 'accent' | 'sub' | 'next'; // second phrase: same size in the accent blue, a smaller grey sub line, or (`next`)
  // each sentence replacing the one before it in place, at full size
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
  if (second === 'next') {
    // Sentences stack in one grid cell, so the block is as tall as the longest and nothing reflows; each fades out as
    // the next one's first word arrives.
    const starts = [0, ...words.flatMap((w, i) => (i > 0 && /[.?!]$/.test(words[i - 1].text) ? [i] : []))];
    const show = (i: number) => frame - at - Math.round(words[i].start * fps);
    return (
      <div style={{ display: 'grid', textAlign: align, maxWidth }}>
        {starts.map((s0, k) => {
          const end = starts[k + 1];
          const o = end === undefined ? 1 : Math.min(1, Math.max(0, -show(end) / 6));
          return (
            <div key={k} style={{ gridArea: '1 / 1', alignSelf: 'center', opacity: o, fontFamily: font.display, fontSize: size, lineHeight: 1.08, letterSpacing: '-0.02em' }}>
              {words.slice(s0, end).map((w, i) => word(w, i, size, color.t1, 500))}
            </div>
          );
        })}
      </div>
    );
  }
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
