import { Time, getDayOfWeek, toCalendarDateTime, toZoned } from '@internationalized/date'
import { and, asc, eq, gte, inArray, lt, sql } from 'drizzle-orm'
import { createError } from 'h3'
import {
  dayMedia,
  days,
  habitEntries,
  media,
  reminderAccountSettings,
  retentionActivityState,
  storyEventMedia,
  storyEvents,
  storyPhaseMedia,
  storyPhases,
  weeklyReviews
} from '../schema'
import { getDb } from '../client'
import { getHabit, listHabitConfigVersions, listHabitEntriesBulk, listHabits } from './habits'
import { countRetentionActiveDays, listRecentRetentionSourceIdentities } from './retentionActivity'
import { fetchWeeklyReviewHistoryCard, habitAchievementsForWindow } from './home'
import { fetchUserPreferences } from './userPreferences'
import { getHabitPeriodBounds, getHabitPeriodStatus } from '~~/lib/domain/habitProgress'
import { habitWithConfig, resolveHabitConfigForDate } from '~~/lib/domain/habitConfigHistory'
import { localDateKey } from '~~/lib/domain/reminders'
import {
  WEEKLY_REVIEW_MAX_ITEMS,
  isSundayWeekStart,
  latestCompletedReviewWeek,
  parseCalendarDateKey,
  reviewWeekEndExclusive,
  semanticPlainText,
  weeklyReviewEligibility,
  weeklyReviewSchema,
  type SaveWeeklyReviewReflection,
  type WeeklyReview,
  type WeeklyReviewChronologyItem,
  type WeeklyReviewSourceRef
} from '~~/lib/domain/weeklyReview'

const WEEKLY_REVIEW_MAX_ACHIEVEMENT_REPORTS = 5000

function utcWindow(start: string, end: string, timezone: string) {
  const startDate = parseCalendarDateKey(start)!
  const endDate = parseCalendarDateKey(end)!
  const midnight = new Time(0, 0)
  return {
    start: toZoned(toCalendarDateTime(startDate, midnight), timezone, 'compatible').toDate().toISOString(),
    end: toZoned(toCalendarDateTime(endDate, midnight), timezone, 'compatible').toDate().toISOString()
  }
}

function sourceRefKey(ref: WeeklyReviewSourceRef) {
  return `${ref.kind}:${ref.id}`
}

function boundedChronology(items: WeeklyReviewChronologyItem[]) {
  const priority = (item: WeeklyReviewChronologyItem) => item.ref.kind === 'journal-day' ? 0
    : item.ref.kind === 'habit-achievement' ? 2 : 1
  const unique = [...new Map(items.map(item => [sourceRefKey(item.ref), item])).values()]
    .sort((left, right) => priority(left) - priority(right)
      || left.date.localeCompare(right.date)
      || sourceRefKey(left.ref).localeCompare(sourceRefKey(right.ref)))
  const selected: WeeklyReviewChronologyItem[] = []
  const deferred: WeeklyReviewChronologyItem[] = []
  const perDate = new Map<string, number>()
  for (const item of unique) {
    const count = perDate.get(item.date) ?? 0
    if (count < 2 && selected.length < WEEKLY_REVIEW_MAX_ITEMS) {
      selected.push(item)
      perDate.set(item.date, count + 1)
    } else deferred.push(item)
  }
  for (const item of deferred) {
    if (selected.length >= WEEKLY_REVIEW_MAX_ITEMS) break
    selected.push(item)
  }
  return selected.sort((left, right) => left.date.localeCompare(right.date)
    || priority(left) - priority(right)
    || sourceRefKey(left.ref).localeCompare(sourceRefKey(right.ref)))
}

