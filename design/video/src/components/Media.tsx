import { Video } from '@remotion/media';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import type { ResolvedShot } from '../shots';
import { color, font } from '../theme';

type Props = {
  shot: ResolvedShot;
  boxWidth: number;
  boxHeight: number;
  // For tall stills: scroll from `scroll[0]` to `scroll[1]` (fractions of the scrollable distance) over the sequence.
  scroll?: [number, number];
  startFrom?: number; // seconds into a video source
  playbackRate?: number;
};

// One shot inside a fixed box: a video (trimmed), a still (optionally cropped or scrolled), or a labelled slate.
export const Media = ({ shot, boxWidth, boxHeight, scroll, startFrom = 0, playbackRate = 1 }: Props) => {
  const frame = useCurrentFrame();
  const { durationInFrames, fps } = useVideoConfig();
  if (!shot.src) return <Slate label={shot.label} />;
  if (shot.kind === 'video' && /\.(mov|mp4|m4v|webm)$/i.test(shot.src)) {
    return <Video src={staticFile(shot.src)} trimBefore={Math.round(startFrom * fps)} playbackRate={playbackRate} muted style={{ width: boxWidth, height: boxHeight, objectFit: 'cover' }} />;
  }
  const crop = shot.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const scale = boxWidth / (shot.width * crop.w);
  const imgW = shot.width * scale;
  const imgH = shot.height * scale;
  const x = -crop.x * imgW;
  let y = -crop.y * imgH;
  if (scroll && imgH > boxHeight) {
    const p = interpolate(frame, [0, durationInFrames], scroll, { easing: Easing.inOut(Easing.cubic), extrapolateRight: 'clamp' });
    y = -p * (imgH - boxHeight);
  }
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Img src={staticFile(shot.src)} style={{ position: 'absolute', left: x, top: y, width: imgW, height: imgH }} />
    </AbsoluteFill>
  );
};

const Slate = ({ label }: { label: string }) => (
  <AbsoluteFill style={{ background: color.surface, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
    <div style={{ fontFamily: font.display, fontSize: 22, letterSpacing: '0.12em', textTransform: 'uppercase', color: color.t3, textAlign: 'center', lineHeight: 1.5 }}>
      {label}
      <br />
      capture pending
    </div>
  </AbsoluteFill>
);
