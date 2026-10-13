import { and, asc, desc, eq, gte, isNull, lte, or, sql } from 'drizzle-orm'
import { executeD1Batch, getDb } from '../client'
import {
  reminderAccountSettings,
  reminderDeliveryOutbox,
  retentionActivityIntents,
  retentionActivityState,
  retentionSourceExposures
} from '../schema'
import { localDateKey } from '~~/lib/domain/reminders'
import { futureReturnReminderState, type RetentionActionKind } from '~~/lib/domain/retention'
import { ensureReminderAccountSettings } from './reminders'
import { enqueueBillingAnalytics } from './billingAnalytics'
import { recordAnalyticsQualifyingAction } from './analyticsMeasurement'

export async function captureNotificationAttributedAction(userId: string, actionKind: RetentionActionKind, now = new Date()) {
  const cutoff = new Date(now.getTime() - 24 * 60 * 60_000).toISOString()
  const occurrence = await getDb().select({
    id: reminderDeliveryOutbox.id,
    kind: reminderDeliveryOutbox.kind,
    openedAt: reminderDeliveryOutbox.openedAt
  }).from(reminderDeliveryOutbox).where(and(
    eq(reminderDeliveryOutbox.userId, userId),
    gte(reminderDeliveryOutbox.openedAt, cutoff),
    lte(reminderDeliveryOutbox.openedAt, now.toISOString())
  )).orderBy(
    desc(reminderDeliveryOutbox.openedAt),
    desc(reminderDeliveryOutbox.createdAt),
    desc(reminderDeliveryOutbox.id)
  ).limit(1).get()
  if (!occurrence?.openedAt) return false
  await enqueueBillingAnalytics(userId, 'notification_attributed_action', `notification-action:${occurrence.id}:${actionKind}`, {
    category: occurrence.kind,
    action_kind: actionKind,
    occurrence_id: occurrence.id,
    delay_ms: Math.max(0, now.getTime() - Date.parse(occurrence.openedAt))
  }, now.toISOString()).catch(() => undefined)
  return true
}

async function retentionClock(userId: string) {
  const settings = await getDb().select({ timezone: reminderAccountSettings.timezone,
    defaultsVersion: reminderAccountSettings.notificationDefaultsVersion }).from(reminderAccountSettings)
    .where(eq(reminderAccountSettings.userId, userId)).get()
  return { timezone: settings?.timezone ?? 'UTC', onboardingEligible: settings?.defaultsVersion === 1 }
}