async function resolveWindow(userId: string, requested: string | null | undefined, now: Date) {
  const settings = await getDb().select({ timezone: reminderAccountSettings.timezone })
    .from(reminderAccountSettings).where(eq(reminderAccountSettings.userId, userId)).get()
  const timezone = settings?.timezone ?? 'UTC'
  const latest = latestCompletedReviewWeek(now, timezone)
  const weekStart = requested ?? latest.weekStart
  if (!isSundayWeekStart(weekStart)) {
    throw createError({ statusCode: 400, statusMessage: 'Choose a completed review week beginning on Sunday.' })
  }
  const [existing, latestStored] = await Promise.all([
    getDb().select().from(weeklyReviews)
      .where(and(eq(weeklyReviews.userId, userId), eq(weeklyReviews.weekStart, weekStart))).get(),
    getDb().select().from(weeklyReviews).where(eq(weeklyReviews.userId, userId))
      .orderBy(sql`${weeklyReviews.weekStart} DESC`).limit(1).get()
  ])
  const existingIsCompleted = Boolean(existing
    && Date.parse(utcWindow(existing.weekStart, existing.weekEndExclusive, existing.timezone).end) <= now.getTime())
  if (weekStart > latest.weekStart && !existingIsCompleted) {
    throw createError({ statusCode: 400, statusMessage: 'Choose a completed review week beginning on Sunday.' })
  }
  const latestStoredIsCompleted = Boolean(latestStored
    && Date.parse(utcWindow(latestStored.weekStart, latestStored.weekEndExclusive, latestStored.timezone).end) <= now.getTime())
  const earliest = requested ? await earliestRealContentWeek(userId) : null
  const hasSavedReflection = Boolean(existing?.note || existing?.selectedSourceId)
  if (requested && !hasSavedReflection
    && (earliest ? requested < earliest : requested < latest.weekStart)) {
    throw createError({ statusCode: 400, statusMessage: 'Choose a review week containing your history.' })
  }
  return {
    weekStart,
    weekEndExclusive: existing?.weekEndExclusive ?? reviewWeekEndExclusive(weekStart),
    timezone: existing?.timezone ?? timezone,
    latestWeekStart: latestStoredIsCompleted && latestStored!.weekStart > latest.weekStart
      ? latestStored!.weekStart : latest.weekStart,
    existing
  }
}

async function selectedSourceExists(userId: string, ref: WeeklyReviewSourceRef | null) {
  if (!ref) return false
  if (ref.kind === 'journal-day') {
    const row = await getDb().select({ text: days.text, journalEntry: days.journalEntry }).from(days)
      .where(and(eq(days.userId, userId), eq(days.date, ref.id))).get()
    if (semanticPlainText(row?.text) || semanticPlainText(row?.journalEntry)) return true
    const attachment = await getDb().select({ id: dayMedia.mediaId }).from(dayMedia)
      .where(and(eq(dayMedia.userId, userId), eq(dayMedia.dayDate, ref.id),
        sql`EXISTS (SELECT 1 FROM media_storage_objects original
          WHERE original.user_id=${dayMedia.userId} AND original.media_id=${dayMedia.mediaId}
            AND original.role='original' AND original.status='stored')`)).limit(1).get()
    return Boolean(attachment)
  }
  if (ref.kind === 'story-event') {
    return Boolean(await getDb().select({ id: storyEvents.id }).from(storyEvents)
      .where(and(eq(storyEvents.userId, userId), eq(storyEvents.id, ref.id))).get())
  }
  if (ref.kind === 'story-phase') {
    return Boolean(await getDb().select({ id: storyPhases.id }).from(storyPhases)
      .where(and(eq(storyPhases.userId, userId), eq(storyPhases.id, ref.id))).get())
  }
  const habitId = ref.id.startsWith('habit:') ? ref.id.split(':')[1] : null
  return Boolean(habitId && await getHabit(userId, habitId))
}

