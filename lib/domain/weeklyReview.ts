import { CalendarDate, fromDate, getDayOfWeek } from '@internationalized/date'
import { z } from 'zod'
import { dateKeySchema } from './appData'
import { resurfacingCardPayloadSchema } from './home'

export const WEEKLY_REVIEW_VERSION = 1 as const
export const WEEKLY_REVIEW_NOTIFICATION_ACTIVE_DAYS = 2
export const WEEKLY_REVIEW_MAX_ITEMS = 10
export const WEEKLY_REVIEW_NOTE_MAX_LENGTH = 1_000

export const weeklyReviewSourceRefSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('journal-day'), id: dateKeySchema }),
  z.object({ kind: z.literal('story-event'), id: z.string().min(1) }),
  z.object({ kind: z.literal('story-phase'), id: z.string().min(1) }),
  z.object({ kind: z.literal('habit-achievement'), id: z.string().min(1) })
])

export const weeklyReviewMediaSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['image', 'video']),
  thumbUrl: z.string().min(1),
  displayUrl: z.string().min(1),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable()
})

export const weeklyReviewChronologyItemSchema = z.object({
  ref: weeklyReviewSourceRefSchema,
  date: dateKeySchema,
  datePrecision: z.enum(['day', 'month', 'year']).default('day'),
  dateApproximate: z.boolean().default(false),
  label: z.string().min(1),
  title: z.string(),
  description: z.string().nullable(),
  media: z.array(weeklyReviewMediaSchema).max(4).default([])
})

export const weeklyReviewReflectionSchema = z.object({
  note: z.string().max(WEEKLY_REVIEW_NOTE_MAX_LENGTH),
  selectedSource: weeklyReviewSourceRefSchema.nullable(),
  selectedSourceAvailable: z.boolean(),
  revision: z.number().int().positive(),
  updatedAt: z.string()
})

export const weeklyReviewSchema = z.object({
  version: z.literal(WEEKLY_REVIEW_VERSION),
  weekStart: dateKeySchema,
  weekEndExclusive: dateKeySchema,
  timezone: z.string().min(1),
  computedAt: z.string(),
  eligibility: z.object({
    eligible: z.boolean(),
    meaningfulActivity: z.boolean(),
    reason: z.enum(['eligible', 'insufficient_activity', 'activity_unknown', 'already_viewed', 'empty_review'])
  }),
  facts: z.object({
    activeDays: z.number().int().nonnegative().nullable(),
    journaledDays: z.number().int().nonnegative(),
    habitPeriodsCompleted: z.number().int().nonnegative(),
    habitPeriodsEligible: z.number().int().nonnegative(),
    mediaAdded: z.number().int().nonnegative(),
    storyAdded: z.number().int().nonnegative()
  }),
  chronology: z.array(weeklyReviewChronologyItemSchema).max(WEEKLY_REVIEW_MAX_ITEMS),
  history: resurfacingCardPayloadSchema.nullable(),
  reflection: weeklyReviewReflectionSchema.nullable(),
  earliestWeekStart: dateKeySchema,
  latestWeekStart: dateKeySchema
})

export const saveWeeklyReviewReflectionSchema = z.object({
  weekStart: dateKeySchema,
  note: z.string().max(WEEKLY_REVIEW_NOTE_MAX_LENGTH),
  selectedSource: weeklyReviewSourceRefSchema.nullable(),
  expectedRevision: z.number().int().nonnegative()
})

export type WeeklyReview = z.infer<typeof weeklyReviewSchema>
export type WeeklyReviewSourceRef = z.infer<typeof weeklyReviewSourceRefSchema>
export type WeeklyReviewChronologyItem = z.infer<typeof weeklyReviewChronologyItemSchema>
export type SaveWeeklyReviewReflection = z.infer<typeof saveWeeklyReviewReflectionSchema>

function dateKey(date: CalendarDate) {
  return `${String(date.year).padStart(4, '0')}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`
}

export function parseCalendarDateKey(value: string): CalendarDate | null {
  const parsed = dateKeySchema.safeParse(value)
  if (!parsed.success) return null
  const [year, month, day] = value.split('-').map(Number)
  try {
    const date = new CalendarDate(year!, month!, day!)
    return dateKey(date) === value ? date : null
  } catch {
    return null
  }
}

export function isSundayWeekStart(value: string) {
  const date = parseCalendarDateKey(value)
  return Boolean(date && getDayOfWeek(date, 'en-US', 'sun') === 0)
}

export function latestCompletedReviewWeek(now: Date, timezone: string) {
  const local = fromDate(now, timezone)
  const today = new CalendarDate(local.year, local.month, local.day)
  const currentWeekStart = today.subtract({ days: getDayOfWeek(today, 'en-US', 'sun') })
  const start = currentWeekStart.subtract({ weeks: 1 })
  return { weekStart: dateKey(start), weekEndExclusive: dateKey(start.add({ weeks: 1 })) }
}

export function reviewWeekEndExclusive(weekStart: string) {
  const start = parseCalendarDateKey(weekStart)
  if (!start || !isSundayWeekStart(weekStart)) throw new RangeError('Review week must begin on Sunday')
  return dateKey(start.add({ weeks: 1 }))
}

export function reviewWeekBefore(weekStart: string) {
  const start = parseCalendarDateKey(weekStart)
  if (!start || !isSundayWeekStart(weekStart)) throw new RangeError('Review week must begin on Sunday')
  return dateKey(start.subtract({ weeks: 1 }))
}

export function reviewWeekAfter(weekStart: string) {
  return reviewWeekEndExclusive(weekStart)
}

export function reviewWeekLastDay(weekStart: string) {
  const start = parseCalendarDateKey(weekStart)
  if (!start || !isSundayWeekStart(weekStart)) throw new RangeError('Review week must begin on Sunday')
  return dateKey(start.add({ days: 6 }))
}

export function semanticPlainText(value: string | null | undefined) {
  return String(value ?? '')
    .replace(/<\s*br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:nbsp|#160);/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function weeklyReviewEligibility(activeDays: number | null, viewedAt?: string | null, hasVisibleContent = true) {
  if (viewedAt) return { eligible: false as const, meaningfulActivity: (activeDays ?? 0) >= WEEKLY_REVIEW_NOTIFICATION_ACTIVE_DAYS, reason: 'already_viewed' as const }
  if (activeDays == null) return { eligible: false as const, meaningfulActivity: false, reason: 'activity_unknown' as const }
  if (activeDays < WEEKLY_REVIEW_NOTIFICATION_ACTIVE_DAYS) {
    return { eligible: false as const, meaningfulActivity: false, reason: 'insufficient_activity' as const }
  }
  if (!hasVisibleContent) return { eligible: false as const, meaningfulActivity: true, reason: 'empty_review' as const }
  return { eligible: true as const, meaningfulActivity: true, reason: 'eligible' as const }
}

export function weeklyReviewOccurrenceKey(userId: string, weekStart: string) {
  if (!isSundayWeekStart(weekStart)) throw new RangeError('Review week must begin on Sunday')
  return `weekly-review:${userId}:${weekStart}`
}
