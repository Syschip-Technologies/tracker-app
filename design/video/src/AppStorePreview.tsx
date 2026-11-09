import type { CSSProperties, ReactNode } from 'react';
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Media } from './components/Media';
import { copy } from './copy';
import { type ResolvedShot, type ShotMap, usesStandIn } from './shots';
import { color, font, FPS } from './theme';
import type { MusicCues } from './YearAgoFilm';

// App Store app preview (886x1920, 29.5 s), directed with Astra after the owner's review of v1 (2026-11-09): three
// beats with time to absorb each, see your life -> start your story -> rediscover a memory. Only the app's own
// screens, full screen, no touches shown (Apple app preview guidance, App Review 2.3.4); muted autoplay, so captions
// carry it, appearing whole and staying 4-6 s; no narration. Held frames are stills extracted from the captures.
// The required login/subscription disclosure stays on screen for the last 9 s; no prices or other platforms.
type Seg = { at: number; len: number; hold?: string; play?: { shot: 'phoneStory' | 'appStoreSetupTake'; from: number; rate?: number }; dissolve?: boolean };
const s = (x: number) => Math.round(x * FPS);
const SEGS: Seg[] = [
  { at: 0, len: s(3), hold: 'footage/appstore/story-6.0.png' }, // the settled timeline, readable with the caption
  { at: s(3), len: s(3), play: { shot: 'phoneStory', from: 6.0, rate: 2.5 / 3 } }, // one slow natural scroll
  { at: s(6), len: s(4), play: { shot: 'appStoreSetupTake', from: 41.0 }, dissolve: true }, // recording
  { at: s(10), len: s(3.5), hold: 'footage/appstore/setup-108.0.png' }, // the drafted memories to review
  { at: s(13.5), len: s(2.5), play: { shot: 'appStoreSetupTake', from: 108.0 } }, // through the Add tap
  { at: s(16), len: s(4.5), hold: 'footage/appstore/setup-118.5.png' }, // "Your story has begun"
  { at: s(20.5), len: s(9), hold: 'footage/appstore/home-12.0.png', dissolve: true } // the year-ago card, to the end
];
const TOTAL = s(29.5);
const DISSOLVE = 6;
export const previewFrames = (_shots?: ShotMap) => TOTAL;

// Captions: [from, to, text, placement]. Placement keeps the demonstrated UI clear: the timer and the review list's
// controls and Add button in Life Setup, the card on Home.
type Place = 'bottom' | 'top' | 'card';
const CAPTIONS: [number, number, string, Place][] = [
  [0, s(6), copy.preview.timeline, 'bottom'],
  [s(6), s(10), copy.preview.speak, 'top'],
  [s(10), s(16), copy.preview.review, 'top'],
  [s(16), s(20.5), copy.preview.begun, 'bottom'],
  [s(20.5), s(24.5), copy.preview.rediscover, 'card']
];