export async function getWeeklyReviewNotificationEligibility(
  userId: string,
  now = new Date(),
  options: { materialize?: boolean; weekStart?: string } = {}
) {
  const window = await resolveWindow(userId, options.weekStart, now)
  const utc = utcWindow(window.weekStart, window.weekEndExclusive, window.timezone)
  const [activeDays, activityState] = await Promise.all([
    countRetentionActiveDays(userId, window.weekStart, window.weekEndExclusive),
    getDb().select({ createdAt: retentionActivityState.createdAt }).from(retentionActivityState)
      .where(eq(retentionActivityState.userId, userId)).get()
  ])
  const reliableActiveDays = activeDays >= 2 || (activityState?.createdAt && activityState.createdAt < utc.start)
    ? activeDays : null
  const activityEligibility = weeklyReviewEligibility(reliableActiveDays, window.existing?.viewedAt)
  if (!activityEligibility.eligible) {
    return {
      weekStart: window.weekStart,
      weekEndExclusive: window.weekEndExclusive,
      timezone: window.timezone,
      eligibility: activityEligibility,
      hasVisibleContent: false,
      hasReflection: Boolean(window.existing?.note || window.existing?.selectedSourceId)
    }
  }
  const [journalCount, habits, mediaCount, storyCount] = await Promise.all([
    journaledDayCount(userId, window.weekStart, window.weekEndExclusive),
    habitFacts(userId, window.weekStart, window.weekEndExclusive, { includeAchievements: false, includeReports: false }),
    mediaAddedCount(userId, utc.start, utc.end),
    storyAddedCount(userId, utc.start, utc.end)
  ])
  const hasVisibleContent = journalCount > 0 || habits.eligible > 0 || mediaCount > 0 || storyCount > 0
  const eligibility = weeklyReviewEligibility(reliableActiveDays, window.existing?.viewedAt, hasVisibleContent)
  if (options.materialize !== false && eligibility.eligible && !window.existing) {
    const timestamp = now.toISOString()
    await getDb().insert(weeklyReviews).values({
      userId,
      weekStart: window.weekStart,
      weekEndExclusive: window.weekEndExclusive,
      timezone: window.timezone,
      viewedAt: null,
      note: '',
      reflectionRevision: 1,
      createdAt: timestamp,
      updatedAt: timestamp
    }).onConflictDoNothing().run()
  }
  return {
    weekStart: window.weekStart,
    weekEndExclusive: window.weekEndExclusive,
    timezone: window.timezone,
    eligibility,
    hasVisibleContent,
    hasReflection: Boolean(window.existing?.note || window.existing?.selectedSourceId)
  }
}

async function earliestRealContentWeek(userId: string) {
  const [journal, habits, events, phases] = await Promise.all([
    getDb().select({ date: sql<string | null>`min(${days.date})` }).from(days).where(and(
      eq(days.userId, userId),
      sql`(
        length(trim(${days.text})) > 0
        OR length(trim(replace(replace(replace(replace(replace(replace(
          lower(coalesce(${days.journalEntry},'')), '<p>', ''), '</p>', ''), '<div>', ''), '</div>', ''), '<br>', ''), '&nbsp;', ''))) > 0
        OR EXISTS (SELECT 1 FROM day_media attachment
          WHERE attachment.user_id=${days.userId} AND attachment.day_date=${days.date})
      )`
    )).get(),
    getDb().select({ date: sql<string | null>`min(${habitEntries.entryDate})` }).from(habitEntries).where(eq(habitEntries.userId, userId)).get(),
    getDb().select({ date: sql<string | null>`min(${storyEvents.eventDate})` }).from(storyEvents).where(eq(storyEvents.userId, userId)).get(),
    getDb().select({ date: sql<string | null>`min(${storyPhases.startDate})` }).from(storyPhases).where(eq(storyPhases.userId, userId)).get()
  ])
  const earliest = [journal?.date, habits?.date, events?.date, phases?.date].filter(Boolean).sort()[0]
  if (!earliest) return null
  const parsed = parseCalendarDateKey(earliest)
  if (!parsed) return null
  const weekStart = parsed.subtract({ days: getDayOfWeek(parsed, 'en-US', 'sun') })
  return `${String(weekStart.year).padStart(4, '0')}-${String(weekStart.month).padStart(2, '0')}-${String(weekStart.day).padStart(2, '0')}`
}

async function earliestContentDate(userId: string, fallback: string) {
  const [content, reflection] = await Promise.all([
    earliestRealContentWeek(userId),
    getDb().select({ date: sql<string | null>`min(${weeklyReviews.weekStart})` }).from(weeklyReviews)
      .where(and(eq(weeklyReviews.userId, userId),
        sql`(${weeklyReviews.note} != '' OR ${weeklyReviews.selectedSourceId} IS NOT NULL)`)).get()
  ])
  return [content, reflection?.date].filter((date): date is string => Boolean(date)).sort()[0] ?? fallback
}

