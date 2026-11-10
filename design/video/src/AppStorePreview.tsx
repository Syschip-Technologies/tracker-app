import { AbsoluteFill, Audio, Img, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Media } from './components/Media';
import { copy } from './copy';
import { type ShotMap, usesStandIn } from './shots';
import { color, font, FPS } from './theme';
import type { MusicCues } from './YearAgoFilm';

// App Store app preview (886x1920, 29.5 s). Story directed with Astra after the owner's v1 review: three beats with
// time to absorb each (see your life -> start your story -> rediscover a memory). Design after the owner's v3 and v4
// reviews (2026-11-10): the copy sits above the app, in reading order (claim, then proof) and clear of the playback
// controls iOS lays over a preview's lower edge. A constant header (logo lockup, then the beat's caption, always in the
// same place) on a dark navy ground from the app's own palette, over a floating phone-screen inset: the app's real
// screens from its header to its tab bar or footer (capture/appstore-plate.sh, one crop, held frames included), all
// corners rounded, with the same gap above it (to a two-line caption) as below it. Only the app's screens, no device
// bezel, no touches shown (Apple app preview guidance, App Review 2.3.4); muted autoplay, so captions carry it,
// appearing whole and staying 4-6 s; no narration. The required login and subscription disclosure pops out over the
// last screen as a card in a different material; no prices or other platforms.
const s = (x: number) => Math.round(x * FPS);
const TOTAL = s(29.5);
export const previewFrames = (_shots?: ShotMap) => TOTAL;

const W = 886;
const H = 1920;
const CAPTION_TOP = 144;
const CAPTION_LINE = 68;
const CAPTION_BOTTOM = CAPTION_TOP + 2 * CAPTION_LINE; // a two-line caption's last line box
// The plate is 784x1528; the inset is centred with equal gaps to the caption above and the frame's edge below (56 px).
const SCREEN = { w: 784, h: 1528, radius: 64 };
const GAP = (H - CAPTION_BOTTOM - SCREEN.h) / 2;
const CARD = { ...SCREEN, x: (W - SCREEN.w) / 2, y: CAPTION_BOTTOM + GAP };
const INSET = 56; // header text left edge
const CLOSE = s(20.5); // Home's year-ago card: the closing beat
const GROUND = '#0b101c';
const GLOW = 'rgba(29, 61, 123, 0.6)'; // the app's navy (Home and My Story headers)

// Captions: [from, to, text]. Each fades out over its last 4 frames and the next fades in over its first 4.
const CAPTIONS: [number, number, string][] = [
  [0, s(6), copy.preview.timeline],
  [s(6), s(10), copy.preview.speak],
  [s(10), s(16), copy.preview.review],
  [s(16), CLOSE, copy.preview.begun],
  [CLOSE, s(24.5), copy.preview.rediscover],
  [s(24.5), TOTAL, copy.preview.promise]
];
const TEXT_FADE = 4;
const NOTICE_AT = CLOSE + s(0.8); // after the dissolve to Home has settled

