import { and, eq, gte, sql } from 'drizzle-orm'
import { getDb } from '../client'
import { accountAnalyticsMeasurement, analyticsConsent, storyEvents, storyPhases } from '../schema'
import { enqueueBillingAnalytics } from './billingAnalytics'
import { isAnalyticsAllowed } from './analyticsConsent'

const ACTIVATION_WINDOW_MS = 168 * 60 * 60_000

function validTimestamp(value: string | null | undefined) {
  return Boolean(value && Number.isFinite(Date.parse(value)))
}

function storyCountBand(count: number) {
  return count >= 8 ? '8+' : count >= 4 ? '4-7' : count >= 3 ? '3' : undefined
}

async function observedStoryCount(userId: string, observedFromAt: string) {
  const [events, phases] = await Promise.all([
    getDb().select({ count: sql<number>`count(*)` }).from(storyEvents)
      .where(and(eq(storyEvents.userId, userId), gte(storyEvents.createdAt, observedFromAt))).get(),
    getDb().select({ count: sql<number>`count(*)` }).from(storyPhases)
      .where(and(eq(storyPhases.userId, userId), gte(storyPhases.createdAt, observedFromAt))).get()
  ])
  return Number(events?.count ?? 0) + Number(phases?.count ?? 0)
}

async function evaluateActivation(userId: string, now = new Date()) {
  void now
  if (!await isAnalyticsAllowed(userId)) return false
  const row = await getDb().select().from(accountAnalyticsMeasurement)
    .where(eq(accountAnalyticsMeasurement.userId, userId)).get()
  if (!row || row.activatedAt || row.cohortEligible !== 1 || !validTimestamp(row.verifiedSignupAt)
    || !validTimestamp(row.storyThresholdAt) || !validTimestamp(row.qualifyingActionAt)
    || !validTimestamp(row.storyViewedAt)) return false
  const completedAt = new Date(Math.max(
    Date.parse(row.storyThresholdAt), Date.parse(row.qualifyingActionAt), Date.parse(row.storyViewedAt)
  ))
  if (Date.parse(row.storyViewedAt) < Date.parse(row.storyThresholdAt)) return false
  const elapsed = completedAt.getTime() - Date.parse(row.verifiedSignupAt!)
  if (elapsed < 0 || elapsed > ACTIVATION_WINDOW_MS) return false
  const activatedAt = completedAt.toISOString()
  const count = await observedStoryCount(userId, row.observedFromAt)
  await enqueueBillingAnalytics(userId, 'activation_completed', `activation:v1:${userId}`, {
    activation_version: 1,
    hours_to_activation: Math.min(168, Math.max(0, Math.round(elapsed / 3_600_000))),
    story_count_band: storyCountBand(count)
  }, activatedAt)
  const activated = await getDb().update(accountAnalyticsMeasurement).set({ activatedAt, updatedAt: now.toISOString() })
    .where(and(eq(accountAnalyticsMeasurement.userId, userId), sql`${accountAnalyticsMeasurement.activatedAt} IS NULL`))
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
  if (!await isAnalyticsAllowed(input.userId)) return false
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
    verifiedSignupAt: row.verifiedSignupAt ?? input.verifiedSignupAt,
    cohortEligible: row.cohortEligible === 1 || cohortEligible ? 1 : 0,
    acquisitionSource: row.acquisitionSource ?? input.acquisition?.source ?? null,
    acquisitionMedium: row.acquisitionMedium ?? input.acquisition?.medium ?? null,
    acquisitionCampaign: row.acquisitionCampaign ?? input.acquisition?.campaign ?? null,
    updatedAt: now.toISOString()
  }
  await getDb().update(accountAnalyticsMeasurement).set(update)
    .where(eq(accountAnalyticsMeasurement.userId, input.userId)).run()
  if (!row.signupEmittedAt && cohortEligible && input.signupHandshake) {
    await enqueueBillingAnalytics(input.userId, 'signup_completed', `signup:${input.userId}`, input.acquisition, input.verifiedSignupAt!)
    await getDb().update(accountAnalyticsMeasurement).set({ signupEmittedAt: now.toISOString(), updatedAt: now.toISOString() })
      .where(and(eq(accountAnalyticsMeasurement.userId, input.userId), sql`${accountAnalyticsMeasurement.signupEmittedAt} IS NULL`)).run()
  }
  await evaluateActivation(input.userId, now)
  return true
}

export async function recordAnalyticsStoryThreshold(userId: string, occurredAt = new Date()) {
  if (!await isAnalyticsAllowed(userId)) return false
  const row = await getDb().select().from(accountAnalyticsMeasurement)
    .where(eq(accountAnalyticsMeasurement.userId, userId)).get()
  if (!row || row.storyThresholdAt) return false
  const count = await observedStoryCount(userId, row.observedFromAt)
  if (count < 3) return false
  const timestamp = occurredAt.toISOString()
  await getDb().update(accountAnalyticsMeasurement).set({ storyThresholdAt: timestamp, updatedAt: timestamp })
    .where(and(eq(accountAnalyticsMeasurement.userId, userId), sql`${accountAnalyticsMeasurement.storyThresholdAt} IS NULL`)).run()
  await evaluateActivation(userId, occurredAt)
  return true
}

export async function recordAnalyticsQualifyingAction(userId: string, occurredAt = new Date()) {
  if (!await isAnalyticsAllowed(userId)) return false
  const timestamp = occurredAt.toISOString()
  await getDb().run(sql`UPDATE account_analytics_measurement SET
    qualifying_action_at=CASE WHEN qualifying_action_at IS NULL OR qualifying_action_at>${timestamp} THEN ${timestamp} ELSE qualifying_action_at END,
    updated_at=CASE WHEN updated_at<${timestamp} THEN ${timestamp} ELSE updated_at END
    WHERE user_id=${userId} AND observed_from_at<=${timestamp}`)
  await evaluateActivation(userId, occurredAt)
  return true
}

export async function recordAnalyticsStoryView(userId: string, occurrenceId: string, source: 'story', now = new Date()) {
  if (!await isAnalyticsAllowed(userId)) return false
  let row = await getDb().select().from(accountAnalyticsMeasurement)
    .where(eq(accountAnalyticsMeasurement.userId, userId)).get()
  const timestamp = now.toISOString()
  if (!row) return false
  let count = await observedStoryCount(userId, row.observedFromAt)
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
    WHERE user_id=${userId} AND story_threshold_at IS NOT NULL AND story_threshold_at<=${timestamp}`)
  await evaluateActivation(userId, now)
  return true
}