async function journalItems(userId: string, start: string, end: string) {
  const rows = await getDb().select({
    date: days.date,
    summary: days.text,
    journal: days.journalEntry
  }).from(days)
    .where(and(eq(days.userId, userId), gte(days.date, start), lt(days.date, end)))
    .orderBy(asc(days.date)).limit(7).all()

  const dates = rows.map(row => row.date)
  const mediaRows = dates.length ? await getDb().select({
    date: dayMedia.dayDate,
    mediaId: dayMedia.mediaId,
    mediaKind: media.mediaKind,
    width: media.originalWidth,
    height: media.originalHeight
  }).from(dayMedia)
    .innerJoin(media, and(eq(media.userId, dayMedia.userId), eq(media.id, dayMedia.mediaId)))
    .where(and(
      eq(dayMedia.userId, userId),
      inArray(dayMedia.dayDate, dates),
      sql`EXISTS (SELECT 1 FROM media_storage_objects original
        WHERE original.user_id=${dayMedia.userId} AND original.media_id=${dayMedia.mediaId}
          AND original.role='original' AND original.status='stored')`,
      sql`EXISTS (SELECT 1 FROM media_storage_objects preview
        WHERE preview.user_id=${dayMedia.userId} AND preview.media_id=${dayMedia.mediaId}
          AND preview.role='preview' AND preview.status='stored')`
    ))
    .orderBy(asc(dayMedia.dayDate), asc(dayMedia.sortOrder)).limit(28).all() : []

  const grouped = new Map<string, WeeklyReviewChronologyItem>()
  for (const row of rows) {
    const summary = semanticPlainText(row.summary)
    const journal = semanticPlainText(row.journal)
    if (summary || journal || mediaRows.some(entry => entry.date === row.date)) {
      grouped.set(row.date, {
        ref: { kind: 'journal-day', id: row.date },
        date: row.date,
        datePrecision: 'day',
        dateApproximate: false,
        label: 'Journal',
        title: summary,
        description: journal || null,
        media: []
      })
    }
  }
  for (const row of mediaRows) {
    const item = grouped.get(row.date)
    if (item && row.mediaId && item.media.length < 4 && !item.media.some(entry => entry.id === row.mediaId)) {
      item.media.push({
        id: row.mediaId,
        kind: row.mediaKind === 'video' ? 'video' : 'image',
        thumbUrl: `/api/media/${encodeURIComponent(row.mediaId)}/thumb`,
        displayUrl: `/api/media/${encodeURIComponent(row.mediaId)}/display`,
        width: row.width ?? null,
        height: row.height ?? null
      })
    }
  }
  return [...grouped.values()]
}

async function journaledDayCount(userId: string, start: string, end: string) {
  const rows = await getDb().select({ text: days.text, journalEntry: days.journalEntry }).from(days)
    .where(and(eq(days.userId, userId), gte(days.date, start), lt(days.date, end))).limit(7).all()
  return rows.filter(row => semanticPlainText(row.text) || semanticPlainText(row.journalEntry)).length
}