export async function recordRetentionActivity(
  userId: string,
  input: { actionKind?: RetentionActionKind; foreground?: boolean; nativeForeground?: boolean; todaySurface?: boolean; deviceTimezone?: string; now?: Date },
  contentionAttempt = 0
): Promise<{ recorded: true; localDate: string } | { recorded: false; coalesced?: boolean }> {
  if (!input.actionKind && !input.foreground) return { recorded: false }
  const now = input.now ?? new Date()
  const nowText = now.toISOString()
  await ensureReminderAccountSettings(userId, input.deviceTimezone)
  const { timezone, onboardingEligible } = await retentionClock(userId)
  const day = localDateKey(now, timezone)
  const existing = await getDb().select().from(retentionActivityState).where(eq(retentionActivityState.userId, userId)).get()
  const nativeForeground = Boolean(input.foreground && input.nativeForeground)
  const firstNativeSeenAt = existing?.firstNativeSeenAt ?? (nativeForeground ? nowText : null)
  const future = futureReturnReminderState({
    baselineAt: nowText, completedStage: 0, firstNativeSeenAt,
    dayZeroHandledAt: existing?.dayZeroHandledAt ?? (onboardingEligible ? null : nowText),
    lastForegroundAt: input.foreground ? nowText : existing?.lastForegroundAt,
    lastActionAt: input.actionKind ? nowText : existing?.lastActionAt
  }, timezone, now)
  const resetEligible = sql`${retentionActivityState.baselineAt} < ${nowText}
    OR (${nativeForeground ? 1 : 0}=1 AND ${retentionActivityState.firstNativeSeenAt} IS NULL
      AND ${retentionActivityState.baselineAt}=${nowText})`
  const statements = []
  statements.push(getDb().insert(retentionActivityState).values({
    userId,
    lastForegroundAt: input.foreground ? nowText : null,
    lastTodayForegroundAt: input.foreground && input.todaySurface ? nowText : null,
    lastActionAt: input.actionKind ? nowText : null,
    baselineAt: nowText,
    cycleGeneration: 1,
    ...future,
    firstNativeSeenAt,
    policyVersion: 1,
    createdAt: nowText,
    updatedAt: nowText
  }).onConflictDoUpdate({
    target: retentionActivityState.userId,
    // Future timing was calculated from this snapshot. Retry if another visit,
    // saved action, settings edit or cron advancement changed it meanwhile.
    setWhere: and(sql`EXISTS (SELECT 1 FROM reminder_account_settings a
      WHERE a.user_id=${userId} AND a.timezone=${timezone})`, existing ? and(
      eq(retentionActivityState.cycleGeneration, existing.cycleGeneration),
      eq(retentionActivityState.updatedAt, existing.updatedAt),
      sql`${retentionActivityState.firstNativeSeenAt} IS ${existing.firstNativeSeenAt}`,
      sql`${retentionActivityState.dayZeroHandledAt} IS ${existing.dayZeroHandledAt}`,
      sql`${retentionActivityState.nextDueUtc} IS ${existing.nextDueUtc}`
    ) : sql`0=1`),
    set: {
      ...(input.foreground ? { lastForegroundAt: sql`CASE
        WHEN ${retentionActivityState.lastForegroundAt} IS NULL OR ${retentionActivityState.lastForegroundAt} < ${nowText}
        THEN ${nowText} ELSE ${retentionActivityState.lastForegroundAt} END` } : {}),
      ...(input.foreground && input.todaySurface ? { lastTodayForegroundAt: sql`CASE
        WHEN ${retentionActivityState.lastTodayForegroundAt} IS NULL OR ${retentionActivityState.lastTodayForegroundAt} < ${nowText}
        THEN ${nowText} ELSE ${retentionActivityState.lastTodayForegroundAt} END` } : {}),
      ...(input.actionKind ? { lastActionAt: sql`CASE
        WHEN ${retentionActivityState.lastActionAt} IS NULL OR ${retentionActivityState.lastActionAt} < ${nowText}
        THEN ${nowText} ELSE ${retentionActivityState.lastActionAt} END` } : {}),
      baselineAt: sql`CASE WHEN ${resetEligible} THEN ${nowText} ELSE ${retentionActivityState.baselineAt} END`,
      cycleGeneration: sql`CASE WHEN ${resetEligible} THEN ${retentionActivityState.cycleGeneration} + 1
        ELSE ${retentionActivityState.cycleGeneration} END`,
      completedStage: sql`CASE WHEN ${resetEligible} THEN 0 ELSE ${retentionActivityState.completedStage} END`,
      nextDueUtc: sql`CASE WHEN ${resetEligible} THEN ${future.nextDueUtc} ELSE ${retentionActivityState.nextDueUtc} END`,
      firstNativeSeenAt: nativeForeground
        ? sql`coalesce(${retentionActivityState.firstNativeSeenAt},${nowText})` : retentionActivityState.firstNativeSeenAt,
      dayZeroHandledAt: sql`CASE WHEN ${resetEligible} THEN coalesce(${retentionActivityState.dayZeroHandledAt},${future.dayZeroHandledAt})
        ELSE ${retentionActivityState.dayZeroHandledAt} END`,
      policyVersion: sql`CASE WHEN ${resetEligible} THEN 1 ELSE ${retentionActivityState.policyVersion} END`,
      updatedAt: sql`CASE WHEN ${retentionActivityState.updatedAt} < ${nowText}
        THEN ${nowText} ELSE ${retentionActivityState.updatedAt} END`
    }
  }).returning({ userId: retentionActivityState.userId }).toSQL())
  // Inserts have no conflict predicate. If a timezone edit won between the
  // clock read and this batch, normalize timing without changing activity facts.
  statements.push({
    sql: `UPDATE retention_activity_state SET policy_version=0,next_due_utc=?,updated_at=?
      WHERE user_id=? AND EXISTS (SELECT 1 FROM reminder_account_settings a WHERE a.user_id=? AND a.timezone!=?)`,
    params: [nowText, nowText, userId, userId, timezone]
  })
  statements.push(getDb().update(reminderDeliveryOutbox).set({
    status: 'suppressed', diagnosticCode: 'activity_cycle_reset', updatedAt: nowText
  }).where(and(
    eq(reminderDeliveryOutbox.userId, userId),
    eq(reminderDeliveryOutbox.kind, 'reactivation'),
    sql`${reminderDeliveryOutbox.status} IN ('pending','processing')`,
    sql`${reminderDeliveryOutbox.submittedAt} IS NULL`,
    sql`EXISTS (SELECT 1 FROM retention_activity_state current
      WHERE current.user_id=${userId} AND current.baseline_at=${nowText})`
  )).toSQL())
  if (input.actionKind && input.actionKind !== 'media') {
    statements.push({
      sql: `UPDATE reminder_account_settings SET contextual_offer_state='available',updated_at=?
        WHERE user_id=? AND contextual_offer_state='unseen'`,
      params: [nowText, userId]
    })
  }
  const results = await executeD1Batch(statements)
  if (!(results[0] as { results?: Array<{ userId: string }> })?.results?.length) {
    if (contentionAttempt >= 4) throw new Error('retention_activity_contention')
    return recordRetentionActivity(userId, { ...input, now }, contentionAttempt + 1)
  }
  const current = await getDb().select({
    lastActionAt: retentionActivityState.lastActionAt,
    lastForegroundAt: retentionActivityState.lastForegroundAt
  }).from(retentionActivityState).where(eq(retentionActivityState.userId, userId)).get()
  const recorded = input.actionKind ? current?.lastActionAt === nowText : current?.lastForegroundAt === nowText
  if (input.actionKind) {
    await Promise.allSettled([
      captureNotificationAttributedAction(userId, input.actionKind, now),
      enqueueBillingAnalytics(userId, 'retention_action_completed',
        `retention-action:${userId}:${input.actionKind}:${nowText}`, { action_kind: input.actionKind }, nowText).catch(() => undefined)
    ])
  }
  return recorded ? { recorded: true, localDate: day } : { recorded: false, coalesced: true }
}

