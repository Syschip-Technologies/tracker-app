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

export const HABIT_RESOLUTION_FILL_MS = 650
export const HABIT_RESOLUTION_OUTLINE_DELAY_MS = HABIT_RESOLUTION_FILL_MS + 50
export const HABIT_RESOLUTION_OUTLINE_MS = 900
export const HABIT_RESOLUTION_HANDOFF_MS = HABIT_RESOLUTION_OUTLINE_DELAY_MS + HABIT_RESOLUTION_OUTLINE_MS + 80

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
