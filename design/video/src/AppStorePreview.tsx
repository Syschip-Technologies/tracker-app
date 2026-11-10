import { AbsoluteFill, Audio, Easing, Img, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { Media } from './components/Media';
import { copy } from './copy';
import { type ShotMap, usesStandIn } from './shots';
import { color, font, FPS } from './theme';
import type { MusicCues } from './YearAgoFilm';

// App Store app preview (886x1920, 29.5 s). Story directed with Astra after the owner's v1 review: three beats with
// time to absorb each (see your life -> start your story -> rediscover a memory). Design v4 after the owner's v3 review
// (2026-11-10): the copy sits above the app, in reading order (claim, then proof) and clear of the playback controls
// iOS lays over a preview's lower edge. A constant header (logo lockup, then the beat's caption, always in the same
// place) on a dark navy ground taken from the app's own palette, over one screen card: the app's real screens from
// its header to its tab bar or footer (capture/appstore-plate.sh, one crop, held frames included), rounded at the top
// and running off the bottom edge. Only the app's screens, no touches shown (Apple app preview guidance, App Review
// 2.3.4); muted autoplay, so captions carry it, appearing whole and staying 4-6 s; no narration. The required login
// and subscription disclosure is a notice card over the bottom of the last screen; no prices or other platforms.
const s = (x: number) => Math.round(x * FPS);
const TOTAL = s(29.5);
export const previewFrames = (_shots?: ShotMap) => TOTAL;

const W = 886;
const H = 1920;
const CARD = { x: 40, y: 350, w: 806, h: 1570, radius: 44 }; // the plate is 806x1570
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
      <div style={{ position: 'absolute', left: CARD.x, top: CARD.y, width: CARD.w, height: CARD.h, overflow: 'hidden', borderRadius: `${CARD.radius}px ${CARD.radius}px 0 0`, boxShadow: '0 -18px 60px rgba(0, 0, 0, 0.45)' }}>
        <Media shot={shots.appStorePlate} boxWidth={CARD.w} boxHeight={CARD.h} />
        <Sequence from={CLOSE} durationInFrames={TOTAL - CLOSE} layout="none"><Notice /></Sequence>
        {/* A hairline rim over the footage edge, so the screen reads as one lit surface against the ground. */}
        <div style={{ position: 'absolute', inset: 0, borderRadius: 'inherit', boxShadow: 'inset 0 0 0 1.5px rgba(255, 255, 255, 0.10)' }} />
      </div>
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
    <div style={{ position: 'absolute', left: INSET, top: 144, width: W - 2 * INSET, opacity: o, whiteSpace: 'pre-line', fontFamily: font.display, fontSize: 60, fontWeight: 500, lineHeight: '68px', letterSpacing: '-0.6px', color: color.t1 }}>
      {text.split('*').map((part, i) => <span key={i} style={i % 2 ? { color: color.accentText } : undefined}>{part}</span>)}
    </div>
  );
};

// Login and subscription disclosure (Apple requires it): a notice docked like a sheet over the bottom of the closing
// screen, covering its tab bar whole (no half-hidden labels) and stopping below the journal card, clear of the
// year-ago card. It rises in with the closing beat's dissolve and stays to the end.
const Notice = () => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [0, 10], [0, 1], { easing: Easing.out(Easing.cubic), extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 172, opacity: p, transform: `translateY(${(1 - p) * 24}px)`, display: 'flex', alignItems: 'center', gap: 24, padding: '0 40px 6px', borderRadius: '30px 30px 0 0', background: 'rgba(17, 23, 36, 0.96)', backdropFilter: 'blur(18px)', boxShadow: 'inset 0 1.5px 0 rgba(255, 255, 255, 0.12), 0 -14px 40px rgba(0, 0, 0, 0.4)' }}>
      <svg width={48} height={48} viewBox="0 0 24 24" style={{ flex: 'none' }} aria-hidden>
        <circle cx={12} cy={12} r={12} fill="rgba(126, 166, 248, 0.16)" />
        <circle cx={12} cy={12} r={7.25} fill="none" stroke={color.accentText} strokeWidth={1.5} />
        <path d="M12 11.2v4.1" stroke={color.accentText} strokeWidth={1.6} strokeLinecap="round" />
        <circle cx={12} cy={8.7} r={0.95} fill={color.accentText} />
      </svg>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontFamily: font.display, fontSize: 33, fontWeight: 500, lineHeight: '40px', color: color.t1 }}>{copy.preview.disclosure.title}</div>
        <div style={{ fontFamily: font.text, fontSize: 30, lineHeight: '38px', color: color.t2, textWrap: 'balance' }}>{copy.preview.disclosure.body}</div>
      </div>
    </div>
  );
};
