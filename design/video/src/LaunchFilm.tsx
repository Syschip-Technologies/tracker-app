import type { ReactNode } from 'react';
import { AbsoluteFill, Audio, Img, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Backdrop } from './components/Backdrop';
import { Browser, Phone, PHONE_ASPECT } from './components/Devices';
import { Headline } from './components/Headline';
import { Media } from './components/Media';
import { copy } from './copy';
import type { ShotMap } from './shots';
import { color, font, sec } from './theme';

export type FilmProps = { shots: ShotMap; music: string | null };

// Scene timing (30 fps, 30 s): hook and timeline reveal, Life Setup, a journal day, the anniversary card,
// privacy, end card. Settled with Astra 2026-11-03 (T0044).
export const SCENES = {
  hook: [0, sec(2)],
  timeline: [sec(2), sec(5)],
  begin: [sec(5), sec(13)],
  today: [sec(13), sec(19)],
  rediscover: [sec(19), sec(24)],
  privacy: [sec(24), sec(26.5)],
  end: [sec(26.5), sec(30)]
} as const;
export const FILM_FRAMES = sec(30);

const Scene = ({ at, children }: { at: readonly [number, number]; children: ReactNode }) => (
  <Sequence from={at[0]} durationInFrames={at[1] - at[0]}>
    <Fade length={at[1] - at[0]}>{children}</Fade>
  </Sequence>
);

const Fade = ({ length, children }: { length: number; children: ReactNode }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, 8, length - 8, length], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <AbsoluteFill style={{ opacity: o }}>{children}</AbsoluteFill>;
};

// Devices rise in with a soft spring and drift slightly for the rest of the scene.
const Rise = ({ delay = 0, from = 80, children, style }: { delay?: number; from?: number; children: ReactNode; style?: React.CSSProperties }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const p = spring({ frame: frame - delay, fps, config: { damping: 200, mass: 0.9 } });
  const drift = interpolate(frame, [0, durationInFrames], [0, -14]);
  return <div style={{ position: 'absolute', opacity: p, transform: `translateY(${(1 - p) * from + drift}px) scale(${0.96 + 0.04 * p})`, ...style }}>{children}</div>;
};

const Note = ({ children, style }: { children: ReactNode; style: React.CSSProperties }) => (
  <div style={{ position: 'absolute', fontFamily: font.text, fontSize: 22, letterSpacing: '0.02em', color: color.t2, ...style }}>{children}</div>
);