export const AppStorePreview = ({ shots, music, musicCues = null }: { shots: ShotMap; music: string | null; musicCues?: MusicCues | null }) => {
  const { width, height } = useVideoConfig();
  const rehearsal = usesStandIn(shots, 'appStore');
  const still = (src: string): ResolvedShot => ({ src, kind: 'image', width: 1170, height: 2532, standIn: false, label: src });
  // Music: the track's main lift lands on the rediscover beat (output 20.5 s); it fades over the last 2 s.
  const trim = musicCues ? Math.round(musicCues.major * FPS) - s(20.5) : 0;
  return (
    <AbsoluteFill style={{ background: color.bg }}>
      {SEGS.map((g, i) => {
        const next = SEGS[i + 1];
        // A segment runs on under the next one's dissolve, so the outgoing picture holds beneath it.
        const len = g.len + (next?.dissolve ? DISSOLVE : 0);
        return (
          <Sequence key={i} from={g.at - (g.dissolve ? DISSOLVE : 0)} durationInFrames={len + (g.dissolve ? DISSOLVE : 0)}>
            <FadeIn frames={g.dissolve ? DISSOLVE : 0}>
              {g.hold ? <Media shot={still(g.hold)} boxWidth={width} boxHeight={height} />
                : <Media shot={shots[g.play!.shot]} boxWidth={width} boxHeight={height} startFrom={g.play!.from - (g.dissolve ? DISSOLVE / FPS : 0) * (g.play!.rate ?? 1)} playbackRate={g.play!.rate ?? 1} />}
            </FadeIn>
          </Sequence>
        );
      })}
      <Sequence from={s(20.5)} durationInFrames={TOTAL - s(20.5)}><CardBand /></Sequence>
      {CAPTIONS.map(([from, to, text, place], i) => (
        <Sequence key={`c${i}`} from={from} durationInFrames={to - from}>
          <Caption text={text} place={place} length={to - from} first={from === 0} />
        </Sequence>
      ))}
      <Sequence from={s(24.5)} durationInFrames={TOTAL - s(24.5)}><Promise /></Sequence>
      <Sequence from={s(20.5)} durationInFrames={TOTAL - s(20.5)}><Disclosure /></Sequence>
      {rehearsal ? <div style={{ position: 'absolute', top: 24, right: 24, fontFamily: font.display, fontSize: 18, letterSpacing: '0.14em', color: '#e6a23c' }}>REHEARSAL</div> : null}
      {music ? (
        <Sequence from={Math.max(0, -trim)}>
          <Audio src={staticFile(music)} trimBefore={Math.max(0, trim)} volume={(f) => interpolate(f + Math.max(0, -trim), [0, 10, TOTAL - 60, TOTAL], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />
        </Sequence>
      ) : null}
    </AbsoluteFill>
  );
};

const FadeIn = ({ frames, children }: { frames: number; children: ReactNode }) => {
  const frame = useCurrentFrame();
  return <AbsoluteFill style={{ opacity: frames ? interpolate(frame, [0, frames], [0, 1], { extrapolateRight: 'clamp' }) : 1 }}>{children}</AbsoluteFill>;
};

const BANDS: Record<Place, CSSProperties> = {
  bottom: { justifyContent: 'flex-end', background: 'linear-gradient(to top, rgba(10,10,12,0.94) 22%, rgba(10,10,12,0.6) 30%, transparent 40%)', paddingBottom: 230 },
  top: { justifyContent: 'flex-start', background: 'linear-gradient(to bottom, rgba(10,10,12,0.96) 12%, rgba(10,10,12,0.7) 17%, transparent 22%)', paddingTop: 110 },
  card: { justifyContent: 'flex-start', paddingTop: 1270 } // over CardBand
};

// A caption appears whole (a short fade, never word by word) and stays until its beat ends.
const Caption = ({ text, place, length, first }: { text: string; place: Place; length: number; first: boolean }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, first ? 0.001 : 6, length - 6, length], [first ? 1 : 0, 1, 1, place === 'card' ? 0 : 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ ...BANDS[place], padding: `${BANDS[place].paddingTop ?? 0}px 64px ${BANDS[place].paddingBottom ?? 0}px`, opacity: o }}>
      <div style={{ fontFamily: font.display, fontSize: 60, fontWeight: 500, lineHeight: 1.14, letterSpacing: '-0.01em', color: color.t1 }}>{text}</div>
    </AbsoluteFill>
  );
};

// One stationary dark band under the Home card for the closing copy (caption, promise, disclosure), leaving the
// card's photo, date and "1 year ago" clear.
const CardBand = () => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, 6], [0, 1], { extrapolateRight: 'clamp' });
  return <AbsoluteFill style={{ opacity: o, background: 'linear-gradient(to bottom, transparent 62%, rgba(10,10,12,0.93) 65.5%, rgba(10,10,12,0.98) 70%)' }} />;
};

// The close: the brand promise replaces the rediscover caption over the same Home frame.
const Promise = () => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, 6], [0, 1], { extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ ...BANDS.card, padding: '1270px 64px 0', opacity: o }}>
      <div style={{ fontFamily: font.display, fontSize: 66, fontWeight: 500, lineHeight: 1.08, letterSpacing: '-0.02em' }}>
        <div style={{ color: color.t1 }}>{copy.film.headline[0]}</div>
        <div style={{ color: color.accentText }}>{copy.film.headline[1]}</div>
      </div>
    </AbsoluteFill>
  );
};

// Login and subscription disclosure (Apple requires it), stationary from the rediscover beat to the end.
const Disclosure = () => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, 6], [0, 1], { extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', padding: '0 64px 170px', opacity: o }}>
      <div style={{ fontFamily: font.text, fontSize: 40, lineHeight: 1.32, color: color.t2 }}>
        {copy.preview.disclosure.map((l) => <div key={l}>{l}</div>)}
      </div>
    </AbsoluteFill>
  );
};