async function storyItems(userId: string, startUtc: string, endUtc: string) {
  const [events, phases] = await Promise.all([
    getDb().select().from(storyEvents).where(and(
      eq(storyEvents.userId, userId), gte(storyEvents.createdAt, startUtc), lt(storyEvents.createdAt, endUtc)
    )).orderBy(asc(storyEvents.createdAt), asc(storyEvents.id)).limit(20).all(),
    getDb().select().from(storyPhases).where(and(
      eq(storyPhases.userId, userId), gte(storyPhases.createdAt, startUtc), lt(storyPhases.createdAt, endUtc)
    )).orderBy(asc(storyPhases.createdAt), asc(storyPhases.id)).limit(20).all()
  ])
  const eventIds = events.map(item => item.id)
  const phaseIds = phases.map(item => item.id)
  const [eventMedia, phaseMedia] = await Promise.all([
    eventIds.length ? getDb().select({ ownerId: storyEventMedia.eventId, id: media.id,
      mediaKind: media.mediaKind, width: media.originalWidth, height: media.originalHeight })
      .from(storyEventMedia).innerJoin(media, and(eq(media.userId, storyEventMedia.userId), eq(media.id, storyEventMedia.mediaId)))
      .where(and(eq(storyEventMedia.userId, userId), inArray(storyEventMedia.eventId, eventIds),
        sql`EXISTS (SELECT 1 FROM media_storage_objects original
          WHERE original.user_id=${storyEventMedia.userId} AND original.media_id=${storyEventMedia.mediaId}
            AND original.role='original' AND original.status='stored')`,
        sql`EXISTS (SELECT 1 FROM media_storage_objects preview
          WHERE preview.user_id=${storyEventMedia.userId} AND preview.media_id=${storyEventMedia.mediaId}
            AND preview.role='preview' AND preview.status='stored')`))
      .orderBy(asc(storyEventMedia.sortOrder)).limit(80).all() : [],
    phaseIds.length ? getDb().select({ ownerId: storyPhaseMedia.phaseId, id: media.id,
      mediaKind: media.mediaKind, width: media.originalWidth, height: media.originalHeight })
      .from(storyPhaseMedia).innerJoin(media, and(eq(media.userId, storyPhaseMedia.userId), eq(media.id, storyPhaseMedia.mediaId)))
      .where(and(eq(storyPhaseMedia.userId, userId), inArray(storyPhaseMedia.phaseId, phaseIds),
        sql`EXISTS (SELECT 1 FROM media_storage_objects original
          WHERE original.user_id=${storyPhaseMedia.userId} AND original.media_id=${storyPhaseMedia.mediaId}
            AND original.role='original' AND original.status='stored')`,
        sql`EXISTS (SELECT 1 FROM media_storage_objects preview
          WHERE preview.user_id=${storyPhaseMedia.userId} AND preview.media_id=${storyPhaseMedia.mediaId}
            AND preview.role='preview' AND preview.status='stored')`))
      .orderBy(asc(storyPhaseMedia.sortOrder)).limit(80).all() : []
  ])
  const mediaFor = (ownerId: string, rows: typeof eventMedia) => rows.filter(row => row.ownerId === ownerId).slice(0, 4).map(row => ({
    id: row.id,
    kind: row.mediaKind === 'video' ? 'video' as const : 'image' as const,
    thumbUrl: `/api/media/${encodeURIComponent(row.id)}/thumb`,
    displayUrl: `/api/media/${encodeURIComponent(row.id)}/display`,
    width: row.width ?? null,
    height: row.height ?? null
  }))
  return [
    ...events.map((item): WeeklyReviewChronologyItem => ({
      ref: { kind: 'story-event', id: item.id }, date: item.eventDate, label: 'Added to My Story',
      datePrecision: item.eventDatePrecision as 'day' | 'month' | 'year', dateApproximate: item.eventDateApproximate,
      title: item.title, description: semanticPlainText(item.description) || null, media: mediaFor(item.id, eventMedia)
    })),
    ...phases.map((item): WeeklyReviewChronologyItem => ({
      ref: { kind: 'story-phase', id: item.id }, date: item.startDate, label: 'Added to My Story',
      datePrecision: item.startDatePrecision as 'day' | 'month' | 'year', dateApproximate: item.startDateApproximate,
      title: item.title, description: semanticPlainText(item.description) || null, media: mediaFor(item.id, phaseMedia)
    }))
  ]
}

