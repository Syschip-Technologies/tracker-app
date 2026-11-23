import type { ReactNode } from 'react';
import { AbsoluteFill, Audio, Img, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Media } from './components/Media';
import { copy } from './copy';
import { type ShotMap, usesStandIn } from './shots';
import { color, font, FPS } from './theme';
import type { MusicCues } from './YearAgoFilm';

// App Store app preview (886x1920, 29.5 s). Story directed with Astra after the owner's v1 review: three beats with
// time to absorb each (see your life -> start your story -> rediscover a memory). Design after the owner's v3-v5
// reviews (2026-11-10): the copy sits above the app, in reading order (claim, then proof) and clear of the playback
// controls iOS lays over a preview's lower edge. A constant header (logo lockup, then the beat's caption, always in the
// same place) on a dark navy ground from the app's own palette, over an iPhone showing the app's real screens
// (capture/appstore-plate.sh, held frames included), with the same gap above it (to a two-line caption) as below it.
// Only the app's screens, no touches shown (Apple app preview guidance, App Review 2.3.4); muted autoplay, so captions carry it,
// appearing whole and staying 4-6 s; no narration. The required login and subscription disclosure pops out over the
// tab bar for the last 3 s as a card in a different material; no prices or other platforms.
const s = (x: number) => Math.round(x * FPS);
const TOTAL = s(29.5);
export const previewFrames = (_shots?: ShotMap) => TOTAL;

const W = 886;
const H = 1920;
const CAPTION_TOP = 144;
const CAPTION_LINE = 68;
const CAPTION_BOTTOM = CAPTION_TOP + 2 * CAPTION_LINE; // a two-line caption's last line box
// An iPhone, centred with equal gaps to a two-line caption above and the frame's edge below (owner, 2026-11-10). Its
// screen shows the whole recording (the plate is 696x1506, the capture's 1170:2532), with the status bar, Dynamic
// Island and home indicator drawn into the recordings' empty system strips; a generic body with no maker's marks.
const SCREEN = { w: 696, h: 1506, radius: 96 };
const BEZEL = 20; // including the 3 px metal rim
const RIM = 3;
const PHONE = { w: SCREEN.w + 2 * BEZEL, h: SCREEN.h + 2 * BEZEL };
const GAP = (H - CAPTION_BOTTOM - PHONE.h) / 2;
const PHONE_AT = { x: (W - PHONE.w) / 2, y: CAPTION_BOTTOM + GAP };
const PT = SCREEN.w / 390; // screen px per iOS point (the recordings are a 390 pt wide iPhone at 3x)
const STRIP = 48 * PT; // the recordings' status-bar strip (144 px), filled with the header colour by the plate
const REC = SCREEN.w / 1170; // screen px per recording px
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
const NOTICE_AT = TOTAL - s(3); // the last 3 s (owner)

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
      <Iphone>
        <Media shot={shots.appStorePlate} boxWidth={SCREEN.w} boxHeight={SCREEN.h} />
      </Iphone>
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

const Iphone = ({ children }: { children: ReactNode }) => {
  const metal = 'linear-gradient(150deg, #a3a8b1 0%, #4a4e56 22%, #2a2d33 50%, #4a4e56 78%, #a3a8b1 100%)';
  // Side buttons as fractions of the body's height: action and volume on the left, side button on the right.
  const buttons: [number, number, 'l' | 'r'][] = [[0.185, 0.04, 'l'], [0.255, 0.075, 'l'], [0.35, 0.075, 'l'], [0.29, 0.115, 'r']];
  return (
    <div style={{ position: 'absolute', left: PHONE_AT.x, top: PHONE_AT.y, width: PHONE.w, height: PHONE.h }}>
      {buttons.map(([at, len, side], i) => (
        <div key={i} style={{ position: 'absolute', top: PHONE.h * at, height: PHONE.h * len, width: 6, [side === 'l' ? 'left' : 'right']: -4, borderRadius: 3, background: metal }} />
      ))}
      <div style={{ position: 'absolute', inset: 0, padding: RIM, borderRadius: SCREEN.radius + BEZEL, background: metal, boxShadow: '0 40px 110px rgba(0, 0, 0, 0.6), 0 0 80px rgba(59, 130, 246, 0.10)' }}>
        <div style={{ width: '100%', height: '100%', padding: BEZEL - RIM, borderRadius: SCREEN.radius + BEZEL - RIM, background: '#050506' }}>
          <div style={{ position: 'relative', width: SCREEN.w, height: SCREEN.h, borderRadius: SCREEN.radius, overflow: 'hidden', background: color.bg }}>
            {children}
            <StatusBar />
            <div style={{ position: 'absolute', left: (SCREEN.w - 134 * PT) / 2, bottom: 8 * PT, width: 134 * PT, height: 5 * PT, borderRadius: 5 * PT, background: 'rgba(255, 255, 255, 0.9)' }} />
          </div>
        </div>
      </div>
    </div>
  );
};

