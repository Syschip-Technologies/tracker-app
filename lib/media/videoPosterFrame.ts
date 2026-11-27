// Choosing a video's poster frame at upload (owner, 2026-11-27): the very start is often black or blurred (a fade-in,
// the camera starting), so look deeper in, and skip frames that are near-black or one flat colour.

/** Seconds to try, in order: a quarter in, the middle, then near the start. */
export function videoPosterCandidateTimes(durationSeconds: number): number[] {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return [0];
  const last = Math.max(0, durationSeconds - 0.05);
  const times = [0.25, 0.5, 0.1].map(fraction => Math.round(Math.min(last, durationSeconds * fraction) * 1000) / 1000);
  return [...new Set(times)];
}

export type FrameTone = { mean: number; spread: number };

/** Mean luma (0–255) and its standard deviation over RGBA pixels, reading every `step`th pixel. */
export function frameTone(rgba: ArrayLike<number>, step = 1): FrameTone {
  const stride = Math.max(1, Math.floor(step)) * 4;
  let count = 0;
  let sum = 0;
  let squares = 0;
  for (let index = 0; index + 2 < rgba.length; index += stride) {
    const luma = 0.299 * rgba[index]! + 0.587 * rgba[index + 1]! + 0.114 * rgba[index + 2]!;
    sum += luma;
    squares += luma * luma;
    count += 1;
  }
  if (!count) return { mean: 0, spread: 0 };
  const mean = sum / count;
  return { mean, spread: Math.sqrt(Math.max(0, squares / count - mean * mean)) };
}

/** Worth showing: not near-black and not a flat fill. */
export function isUsablePosterFrame(tone: FrameTone) {
  return tone.mean >= 24 && tone.spread >= 8;
}

/** For when no candidate is usable: the brightest, most detailed one wins. */
export function posterFrameScore(tone: FrameTone) {
  return tone.mean + tone.spread;
}