async function habitFacts(
  userId: string,
  start: string,
  endExclusive: string,
  options: { includeAchievements?: boolean; includeReports?: boolean } = {}
) {
  const [allHabits, preferences] = await Promise.all([listHabits(userId), fetchUserPreferences(userId)])
  const periodOptions = { weekStartsOn: preferences.prefs.weekStartsOn }
  const histories = await Promise.all(allHabits.map(async habit => ({
    habit,
    configs: await listHabitConfigVersions(userId, habit.id)
  })))
  const periods: Array<{ habit: typeof allHabits[number], config: ReturnType<typeof resolveHabitConfigForDate>, start: string, end: string }> = []
  for (const { habit, configs } of histories) {
    const seen = new Set<string>()
    let cursor = parseCalendarDateKey(start)!
    const end = parseCalendarDateKey(endExclusive)!
    while (cursor.compare(end) < 0) {
      const key = `${String(cursor.year).padStart(4, '0')}-${String(cursor.month).padStart(2, '0')}-${String(cursor.day).padStart(2, '0')}`
      const config = resolveHabitConfigForDate(configs, key, habit.currentConfig)
      const historicalHabit = habitWithConfig(habit, config)
      const bounds = getHabitPeriodBounds(historicalHabit, key, periodOptions)
      const identity = `${habit.id}:${config?.id ?? 'none'}:${bounds.start}:${bounds.end}`
      const endConfig = resolveHabitConfigForDate(configs, bounds.end, habit.currentConfig)
      const startConfig = resolveHabitConfigForDate(configs, bounds.start, habit.currentConfig)
      const archivedOn = habit.archivedAt?.slice(0, 10) ?? null
      if (!seen.has(identity) && bounds.end >= start && bounds.end < endExclusive
        && bounds.start >= habit.startDate
        && (!habit.endDate || bounds.end <= habit.endDate)
        && (!archivedOn || bounds.end < archivedOn)
        && endConfig?.id === config?.id && startConfig?.id === config?.id) {
        seen.add(identity)
        periods.push({ habit, config, start: bounds.start, end: bounds.end })
      }
      cursor = cursor.add({ days: 1 })
    }
  }
  const periodStart = periods.map(item => item.start).sort()[0] ?? start
  const periodEntries = options.includeReports === false ? [] : await listHabitEntriesBulk(userId, allHabits.map(item => item.id), {
    from: periodStart,
    to: endExclusive
  })
  const entriesByHabit = new Map<string, typeof periodEntries>()
  for (const entry of periodEntries) entriesByHabit.set(entry.habitId, [...(entriesByHabit.get(entry.habitId) ?? []), entry])
  let eligible = 0
  let completed = 0
  for (const period of periods) {
    const status = getHabitPeriodStatus(
      habitWithConfig(period.habit, period.config),
      entriesByHabit.get(period.habit.id) ?? [],
      period.end,
      periodOptions
    )
    if (status.required != null) {
      eligible += 1
      if (status.satisfied === true && status.hasReports) completed += 1
    }
  }
  let achievements: ReturnType<typeof habitAchievementsForWindow> = []
  if (options.includeAchievements !== false) {
    const achievementEntries = await listHabitEntriesBulk(userId, allHabits.map(item => item.id), {
      to: endExclusive,
      limit: WEEKLY_REVIEW_MAX_ACHIEVEMENT_REPORTS + 1
    })
    if (achievementEntries.length <= WEEKLY_REVIEW_MAX_ACHIEVEMENT_REPORTS) {
      const achievementEntriesByHabit = new Map<string, typeof achievementEntries>()
      for (const entry of achievementEntries) {
        achievementEntriesByHabit.set(entry.habitId, [...(achievementEntriesByHabit.get(entry.habitId) ?? []), entry])
      }
      // The shared milestone builder uses one configuration over its history.
      // Omit mixed configurations rather than reinterpret old reports as today's goal.
      const achievementHabits = histories.filter(item => item.configs.length <= 1).map(item => item.habit)
      achievements = habitAchievementsForWindow(achievementHabits, Object.fromEntries(achievementEntriesByHabit), start, endExclusive)
    }
  }
  return {
    eligible,
    completed,
    achievements
  }
}

async function mediaAddedCount(userId: string, startUtc: string, endUtc: string) {
  const row = await getDb().get<{ count: number }>(sql`
    SELECT count(DISTINCT media_id) AS count FROM (
      SELECT attachment.media_id FROM day_media attachment
      JOIN media_storage_objects original ON original.user_id=attachment.user_id
        AND original.media_id=attachment.media_id AND original.role='original' AND original.status='stored'
      WHERE attachment.user_id=${userId} AND attachment.created_at>=${startUtc} AND attachment.created_at<${endUtc}
      UNION SELECT attachment.media_id FROM story_event_media attachment
      JOIN media_storage_objects original ON original.user_id=attachment.user_id
        AND original.media_id=attachment.media_id AND original.role='original' AND original.status='stored'
      WHERE attachment.user_id=${userId} AND attachment.created_at>=${startUtc} AND attachment.created_at<${endUtc}
      UNION SELECT attachment.media_id FROM story_phase_media attachment
      JOIN media_storage_objects original ON original.user_id=attachment.user_id
        AND original.media_id=attachment.media_id AND original.role='original' AND original.status='stored'
      WHERE attachment.user_id=${userId} AND attachment.created_at>=${startUtc} AND attachment.created_at<${endUtc}
    )`)
  return Number(row?.count ?? 0)
}

