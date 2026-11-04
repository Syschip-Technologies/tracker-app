import type { ReactNode } from 'react';
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Media } from './components/Media';
import { copy } from './copy';
import { type ShotMap, usesStandIn } from './shots';
import { color, font, sec } from './theme';

// App Store app preview (886x1920, 27 s): iPhone screen recordings only, full screen, with cuts, fades and short
// explanatory captions. No device frame, zoom, rebuilt UI or desktop footage (App Review guideline 2.3.4).
// Beats in order with their lengths; an omitted optional shot (no native Life Setup recording) drops its beat and the
// preview shortens (17 s without it, inside Apple's 15-30 s).
const BEATS: { role: keyof ShotMap; length: number; caption: string; scroll?: [number, number] }[] = [
  { role: 'phoneStory', length: sec(5), caption: 'Your life, in chapters', scroll: [0, 0.3] },
  { role: 'appStoreLifeSetup', length: sec(10), caption: 'Start with a few memories' },
  { role: 'phoneJournal', length: sec(6), caption: 'Keep today' },
  { role: 'phoneHome', length: sec(6), caption: 'Rediscover what mattered' }
];
const beatsFor = (shots: ShotMap) => BEATS.filter((beat) => !shots[beat.role]?.omitted);
export const previewFrames = (shots: ShotMap) => beatsFor(shots).reduce((sum, beat) => sum + beat.length, 0);

export const AppStorePreview = ({ shots, music }: { shots: ShotMap; music: string | null }) => {
  const { width, height, durationInFrames } = useVideoConfig();
  const beats = beatsFor(shots);
  const rehearsal = usesStandIn(shots, 'appStore');
  let at = 0;
  return (
    <AbsoluteFill style={{ background: color.bg }}>
      {beats.map((beat) => {
        const from = at;
        at += beat.length;
        return (
          <Sequence key={beat.role} from={from} durationInFrames={beat.length}>
            <Cut length={beat.length}>
              <Media shot={shots[beat.role]} boxWidth={width} boxHeight={height} scroll={beat.scroll} />
              <Caption text={beat.caption} note={beat.role === 'appStoreLifeSetup' ? copy.disclosures.waits : undefined} />
            </Cut>
          </Sequence>
        );
      })}
      {rehearsal ? <div style={{ position: 'absolute', top: 24, right: 24, fontFamily: font.display, fontSize: 18, letterSpacing: '0.14em', color: '#e6a23c' }}>REHEARSAL</div> : null}
      {music ? <Audio src={staticFile(music)} volume={(f) => interpolate(f, [durationInFrames - 30, durationInFrames], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} /> : null}
    </AbsoluteFill>
  );
};

const Cut = ({ length, children }: { length: number; children: ReactNode }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, 6, length - 6, length], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <AbsoluteFill style={{ opacity: o }}>{children}</AbsoluteFill>;
};

// A short caption on a soft band at the bottom, above the home indicator; it leaves the app UI uncovered elsewhere.
const Caption = ({ text, note }: { text: string; note?: string }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [6, 16], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end' }}>
      <div style={{ padding: '120px 56px 150px', background: 'linear-gradient(to top, rgba(10,10,12,0.92) 55%, transparent)', opacity: o }}>
        <div style={{ fontFamily: font.display, fontSize: 58, fontWeight: 500, color: color.t1, letterSpacing: '-0.01em' }}>{text}</div>
        {note ? <div style={{ marginTop: 12, fontFamily: font.text, fontSize: 26, color: color.t2 }}>{note}</div> : null}
      </div>
    </AbsoluteFill>
  );
};
