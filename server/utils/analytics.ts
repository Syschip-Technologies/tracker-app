import { and, eq, gte, sql } from 'drizzle-orm'
import { useRuntimeConfig } from '#imports'
import {
  sanitizeAnalyticsProperties,
  isAnalyticsEventName,
  isOpaqueAnalyticsId,
  type AnalyticsEventName,
  type AnalyticsProperties,
  type AnalyticsUserProperties
} from '~~/lib/domain/analytics'
import { analyticsPolicyFromRuntime } from '~~/lib/domain/analyticsTransport'
import { isAnalyticsAllowed } from '~~/server/db/repositories/analyticsConsent'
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
  } catch {
    console.warn('[analytics] delivery_failed', { code: 'transport_failed' })
    return false
  }
}

async function opaqueDeliveryId(value: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))
  digest[6] = (digest[6]! & 0x0f) | 0x40
  digest[8] = (digest[8]! & 0x3f) | 0x80
  const hex = Array.from(digest.slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export async function deliverBillingAnalyticsEvent(
  userId: string,
  eventName: AnalyticsEventName,
  dedupeId: string,
  properties?: AnalyticsProperties | null,
  occurredAt = new Date().toISOString()
) {
  if (!isAnalyticsEventName(eventName)) return { delivered: false as const, disabled: true as const, consentDenied: false as const, invalidIdentity: false as const }
  if (!isOpaqueAnalyticsId(userId)) return { delivered: false as const, disabled: false as const, consentDenied: false as const, invalidIdentity: true as const }
  const { enabled, token } = getServerAnalyticsConfig()
  // Analytics being disabled is a deliberate terminal state, not a retryable outage.
  if (!enabled) return { delivered: false as const, disabled: true as const, consentDenied: false as const, invalidIdentity: false as const }
  if (!await isAnalyticsAllowed(userId)) return { delivered: false as const, disabled: false as const, consentDenied: true as const, invalidIdentity: false as const }
  const policy = analyticsPolicyFromRuntime(useRuntimeConfig())
  const deliveryId = await opaqueDeliveryId(dedupeId)
  const delivered = await postServerAnalytics({
    event: eventName,
    uuid: deliveryId,
    properties: {
      token,
      distinct_id: userId,
      $insert_id: deliveryId,
      $lib: 'tracker-app-server',
      $geoip_disable: true,
      ...sanitizeAnalyticsProperties(eventName, properties, policy)
    },
    timestamp: occurredAt
  })
  return { delivered, disabled: false as const, consentDenied: false as const, invalidIdentity: false as const }
}

export async function captureServerAnalyticsEvent(
  userId: string,
  eventName: AnalyticsEventName,
  properties?: AnalyticsProperties | null
) {
  if (!isAnalyticsEventName(eventName)) return false
  if (!isOpaqueAnalyticsId(userId)) return false
  const { enabled, token } = getServerAnalyticsConfig()
  if (!enabled) return false
  if (!await isAnalyticsAllowed(userId)) return false
  const policy = analyticsPolicyFromRuntime(useRuntimeConfig())

  return postServerAnalytics({
    event: eventName,
    properties: {
      token,
      distinct_id: userId,
      $lib: 'tracker-app-server',
      $geoip_disable: true,
      ...sanitizeAnalyticsProperties(eventName, properties, policy)
    },
    timestamp: new Date().toISOString()
  })
}

export async function setServerAnalyticsUserProperties(
  userId: string,
  properties?: AnalyticsUserProperties | null
) {
  void userId
  void properties
  return false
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
