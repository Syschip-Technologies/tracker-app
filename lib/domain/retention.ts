import { CalendarDate, Time, fromDate, parseDate, toCalendarDateTime, toZoned } from '@internationalized/date'
import { z } from 'zod'

export const RETENTION_ACTION_KINDS = ['journal', 'habit', 'story', 'media'] as const
export const RETENTION_REACTIVATION_STAGES = [3, 7] as const

export const retentionActionKindSchema = z.enum(RETENTION_ACTION_KINDS)
export type RetentionActionKind = z.infer<typeof retentionActionKindSchema>

function parseCalendarDateKey(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  try { return parseDate(value) } catch { return null }
}

export function reactivationOccurrenceKey(userId: string, generation: number, stage: 3 | 7) {
  return `reactivation:${userId}:${generation}:day-${stage}`
}

export function reactivationDueUtc(
  baselineAt: Date,
  timezone: string,
  time: string,
  stage: 3 | 7
) {
  const local = fromDate(baselineAt, timezone)
  const baselineDate = new CalendarDate(local.year, local.month, local.day)
  const dueDate = baselineDate.add({ days: stage })
  const [hour, minute] = time.split(':').map(Number)
  return toZoned(toCalendarDateTime(dueDate, new Time(hour!, minute!)), timezone, 'compatible').toDate().toISOString()
}

export function nextReactivationStage(input: {
  baselineLocalDate: string
  todayLocalDate: string
  completedStage: 0 | 3 | 7
}): 3 | 7 | null {
  const baseline = parseCalendarDateKey(input.baselineLocalDate)
  const today = parseCalendarDateKey(input.todayLocalDate)
  if (!baseline || !today || today.compare(baseline) < 0) return null
  if (input.completedStage < 3 && today.compare(baseline.add({ days: 3 })) === 0) return 3
  if (input.completedStage < 7 && today.compare(baseline.add({ days: 7 })) === 0) return 7
  return null
}
