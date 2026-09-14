import { and, eq, gte, lte, sql } from 'drizzle-orm'
import { getDb } from '../client'
import { accountAnalyticsMeasurement, analyticsConsent, storyEvents, storyPhases } from '../schema'
import { enqueueBillingAnalytics } from './billingAnalytics'
import { isAnalyticsAllowed } from './analyticsConsent'
import { useRuntimeConfig } from '#imports'
import { sanitizeAnalyticsProperties } from '~~/lib/domain/analytics'
import { analyticsPolicyFromRuntime } from '~~/lib/domain/analyticsTransport'

const ACTIVATION_WINDOW_MS = 168 * 60 * 60_000

async function measurementAllowed(userId: string) {
  const config = useRuntimeConfig()
  return Boolean(config.public.analytics?.enabled && config.public.posthog?.publicKey) && await isAnalyticsAllowed(userId)
}

function validTimestamp(value: string | null | undefined) {
  return Boolean(value && Number.isFinite(Date.parse(value)))
}

function storyCountBand(count: number) {
  return count >= 8 ? '8+' : count >= 4 ? '4-7' : count >= 3 ? '3' : undefined
}

async function observedStoryCount(userId: string, observedFromAt: string, occurredAt?: string) {
  const [events, phases] = await Promise.all([
    getDb().select({ count: sql<number>`count(*)` }).from(storyEvents)
      .where(and(eq(storyEvents.userId, userId), gte(storyEvents.createdAt, observedFromAt),
        occurredAt ? lte(storyEvents.createdAt, occurredAt) : undefined)).get(),
    getDb().select({ count: sql<number>`count(*)` }).from(storyPhases)
      .where(and(eq(storyPhases.userId, userId), gte(storyPhases.createdAt, observedFromAt),
        occurredAt ? lte(storyPhases.createdAt, occurredAt) : undefined)).get()
  ])
  return Number(events?.count ?? 0) + Number(phases?.count ?? 0)
}

async function evaluateActivation(userId: string, now = new Date()) {
  if (!await measurementAllowed(userId)) return false
  const row = await getDb().select().from(accountAnalyticsMeasurement)
    .where(eq(accountAnalyticsMeasurement.userId, userId)).get()
  if (!row || row.activatedAt || row.cohortEligible !== 1 || !validTimestamp(row.verifiedSignupAt)
    || !validTimestamp(row.storyThresholdAt) || !validTimestamp(row.qualifyingActionAt)
    || !validTimestamp(row.storyViewedAt)) return false
  const storyThresholdAt = row.storyThresholdAt!
  const qualifyingActionAt = row.qualifyingActionAt!
  const storyViewedAt = row.storyViewedAt!
  const completedAt = new Date(Math.max(
    Date.parse(storyThresholdAt), Date.parse(qualifyingActionAt), Date.parse(storyViewedAt)
  ))
  if (Date.parse(storyViewedAt) < Date.parse(storyThresholdAt)) return false
  const elapsed = completedAt.getTime() - Date.parse(row.verifiedSignupAt!)
  if (elapsed < 0 || elapsed > ACTIVATION_WINDOW_MS) return false
  const activatedAt = completedAt.toISOString()
  const count = await observedStoryCount(userId, row.observedFromAt)
  await enqueueBillingAnalytics(userId, 'activation_completed', `activation:v1:${userId}`, {
    activation_version: 1,
    hours_to_activation: Math.min(168, Math.max(0, Math.round(elapsed / 3_600_000))),
    story_count_band: storyCountBand(Math.max(3, count))
  }, activatedAt)
  const activated = await getDb().update(accountAnalyticsMeasurement).set({ activatedAt, updatedAt: now.toISOString() })
    .where(and(eq(accountAnalyticsMeasurement.userId, userId), eq(accountAnalyticsMeasurement.consentRevision, row.consentRevision), sql`${accountAnalyticsMeasurement.activatedAt} IS NULL`))
    .returning({ activatedAt: accountAnalyticsMeasurement.activatedAt }).get()
  if (!activated) return false
  return true
}

