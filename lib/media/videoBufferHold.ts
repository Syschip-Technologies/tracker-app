// Smooth playback on slow connections (owner, 2026-11-30): letting the browser resume as soon as a few frames arrive
// makes a video whose bitrate is above the connection's speed stop and start every few seconds. After a stall the
// player instead holds (paused, intent kept) until enough is buffered to reach the end without stalling again.

export type BufferedRanges = { length: number; start(index: number): number; end(index: number): number };

export const BUFFER_HOLD = {
  /** Never resume with less than this buffered ahead, unless the rest of the video is already buffered. */
  minSeconds: 3,
  /** Added to the computed need, for rate swings. */
  marginSeconds: 1.5,
  /** Plan with this share of the measured fill rate. */
  rateSafety: 0.85,
  /** Fill rates at or above this keep up with playback: only the minimum is needed. */
  keepsUpRate: 1.15,
  /** Assumed until the fill rate has been measured. */
  unknownRate: 0.5,
  /** Ahead target when the duration is unknown (a live or unindexed stream). */
  unknownDurationSeconds: 10,
  /** The buffer stopped growing (the browser's buffer cap, or it won't fetch while paused): play what is there. */
  idleReleaseMs: 2500,
  /** ...and with less than the minimum, after this long, so a held video never waits forever. */
  stuckReleaseMs: 6000,
  sampleWindowMs: 5000,
  minSampleSpanMs: 1000
} as const;

/** Seconds buffered ahead of `time`, in the buffered range that contains it (0 when that point isn't buffered). */
export function bufferedAhead(ranges: BufferedRanges, time: number): number {
  for (let index = 0; index < ranges.length; index += 1) {
    const start = ranges.start(index);
    const end = ranges.end(index);
    if (time >= start - 0.05 && time <= end) return Math.max(0, end - time);
  }
  return 0;
}

/** Seconds to have buffered ahead so playback reaches the end without another stall. Downloading `fillRate` media
 * seconds per second while playing one, a buffer B lasts until the download finishes when B >= remaining * (1 - rate). */
export function bufferTargetSeconds(remainingSeconds: number, fillRate: number | null): number {
  if (!Number.isFinite(remainingSeconds)) return BUFFER_HOLD.unknownDurationSeconds;
  const remaining = Math.max(0, remainingSeconds);
  const rate = Math.max(0, (fillRate ?? BUFFER_HOLD.unknownRate) * BUFFER_HOLD.rateSafety);
  const needed = rate >= BUFFER_HOLD.keepsUpRate
    ? BUFFER_HOLD.minSeconds
    : Math.max(BUFFER_HOLD.minSeconds, remaining * Math.max(0, 1 - rate) + BUFFER_HOLD.marginSeconds);
  return Math.min(remaining, needed);
}

/** How fast the buffer's far edge advances, in media seconds per second, over the last few seconds. */
export function createFillRateMeter(windowMs: number = BUFFER_HOLD.sampleWindowMs) {
  let samples: Array<{ at: number; end: number }> = [];
  return {
    sample(at: number, end: number) {
      const last = samples[samples.length - 1];
      // A seek or a different buffered range: earlier samples describe another stretch.
      if (last && end < last.end - 0.01) samples = [];
      samples.push({ at, end });
      samples = samples.filter(sample => at - sample.at <= windowMs);
    },
    rate(): number | null {
      const first = samples[0];
      const last = samples[samples.length - 1];
      if (!first || !last || last.at - first.at < BUFFER_HOLD.minSampleSpanMs) return null;
      return Math.max(0, (last.end - first.end) / ((last.at - first.at) / 1000));
    },
    reset() {
      samples = [];
    }
  };
}

export function shouldReleaseBufferHold(input: { ahead: number; remaining: number; target: number; idleMs: number }) {
  if (input.remaining - input.ahead <= 0.25) return true;
  if (input.ahead >= input.target) return true;
  if (input.idleMs >= BUFFER_HOLD.idleReleaseMs && input.ahead >= BUFFER_HOLD.minSeconds) return true;
  return input.idleMs >= BUFFER_HOLD.stuckReleaseMs;
}
