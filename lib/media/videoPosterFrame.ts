// Choosing a video's poster frame at upload (owner, 2026-11-27): the very start is often black or blurred (a fade-in,
// the camera starting), so look deeper in, and skip frames that are near-black or one flat colour.

/** Seconds to try, in order: a quarter in, the middle, near the start (at most 1 s in), then the opening frame. */
export function videoPosterCandidateTimes(durationSeconds: number): number[] {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return [0];
  const last = Math.max(0, durationSeconds - 0.05);
  const times = [durationSeconds * 0.25, durationSeconds * 0.5, Math.min(1, durationSeconds * 0.1), 0]
    .map(time => Math.round(Math.min(last, time) * 1000) / 1000);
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

export const POSTER_REDRAW_DELAY_MS = 120;

export type PosterFrameSource<Snapshot> = {
  /** Shows the frame at `seconds`; false when it isn't ready within `timeoutMs`. */
  seek(seconds: number, timeoutMs: number): Promise<boolean>;
  /** Draws the shown frame onto the poster and reads its tone; null when the pixels can't be read (keep the frame). */
  draw(): FrameTone | null;
  wait(ms: number): Promise<void>;
  snapshot(): Snapshot;
  restore(snapshot: Snapshot): void;
};

/** Tries the candidates within one time budget and leaves the chosen frame drawn: the first usable one, else the best
 * rejected one. Returns its time, or null when no seek finished (the caller falls back to the opening frame). */
export async function drawVideoPosterFrame<Snapshot>(
  source: PosterFrameSource<Snapshot>,
  durationSeconds: number,
  budgetMs: number,
  now: () => number = Date.now
): Promise<number | null> {
  const deadline = now() + budgetMs;
  let best: { time: number; score: number; snapshot: Snapshot } | null = null;
  for (const time of videoPosterCandidateTimes(durationSeconds)) {
    const remaining = deadline - now();
    if (remaining <= 0) break;
    if (!(await source.seek(time, remaining))) continue;
    let tone = source.draw();
    if (tone && !isUsablePosterFrame(tone)) {
      // Some WebViews report the seek before the frame is decoded: redraw once after a moment.
      await source.wait(POSTER_REDRAW_DELAY_MS);
      tone = source.draw();
    }
    if (!tone || isUsablePosterFrame(tone)) return time;
    const score = posterFrameScore(tone);
    if (!best || score > best.score) best = { time, score, snapshot: source.snapshot() };
  }
  if (!best) return null;
  source.restore(best.snapshot);
  return best.time;
}