export const AppStorePreview = ({ shots, music, musicCues = null }: { shots: ShotMap; music: string | null; musicCues?: MusicCues | null }) => {
  const rehearsal = usesStandIn(shots, 'appStore');
  // Music: the track's main lift lands on the closing beat (20.5 s); it fades over the last 2 s.
  const trim = musicCues ? Math.round(musicCues.major * FPS) - CLOSE : 0;
  return (
    <AbsoluteFill style={{ background: `radial-gradient(1100px 620px at 18% -8%, ${GLOW}, transparent 70%), ${GROUND}` }}>
      <Lockup />
      {CAPTIONS.map(([from, to, text], i) => (
        <Sequence key={i} from={from} durationInFrames={to - from} layout="none">
          <Caption text={text} length={to - from} fadeIn={from > 0} fadeOut={to < TOTAL} />
        </Sequence>
      ))}
      <div style={{ position: 'absolute', left: CARD.x, top: CARD.y, width: CARD.w, height: CARD.h, overflow: 'hidden', borderRadius: CARD.radius, boxShadow: '0 30px 90px rgba(0, 0, 0, 0.55), 0 0 70px rgba(59, 130, 246, 0.08)' }}>
        <Media shot={shots.appStorePlate} boxWidth={CARD.w} boxHeight={CARD.h} />
        {/* A hairline rim over the footage edge, so the screen reads as one lit surface against the ground. */}
        <div style={{ position: 'absolute', inset: 0, borderRadius: 'inherit', boxShadow: 'inset 0 0 0 1.5px rgba(255, 255, 255, 0.12)' }} />
      </div>
      <Sequence from={NOTICE_AT} durationInFrames={TOTAL - NOTICE_AT} layout="none"><Notice /></Sequence>
      {rehearsal ? <div style={{ position: 'absolute', top: 24, right: 24, fontFamily: font.display, fontSize: 18, letterSpacing: '0.14em', color: '#ffd27a' }}>REHEARSAL</div> : null}
      {music ? (
        <Sequence from={Math.max(0, -trim)}>
          <Audio src={staticFile(music)} trimBefore={Math.max(0, trim)} volume={(f) => interpolate(f + Math.max(0, -trim), [0, 10, TOTAL - 60, TOTAL], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />
        </Sequence>
      ) : null}
    </AbsoluteFill>
  );
};

// The brand, constant above the changing caption: the mark and the wordmark (as in the film's end card).
const Lockup = () => {
  const markH = 56;
  return (
    <div style={{ position: 'absolute', left: INSET, top: 52, display: 'flex', alignItems: 'center', gap: 16 }}>
      <Img src={staticFile('brand/mark.svg')} style={{ height: markH }} />
      <div style={{ height: markH * 0.46, aspectRatio: '5563 / 970', backgroundColor: color.t1, WebkitMaskImage: `url(${staticFile('brand/wordmark.svg')})`, WebkitMaskSize: 'contain', WebkitMaskRepeat: 'no-repeat', maskImage: `url(${staticFile('brand/wordmark.svg')})`, maskSize: 'contain', maskRepeat: 'no-repeat' }} />
    </div>
  );
};

// Top-aligned with set line breaks, the *accent* words in the brand's light blue; never word by word.
const Caption = ({ text, length, fadeIn, fadeOut }: { text: string; length: number; fadeIn: boolean; fadeOut: boolean }) => {
  const frame = useCurrentFrame();
  const o = Math.min(
    fadeIn ? interpolate(frame, [0, TEXT_FADE], [0, 1], { extrapolateRight: 'clamp' }) : 1,
    fadeOut ? interpolate(frame, [length - TEXT_FADE, length], [1, 0], { extrapolateLeft: 'clamp' }) : 1
  );
  return (
    <div style={{ position: 'absolute', left: INSET, top: CAPTION_TOP, width: W - 2 * INSET, opacity: o, whiteSpace: 'pre-line', fontFamily: font.display, fontSize: 60, fontWeight: 500, lineHeight: `${CAPTION_LINE}px`, letterSpacing: '-0.6px', color: color.t1 }}>
      {text.split('*').map((part, i) => <span key={i} style={i % 2 ? { color: color.accentText } : undefined}>{part}</span>)}
    </div>
  );
};

// Login and subscription disclosure (Apple requires it), styled as an overlay, never as app UI: a light card in the
// site's warm off-white, wider than the screen so it breaks the inset's edges, lifted by a deep shadow, popping in on
// a spring over the closing screen between the year-ago card and the tab bar and staying to the end.
const Notice = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame, fps, config: { damping: 14, stiffness: 160, mass: 0.8 } });
  const o = interpolate(frame, [0, 6], [0, 1], { extrapolateRight: 'clamp' });
  const width = CARD.w + 2 * 24;
  return (
    <div style={{ position: 'absolute', left: (W - width) / 2, width, top: CARD.y + CARD.h - 300, // above the tab bar (source row 2220)
      opacity: o, transform: `translateY(${(1 - p) * 40}px) scale(${0.9 + 0.1 * p})`, transformOrigin: '50% 100%', display: 'flex', alignItems: 'center', gap: 26, padding: '30px 36px', borderRadius: 36, background: color.t1, boxShadow: '0 28px 70px rgba(0, 0, 0, 0.6), 0 6px 18px rgba(0, 0, 0, 0.35)' }}>
      <div style={{ flex: 'none', width: 64, height: 64, borderRadius: 20, background: 'rgba(21, 93, 252, 0.10)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Img src={staticFile('brand/mark.svg')} style={{ height: 40 }} />
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontFamily: font.display, fontSize: 34, fontWeight: 600, lineHeight: '42px', color: '#0b101c' }}>{copy.preview.disclosure.title}</div>
        <div style={{ fontFamily: font.text, fontSize: 30, lineHeight: '38px', color: '#4a4f5c' }}>{copy.preview.disclosure.body}</div>
      </div>
    </div>
  );
};