const ACTIVITY_INTENT_LEASE_MS = 60_000
const ACTIVITY_INTENT_MAX_BATCH = 50
let retentionActivityIntentRecorder: typeof recordRetentionActivity = recordRetentionActivity

export function setRetentionActivityIntentRecorderForTesting(recorder: typeof recordRetentionActivity | null) {
  retentionActivityIntentRecorder = recorder ?? recordRetentionActivity
}

/** Claims and applies durable post-commit activity facts. Replaying an intent is
 * safe: the activity owner is monotonic and its
 * analytics key is derived from the original occurrence time. */
export async function processRetentionActivityIntents(
  now = new Date(),
  options: { limit?: number; intentId?: string } = {}
) {
  const nowText = now.toISOString()
  const limit = Math.max(1, Math.min(ACTIVITY_INTENT_MAX_BATCH, options.limit ?? 25))
  const candidates = await getDb().select().from(retentionActivityIntents).where(and(
    options.intentId ? eq(retentionActivityIntents.id, options.intentId) : undefined,
    lte(retentionActivityIntents.nextAttemptAt, nowText),
    or(isNull(retentionActivityIntents.leaseExpiresAt), lte(retentionActivityIntents.leaseExpiresAt, nowText)),
    sql`NOT EXISTS (SELECT 1 FROM account_lifecycle lifecycle
      WHERE lifecycle.user_id=${retentionActivityIntents.userId} AND lifecycle.state!='active')`
  )).orderBy(asc(retentionActivityIntents.createdAt), asc(retentionActivityIntents.id)).limit(limit).all()
  let processed = 0
  let deferred = 0
  for (const candidate of candidates) {
    const leaseToken = crypto.randomUUID()
    await getDb().update(retentionActivityIntents).set({
      attempts: sql`${retentionActivityIntents.attempts} + 1`,
      leaseToken,
      leaseExpiresAt: new Date(now.getTime() + ACTIVITY_INTENT_LEASE_MS).toISOString(),
      updatedAt: nowText
    }).where(and(
      eq(retentionActivityIntents.id, candidate.id),
      lte(retentionActivityIntents.nextAttemptAt, nowText),
      or(isNull(retentionActivityIntents.leaseExpiresAt), lte(retentionActivityIntents.leaseExpiresAt, nowText)),
      sql`NOT EXISTS (SELECT 1 FROM account_lifecycle lifecycle
        WHERE lifecycle.user_id=${retentionActivityIntents.userId} AND lifecycle.state!='active')`
    )).run()
    const claimed = await getDb().select().from(retentionActivityIntents).where(and(
      eq(retentionActivityIntents.id, candidate.id),
      eq(retentionActivityIntents.leaseToken, leaseToken)
    )).get()
    if (!claimed) continue
    try {
      await retentionActivityIntentRecorder(claimed.userId, {
        actionKind: claimed.actionKind as RetentionActionKind | undefined,
        foreground: claimed.foreground,
        todaySurface: claimed.todaySurface,
        now: new Date(claimed.occurredAt)
      })
      if (claimed.actionKind === 'journal' || claimed.actionKind === 'habit') {
        await recordAnalyticsQualifyingAction(claimed.userId, new Date(claimed.occurredAt))
      }
      await getDb().delete(retentionActivityIntents).where(and(
        eq(retentionActivityIntents.id, claimed.id),
        eq(retentionActivityIntents.leaseToken, leaseToken)
      )).run()
      processed += 1
    } catch {
      const retryMinutes = Math.min(60, 2 ** Math.min(6, claimed.attempts))
      await getDb().update(retentionActivityIntents).set({
        nextAttemptAt: new Date(now.getTime() + retryMinutes * 60_000).toISOString(),
        leaseToken: null,
        leaseExpiresAt: null,
        updatedAt: nowText
      }).where(and(
        eq(retentionActivityIntents.id, claimed.id),
        eq(retentionActivityIntents.leaseToken, leaseToken),
        sql`NOT EXISTS (SELECT 1 FROM account_lifecycle lifecycle
          WHERE lifecycle.user_id=${retentionActivityIntents.userId} AND lifecycle.state!='active')`
      )).run()
      deferred += 1
      console.warn('[retention] activity intent deferred', {
        attempt: claimed.attempts,
        code: 'activity_apply_failed'
      })
    }
  }
  return { evaluated: candidates.length, processed, deferred }
}

