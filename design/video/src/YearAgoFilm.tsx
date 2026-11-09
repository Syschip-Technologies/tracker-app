import type { CSSProperties, ReactNode } from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Phone, PHONE_ASPECT } from './components/Devices';
import { Caption } from './components/Caption';
import { ClaraVoice, Fade, PhotoDrift, Spine, Waveform } from './components/FilmParts';
import { Media } from './components/Media';
import { Backdrop } from './components/Backdrop';
import { PlatformIcon } from './components/PlatformIcons';
import { copy } from './copy';
import { buildTimeline, type Cut, hookLine, type SceneId, type Timeline, type VoLine, type VoMap } from './filmTimeline';
import { type ShotMap, usesStandIn } from './shots';
import { color, FPS, font } from './theme';

// "A year ago today" (design/video/FILM-PLAN.md): the launch film, 16:9 (landing, YouTube/Play) and 9:16 (social).
// `variant` "store" (Google Play) drops the CTA button, the trial line and the web address. `cut` picks the master or
// one of the 9:16 hook cuts (filmTimeline.ts).
export type MusicCues = { lift: number; major: number; outro?: number; loops?: { at: number; seconds: number }[]; gain?: number; introGain?: number };
export type YearAgoProps = { shots: ShotMap; music: string | null; musicCues?: MusicCues | null; vo: VoMap; variant: 'web' | 'store'; cut?: Cut };

export const yearAgoFrames = (vo: VoMap, cut: Cut = 'master') => buildTimeline(vo, cut).total;

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const X = 14; // frames the phone's screen cross-dissolves between product scenes
// The year-ago scene recedes and softens over the frames around its cut while the end card fades up after it, instead
// of both dipping through the ground.
const OVER = 18;
// The year-ago card starts to leave the phone this many frames after the rediscover line starts; the music's lift
// lands just after, so the visual and musical payoffs coincide.
const CARD_AFTER_LINE = 26;
const cardReveal = (tl: Timeline) => tl.cues.rediscover.from + CARD_AFTER_LINE;
const CARD_GROW = 30;
export const CARD_SETTLE = 28; // frames after the reveal when the card has landed (the music's main lift)

type Layout = {
  tall: boolean;
  width: number;
  height: number;
  copy: CSSProperties; // the caption block
  captionSize: number;
  phoneW: number; // screen width
  phone: { left: number; top: number }; // the phone body's top-left corner
};

const layoutFor = (width: number, height: number): Layout => {
  const tall = height > width;
  // Tall: captions above a large phone (owner, 2026-11-09: a bigger UI inset reads better on a phone screen). Captions
  // stay clear of the right 15 % that feed apps cover; only the phone's own tab bar reaches the bottom overlay zone.
  if (tall) {
    const phoneW = 540;
    return { tall, width, height, copy: { position: 'absolute', left: 90, right: 170, top: 190 }, captionSize: 72, phoneW, phone: { left: (width - phoneW * (1 + 2 * BEZEL)) / 2, top: 580 } };
  }
  // As large as the frame allows (owner, 2026-11-09): the phone nearly fills the height.
  const phoneW = 430;
  return { tall, width, height, copy: { position: 'absolute', left: 170, top: 0, bottom: 0, width: 760, display: 'flex', alignItems: 'center' }, captionSize: 76, phoneW, phone: { left: width - 210 - phoneW * (1 + 2 * BEZEL), top: (height - phoneW * (PHONE_ASPECT + 2 * BEZEL)) / 2 } };
};
const BEZEL = 0.035; // Devices.tsx Phone: bezel as a fraction of the screen width
// Where the phone's screen sits on the canvas.
const screenRect = (L: Layout) => ({ left: L.phone.left + L.phoneW * BEZEL, top: L.phone.top + L.phoneW * BEZEL, width: L.phoneW, height: L.phoneW * PHONE_ASPECT });