export const LaunchFilm = ({ shots, music }: FilmProps) => {
  const { width, height } = useVideoConfig();
  const tall = height > width;
  const rehearsal = Object.values(shots).some((s) => s.standIn);
  const pad = tall ? 90 : 140;
  const phoneW = tall ? 470 : 390; // screen width in the scene shots
  const heroPhoneW = tall ? 430 : 330; // smaller, in front of the browser in the timeline reveal
  const phoneH = phoneW * PHONE_ASPECT;
  const headSize = tall ? 92 : 84;
  // Wide: copy on the left, device on the right. Tall: copy on top, device below.
  const copyBox: React.CSSProperties = tall ? { position: 'absolute', left: pad, right: pad, top: 200 } : { position: 'absolute', left: pad, top: 0, bottom: 0, width: 760, display: 'flex', alignItems: 'center' };
  const deviceSpot: React.CSSProperties = tall ? { left: (width - phoneW) / 2 - 16, top: 690 } : { right: pad + 120, top: (height - phoneH) / 2 - 16 };

  const browserW = tall ? 940 : 1260;
  const browserH = browserW / 1.6;

  return (
    <AbsoluteFill style={{ background: color.bg }}>
      <Backdrop />

      <Scene at={SCENES.hook}>
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', padding: pad }}>
          <Headline lead={copy.hook.lead} accent={copy.hook.accent} size={tall ? 104 : 112} align="center" delay={4} />
        </AbsoluteFill>
      </Scene>

      <Scene at={SCENES.timeline}>
        <Rise from={120} style={tall ? { left: (width - browserW) / 2, top: 260 } : { left: pad - 20, top: (height - browserH) / 2 - 10 }}>
          <Browser width={browserW} height={browserH}>
            <Media shot={shots.desktopStory} boxWidth={browserW} boxHeight={browserH} scroll={[0, 0.05]} />
          </Browser>
        </Rise>
        <Rise delay={8} from={160} style={tall ? { left: width - heroPhoneW - 110, top: 980 } : { right: pad - 10, top: (height - heroPhoneW * PHONE_ASPECT) / 2 + 30 }}>
          <Phone width={heroPhoneW}>
            <Media shot={shots.phoneStory} boxWidth={heroPhoneW} boxHeight={heroPhoneW * PHONE_ASPECT} scroll={[0, 0.3]} />
          </Phone>
        </Rise>
      </Scene>

      <Scene at={SCENES.begin}>
        <div style={copyBox}><Headline {...copy.begin} size={headSize} maxWidth={tall ? undefined : 720} /></div>
        <Rise delay={6} style={deviceSpot}>
          <Phone width={phoneW}><Media shot={shots.phoneLifeSetup} boxWidth={phoneW} boxHeight={phoneH} /></Phone>
        </Rise>
        <Note style={tall ? { left: pad, bottom: 150 } : { right: pad, bottom: 64 }}>{copy.disclosures.waits}</Note>
      </Scene>

      <Scene at={SCENES.today}>
        <div style={copyBox}><Headline {...copy.today} size={headSize} maxWidth={tall ? undefined : 720} /></div>
        <Rise delay={6} style={deviceSpot}>
          <Phone width={phoneW}><Media shot={shots.phoneJournal} boxWidth={phoneW} boxHeight={phoneH} scroll={[0, 0.2]} /></Phone>
        </Rise>
      </Scene>

      <Scene at={SCENES.rediscover}>
        <div style={copyBox}><Headline {...copy.rediscover} size={headSize} maxWidth={tall ? undefined : 720} /></div>
        <AnniversaryCard shots={shots} tall={tall} width={width} height={height} pad={pad} />
      </Scene>

      <Scene at={SCENES.privacy}>
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', padding: pad }}>
          <Headline lead={copy.privacy.lead} accent={copy.privacy.accent} size={tall ? 88 : 96} align="center" delay={2} />
        </AbsoluteFill>
      </Scene>

      <Scene at={SCENES.end}>
        <EndCard tall={tall} />
      </Scene>

      <Sequence from={SCENES.timeline[0]} durationInFrames={SCENES.privacy[1] - SCENES.timeline[0]}>
        <Fade length={SCENES.privacy[1] - SCENES.timeline[0]}>
          <Note style={tall ? { left: pad, bottom: 90 } : { left: pad, bottom: 64 }}>{copy.disclosures.example}</Note>
        </Fade>
      </Sequence>

      {rehearsal ? (
        <div style={{ position: 'absolute', top: 36, right: 40, padding: '8px 16px', border: `1.5px solid ${color.line2}`, borderRadius: 999, fontFamily: font.display, fontSize: 18, letterSpacing: '0.14em', color: '#e6a23c' }}>REHEARSAL FOOTAGE</div>
      ) : null}
      {music ? <Audio src={staticFile(music)} volume={(f) => interpolate(f, [FILM_FRAMES - 45, FILM_FRAMES], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} /> : null}
    </AbsoluteFill>
  );
};

// The real card, lifted out of the app and enlarged beside its source screen (an editorial graphic, not a fake UI).
const AnniversaryCard = ({ shots, tall, width, height, pad }: { shots: ShotMap; tall: boolean; width: number; height: number; pad: number }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const card = shots.anniversaryCard;
  const crop = card.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const cardW = tall ? 860 : 800;
  const cardH = cardW * (crop.h * card.height) / (crop.w * card.width);
  const p = spring({ frame: frame - 8, fps, config: { damping: 18, mass: 0.8 } });
  const spot: React.CSSProperties = tall ? { left: (width - cardW) / 2, top: 760 } : { right: pad, top: (height - cardH) / 2 };
  return (
    <div style={{ position: 'absolute', ...spot, width: cardW, height: cardH, borderRadius: 28, overflow: 'hidden', opacity: Math.min(1, p * 1.4), transform: `scale(${0.9 + 0.1 * p}) rotate(${(1 - p) * -2}deg)`, boxShadow: '0 50px 140px rgba(0,0,0,0.6), 0 0 120px rgba(59,130,246,0.16)' }}>
      <Media shot={card} boxWidth={cardW} boxHeight={cardH} />
    </div>
  );
};

const EndCard = ({ tall }: { tall: boolean }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = (d: number) => spring({ frame: frame - d, fps, config: { damping: 200 } });
  const markH = tall ? 150 : 132;
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', gap: tall ? 54 : 44, flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: markH * 0.32, opacity: p(0), transform: `translateY(${(1 - p(0)) * 30}px)` }}>
        <Img src={staticFile('brand/mark.svg')} style={{ height: markH }} />
        <div style={{ height: markH * 0.42, aspectRatio: '5563 / 970', backgroundColor: color.t1, WebkitMaskImage: `url(${staticFile('brand/wordmark.svg')})`, WebkitMaskSize: 'contain', WebkitMaskRepeat: 'no-repeat', maskImage: `url(${staticFile('brand/wordmark.svg')})`, maskSize: 'contain', maskRepeat: 'no-repeat' }} />
      </div>
      <div style={{ opacity: p(10), transform: `translateY(${(1 - p(10)) * 20}px)`, padding: tall ? '30px 64px' : '26px 56px', borderRadius: 999, background: color.primary, fontFamily: font.display, fontWeight: 500, fontSize: tall ? 50 : 44, color: '#fff', boxShadow: '0 20px 60px rgba(59,130,246,0.35)' }}>{copy.cta.action}</div>
      <div style={{ opacity: p(16), fontFamily: font.text, fontSize: tall ? 36 : 30, color: color.t2, textAlign: 'center', lineHeight: 1.5 }}>
        {copy.cta.note}
        <br />
        <span style={{ color: color.t1 }}>{copy.cta.site}</span>
      </div>
    </AbsoluteFill>
  );
};
