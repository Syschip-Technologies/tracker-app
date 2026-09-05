import type { StoryPhase } from './story'

const MS_PER_DAY = 86_400_000

export function buildStoryLifeArc(args: {
  birthDate: string
  todayDate: string
  lifespanYears: number
  phases: StoryPhase[]
}) {
  const birthYear = Number(args.birthDate.slice(0, 4))
  const todayMs = Date.parse(`${args.todayDate}T00:00:00.000Z`)
  const birthMs = Date.parse(`${args.birthDate}T00:00:00.000Z`)
  const livedYears = Math.max(0, (todayMs - birthMs) / (MS_PER_DAY * 365.2425))
  const currentAge = Math.min(args.lifespanYears - 1, Math.max(0, Math.floor(livedYears)))
  const expectedDays = args.lifespanYears * 365.2425
  const livedDays = Math.max(0, (todayMs - birthMs) / MS_PER_DAY)
  const percent = Math.min(100, Math.max(0, Math.round((livedDays / expectedDays) * 100)))

  const years = Array.from({ length: args.lifespanYears }, (_, age) => {
    const year = birthYear + age
    const start = `${year}-01-01`
    const end = `${year}-12-31`
    return {
      age,
      year,
      state: age < currentAge ? 'lived' as const : age === currentAge ? 'current' as const : 'estimated' as const,
      phases: args.phases.filter(phase => phase.startDate <= end && (phase.endDate ?? args.todayDate) >= start)
    }
  })

  return {
    years,
    currentAge,
    livedYears,
    livedDays: Math.floor(livedDays),
    percent,
    daysAhead: Math.max(0, Math.round(expectedDays - livedDays)),
    estimatedRemainingYears: Math.max(0, args.lifespanYears - livedYears)
  }
}