// iOS status bar over the recordings' blank strip (their clock and icons were not captured): the time, the Dynamic
// Island and cellular, Wi-Fi and battery glyphs, in white for the app's dark screens, all on the strip's centre line.
// The island is sized to the strip (the recording phone's status area is 48 pt), with the time and the glyphs
// centred in the ears either side.
const StatusBar = () => {
  const island = { w: 112 * PT, h: 31 * PT };
  const ear = (SCREEN.w - island.w) / 2;
  const row = { position: 'absolute', top: 0, height: STRIP, width: ear, display: 'flex', alignItems: 'center', justifyContent: 'center' } as const;
  const fill = '#ffffff';
  return (
    <>
      <div style={{ position: 'absolute', left: ear, top: (STRIP - island.h) / 2, width: island.w, height: island.h, borderRadius: island.h / 2, background: '#000' }} />
      <div style={{ ...row, left: 0, paddingLeft: 14 * PT, fontFamily: font.display, fontSize: 16 * PT, fontWeight: 600, lineHeight: 1, color: fill }}>9:41</div>
      <div style={{ ...row, right: 0, gap: 5 * PT, paddingRight: 14 * PT }}>
        <svg width={17 * PT} height={11 * PT} viewBox="0 0 18 12" aria-hidden>
          {[0, 1, 2, 3].map((i) => <rect key={i} x={i * 5} y={9 - i * 3} width={3.2} height={3 + i * 3} rx={0.9} fill={fill} />)}
        </svg>
        <svg width={15 * PT} height={11 * PT} viewBox="0 0 16 12" aria-hidden>
          <path d="M8 11.2 5.6 8.8a3.4 3.4 0 0 1 4.8 0Z" fill={fill} />
          <path d="M3.5 6.7a6.4 6.4 0 0 1 9 0l-1.4 1.4a4.4 4.4 0 0 0-6.2 0Z" fill={fill} />
          <path d="M1.4 4.6a9.4 9.4 0 0 1 13.2 0l-1.4 1.4a7.4 7.4 0 0 0-10.4 0Z" fill={fill} />
        </svg>
        <svg width={25 * PT} height={12 * PT} viewBox="0 0 27 13" aria-hidden>
          <rect x={0.5} y={0.5} width={23} height={12} rx={3.8} fill="none" stroke={fill} strokeOpacity={0.4} />
          <rect x={2} y={2} width={20} height={9} rx={2.4} fill={fill} />
          <path d="M25 4.5v4a2.2 2.2 0 0 0 0-4Z" fill={fill} fillOpacity={0.4} />
        </svg>
      </div>
    </>
  );
};

// Login and subscription disclosure (Apple requires it), styled as an overlay, never as app UI: a light card in the
// site's warm off-white, wider than the phone so it breaks its edges, lifted by a deep shadow, springing in over the
// app's tab bar for the last 3 s (owner).
const Notice = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame, fps, config: { damping: 14, stiffness: 160, mass: 0.8 } });
  const o = interpolate(frame, [0, 6], [0, 1], { extrapolateRight: 'clamp' });
  const width = PHONE.w + 2 * 16;
  const height = 136;
  const tabBar = PHONE_AT.y + BEZEL + 2330 * REC; // the recordings' tab bar centre row
  return (
    <div style={{ position: 'absolute', left: (W - width) / 2, width, height, top: tabBar - height / 2, opacity: o, transform: `translateY(${(1 - p) * 40}px) scale(${0.9 + 0.1 * p})`, transformOrigin: '50% 100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '0 36px', borderRadius: 36, background: color.t1, boxShadow: '0 28px 70px rgba(0, 0, 0, 0.6), 0 6px 18px rgba(0, 0, 0, 0.35)' }}>
      <div style={{ fontFamily: font.display, fontSize: 34, fontWeight: 600, lineHeight: '42px', color: '#0b101c' }}>{copy.preview.disclosure.title}</div>
      <div style={{ fontFamily: font.text, fontSize: 30, lineHeight: '38px', color: '#4a4f5c' }}>{copy.preview.disclosure.body}</div>
    </div>
  );
};
