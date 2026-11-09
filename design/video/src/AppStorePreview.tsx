import type { ReactNode } from 'react';
import { AbsoluteFill, Audio, Img, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Media } from './components/Media';
import { copy } from './copy';
import { type ShotMap, usesStandIn } from './shots';
import { color, font, FPS, sec } from './theme';
import { StoryScreen, type MusicCues } from './YearAgoFilm';

// App Store app preview (886x1920, about 28.5 s): iPhone screen recordings of the app only, full screen, with
// dissolves and short captions; no device frame, zoom, rebuilt UI, web or desktop footage (App Review 2.3.4), and no
// other platforms, price or trial (2.3). It reuses the film's edits of the same native captures. Previews autoplay
// muted, so captions carry it and the sound is the film's music alone.
// Beats: My Story (scroll, tap, the open memory), Life Setup (the native take through "Your story has begun"), the
// journal's tabs, and the year-ago card on Home opened to its photo, where the brand line closes it.
const D = 8; // dissolve frames between beats
const CLOSE = 96; // the closing frame's length: brand, promise, and the login/subscription disclosure long enough to read
const BEATS = [
  { id: 'story', length: sec(5), caption: copy.preview.story },
  { id: 'setup', length: Math.round(10.73 * FPS), caption: copy.preview.setup },
  { id: 'journal', length: Math.round(5.75 * FPS), caption: copy.preview.journal },
  { id: 'rediscover', length: sec(7), caption: copy.preview.rediscover }
] as const;
const starts = BEATS.map((_, i) => BEATS.slice(0, i).reduce((n, b) => n + b.length, 0));
export const previewFrames = (_shots?: ShotMap) => BEATS.reduce((n, b) => n + b.length, 0);

export const AppStorePreview = ({ shots, music, musicCues = null }: { shots: ShotMap; music: string | null; musicCues?: MusicCues | null }) => {
  const { width, height, durationInFrames } = useVideoConfig();
  const rehearsal = usesStandIn(shots, 'appStore');
  const screen = (id: (typeof BEATS)[number]['id'], length: number) =>
    id === 'story' ? <StoryScreen shots={shots} W={width} H={height} length={length} detail={48} tap={false} />
    : id === 'setup' ? <Media shot={shots.appStoreLifeSetup} boxWidth={width} boxHeight={height} />
    : id === 'journal' ? <Media shot={shots.phoneJournal} boxWidth={width} boxHeight={height} />
    : <Media shot={shots.phoneHome} boxWidth={width} boxHeight={height} startFrom={0.4} />;
  // Music: the track's main lift lands on the year-ago beat (its earlier lift then falls on the cut into Life Setup),
  // fading out over the last 2.5 s; render.mjs normalizes the loudness.
  const rediscoverAt = starts[3];
  const trim = musicCues ? Math.round(musicCues.major * FPS) - rediscoverAt : 0;
  const fade = 75;
  return (
    <AbsoluteFill style={{ background: color.bg }}>
      {BEATS.map((beat, i) => (
        <Sequence key={beat.id} from={Math.max(0, starts[i] - (i ? D : 0))} durationInFrames={beat.length + (i ? D : 0)} name={beat.id}>
          <Dissolve first={i === 0}>
            {screen(beat.id, beat.length + (i ? D : 0))}
            <Caption text={beat.caption} hide={beat.id === 'rediscover' ? beat.length - CLOSE - 9 : undefined} />
            {beat.id === 'rediscover' ? <Close at={beat.length - CLOSE} /> : null}
          </Dissolve>
        </Sequence>
      ))}
      {rehearsal ? <div style={{ position: 'absolute', top: 24, right: 24, fontFamily: font.display, fontSize: 18, letterSpacing: '0.14em', color: '#e6a23c' }}>REHEARSAL</div> : null}
      {music ? (
        <Sequence from={Math.max(0, -trim)}>
          <Audio src={staticFile(music)} trimBefore={Math.max(0, trim)} volume={(f) => interpolate(f, [0, 10], [0, 1], { extrapolateRight: 'clamp' }) * Math.cos((Math.PI / 2) * Math.min(1, Math.max(0, (f - (durationInFrames - fade)) / fade))) ** 2} />
        </Sequence>
      ) : null}
    </AbsoluteFill>
  );
};

const Dissolve = ({ first, children }: { first: boolean; children: ReactNode }) => {
  const frame = useCurrentFrame();
  return <AbsoluteFill style={{ opacity: first ? 1 : interpolate(frame, [0, D], [0, 1], { extrapolateRight: 'clamp' }) }}>{children}</AbsoluteFill>;
};

// A short caption on a soft band at the bottom, above the home indicator; it leaves the app UI uncovered elsewhere.
const Caption = ({ text, hide }: { text: string; hide?: number }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [D, D + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) * (hide === undefined ? 1 : interpolate(frame, [hide, hide + 10], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end' }}>
      <div style={{ padding: '140px 56px 150px', background: 'linear-gradient(to top, rgba(10,10,12,0.92) 55%, transparent)', opacity: o }}>
        <div style={{ fontFamily: font.display, fontSize: 60, fontWeight: 500, lineHeight: 1.12, color: color.t1, letterSpacing: '-0.01em' }}>{text}</div>
      </div>
    </AbsoluteFill>
  );
};

// The close, over the opened photo: the brand, the promise and the required disclosure (login, subscription), as text.
const Close = ({ at }: { at: number }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = (d: number) => spring({ frame: frame - at - d, fps, config: { damping: 200, mass: 0.6 } });
  const rise = (d: number) => ({ opacity: p(d), transform: `translateY(${(1 - p(d)) * 16}px)` });
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center' }}>
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(10,10,12,0.95) 30%, rgba(10,10,12,0.35) 60%, transparent 80%)', opacity: p(0) }} />
      <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', paddingBottom: 190, textAlign: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 26, ...rise(0) }}>
          <Img src={staticFile('brand/mark.svg')} style={{ height: 92 }} />
          <div style={{ height: 42, aspectRatio: '5563 / 970', backgroundColor: color.t1, WebkitMaskImage: `url(${staticFile('brand/wordmark.svg')})`, WebkitMaskSize: 'contain', WebkitMaskRepeat: 'no-repeat', maskImage: `url(${staticFile('brand/wordmark.svg')})`, maskSize: 'contain', maskRepeat: 'no-repeat' }} />
        </div>
        <div style={{ marginTop: 36, fontFamily: font.display, fontWeight: 500, fontSize: 82, lineHeight: 1.06, letterSpacing: '-0.02em' }}>
          <div style={{ color: color.t1, ...rise(8) }}>{copy.film.headline[0]}</div>
          <div style={{ color: color.accentText, ...rise(16) }}>{copy.film.headline[1]}</div>
        </div>
        <div style={{ marginTop: 40, maxWidth: 720, fontFamily: font.text, fontSize: 32, lineHeight: 1.35, color: color.t2, ...rise(24) }}>{copy.preview.disclosure}</div>
      </div>
    </AbsoluteFill>
  );
};
