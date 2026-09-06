export type HabitResolutionOutcome = 'completed' | 'behind' | 'progress'

export type HabitResolutionMotion = {
  token: number
  fromProgress: number
  toProgress: number
  outcome: HabitResolutionOutcome
}
