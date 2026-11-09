import type { CSSProperties, ReactNode } from 'react';
import { AbsoluteFill, Audio, Img, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Phone, PHONE_ASPECT } from './components/Devices';
import { Caption } from './components/Caption';
import { ClaraVoice, DateRoller, Fade, Lifted, PhotoDrift, Rise, Spine, Waveform } from './components/FilmParts';
import { Media } from './components/Media';
import { Backdrop } from './components/Backdrop';
import { copy } from './copy';
import { buildTimeline, type Cut, hookLine, type SceneId, type Timeline, type VoLine, type VoMap } from './filmTimeline';
import { type ShotMap, usesStandIn } from './shots';
import { color, FPS, font } from './theme';

// "A year ago today" (design/video/FILM-PLAN.md): the launch film, 16:9 (landing, YouTube/Play) and 9:16 (social).
// `variant` "store" (Google Play) drops the CTA button, the trial line and the web address. `cut` picks the master or
// one of the 9:16 hook cuts (filmTimeline.ts).
export type MusicCues = { build: number; lift: number; gain?: number };
export type YearAgoProps = { shots: ShotMap; music: string | null; musicCues?: MusicCues | null; vo: VoMap; variant: 'web' | 'store'; cut?: Cut };

export const yearAgoFrames = (vo: VoMap, cut: Cut = 'master') => buildTimeline(vo, cut).total;

type Layout = {
  tall: boolean;
  width: number;
  height: number;
  copy: CSSProperties; // the caption block
  captionSize: number;
  phoneW: number;
  phone: CSSProperties; // where the phone sits
};

const layoutFor = (width: number, height: number): Layout => {
  const tall = height > width;
  // Tall: captions above the phone, clear of the bottom 20 % and right 15 % that feed apps cover.
  if (tall) {
    const phoneW = 470;
    return { tall, width, height, copy: { position: 'absolute', left: 90, right: 170, top: 210 }, captionSize: 76, phoneW, phone: { left: (width - phoneW) / 2 - 16, top: 700 } };
  }
  const phoneW = 380;
  return { tall, width, height, copy: { position: 'absolute', left: 170, top: 0, bottom: 0, width: 760, display: 'flex', alignItems: 'center' }, captionSize: 76, phoneW, phone: { right: 230, top: (height - phoneW * PHONE_ASPECT) / 2 - 16 } };
};

export const YearAgoFilm = ({ shots, music, musicCues = null, vo, variant, cut = 'master' }: YearAgoProps) => {
  const { width, height } = useVideoConfig();
  const tl = buildTimeline(vo, cut);
  const L = layoutFor(width, height);
  const rehearsal = usesStandIn(shots, 'film');
  const scene = (id: SceneId) => tl.scenes[id]!;
  const has = (id: SceneId) => tl.scenes[id] !== undefined;
  const S = (id: SceneId, children: () => ReactNode) => (has(id) ? (
    <Sequence from={scene(id).from} durationInFrames={scene(id).frames} name={id}>
      <Fade length={scene(id).frames}>{children()}</Fade>
    </Sequence>
  ) : null);
  const at = (line: string, id: SceneId) => tl.cues[line].from - scene(id).from;
  const opening = hookLine[cut];
  const narration = cut === 'master' ? 'begin' : 'beginShort';
  const disclosureFrom = scene(has('blur') ? 'blur' : 'begin').from;
  const disclosureTo = scene('rediscover').from + scene('rediscover').frames;
  const marks = Object.values(tl.scenes).map((s) => s.from);

  return (
    <AbsoluteFill style={{ background: color.bg }}>
      <Backdrop dots={false} />
      <Spine x={L.tall ? 44 : 72} marks={marks} total={tl.total} />

      {S('hook', () => cut === 'hookB' ? <Ramble L={L} line={vo.hookB} at={at(opening, 'hook')} />
        : cut === 'hookC' ? <Drift L={L} line={vo.hookC} at={at(opening, 'hook')} split={8} />
        : <Hook L={L} vo={vo} at={at('hook', 'hook')} />)}
      {S('blur', () => <Drift L={L} line={vo.blur} at={at('blur', 'blur')} split={5} />)}
      {S('begin', () => <Begin L={L} vo={vo} shots={shots} narration={vo[narration]} split={cut === 'master' ? 6 : 4} claraAt={at('clara', 'begin')} beginAt={at(narration, 'begin')} />)}
      {S('story', () => <Story L={L} vo={vo} shots={shots} at={at('story', 'story')} />)}
      {S('today', () => <Today L={L} vo={vo} shots={shots} at={at('today', 'today')} />)}
      {S('rediscover', () => <Rediscover L={L} vo={vo} shots={shots} at={at('rediscover', 'rediscover')} />)}
      {S('end', () => <End L={L} vo={vo} at={at('end', 'end')} variant={variant} />)}

      <Sequence from={disclosureFrom} durationInFrames={disclosureTo - disclosureFrom}>
        <Fade length={disclosureTo - disclosureFrom} edge={10}>
          <Small style={L.tall ? { left: 90, top: 96 } : { left: 170, bottom: 48 }}>{copy.film.example}</Small>
        </Fade>
      </Sequence>
      <Sequence from={scene('begin').from} durationInFrames={scene('begin').frames}>
        <Fade length={scene('begin').frames}>
          <Small style={L.tall ? { left: 90, top: 136 } : { right: 170, bottom: 48 }}>{copy.disclosures.waits}</Small>
        </Fade>
      </Sequence>

      <Mix tl={tl} music={music} cues={musicCues} />
      {rehearsal ? <div style={{ position: 'absolute', top: 36, right: 40, padding: '8px 16px', border: `1.5px solid ${color.line2}`, borderRadius: 999, fontFamily: font.display, fontSize: 18, letterSpacing: '0.14em', color: '#e6a23c' }}>REHEARSAL FOOTAGE</div> : null}
    </AbsoluteFill>
  );
};