export const YearAgoFilm = ({ shots, music, musicCues = null, vo, variant, cut = 'master' }: YearAgoProps) => {
  const { width, height, fps } = useVideoConfig();
  const tl = buildTimeline(vo, cut);
  const L = layoutFor(width, height);
  const rehearsal = usesStandIn(shots, 'film');
  const scene = (id: SceneId) => tl.scenes[id]!;
  const has = (id: SceneId) => tl.scenes[id] !== undefined;
  // Scene layers carry the words; the first opens on a readable frame and the last holds to the end. The year-ago scene
  // starts receding before its cut and runs half the overlap past it, by then mostly gone, while the end card fades up
  // from the cut (OVER): a staggered dissolve, so the two never read at once.
  const half = OVER / 2;
  const S = (id: SceneId, children: () => ReactNode) => {
    if (!has(id)) return null;
    const from = scene(id).from;
    const frames = scene(id).frames + (id === 'rediscover' ? half : 0);
    return (
      <Sequence from={from} durationInFrames={frames} name={id}>
        <Fade length={frames} edge={id === 'end' ? OVER : 12} outEdge={id === 'rediscover' ? OVER + 6 : 12} in={from > 0} out={id !== 'end'}>
          {id === 'rediscover' ? <Recede length={frames}>{children()}</Recede> : children()}
        </Fade>
      </Sequence>
    );
  };
  const at = (line: string, id: SceneId) => tl.cues[line].from - scene(id).from;
  const opening = hookLine[cut];
  const marks = Object.values(tl.scenes).map((s) => s.from);
  // Life Setup's lines in order (filmTimeline.ts): narrator lead-in, Clara, then the narrator again.
  const beginLines = (cut === 'master' ? ['beginLead', 'clara', 'beginSay', 'beginShortRest'] : ['beginShortLead', 'clara', 'beginShortRest']).map((id) => ({ id, at: at(id, 'begin') }));
  const phoneFrom = scene('begin').from;
  const phoneTo = scene('rediscover').from + scene('rediscover').frames + half;

  return (
    <AbsoluteFill style={{ background: color.bg }}>
      <Backdrop dots={false} />
      <Spine x={L.tall ? 44 : 72} marks={marks} total={tl.total} />

      {S('hook', () => cut === 'hookB' ? <Ramble L={L} line={vo.hookB} at={at(opening, 'hook')} />
        : cut === 'hookC' ? <Drift L={L} line={vo.hookC} at={at(opening, 'hook')} split={8} />
        : <Hook L={L} vo={vo} />)}
      {S('blur', () => <Drift L={L} line={vo.blur} at={at('blur', 'blur')} split={5} />)}

      <Sequence from={phoneFrom} durationInFrames={phoneTo - phoneFrom} name="phone">
        <Fade length={phoneTo - phoneFrom} outEdge={OVER + 6}>
          <Recede length={phoneTo - phoneFrom}><PhoneTrack L={L} tl={tl} shots={shots} /></Recede>
        </Fade>
      </Sequence>

      {S('begin', () => <Begin L={L} vo={vo} lines={beginLines} />)}
      {S('story', () => <div style={L.copy}><Caption line={vo.story} at={at('story', 'story')} split={4} size={L.captionSize} maxWidth={L.tall ? undefined : 620} /></div>)}
      {S('today', () => <div style={L.copy}><Caption line={vo.today} at={at('today', 'today')} second="next" size={L.captionSize} maxWidth={L.tall ? undefined : 640} /></div>)}
      {S('rediscover', () => <Rediscover L={L} vo={vo} shots={shots} at={at('rediscover', 'rediscover')} />)}
      {S('end', () => <End L={L} vo={vo} at={at('end', 'end')} variant={variant} />)}

      <Mix tl={tl} music={music} cues={musicCues} />
      {rehearsal ? <div style={{ position: 'absolute', top: 36, right: 40, padding: '8px 16px', border: `1.5px solid ${color.line2}`, borderRadius: 999, fontFamily: font.display, fontSize: 18, letterSpacing: '0.14em', color: '#e6a23c' }}>REHEARSAL FOOTAGE</div> : null}
    </AbsoluteFill>
  );
};

type SceneProps = { L: Layout; vo: VoMap; at: number };

