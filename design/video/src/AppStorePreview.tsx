import type { ReactNode } from 'react';
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Media } from './components/Media';
import { copy } from './copy';
import type { ShotMap } from './shots';
import { color, font, sec } from './theme';

// App Store app preview (886x1920, 27 s): iPhone screen recordings only, full screen, with cuts, fades and short
// explanatory captions. No device frame, zoom, rebuilt UI or desktop footage (App Review guideline 2.3.4).
export const PREVIEW_FRAMES = sec(27);
const BEATS: { role: keyof ShotMap; at: [number, number]; caption: string; scroll?: [number, number] }[] = [
  { role: 'phoneStory', at: [0, sec(5)], caption: 'Your life, in chapters', scroll: [0, 0.3] },
  { role: 'appStoreLifeSetup', at: [sec(5), sec(15)], caption: 'Start with a few memories' },
  { role: 'phoneJournal', at: [sec(15), sec(21)], caption: 'Keep today' },
  { role: 'phoneHome', at: [sec(21), sec(27)], caption: 'Rediscover what mattered' }
];

export const AppStorePreview = ({ shots, music }: { shots: ShotMap; music: string | null }) => {
  const { width, height } = useVideoConfig();
  const rehearsal = BEATS.some((b) => shots[b.role].standIn);
  return (
    <AbsoluteFill style={{ background: color.bg }}>
      {BEATS.map((beat) => (
        <Sequence key={beat.role} from={beat.at[0]} durationInFrames={beat.at[1] - beat.at[0]}>
          <Cut length={beat.at[1] - beat.at[0]}>
            <Media shot={shots[beat.role]} boxWidth={width} boxHeight={height} scroll={beat.scroll} />
            <Caption text={beat.caption} note={beat.role === 'appStoreLifeSetup' ? copy.disclosures.waits : undefined} />
          </Cut>
        </Sequence>
      ))}
      {rehearsal ? <div style={{ position: 'absolute', top: 24, right: 24, fontFamily: font.display, fontSize: 18, letterSpacing: '0.14em', color: '#e6a23c' }}>REHEARSAL</div> : null}
      {music ? <Audio src={staticFile(music)} volume={(f) => interpolate(f, [PREVIEW_FRAMES - 30, PREVIEW_FRAMES], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} /> : null}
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