const Small = ({ style, children }: { style: CSSProperties; children: ReactNode }) => (
  <div style={{ position: 'absolute', fontFamily: font.text, fontSize: 22, letterSpacing: '0.02em', color: color.t3, ...style }}>{children}</div>
);

type SceneProps = { L: Layout; vo: VoMap; at: number };

// 1. The question, over the photo the film later answers with (blurred), and today's date.
const Hook = ({ L, vo, at }: SceneProps) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const zoom = interpolate(frame, [0, durationInFrames], [1.14, 1.06]);
  return (
    <AbsoluteFill>
      <Img src={staticFile('photos/beach-friends-1.jpg')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${zoom})`, filter: 'blur(28px) saturate(0.8) brightness(0.42)' }} />
      <AbsoluteFill style={{ background: `radial-gradient(80% 70% at 50% 50%, transparent, ${color.bg} 95%)` }} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: L.tall ? 90 : 64, padding: L.tall ? '0 90px' : '0 200px' }}>
        <DateRoller day={copy.film.today} from={2026} to={2026} rollAt={0} size={L.tall ? 150 : 128} />
        <Caption line={vo.hook} at={at} size={L.tall ? 92 : 96} align="center" maxWidth={L.tall ? 880 : 1300} />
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

// 3. Life Setup: Clara speaks (her words and waveform beside the real recording screen), then the narrator explains
// while the draft is reviewed. The capture's playback rate lands its review screen on the narrator's "Review".
const Begin = ({ L, vo, shots, narration, split, claraAt, beginAt }: { L: Layout; vo: VoMap; shots: ShotMap; narration: VoLine; split: number; claraAt: number; beginAt: number }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const shot = shots.phoneLifeSetup;
  const reviewWord = narration.words.findIndex((w) => /^review/i.test(w.text));
  const reviewAt = beginAt + Math.round((narration.words[Math.max(reviewWord, 0)]?.start ?? 3) * fps);
  const REVIEW_IN_CLIP = 6.0; // seconds into life-setup-cut.mp4 where the review list appears
  const rate = Math.min(1.6, Math.max(0.5, (REVIEW_IN_CLIP * fps) / Math.max(reviewAt - 6, 1)));
  const claraOut = interpolate(frame, [beginAt - 4, beginAt + 6], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const H = L.phoneW * PHONE_ASPECT;
  return (
    <AbsoluteFill>
      <Rise delay={0} style={L.phone}>
        <Phone width={L.phoneW}>
          <Sequence from={6}>
            <Video shot={shot} w={L.phoneW} h={H} rate={rate} />
          </Sequence>
        </Phone>
      </Rise>
      <div style={{ ...L.copy, opacity: claraOut }}>
        <ClaraVoice line={vo.clara} at={claraAt} width={L.tall ? 820 : 640} label={copy.film.claraLabel} />
      </div>
      <div style={{ ...L.copy, opacity: 1 - claraOut }}>
        <Caption line={narration} at={beginAt} split={split} second="sub" size={L.captionSize} maxWidth={L.tall ? undefined : 760} />
      </div>
    </AbsoluteFill>
  );
};

const Video = ({ shot, w, h, rate = 1, from = 0 }: { shot: ShotMap[keyof ShotMap]; w: number; h: number; rate?: number; from?: number }) => (
  <Media shot={shot} boxWidth={w} boxHeight={h} startFrom={from} playbackRate={rate} />
);

// 4. My Story: the scroll down to "Moving in together" (the memory Clara just described), then it opens.
const Story = ({ L, vo, shots, at }: SceneProps & { shots: ShotMap }) => {
  const { durationInFrames } = useVideoConfig();
  const H = L.phoneW * PHONE_ASPECT;
  const openAt = Math.round(durationInFrames * 0.58);
  return (
    <AbsoluteFill>
      <Rise delay={4} push={0.05} style={L.phone}>
        <Phone width={L.phoneW}>
          <Sequence durationInFrames={openAt}><Video shot={shots.phoneStory} w={L.phoneW} h={H} from={7.0} rate={1.35} /></Sequence>
          <Sequence from={openAt}><Video shot={shots.phoneStory} w={L.phoneW} h={H} from={14.3} /></Sequence>
        </Phone>
      </Rise>
      <div style={L.copy}><Caption line={vo.story} at={at} split={4} size={L.captionSize} maxWidth={L.tall ? undefined : 620} /></div>
    </AbsoluteFill>
  );
};

// 5. Journal, Sat 31 Oct: summary, the photo, then the entry itself lifted out large enough to read.
const Today = ({ L, vo, shots, at }: SceneProps & { shots: ShotMap }) => {
  const { durationInFrames } = useVideoConfig();
  const H = L.phoneW * PHONE_ASPECT;
  const liftAt = Math.round(durationInFrames * 0.45);
  const liftW = L.tall ? 900 : 660;
  return (
    <AbsoluteFill>
      <Rise delay={4} style={L.phone}>
        <Phone width={L.phoneW}><Video shot={shots.phoneJournal} w={L.phoneW} h={H} rate={1.3} /></Phone>
      </Rise>
      {/* Over the phone's own entry text (about 30 % down the screen), as if lifted out of it. */}
      <Lifted shot={shots.liftedEntry} width={liftW} delay={liftAt} style={L.tall ? { left: 90, top: 960 } : { right: 150, top: (L.height - H) / 2 - 16 + H * 0.27 }} />
      <div style={L.copy}><Caption line={vo.today} at={at} split={3} second="sub" size={L.captionSize} maxWidth={L.tall ? undefined : 640} /></div>
    </AbsoluteFill>
  );
};

// 6. The date rolls back a year and lands on Clara's real 1-year card, the answer to the opening question.
// Wide shows Home on the phone (the still the card is lifted from) behind it; tall has room for the card alone.
const Rediscover = ({ L, vo, shots, at }: SceneProps & { shots: ShotMap }) => {
  const H = L.phoneW * PHONE_ASPECT;
  const cardAt = at + 26;
  const cardW = L.tall ? 640 : 600;
  const home = { ...shots.liftedCard, crop: undefined };
  return (
    <AbsoluteFill>
      {L.tall ? null : (
        <Rise delay={cardAt - 10} style={L.phone}>
          <Phone width={L.phoneW}><Media shot={home} boxWidth={L.phoneW} boxHeight={H} /></Phone>
        </Rise>
      )}
      <Lifted shot={shots.liftedCard} width={cardW} delay={cardAt} style={L.tall ? { left: (L.width - cardW) / 2, top: 770 } : { right: 470, top: (L.height - H) / 2 + 120 }} />
      <div style={L.tall ? { position: 'absolute', left: 90, right: 170, top: 190 } : { position: 'absolute', left: 170, top: 170 }}>
        <DateRoller day={copy.film.day} from={2026} to={2025} rollAt={Math.max(at - 18, 4)} size={L.tall ? 110 : 96} align="left" note={copy.film.yearAgo} />
      </div>
      <div style={L.tall ? { position: 'absolute', left: 90, right: 170, top: 440 } : { position: 'absolute', left: 170, top: 520, width: 640 }}>
        <Caption line={vo.rediscover} at={at} split={4} size={L.tall ? 72 : 66} />
      </div>
    </AbsoluteFill>
  );
};

// 7. End card. Web: the CTA, trial line and address. Store (Google Play): brand and promise only.
const End = ({ L, vo, at, variant }: SceneProps & { variant: 'web' | 'store' }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = (d: number) => spring({ frame: frame - d, fps, config: { damping: 200 } });
  const markH = L.tall ? 140 : 118;
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: L.tall ? 56 : 42 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: markH * 0.32, opacity: p(0), transform: `translateY(${(1 - p(0)) * 30}px)` }}>
        <Img src={staticFile('brand/mark.svg')} style={{ height: markH }} />
        <div style={{ height: markH * 0.42, aspectRatio: '5563 / 970', backgroundColor: color.t1, WebkitMaskImage: `url(${staticFile('brand/wordmark.svg')})`, WebkitMaskSize: 'contain', WebkitMaskRepeat: 'no-repeat', maskImage: `url(${staticFile('brand/wordmark.svg')})`, maskSize: 'contain', maskRepeat: 'no-repeat' }} />
      </div>
      <Caption line={vo.end} at={at} skip={3} split={6} size={L.tall ? 80 : 72} align="center" />
      {variant === 'web' ? (
        <>
          <div style={{ opacity: p(at + 40), transform: `translateY(${(1 - p(at + 40)) * 20}px)`, padding: L.tall ? '28px 62px' : '24px 54px', borderRadius: 999, background: color.primary, fontFamily: font.display, fontWeight: 500, fontSize: L.tall ? 48 : 40, color: '#fff', boxShadow: '0 20px 60px rgba(59,130,246,0.35)' }}>{copy.cta.action}</div>
          <div style={{ opacity: p(at + 48), fontFamily: font.text, fontSize: L.tall ? 34 : 28, color: color.t2, textAlign: 'center', lineHeight: 1.5 }}>
            {copy.film.trial}
            <br />
            <span style={{ color: color.t1 }}>{copy.cta.site}</span>
          </div>
        </>
      ) : null}
      <div style={{ opacity: p(at + 56), fontFamily: font.text, fontSize: L.tall ? 30 : 26, color: color.t2 }}>{copy.film.privacy}</div>
    </AbsoluteFill>
  );
};

// Audio: the voice-over lines on their cues, a few quiet effects on the cuts, and music ducked under the voice. Levels
// are frame curves, so the mix is deterministic. The music is edited in two sections (`musicCues`, seconds into the
// track): section A enters under the narrator's first line with the track's first build landing on My Story (on the
// narration in the hook cuts); under the drop before the year-ago card it is spliced to section B, whose big lift lands
// on the card's swell. Without cues the track simply plays from its start.
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const Mix = ({ tl, music, cues }: { tl: Timeline; music: string | null; cues: MusicCues | null }) => {
  const voice = Object.values(tl.cues);
  const r = tl.scenes.rediscover!;
  const card = tl.cues.rediscover;
  const swell = card.from + card.frames + 10;
  const narration = tl.cues.begin ?? tl.cues.beginShort;
  const entry = narration.from - 10;
  const splice = 12;
  // Ducking eases over 8 frames either side of each line instead of stepping.
  const duck = (f: number) => {
    const d = Math.min(...voice.map((c) => Math.max(c.from - 4 - f, f - (c.from + c.frames + 4), 0)));
    return interpolate(d, [0, 8], [0.45, 1], clamp);
  };
  const level = (f: number) =>
    0.34 * (cues?.gain ?? 1)
    * interpolate(f, [entry, entry + 30], [0, 1], clamp)
    * interpolate(f, [r.from - 6, r.from + 6, swell - 16, swell], [1, 0.15, 0.15, 1.15], clamp)
    * interpolate(f, [tl.total - 40, tl.total], [1, 0], clamp)
    * duck(f);
  const buildAt = tl.scenes.story?.from ?? narration.from;
  const aFrom = cues ? Math.max(0, Math.round(cues.build * FPS) - (buildAt - entry)) : 0;
  const bFrom = cues ? Math.round(cues.lift * FPS) - (swell - r.from) : 0;
  const cuts = Object.values(tl.scenes).map((s) => s.from).filter((f) => f > 0);
  return (
    <>
      {voice.map((c) => (
        <Sequence key={c.id} from={c.from} durationInFrames={c.frames + 6}>
          <Audio src={staticFile(`footage/vo/${c.id}.wav`)} volume={c.id === 'clara' ? 0.85 : 1} />
        </Sequence>
      ))}
      {cuts.map((f) => (
        <Sequence key={`w${f}`} from={f - 10} durationInFrames={30}><Audio src={staticFile('footage/sfx/whoosh.wav')} volume={0.16} /></Sequence>
      ))}
      <Sequence from={r.from + Math.max(card.from - r.from - 18, 4)} durationInFrames={10}>
        <Audio src={staticFile('footage/sfx/tick.wav')} volume={0.35} />
      </Sequence>
      <Sequence from={tl.cues.end.from + 40} durationInFrames={10}>
        <Audio src={staticFile('footage/sfx/pop.wav')} volume={0.3} />
      </Sequence>
      {music ? (
        <Sequence from={entry} durationInFrames={cues ? r.from + splice - entry : tl.total - entry} name="music A">
          <Audio src={staticFile(music)} trimBefore={aFrom} volume={(f) => level(entry + f) * (cues ? interpolate(entry + f, [r.from, r.from + splice], [1, 0], clamp) : 1)} />
        </Sequence>
      ) : null}
      {music && cues && bFrom >= 0 ? (
        <Sequence from={r.from} name="music B">
          <Audio src={staticFile(music)} trimBefore={bFrom} volume={(f) => level(r.from + f) * interpolate(r.from + f, [r.from, r.from + splice], [0, 1], clamp)} />
        </Sequence>
      ) : null}
    </>
  );
};