async function storyAddedCount(userId: string, startUtc: string, endUtc: string) {
  const [events, phases] = await Promise.all([
    getDb().select({ count: sql<number>`count(*)` }).from(storyEvents).where(and(
      eq(storyEvents.userId, userId), gte(storyEvents.createdAt, startUtc), lt(storyEvents.createdAt, endUtc)
    )).get(),
    getDb().select({ count: sql<number>`count(*)` }).from(storyPhases).where(and(
      eq(storyPhases.userId, userId), gte(storyPhases.createdAt, startUtc), lt(storyPhases.createdAt, endUtc)
    )).get()
  ])
  return Number(events?.count ?? 0) + Number(phases?.count ?? 0)
}

export async function getWeeklyReview(
  userId: string,
  options: { weekStart?: string | null; markViewed?: boolean; materialize?: boolean; now?: Date } = {}
): Promise<WeeklyReview> {
  const now = options.now ?? new Date()
  const window = await resolveWindow(userId, options.weekStart, now)
  const utc = utcWindow(window.weekStart, window.weekEndExclusive, window.timezone)
  const startDate = parseCalendarDateKey(window.weekStart)!
  const reviewDates = Array.from({ length: 7 }, (_, offset) => {
    const date = startDate.add({ days: offset })
    return `${String(date.year).padStart(4, '0')}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`
  })
  const localNow = parseCalendarDateKey(localDateKey(now, window.timezone))!
  const exposureStart = localNow.subtract({ days: 6 })
  const exposureStartKey = `${String(exposureStart.year).padStart(4, '0')}-${String(exposureStart.month).padStart(2, '0')}-${String(exposureStart.day).padStart(2, '0')}`
  const recentSources = await listRecentRetentionSourceIdentities(userId, exposureStartKey)
  const [journals, stories, habits, activeDays, activityState, earliest, mediaCount, storyCount, history] = await Promise.all([
    journalItems(userId, window.weekStart, window.weekEndExclusive),
    storyItems(userId, utc.start, utc.end),
    habitFacts(userId, window.weekStart, window.weekEndExclusive),
    countRetentionActiveDays(userId, window.weekStart, window.weekEndExclusive),
    getDb().select({ createdAt: retentionActivityState.createdAt }).from(retentionActivityState)
      .where(eq(retentionActivityState.userId, userId)).get(),
    earliestContentDate(userId, window.weekStart),
    mediaAddedCount(userId, utc.start, utc.end),
    storyAddedCount(userId, utc.start, utc.end),
    fetchWeeklyReviewHistoryCard(userId, reviewDates, recentSources).catch(() => null)
  ])
  const reliableActiveDays = activeDays >= 2 || (activityState?.createdAt && activityState.createdAt < utc.start)
    ? activeDays : null
  const nowText = now.toISOString()
  if (!window.existing && options.materialize !== false) {
    await getDb().insert(weeklyReviews).values({
      userId, weekStart: window.weekStart, weekEndExclusive: window.weekEndExclusive,
      timezone: window.timezone, viewedAt: options.markViewed ? nowText : null,
      note: '', reflectionRevision: 1, createdAt: nowText, updatedAt: nowText
    }).onConflictDoNothing().run()
  } else if (options.markViewed && window.existing && !window.existing.viewedAt) {
    await getDb().update(weeklyReviews).set({ viewedAt: nowText, updatedAt: nowText })
      .where(and(eq(weeklyReviews.userId, userId), eq(weeklyReviews.weekStart, window.weekStart))).run()
  }
  const stored = options.materialize === false && !window.existing
    ? undefined
    : await getDb().select().from(weeklyReviews)
      .where(and(eq(weeklyReviews.userId, userId), eq(weeklyReviews.weekStart, window.weekStart))).get()
  const achievements = habits.achievements.map((item): WeeklyReviewChronologyItem => ({
    ref: { kind: 'habit-achievement', id: item.sourceId },
    date: item.date,
    datePrecision: 'day',
    dateApproximate: false,
    label: 'Habit achievement',
    title: item.habitTitle,
    description: `${item.headline} ${item.metricLabel}`,
    media: []
  }))
  const chronology = boundedChronology([...journals, ...stories, ...achievements])
  const hasVisibleContent = journals.some(item => semanticPlainText(item.title) || semanticPlainText(item.description))
    || habits.eligible > 0 || mediaCount > 0 || storyCount > 0 || chronology.length > 0
  const selectedRef = stored?.selectedSourceKind && stored.selectedSourceId
    ? { kind: stored.selectedSourceKind, id: stored.selectedSourceId } as WeeklyReviewSourceRef
    : null
  const selectedAvailable = await selectedSourceExists(userId, selectedRef)
  const result = {
    version: 1 as const,
    weekStart: window.weekStart,
    weekEndExclusive: window.weekEndExclusive,
    timezone: window.timezone,
    computedAt: nowText,
    eligibility: weeklyReviewEligibility(reliableActiveDays, stored?.viewedAt, hasVisibleContent),
    facts: {
      activeDays: reliableActiveDays,
      journaledDays: journals.filter(item => semanticPlainText(item.title) || semanticPlainText(item.description)).length,
      habitPeriodsCompleted: habits.completed,
      habitPeriodsEligible: habits.eligible,
      mediaAdded: mediaCount,
      storyAdded: storyCount
    },
    chronology,
    history,
    reflection: stored ? {
      note: stored.note,
      selectedSource: selectedRef,
      selectedSourceAvailable: selectedAvailable,
      revision: stored.reflectionRevision,
      updatedAt: stored.updatedAt
    } : null,
    earliestWeekStart: earliest,
    latestWeekStart: window.latestWeekStart
  }
  return weeklyReviewSchema.parse(result)
}