// 1. The question, readable from the first frame (thumbnails, muted autoplay), over the beach photo the film later
// answers with. No calendar date: the viewer's "today" is whenever they watch.
const Hook = ({ L, vo }: { L: Layout; vo: VoMap }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const zoom = interpolate(frame, [0, durationInFrames], [1.1, 1.04]);
  const blur = interpolate(frame, [0, durationInFrames], [7, 14]);
  return (
    <AbsoluteFill>
      <Img src={staticFile('photos/beach-friends-1.jpg')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 22%', transform: `scale(${zoom})`, filter: `blur(${blur}px) saturate(0.9) brightness(0.5)` }} />
      <AbsoluteFill style={{ background: `radial-gradient(75% 65% at 50% 50%, rgba(10,10,12,0.35), ${color.bg} 98%)` }} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', padding: L.tall ? '0 90px' : '0 200px' }}>
        <Caption line={vo.hook} at={-60} split={4} size={L.tall ? 88 : 112} align="center" maxWidth={L.tall ? 900 : 1400} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// 2. The camera roll that blurs as it goes (also hook C, "the people", whose line ends on the blur).
const Drift = ({ L, line, at, split }: { L: Layout; line: VoLine; at: number; split: number }) => (
  <AbsoluteFill>
    <PhotoDrift columns={L.tall ? 3 : 4} fadeLeft={!L.tall} box={L.tall ? { left: 60, top: 560, width: L.width - 120, height: L.height - 560 } : { left: 900, top: 0, width: L.width - 900, height: L.height }} />
    <div style={L.copy}><Caption line={line} at={at} split={split} size={L.captionSize} maxWidth={L.tall ? undefined : 700} /></div>
  </AbsoluteFill>
);

// Hook B, "the ramble": the promise in large type over a live recording waveform drawn from the narrator's own line.
const Ramble = ({ L, line, at }: { L: Layout; line: VoLine; at: number }) => {
  const frame = useCurrentFrame();
  const waveW = L.tall ? 820 : 900;
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: L.tall ? 80 : 60, padding: L.tall ? '0 90px' : '0 200px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontFamily: font.display, fontSize: L.tall ? 34 : 28, letterSpacing: '0.14em', textTransform: 'uppercase', color: color.t2 }}>
        <span style={{ width: 16, height: 16, borderRadius: 8, background: '#ef4444', boxShadow: '0 0 22px rgba(239,68,68,0.7)', opacity: Math.floor(frame / 15) % 2 ? 0.45 : 1 }} />
        {copy.film.recording}
      </div>
      <div style={{ width: waveW }}><Waveform envelope={line.envelope} local={frame - at} bars={48} height={L.tall ? 150 : 130} gap={6} /></div>
      <Caption line={line} at={at} split={4} size={L.tall ? 88 : 92} align="center" maxWidth={L.tall ? 900 : 1300} />
    </AbsoluteFill>
  );
};

// One phone from Life Setup to the year-ago card: it rises in once and stays put while its screen cross-dissolves from
// scene to scene, so the product reads as one continuous app rather than four clips.
// The footage runs at its own (natural) speed, not timed to the narrator (owner, 2026-11-09): Life Setup's web cut, then
// the native add-to-story steps, then My Story, the journal and Home.
const PhoneTrack = ({ L, tl, shots }: { L: Layout; tl: Timeline; shots: ShotMap }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const base = tl.scenes.begin!.from;
  const rel = (id: SceneId) => tl.scenes[id]!.from - base;
  const W = L.phoneW;
  const H = W * PHONE_ASPECT;
  const p = spring({ frame, fps, config: { damping: 200, mass: 0.9 } });
  const reveal = cardReveal(tl) - base;
  const dim = interpolate(frame, [reveal, reveal + CARD_GROW], [1, 0.4], clamp);
  const layer = (from: number, to: number, children: ReactNode, name: string) => (
    <Sequence from={from} durationInFrames={to - from} name={name}>
      <AbsoluteFill style={{ opacity: from > 0 ? interpolate(frame - from, [0, X], [0, 1], clamp) : 1 }}>{children}</AbsoluteFill>
    </Sequence>
  );
  const story = tl.scenes.story;
  const today = tl.scenes.today;
  const addAt = 6 + Math.round((shots.phoneLifeSetup.durationInSeconds ?? 9.4) * fps) - X;
  // The journal excerpt fills its scene, so its three tabs share the scene's time evenly.
  const journalRate = today ? Math.min(1.3, Math.max(0.8, ((shots.phoneJournalFilm.durationInSeconds ?? 5.6) * fps) / (today.frames + X))) : 1;
  return (
    <div style={{ position: 'absolute', ...L.phone, opacity: p * dim, transform: `translateY(${(1 - p) * 70}px)` }}>
      <Phone width={W}>
        {layer(6, addAt + X, <Media shot={shots.phoneLifeSetup} boxWidth={W} boxHeight={H} />, 'life setup')}
        {layer(addAt, story ? rel('story') : rel('rediscover'), <Media shot={shots.phoneSetupAdd} boxWidth={W} boxHeight={H} />, 'add to story')}
        {story ? layer(rel('story') - X, today ? rel('today') : rel('rediscover'), <StoryScreen shots={shots} W={W} H={H} length={story.frames + X} />, 'story') : null}
        {today ? layer(rel('today') - X, rel('rediscover'), <Media shot={shots.phoneJournalFilm} boxWidth={W} boxHeight={H} playbackRate={journalRate} />, 'journal') : null}
        {layer(rel('rediscover') - X, rel('rediscover') + tl.scenes.rediscover!.frames, <Media shot={{ ...shots.liftedCard, crop: undefined }} boxWidth={W} boxHeight={H} />, 'home')}
      </Phone>
    </div>
  );
};

// My Story: the scroll down to "Moving in together" (the memory Clara described), a tap, then the memory. The app
// switches screens instantly at 13.60 s in story.mp4, so the screen dissolves across that switch over a few frames;
// nothing zooms, because the app doesn't.
const OPEN_IN_STORY = 13.6;
export const StoryScreen = ({ shots, W, H, length, detail = 80, tap = true }: { shots: ShotMap; W: number; H: number; length: number; detail?: number; tap?: boolean }) => {
  const frame = useCurrentFrame();
  // `detail`: frames the open memory is fully on screen (and held) before the next scene dissolves in
  const d0 = length - X - detail - 6;
  const listRate = Math.min(1.8, Math.max(1, ((OPEN_IN_STORY - 6.5) * FPS) / (d0 + 6))); // the scroll, then the settled timeline
  const listFrom = OPEN_IN_STORY - 0.05 - (listRate * (d0 + 6)) / FPS;
  const tapAt = d0 - 9; // a drawn tap marker (the film only; App Store previews may not show touches)
  const ring = interpolate(frame - tapAt, [0, 14], [0, 1], clamp);
  return (
    <AbsoluteFill>
      <Sequence durationInFrames={d0 + 6}><Media shot={shots.phoneStory} boxWidth={W} boxHeight={H} startFrom={listFrom} playbackRate={listRate} /></Sequence>
      <Sequence from={d0}>
        <AbsoluteFill style={{ opacity: interpolate(frame - d0, [0, 6], [0, 1], clamp) }}>
          <Media shot={shots.phoneStory} boxWidth={W} boxHeight={H} startFrom={OPEN_IN_STORY + 0.02} />
          {/* The capture has a light hairline under the status bar on this screen; paint it the header colour. */}
          <div style={{ position: 'absolute', left: 0, right: 0, top: (H * 139) / 2532, height: (H * 6) / 2532, background: 'rgb(112,75,27)' }} />
        </AbsoluteFill>
      </Sequence>
      {tap && frame >= tapAt && frame < tapAt + 14 ? (
        <div style={{ position: 'absolute', left: W * 0.5 - 40, top: H * 0.52 - 40, width: 80, height: 80, borderRadius: 40, border: '3px solid rgba(255,255,255,0.85)', background: 'rgba(255,255,255,0.18)', opacity: 1 - ring, transform: `scale(${0.4 + ring * 0.8})` }} />
      ) : null}
    </AbsoluteFill>
  );
};

// 3. Life Setup: the narrator's lead-in, Clara's recording (her words and waveform beside the recording screen), then
// the narrator again. Each takes the caption space in turn, cross-fading as the next one starts.
const Begin = ({ L, vo, lines }: { L: Layout; vo: VoMap; lines: { id: string; at: number }[] }) => {
  const frame = useCurrentFrame();
  const shown = (k: number) => {
    const next = lines[k + 1]?.at;
    const into = interpolate(frame, [lines[k].at - 8, lines[k].at], [0, 1], clamp);
    return k === 0 ? (next === undefined ? 1 : interpolate(frame, [next - 8, next], [1, 0], clamp)) : Math.min(into, next === undefined ? 1 : interpolate(frame, [next - 8, next], [1, 0], clamp));
  };
  return (
    <AbsoluteFill>
      {lines.map((l, k) => (
        <div key={l.id} style={{ ...L.copy, opacity: shown(k) }}>
          {l.id === 'clara'
            ? <ClaraVoice line={vo.clara} at={l.at} width={L.tall ? 700 : 640} label={copy.film.claraLabel} />
            : <Caption line={vo[l.id]} at={l.at} second="next" size={L.captionSize} maxWidth={L.tall ? undefined : 700} />}
        </div>
      ))}
    </AbsoluteFill>
  );
};

// 6. Clara's real 1-year card, lifted out of the Home screen on the phone: a copy of the card starts exactly over
// its pixels, then moves and grows to where it can be read while the phone dims behind it.
// The last frames before the end card: the scene shrinks a little, drifts up and softens as it fades (OVER).
const Recede = ({ length, children }: { length: number; children: ReactNode }) => {
  const frame = useCurrentFrame();
  const q = interpolate(frame, [length - OVER - 6, length], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  return <AbsoluteFill style={{ transform: `translateY(${-14 * q}px) scale(${1 - 0.05 * q})`, filter: q > 0 ? `blur(${6 * q}px)` : undefined, transformOrigin: '55% 50%' }}>{children}</AbsoluteFill>;
};

const Rediscover = ({ L, vo, shots, at }: SceneProps & { shots: ShotMap }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const shot = shots.liftedCard;
  const crop = shot.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const scr = screenRect(L);
  const aspect = (crop.h * shot.height) / (crop.w * shot.width);
  const from = { left: scr.left + crop.x * scr.width, top: scr.top + crop.y * scr.height, width: crop.w * scr.width };
  const toW = L.tall ? 780 : 520;
  const to = L.tall ? { left: (L.width - toW) / 2, top: 720, width: toW } : { left: 840, top: (L.height - toW * aspect) / 2, width: toW };
  const start = at + CARD_AFTER_LINE;
  const p = spring({ frame: frame - start, fps, config: { damping: 200, mass: 1 }, durationInFrames: CARD_GROW });
  const box = { left: from.left + (to.left - from.left) * p, top: from.top + (to.top - from.top) * p, width: from.width + (to.width - from.width) * p };
  return (
    <AbsoluteFill>
      {frame >= start ? (
        <div style={{ position: 'absolute', ...box, height: box.width * aspect, borderRadius: box.width * 0.04, overflow: 'hidden', boxShadow: `0 ${50 * p}px ${120 * p}px rgba(0,0,0,${0.65 * p}), 0 0 0 1.5px rgba(255,255,255,${0.1 * p}), 0 0 ${90 * p}px rgba(59,130,246,${0.18 * p})` }}>
          <Media shot={shot} boxWidth={box.width} boxHeight={box.width * aspect} />
        </div>
      ) : null}
      <div style={L.tall ? { position: 'absolute', left: 90, right: 170, top: 210 } : { ...L.copy, width: 660 }}>
        <Caption line={vo.rediscover} at={at} split={7} size={L.tall ? 76 : 62} />
      </div>
    </AbsoluteFill>
  );
};

// 7. End card, held to the last frame (owner, 2026-11-09: no trial offer). Its parts arrive one after another, the
// first three with the narrator's words ("All My Days." the brand, "Keep your days." and "See your story." the
// headline lines), then the action (the website), where the app runs, and the privacy line.
// Store (Google Play): no web address.
export const endBeats = (vo: VoMap, at: number) => {
  const word = (re: RegExp) => at + Math.round((vo.end.words.find((w) => re.test(w.text))?.start ?? 0) * FPS) - 3;
  const after = at + Math.round(vo.end.duration * FPS) + 8;
  return { brand: word(/^All$/), keep: word(/^Keep$/), see: word(/^See$/), action: after, platforms: after + 15, privacy: after + 30 };
};
const End = ({ L, vo, at, variant }: SceneProps & { variant: 'web' | 'store' }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const b = endBeats(vo, at);
  const p = (d: number) => spring({ frame: frame - d, fps, config: { damping: 200, mass: 0.6 } });
  const rise = (d: number, y = 18) => ({ opacity: p(d), transform: `translateY(${(1 - p(d)) * y}px)` });
  const markH = L.tall ? 128 : 100;
  const small = L.tall ? 38 : 32;
  const icon = (name: 'web' | 'apple' | 'android') => <PlatformIcon name={name} size={small * 1.05} color={color.t1} />;
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: L.tall ? -160 : -30 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: markH * 0.3, ...rise(b.brand) }}>
          <Img src={staticFile('brand/mark.svg')} style={{ height: markH }} />
          <div style={{ height: markH * 0.46, aspectRatio: '5563 / 970', backgroundColor: color.t1, WebkitMaskImage: `url(${staticFile('brand/wordmark.svg')})`, WebkitMaskSize: 'contain', WebkitMaskRepeat: 'no-repeat', maskImage: `url(${staticFile('brand/wordmark.svg')})`, maskSize: 'contain', maskRepeat: 'no-repeat' }} />
        </div>
        <div style={{ marginTop: L.tall ? 60 : 40, fontFamily: font.display, fontWeight: 500, fontSize: L.tall ? 108 : 104, lineHeight: 1.06, letterSpacing: '-0.025em' }}>
          <div style={{ color: color.t1, ...rise(b.keep, 24) }}>{copy.film.headline[0]}</div>
          <div style={{ color: color.accentText, ...rise(b.see, 24) }}>{copy.film.headline[1]}</div>
        </div>
        {variant === 'web' ? (
          <div style={{ marginTop: L.tall ? 96 : 64, padding: L.tall ? '28px 72px' : '22px 64px', borderRadius: 999, background: color.primary, fontFamily: font.display, fontWeight: 500, fontSize: L.tall ? 54 : 46, letterSpacing: '0.005em', color: '#fff', boxShadow: '0 20px 60px rgba(59,130,246,0.35)', ...rise(b.action) }}>{copy.cta.visit}</div>
        ) : null}
        <div style={{ marginTop: variant === 'web' ? (L.tall ? 34 : 26) : (L.tall ? 80 : 56), display: 'flex', alignItems: 'center', gap: '0.32em', fontFamily: font.text, fontSize: small, color: color.t2, ...rise(b.platforms, 10) }}>
          <span>{copy.film.platforms.lead}</span>
          {icon('web')}<span>{copy.film.platforms.web}</span>
          {icon('apple')}<span>{copy.film.platforms.ios}</span>
          <span>{copy.film.platforms.and}</span>
          {icon('android')}<span>{copy.film.platforms.android}</span>
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: L.tall ? 420 : 60, fontFamily: font.text, fontSize: L.tall ? 32 : 27, color: color.t2, ...rise(b.privacy, 8) }}>{copy.film.privacy}</div>
    </AbsoluteFill>
  );
};

