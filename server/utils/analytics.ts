import { and, eq, gte, sql } from 'drizzle-orm'
import {
  compactAnalyticsUserProperties,
  sanitizeAnalyticsProperties,
  type AnalyticsEventName,
  type AnalyticsProperties,
  type AnalyticsUserProperties
} from '~~/lib/domain/analytics'
import { getDb } from '~~/server/db/client'
import { days, habits, storyEvents } from '~~/server/db/schema'

function dateKeyFromOffset(daysOffset: number) {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() - daysOffset)
  return date.toISOString().slice(0, 10)
}

function getServerAnalyticsConfig() {
  const runtimeConfig = useRuntimeConfig()
  const enabled = Boolean(runtimeConfig.public.analytics?.enabled)
  const token = runtimeConfig.public.posthog?.publicKey || ''
  const host = runtimeConfig.public.posthog?.host || 'https://us.i.posthog.com'
  return {
    enabled: enabled && token.length > 0,
    host,
    token
  }
}

async function postServerAnalytics(
  body: Record<string, unknown>
) {
  const { enabled, host } = getServerAnalyticsConfig()
  if (!enabled) return false

  try {
    await $fetch(new URL('/e/', host).toString(), {
      method: 'POST',
      body,
      retry: 0,
      timeout: 1_500
    })
    return true
  } catch (error) {
    console.warn('[analytics] Failed to deliver analytics payload', error)
    return false
  }
}

export async function deliverBillingAnalyticsEvent(
  userId: string,
  eventName: AnalyticsEventName,
  dedupeId: string,
  properties?: AnalyticsProperties | null
) {
  const { enabled, token } = getServerAnalyticsConfig()
  // Analytics being disabled is a deliberate terminal state, not a retryable outage.
  if (!enabled) return { delivered: false as const, disabled: true as const }
  const delivered = await postServerAnalytics({
    event: eventName,
    uuid: dedupeId,
    properties: {
      token,
      distinct_id: userId,
      $insert_id: dedupeId,
      $lib: 'tracker-app-server',
      ...sanitizeAnalyticsProperties(eventName, properties)
    },
    timestamp: new Date().toISOString()
  })
  return { delivered, disabled: false as const }
}

export async function captureServerAnalyticsEvent(
  userId: string,
  eventName: AnalyticsEventName,
  properties?: AnalyticsProperties | null
) {
  const { enabled, token } = getServerAnalyticsConfig()
  if (!enabled) return false

  return postServerAnalytics({
    event: eventName,
    properties: {
      token,
      distinct_id: userId,
      $lib: 'tracker-app-server',
      ...sanitizeAnalyticsProperties(eventName, properties)
    },
    timestamp: new Date().toISOString()
  })
}

export async function setServerAnalyticsUserProperties(
  userId: string,
  properties?: AnalyticsUserProperties | null
) {
  const { enabled, token } = getServerAnalyticsConfig()
  if (!enabled) return false

  const compactedProperties = compactAnalyticsUserProperties(properties)
  if (Object.keys(compactedProperties).length === 0) return false

  return postServerAnalytics({
    event: '$set',
    properties: {
      token,
      distinct_id: userId,
      $lib: 'tracker-app-server'
    },
    $set: compactedProperties,
    timestamp: new Date().toISOString()
  })
}

export async function hasDayEntry(userId: string, dateKey: string) {
  const db = getDb()
  const existingDay = await db
    .select({ date: days.date })
    .from(days)
    .where(and(eq(days.userId, userId), eq(days.date, dateKey)))
    .limit(1)
    .get()

  return Boolean(existingDay?.date)
}

export async function countJournalEntries(userId: string) {
  const db = getDb()
  const row = await db
    .select({
      count: sql<number>`count(*)`
    })
    .from(days)
    .where(and(
      eq(days.userId, userId),
      sql`(trim(${days.text}) <> '' or trim(coalesce(${days.journalEntry}, '')) <> '')`
    ))
    .get()

  return row?.count ?? 0
}

export async function countHabitsForUser(userId: string) {
  const db = getDb()
  const row = await db
    .select({ count: sql<number>`count(*)` })
    .from(habits)
    .where(eq(habits.userId, userId))
    .get()

  return row?.count ?? 0
}

export async function countStoryEventsForUser(userId: string) {
  const db = getDb()
  const row = await db
    .select({ count: sql<number>`count(*)` })
    .from(storyEvents)
    .where(eq(storyEvents.userId, userId))
    .get()

  return row?.count ?? 0
}

export async function getAnalyticsUserProperties(userId: string): Promise<AnalyticsUserProperties> {
  const db = getDb()
  const last7DaysDate = dateKeyFromOffset(6)
  const last30DaysDate = dateKeyFromOffset(29)

  const [entriesCountRow, memoriesCountRow, daysActive7dRow, daysActive30dRow] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)` })
      .from(days)
      .where(eq(days.userId, userId))
      .get(),
    db
      .select({ count: sql<number>`count(*)` })
      .from(storyEvents)
      .where(eq(storyEvents.userId, userId))
      .get(),
    db
      .select({ count: sql<number>`count(*)` })
      .from(days)
      .where(and(eq(days.userId, userId), gte(days.date, last7DaysDate)))
      .get(),
    db
      .select({ count: sql<number>`count(*)` })
      .from(days)
      .where(and(eq(days.userId, userId), gte(days.date, last30DaysDate)))
      .get()
  ])

  return {
    entries_count: entriesCountRow?.count ?? 0,
    memories_saved_count: memoriesCountRow?.count ?? 0,
    days_active_7d: daysActive7dRow?.count ?? 0,
    days_active_30d: daysActive30dRow?.count ?? 0
  }
}

export async function syncAnalyticsUserProperties(userId: string) {
  const properties = await getAnalyticsUserProperties(userId)
  return setServerAnalyticsUserProperties(userId, properties)
}
