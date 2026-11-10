import type { ReactNode } from 'react';
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { Media } from './components/Media';
import { copy } from './copy';
import { type ShotMap, usesStandIn } from './shots';
import { color, font, FPS } from './theme';
import type { MusicCues } from './YearAgoFilm';

// App Store app preview (886x1920, 29.5 s). Story directed with Astra after the owner's v1 review (three beats with
// time to absorb each: see your life -> start your story -> rediscover a memory); design v3 with Astra after the v2
// review (2026-11-10): one fixed layout for every beat, a solid brand-blue caption panel on top (the caption always
// in the same place, same size) over a full-width window of the app's own screens, cropped to drop the empty
// status-bar and home-indicator strips (capture/appstore-plate.sh builds that picture, held frames included, from the
// recordings in one pass). Only the app's screens, no touches shown (Apple app preview guidance, App Review 2.3.4);
// muted autoplay, so captions carry it, appearing whole and staying 4-6 s; no narration. The required login and
// subscription disclosure sits in a compact strip for the last 9 s; no prices or other platforms.
const s = (x: number) => Math.round(x * FPS);
const TOTAL = s(29.5);
export const previewFrames = (_shots?: ShotMap) => TOTAL;

const BLUE = '#155DFC'; // brand/mark.svg
const PANEL = 348; // caption panel height; the footage window fills the 1572 px below it
const INSET = 56; // text left edge, panel and disclosure strip
const CLOSE = s(20.5); // Home's year-ago card: the closing beat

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
    <AbsoluteFill style={{ background: color.bg }}>
      <div style={{ position: 'absolute', top: PANEL, left: 0, width: 886, height: 1920 - PANEL, overflow: 'hidden' }}>
        <Media shot={shots.appStorePlate} boxWidth={886} boxHeight={1920 - PANEL} />
      </div>
      <div style={{ position: 'absolute', inset: `0 0 auto 0`, height: PANEL, background: BLUE }}>
        {CAPTIONS.map(([from, to, text], i) => (
          <Sequence key={i} from={from} durationInFrames={to - from} layout="none">
            <Caption text={text} length={to - from} fadeIn={from > 0} fadeOut={to < TOTAL} />
          </Sequence>
        ))}
        <div style={{ position: 'absolute', left: INSET, top: 266, width: 192, aspectRatio: '5563 / 970', backgroundColor: '#ffffff', WebkitMaskImage: `url(${staticFile('brand/wordmark.svg')})`, WebkitMaskSize: 'contain', WebkitMaskRepeat: 'no-repeat', maskImage: `url(${staticFile('brand/wordmark.svg')})`, maskSize: 'contain', maskRepeat: 'no-repeat' }} />
      </div>
      <Sequence from={CLOSE} durationInFrames={TOTAL - CLOSE} layout="none"><Disclosure /></Sequence>
      {rehearsal ? <div style={{ position: 'absolute', top: 24, right: 24, fontFamily: font.display, fontSize: 18, letterSpacing: '0.14em', color: '#ffd27a' }}>REHEARSAL</div> : null}
      {music ? (
        <Sequence from={Math.max(0, -trim)}>
          <Audio src={staticFile(music)} trimBefore={Math.max(0, trim)} volume={(f) => interpolate(f + Math.max(0, -trim), [0, 10, TOTAL - 60, TOTAL], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />
        </Sequence>
      ) : null}
    </AbsoluteFill>
  );
};

// The panel stays opaque; only the text changes. Captions are top-aligned with set line breaks, never word by word.
const Caption = ({ text, length, fadeIn, fadeOut }: { text: string; length: number; fadeIn: boolean; fadeOut: boolean }) => {
  const frame = useCurrentFrame();
  const o = Math.min(
    fadeIn ? interpolate(frame, [0, TEXT_FADE], [0, 1], { extrapolateRight: 'clamp' }) : 1,
    fadeOut ? interpolate(frame, [length - TEXT_FADE, length], [1, 0], { extrapolateLeft: 'clamp' }) : 1
  );
  return (
    <div style={{ position: 'absolute', left: INSET, top: 54, width: 886 - 2 * INSET, opacity: o, whiteSpace: 'pre-line', fontFamily: font.display, fontSize: 68, fontWeight: 500, lineHeight: '76px', letterSpacing: '-0.7px', color: '#ffffff' }}>
      {text}
    </div>
  );
};

// Login and subscription disclosure (Apple requires it): a compact strip in the panel's blue across the bottom of the
// footage, below the year-ago card, arriving with the closing beat's dissolve.
const Disclosure = (): ReactNode => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, 6], [0, 1], { extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', left: 0, top: 1768, width: 886, height: 152, background: BLUE, opacity: o, display: 'flex', alignItems: 'center', padding: `0 ${INSET}px` }}>
      <div style={{ whiteSpace: 'pre-line', fontFamily: font.text, fontSize: 36, lineHeight: '44px', color: '#ffffff' }}>{copy.preview.disclosure}</div>
    </div>
  );
};
