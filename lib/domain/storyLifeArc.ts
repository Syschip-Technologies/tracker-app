import type { StoryEvent, StoryPhase } from './story'

const MS_PER_DAY = 86_400_000

export type StoryLifeArcPhaseRow = {
  phase: StoryPhase
  leftPercent: number
  widthPercent: number
  ongoing: boolean
}

export function buildStoryLifeArcPhaseRows(phases: StoryPhase[], todayDate: string) {
  const todayMs = Date.parse(`${todayDate}T00:00:00.000Z`)
  const eligible = phases
    .map(phase => ({ phase, startMs: Date.parse(`${phase.startDate}T00:00:00.000Z`) }))
    .filter(entry => Number.isFinite(entry.startMs) && entry.startMs <= todayMs)
  const scaleStartMs = Math.min(todayMs, ...eligible.map(entry => entry.startMs))
  const scaleDuration = Math.max(MS_PER_DAY, todayMs - scaleStartMs)

  const rows = eligible
    .map<StoryLifeArcPhaseRow>(({ phase, startMs }) => {
      const declaredEndMs = phase.endDate ? Date.parse(`${phase.endDate}T00:00:00.000Z`) : todayMs
      const endMs = Math.min(todayMs, Math.max(startMs, Number.isFinite(declaredEndMs) ? declaredEndMs : todayMs))
      const rawLeft = ((startMs - scaleStartMs) / scaleDuration) * 100
      const rawWidth = ((endMs - startMs) / scaleDuration) * 100
      const minimumWidth = 1.75
      const leftPercent = Math.min(100 - minimumWidth, Math.max(0, rawLeft))
      const widthPercent = Math.max(minimumWidth, Math.min(100 - leftPercent, rawWidth))
      return { phase, leftPercent, widthPercent, ongoing: phase.endDate == null }
    })
    .sort((left, right) => right.phase.startDate.localeCompare(left.phase.startDate)
      || left.phase.sortOrder - right.phase.sortOrder
      || left.phase.title.localeCompare(right.phase.title))

  return {
    rows,
    startDate: eligible.length ? new Date(scaleStartMs).toISOString().slice(0, 10) : todayDate,
    endDate: todayDate
  }
}

export function storyYearProgressPercent(todayDate: string) {
  const year = Number(todayDate.slice(0, 4))
  const todayMs = Date.parse(`${todayDate}T00:00:00.000Z`)
  const yearStartMs = Date.UTC(year, 0, 1)
  const nextYearMs = Date.UTC(year + 1, 0, 1)
  if (!Number.isFinite(todayMs) || !Number.isFinite(year)) return 0
  const elapsedIncludingToday = todayMs - yearStartMs + MS_PER_DAY
  return Math.min(100, Math.max(0, Math.round((elapsedIncludingToday / (nextYearMs - yearStartMs)) * 100)))
}

export function buildStoryLifeArc(args: {
  birthDate: string
  todayDate: string
  lifespanYears: number
  phases: StoryPhase[]
  events?: StoryEvent[]
}) {
  const birthYear = Number(args.birthDate.slice(0, 4))
  const todayMs = Date.parse(`${args.todayDate}T00:00:00.000Z`)
  const birthMs = Date.parse(`${args.birthDate}T00:00:00.000Z`)
  const livedYears = Math.max(0, (todayMs - birthMs) / (MS_PER_DAY * 365.2425))
  const currentAge = Math.max(0, Math.floor(livedYears))
  const expectedDays = args.lifespanYears * 365.2425
  const livedDays = Math.max(0, (todayMs - birthMs) / MS_PER_DAY)
  const percent = Math.min(100, Math.max(0, Math.round((livedDays / expectedDays) * 100)))

  const yearCount = Math.max(args.lifespanYears, currentAge + 1)
  const years = Array.from({ length: yearCount }, (_, age) => {
    const year = birthYear + age
    const start = `${year}-01-01`
    const end = `${year}-12-31`
    return {
      age,
      year,
      state: age < currentAge ? 'lived' as const : age === currentAge ? 'current' as const : 'estimated' as const,
      phases: args.phases.filter(phase => phase.startDate <= end && (phase.endDate ?? args.todayDate) >= start),
      events: (args.events ?? []).filter(event => event.eventDate >= start && event.eventDate <= end)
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