export async function initializeAnalyticsMeasurement(input: {
  userId: string
  verifiedSignupAt: string | null
  acquisition?: { source?: string; medium?: string; campaign?: string }
  signupHandshake?: boolean
  now?: Date
}) {
  if (!await measurementAllowed(input.userId)) return false
  const acquisition = sanitizeAnalyticsProperties('signup_completed', input.acquisition, analyticsPolicyFromRuntime(useRuntimeConfig()))
  const now = input.now ?? new Date()
  const [row, consent] = await Promise.all([
    getDb().select().from(accountAnalyticsMeasurement)
      .where(eq(accountAnalyticsMeasurement.userId, input.userId)).get(),
    getDb().select().from(analyticsConsent)
      .where(eq(analyticsConsent.userId, input.userId)).get()
  ])
  if (!row || !consent || !validTimestamp(input.verifiedSignupAt)) return false
  const age = now.getTime() - Date.parse(input.verifiedSignupAt!)
  // Only a choice made before authentication and adopted by a newly verified
  // account represents fully observed signup coverage. Later account opt-ins
  // begin observed-activity measurement without retroactive signup capture.
  const cohortEligible = Boolean(input.signupHandshake
    && consent.source === 'anonymous' && age >= 0 && age <= ACTIVATION_WINDOW_MS)
  const update = {
    verifiedSignupAt: sql`COALESCE(${accountAnalyticsMeasurement.verifiedSignupAt},${input.verifiedSignupAt})`,
    cohortEligible: sql`MAX(${accountAnalyticsMeasurement.cohortEligible},${cohortEligible ? 1 : 0})`,
    acquisitionSource: sql`COALESCE(${accountAnalyticsMeasurement.acquisitionSource},${acquisition.source ?? null})`,
    acquisitionMedium: sql`COALESCE(${accountAnalyticsMeasurement.acquisitionMedium},${acquisition.medium ?? null})`,
    acquisitionCampaign: sql`COALESCE(${accountAnalyticsMeasurement.acquisitionCampaign},${acquisition.campaign ?? null})`,
    updatedAt: now.toISOString()
  }
  await getDb().update(accountAnalyticsMeasurement).set(update)
    .where(and(eq(accountAnalyticsMeasurement.userId, input.userId), eq(accountAnalyticsMeasurement.consentRevision, row.consentRevision))).run()
  if (!row.signupEmittedAt && cohortEligible && input.signupHandshake) {
    await enqueueBillingAnalytics(input.userId, 'signup_completed', `signup:${input.userId}`, acquisition, input.verifiedSignupAt!)
    await getDb().update(accountAnalyticsMeasurement).set({ signupEmittedAt: now.toISOString(), updatedAt: now.toISOString() })
      .where(and(eq(accountAnalyticsMeasurement.userId, input.userId), eq(accountAnalyticsMeasurement.consentRevision, row.consentRevision), sql`${accountAnalyticsMeasurement.signupEmittedAt} IS NULL`)).run()
  }
  await evaluateActivation(input.userId, now)
  return true
}

export async function recordAnalyticsStoryThreshold(userId: string, occurredAt = new Date()) {
  if (!await measurementAllowed(userId)) return false
  const row = await getDb().select().from(accountAnalyticsMeasurement)
    .where(eq(accountAnalyticsMeasurement.userId, userId)).get()
  if (!row || (row.storyThresholdAt && row.storyThresholdAt <= occurredAt.toISOString())
    || occurredAt.toISOString() < row.observedFromAt) return false
  const count = await observedStoryCount(userId, row.observedFromAt, occurredAt.toISOString())
  if (count < 3) return false
  const timestamp = occurredAt.toISOString()
  await getDb().update(accountAnalyticsMeasurement).set({ storyThresholdAt: timestamp, updatedAt: timestamp })
    .where(and(eq(accountAnalyticsMeasurement.userId, userId), eq(accountAnalyticsMeasurement.consentRevision, row.consentRevision),
      sql`(${accountAnalyticsMeasurement.storyThresholdAt} IS NULL OR ${accountAnalyticsMeasurement.storyThresholdAt}>${timestamp})`)).run()
  await evaluateActivation(userId, occurredAt)
  return true
}

export async function recordAnalyticsQualifyingAction(userId: string, occurredAt = new Date()) {
  if (!await measurementAllowed(userId)) return false
  const timestamp = occurredAt.toISOString()
  await getDb().run(sql`UPDATE account_analytics_measurement SET
    qualifying_action_at=CASE WHEN qualifying_action_at IS NULL OR qualifying_action_at>${timestamp} THEN ${timestamp} ELSE qualifying_action_at END,
    updated_at=CASE WHEN updated_at<${timestamp} THEN ${timestamp} ELSE updated_at END
    WHERE user_id=${userId} AND observed_from_at<=${timestamp}`)
  await evaluateActivation(userId, occurredAt)
  return true
}

export async function recordAnalyticsStoryView(userId: string, occurrenceId: string, source: 'story', now = new Date()) {
  if (!await measurementAllowed(userId)) return false
  let row = await getDb().select().from(accountAnalyticsMeasurement)
    .where(eq(accountAnalyticsMeasurement.userId, userId)).get()
  const timestamp = now.toISOString()
  if (!row) return false
  const count = await observedStoryCount(userId, row.observedFromAt)
  await enqueueBillingAnalytics(userId, 'story_viewed', `story-view:${userId}:${occurrenceId}`, {
    source, occurrence_id: occurrenceId, story_count_band: storyCountBand(count)
  }, timestamp)
  if (!row.storyThresholdAt && count >= 3) {
    await recordAnalyticsStoryThreshold(userId, now)
    row = await getDb().select().from(accountAnalyticsMeasurement)
      .where(eq(accountAnalyticsMeasurement.userId, userId)).get()
  }
  if (!row?.storyThresholdAt) return true
  if (Date.parse(timestamp) < Date.parse(row.storyThresholdAt)) return true
  await getDb().run(sql`UPDATE account_analytics_measurement SET
    story_viewed_at=CASE WHEN story_viewed_at IS NULL OR story_viewed_at>${timestamp} THEN ${timestamp} ELSE story_viewed_at END,
    updated_at=CASE WHEN updated_at<${timestamp} THEN ${timestamp} ELSE updated_at END
    WHERE user_id=${userId} AND consent_revision=${row.consentRevision} AND story_threshold_at IS NOT NULL AND story_threshold_at<=${timestamp}`)
  await evaluateActivation(userId, now)
  return true
}
