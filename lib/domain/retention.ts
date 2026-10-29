import { CalendarDate, Time, fromDate, parseDate, toCalendarDateTime, toZoned } from '@internationalized/date'
import { z } from 'zod'

export const RETENTION_ACTION_KINDS = ['journal', 'habit', 'story', 'media'] as const
export const RETENTION_REACTIVATION_STAGES = [0, 1, 3, 5, 7, 14, 30] as const
export const RETURN_REMINDER_STAGES = [1, 3, 5, 7, 14, 30] as const
export const RETURN_REMINDER_TIME = '20:30'
export type ReactivationStage = typeof RETENTION_REACTIVATION_STAGES[number]

export const retentionActionKindSchema = z.enum(RETENTION_ACTION_KINDS)
export type RetentionActionKind = z.infer<typeof retentionActionKindSchema>

function parseCalendarDateKey(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  try { return parseDate(value) } catch { return null }
}

export function reactivationOccurrenceKey(userId: string, generation: number, stage: ReactivationStage) {
  if (stage === 0) return `reactivation:${userId}:onboarding`
  return `reactivation:${userId}:${generation}:day-${stage}`
}

export function reactivationDueUtc(
  baselineAt: Date,
  timezone: string,
  time: string,
  stage: ReactivationStage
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
  completedStage: ReactivationStage
}): Exclude<ReactivationStage, 0> | null {
  const baseline = parseCalendarDateKey(input.baselineLocalDate)
  const today = parseCalendarDateKey(input.todayLocalDate)
  if (!baseline || !today || today.compare(baseline) < 0) return null
  return RETURN_REMINDER_STAGES.find(stage => input.completedStage < stage
    && today.compare(baseline.add({ days: stage })) === 0) ?? null
}

export type ReturnReminderClock = {
  baselineAt: string
  completedStage: number
  firstNativeSeenAt?: string | null
  dayZeroHandledAt?: string | null
  lastForegroundAt?: string | null
  lastActionAt?: string | null
}

/** Consume elapsed opportunities and schedule one future stage, never a catch-up. */
export function futureReturnReminderState(activity: ReturnReminderClock, timezone: string, now: Date) {
  const timestamp = now.toISOString()
  let completedStage = activity.completedStage
  let dayZeroHandledAt = activity.dayZeroHandledAt ?? null
  const firstNative = activity.firstNativeSeenAt
  if (firstNative && !dayZeroHandledAt) {
    const due = reactivationDueUtc(new Date(firstNative), timezone, RETURN_REMINDER_TIME, 0)
    const lastVisit = Date.parse(activity.lastForegroundAt ?? firstNative)
    const savedSinceInstall = Boolean(activity.lastActionAt && activity.lastActionAt >= firstNative)
    if (!savedSinceInstall && Date.parse(due) - lastVisit >= 2 * 60 * 60_000 && due > timestamp) {
      return { completedStage, dayZeroHandledAt, nextDueUtc: due }
    }
    dayZeroHandledAt = timestamp
  }
  for (const stage of RETURN_REMINDER_STAGES) {
    if (stage <= completedStage) continue
    const due = reactivationDueUtc(new Date(activity.baselineAt), timezone, RETURN_REMINDER_TIME, stage)
    if (due > timestamp) return { completedStage, dayZeroHandledAt, nextDueUtc: due }
    completedStage = stage
  }
  return { completedStage, dayZeroHandledAt, nextDueUtc: null }
}

/** Identify the persisted opportunity even if its scheduled day was missed. */
export function scheduledReturnReminderStage(activity: ReturnReminderClock & { nextDueUtc: string | null }, timezone: string): ReactivationStage | null {
  if (!activity.nextDueUtc) return null
  if (activity.firstNativeSeenAt && !activity.dayZeroHandledAt
    && reactivationDueUtc(new Date(activity.firstNativeSeenAt), timezone, RETURN_REMINDER_TIME, 0) === activity.nextDueUtc) return 0
  return RETURN_REMINDER_STAGES.find(stage => stage > activity.completedStage
    && reactivationDueUtc(new Date(activity.baselineAt), timezone, RETURN_REMINDER_TIME, stage) === activity.nextDueUtc) ?? null
}