/** Product saves have already committed when API handlers call this boundary.
 * Persist the activity fact before attempting it, so a transient processing
 * failure cannot be silently lost or turn a successful content save into a
 * misleading client retry. */
export async function recordRetentionActivityAfterCommit(
  userId: string,
  input: Parameters<typeof recordRetentionActivity>[1]
) {
  const occurredAt = input.now ?? new Date()
  const timestamp = new Date().toISOString()
  const intentId = crypto.randomUUID()
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await getDb().insert(retentionActivityIntents).values({
        id: intentId,
        userId,
        actionKind: input.actionKind ?? null,
        foreground: Boolean(input.foreground),
        todaySurface: Boolean(input.todaySurface),
        occurredAt: occurredAt.toISOString(),
        attempts: 0,
        nextAttemptAt: timestamp,
        createdAt: timestamp,
        updatedAt: timestamp
      }).onConflictDoNothing().run()
      const result = await processRetentionActivityIntents(new Date(timestamp), { limit: 1, intentId })
      return { queued: true, processed: result.processed === 1 }
    } catch { /* retry the bounded durable insert */ }
  }
  console.error('[retention] activity intent persistence exhausted retries', {
    actionKind: input.actionKind ?? 'foreground',
    code: 'intent_persistence_failed'
  })
  return { queued: false, processed: false, retryExhausted: true }
}

export async function recordRetentionSourceExposure(userId: string, input: {
  sourceIdentity: string
  surface: 'home' | 'notification'
  exposedOn: string
  now?: Date
}) {
  if (!input.sourceIdentity || input.sourceIdentity.startsWith('example-resurfacing')) return false
  const exposedAt = (input.now ?? new Date()).toISOString()
  await getDb().insert(retentionSourceExposures).values({
    userId,
    sourceIdentity: input.sourceIdentity,
    surface: input.surface,
    exposedOn: input.exposedOn,
    exposedAt
  }).onConflictDoUpdate({
    target: [retentionSourceExposures.userId, retentionSourceExposures.sourceIdentity, retentionSourceExposures.surface],
    set: { exposedOn: input.exposedOn, exposedAt }
  }).run()
  return true
}

export async function hasRecentRetentionSourceExposure(userId: string, sourceIdentity: string, since: string) {
  const row = await getDb().select({ sourceIdentity: retentionSourceExposures.sourceIdentity })
    .from(retentionSourceExposures).where(and(
      eq(retentionSourceExposures.userId, userId),
      eq(retentionSourceExposures.sourceIdentity, sourceIdentity),
      gte(retentionSourceExposures.exposedOn, since)
    )).limit(1).get()
  return Boolean(row)
}

export async function listRecentRetentionSourceIdentities(userId: string, since: string) {
  const rows = await getDb().select({ sourceIdentity: retentionSourceExposures.sourceIdentity })
    .from(retentionSourceExposures).where(and(
      eq(retentionSourceExposures.userId, userId),
      gte(retentionSourceExposures.exposedOn, since)
    )).all()
  return new Set(rows.map(row => row.sourceIdentity))
}

export async function cleanupRetentionOperationalState(now = new Date()) {
  const activityCutoff = new Date(now)
  activityCutoff.setUTCDate(activityCutoff.getUTCDate() - 90)
  const diagnosticsCutoff = activityCutoff.toISOString()
  await executeD1Batch([
    {
      sql: `DELETE FROM retention_source_exposures WHERE rowid IN (
        SELECT rowid FROM retention_source_exposures WHERE exposed_at<=? ORDER BY exposed_at LIMIT 500
      )`,
      params: [new Date(now.getTime() - 8 * 24 * 60 * 60_000).toISOString()]
    },
    {
      sql: `UPDATE reminder_delivery_outbox SET payload='{}',diagnostic_code='retained_tombstone',
          target_device_id=NULL,received_at=NULL,opened_at=NULL
        WHERE id IN (SELECT id FROM reminder_delivery_outbox
          WHERE updated_at<=? AND status NOT IN ('pending','processing') AND payload!='{}'
          ORDER BY updated_at LIMIT 500)`,
      params: [diagnosticsCutoff]
    }
  ])
}