// Audio: the voice-over lines on their cues, music under everything, and only two effects (a soft breath as the card
// leaves the phone, a muted pop on the button). Levels are frame curves, so the mix is deterministic.
// Music (`musicCues`, seconds into the track) is one take placed so the track's main lift (`major`) lands as the
// year-ago card lands; the scene tails (filmTimeline.ts) put its earlier lift (`lift`) on the cut into My Story. When
// the film is longer than the track's run-up, `loops` repeat whole chord pairs (jumping back `seconds` on reaching
// `at`, a bar line). Without `outro` (the film's choice, owner and Astra 2026-11-09) the take runs on under the end card,
// held at its ducked level from the year-ago line, and fades out over the last 4 s: no join at the end, since a join
// into the track's sparse closing bars dropped its bass and read as a cut. With `outro` it would join those bars.
const Mix = ({ tl, music, cues }: { tl: Timeline; music: string | null; cues: MusicCues | null }) => {
  const voice = Object.values(tl.cues);
  const clara = tl.cues.clara;
  const reveal = cardReveal(tl);
  const settle = reveal + CARD_SETTLE;
  const endCut = tl.scenes.end!.from;
  // Track frame minus film frame, piece by piece: after every loop it is `after`; before loop k it is larger by the
  // lengths of loops k and later. Loops are bar-aligned jumps back of whole chord pairs, so the harmony is unchanged.
  const loops = [...(cues?.loops ?? [])].sort((x, y) => x.at - y.at).map((l) => ({ at: Math.round(l.at * FPS), len: Math.round(l.seconds * FPS) }));
  const after = cues ? Math.round(cues.major * FPS) - settle : 0;
  const offsets = loops.map((_, k) => after + loops.slice(k).reduce((n, l) => n + l.len, 0)); // before loop k
  const jumps = loops.map((l, k) => l.at - offsets[k]); // film frames of the jumps
  const offsetAt = (f: number) => { const k = jumps.findIndex((j) => f < j); return k < 0 ? after : offsets[k]; };
  const liftAt = cues ? (() => { for (let f = 0; f < tl.total; f++) if (f + offsetAt(f) >= Math.round(cues.lift * FPS)) return f; return 0; })() : 0;
  // Ducking eases over 8 frames either side of a line instead of stepping.
  const near = (f: number, c: { from: number; frames: number }) => Math.max(c.from - 4 - f, f - (c.from + c.frames + 4), 0);
  const duck = (f: number) => interpolate(Math.min(...voice.map((c) => near(f, c))), [0, 8], [0.5, 1], clamp);
  // From the year-ago line to the end the music stays at its ducked level: releasing it between the last two lines
  // swelled the track 6 dB just before the end card (Astra, 2026-11-09).
  const settled = tl.cues.rediscover.from - 4;
  const fadeLen = Math.round(4.17 * FPS);
  const level = (f: number) =>
    0.3 * (cues?.gain ?? 1)
    * interpolate(f, [0, 12], [0, 1], clamp)
    * interpolate(f, [liftAt - 15, liftAt], [cues?.introGain ?? 1, 1], clamp)
    * (clara ? interpolate(near(f, clara), [0, 8], [0.4, 1], clamp) : 1)
    * (outro ? interpolate(f, [tl.total - 8, tl.total], [1, 0], clamp) : Math.cos((Math.PI / 2) * Math.min(1, Math.max(0, (f - (tl.total - fadeLen)) / fadeLen))) ** 2)
    * (f >= settled ? 0.5 : duck(f));
  const outro = cues?.outro !== undefined;
  // Joins (Astra, 2026-11-09): a short equal-power overlap that finishes just before the nominal downbeat, so the
  // outgoing bar's next attack never sounds and the incoming downbeat's attack is kept; ahead of the end card's join
  // the music eases down 3 dB over two beats, leaving a step close to the track's own drop into its closing G.
  const LEAD_IN = 6; // the overlap starts this many frames before the downbeat
  const OVERLAP = 4; // and lasts this long, ending 2 frames (~67 ms) early
  // Jumps outside the composition (a shorter cut) are already folded into the offset at frame 0 (offsetAt), so only
  // the ones inside it become joins.
  const joins = [...jumps.filter((j) => j > LEAD_IN && j < (outro ? endCut : tl.total) - LEAD_IN), ...(outro ? [endCut] : [])];
  const pieces: { from: number; to: number; track: number }[] = [];
  if (music && cues) {
    joins.forEach((j, k) => {
      const from = k === 0 ? 0 : joins[k - 1] - LEAD_IN;
      pieces.push({ from, to: j - LEAD_IN + OVERLAP, track: from + (k === 0 ? offsetAt(0) : offsetAt(joins[k - 1])) });
    });
    const lastFrom = joins.length ? joins[joins.length - 1] - LEAD_IN : 0;
    pieces.push({ from: lastFrom, to: tl.total, track: outro ? Math.round(cues.outro! * FPS) - LEAD_IN : lastFrom + offsetAt(lastFrom + LEAD_IN) });
  } else if (music) pieces.push({ from: 0, to: tl.total, track: 0 });
  const ease = (g: number, j: number) => Math.min(1, Math.max(0, (g - (j - LEAD_IN)) / OVERLAP)) * (Math.PI / 2);
  const preDuck = (g: number) => (outro ? interpolate(g, [endCut - 31, endCut - 2], [1, 0.708], clamp) : 1);
  return (
    <>
      {voice.map((c) => (
        <Sequence key={c.id} from={c.from} durationInFrames={c.frames + 6}>
          <Audio src={staticFile(`footage/vo/${c.id}.wav`)} volume={c.id === 'clara' ? 0.85 : 1} />
        </Sequence>
      ))}
      <Sequence from={reveal - 15} durationInFrames={21}><Audio src={staticFile('footage/sfx/air.wav')} volume={0.12} /></Sequence>
      <Sequence from={tl.cues.end.from + Math.round(tl.cues.end.frames) + 8} durationInFrames={10}><Audio src={staticFile('footage/sfx/pop.wav')} volume={0.2} /></Sequence>
      {pieces.map(({ from, to, track }, i) => {
        // A piece that would start before the track does starts later instead.
        const start = from + Math.max(0, -track);
        const last = i === pieces.length - 1;
        return (
          <Sequence key={i} from={start} durationInFrames={to - start} name={`music ${i + 1}`}>
            <Audio src={staticFile(music!)} trimBefore={Math.max(0, track)} volume={(f) => {
              const g = start + f;
              const fadeIn = i === 0 ? 1 : Math.sin(ease(g, joins[i - 1]));
              const fadeOut = last ? 1 : Math.cos(ease(g, joins[i]));
              return level(g) * fadeIn * fadeOut * (outro && i === pieces.length - 2 ? preDuck(g) : 1);
            }} />
          </Sequence>
        );
      })}
    </>
  );
};