export async function saveWeeklyReviewReflection(
  userId: string,
  input: SaveWeeklyReviewReflection,
  options: { now?: Date } = {}
) {
  const now = options.now ?? new Date()
  const review = await getWeeklyReview(userId, { weekStart: input.weekStart, markViewed: false, now })
  const current = await getDb().select().from(weeklyReviews).where(and(
    eq(weeklyReviews.userId, userId), eq(weeklyReviews.weekStart, input.weekStart)
  )).get()
  if (!current) throw new Error('[weekly-review] materialization_failed')
  const sameSelection = (current.selectedSourceKind ?? null) === (input.selectedSource?.kind ?? null)
    && (current.selectedSourceId ?? null) === (input.selectedSource?.id ?? null)
  if (current.note === input.note && sameSelection) return review
  if (input.expectedRevision !== current.reflectionRevision) {
    throw createError({ statusCode: 409, statusMessage: 'This reflection changed elsewhere.', data: {
      code: 'weekly_review_revision_conflict', currentRevision: current.reflectionRevision
    } })
  }
  if (input.selectedSource) {
    const permitted = review.chronology.some(item => sourceRefKey(item.ref) === sourceRefKey(input.selectedSource!))
      || (current.selectedSourceKind === input.selectedSource.kind && current.selectedSourceId === input.selectedSource.id)
    if (!permitted) throw createError({ statusCode: 400, statusMessage: 'Choose an item from this review.' })
  }
  const nowText = now.toISOString()
  const updated = await getDb().update(weeklyReviews).set({
    note: input.note,
    selectedSourceKind: input.selectedSource?.kind ?? null,
    selectedSourceId: input.selectedSource?.id ?? null,
    reflectionRevision: current.reflectionRevision + 1,
    updatedAt: nowText
  }).where(and(
    eq(weeklyReviews.userId, userId), eq(weeklyReviews.weekStart, input.weekStart),
    eq(weeklyReviews.reflectionRevision, input.expectedRevision)
  )).returning({ revision: weeklyReviews.reflectionRevision }).get()
  if (!updated) throw createError({ statusCode: 409, statusMessage: 'This reflection changed elsewhere.' })
  return await getWeeklyReview(userId, { weekStart: input.weekStart, markViewed: false, now })
}
