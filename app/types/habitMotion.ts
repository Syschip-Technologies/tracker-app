/**
 * Invariants:
 * Constants and types for habit resolution motion. A successful log drives one calm sequence on existing progress UI: fill, brief semantic outline, then section movement; no completion badge.
 * Motions are created only on mutation (never mount, refresh or history navigation); the monotonic token is the outline :key and is checked on finish so stale runs are ignored. Fill is held until queued saves and dialog/sheet exits settle (useHabitResolutionSaveGate).
 * Outline (HabitResolutionOutline.vue) follows the full rounded perimeter and finishes from the real animationend; web outline 600ms, mobile 900ms with quicker fills. Mobile Today section movement finishes by timer.
 * Web keeps the full sequence under reduced motion; mobile shows the final state without spatial effects.
 */
export type HabitResolutionOutcome = 'completed' | 'behind' | 'progress'

export type HabitResolutionTone = 'success' | 'warning' | 'error' | 'neutral'

export type HabitResolutionSnapshot = {
  progress: number
  tone: HabitResolutionTone
  section?: 'due-today' | 'in-progress' | 'completed' | 'behind'
}

export type HabitLogMutationEvent = {
  habitId: string
  dateKey: string
  mutationId: string
}

export type HabitLogIdleEvent = Pick<HabitLogMutationEvent, 'habitId' | 'dateKey'>

export const HABIT_RESOLUTION_FILL_MS = 660
export const HABIT_RESOLUTION_OUTLINE_DELAY_MS = HABIT_RESOLUTION_FILL_MS + 60
export const HABIT_RESOLUTION_OUTLINE_MS = 600
export const HABIT_RESOLUTION_MOVE_MS = 330
export const HABIT_RESOLUTION_HANDOFF_MS = HABIT_RESOLUTION_OUTLINE_DELAY_MS + HABIT_RESOLUTION_OUTLINE_MS + 80
// Fallback only: allow the browser to paint/start CSS before a timer can cut it off.
export const HABIT_RESOLUTION_TIMEOUT_MS = HABIT_RESOLUTION_HANDOFF_MS + 250

// Compact mobile feedback retains its quicker pacing independently of web.
export const MOBILE_HABIT_RESOLUTION_FILL_MS = 420
export const MOBILE_HABIT_PROGRESS_FILL_MS = 320
export const MOBILE_HABIT_DETAIL_FILL_MS = 650
export const MOBILE_HABIT_RESOLUTION_MOVE_MS = 260

export function getHabitResolutionTiming(mobile = false, fillMs = mobile ? MOBILE_HABIT_RESOLUTION_FILL_MS : HABIT_RESOLUTION_FILL_MS) {
  const outlineDelayMs = fillMs + (mobile ? 50 : HABIT_RESOLUTION_OUTLINE_DELAY_MS - HABIT_RESOLUTION_FILL_MS)
  const outlineMs = mobile ? 900 : HABIT_RESOLUTION_OUTLINE_MS
  const handoffMs = outlineDelayMs + outlineMs + 80
  return { fillMs, outlineDelayMs, outlineMs, handoffMs, timeoutMs: handoffMs + 250 }
}

// Symmetric easing avoids an abrupt initial fill followed by a long near-still tail.
export const habitResolutionFillEase = (fraction: number): number => (
  fraction * fraction * (3 - 2 * fraction)
)

export type HabitResolutionMotion = {
  token: number
  habitId: string
  dateKey: string
  periodStart: string
  periodEnd: string
  fromProgress: number
  toProgress: number
  outcome: HabitResolutionOutcome
  before: HabitResolutionSnapshot
  after: HabitResolutionSnapshot
}

export function createHabitResolutionMotion(
  previous: HabitResolutionMotion | undefined,
  input: Omit<HabitResolutionMotion, 'token'>
): HabitResolutionMotion {
  return {
    ...input,
    token: (previous?.token ?? 0) + 1
  }
}
