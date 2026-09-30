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

export const HABIT_RESOLUTION_FILL_MS = 1100
export const HABIT_RESOLUTION_OUTLINE_DELAY_MS = HABIT_RESOLUTION_FILL_MS + 100
export const HABIT_RESOLUTION_OUTLINE_MS = 1000
export const HABIT_RESOLUTION_MOVE_MS = 550
export const HABIT_RESOLUTION_HANDOFF_MS = HABIT_RESOLUTION_OUTLINE_DELAY_MS + HABIT_RESOLUTION_OUTLINE_MS + 80
// Fallback only: allow the browser to paint/start CSS before a timer can cut it off.
export const HABIT_RESOLUTION_TIMEOUT_MS = HABIT_RESOLUTION_HANDOFF_MS + 250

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
