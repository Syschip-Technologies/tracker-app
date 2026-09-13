import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { createEvent as createH3Event } from 'h3'
import { compileScript, compileTemplate, parse as parseVueSfc } from 'vue/compiler-sfc'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { expectedSchema, expectedTriggersAndIndexes } from '../lib/database/schemaDefinition'
import * as schema from '../server/db/schema'
import { runNativeD1Batch } from '../lib/database/d1Batch'
import { setD1BatchExecutorForTesting, setDbClientForTesting } from '../server/db/client'
import {
  latestCompletedReviewWeek,
  reviewWeekEndExclusive,
  semanticPlainText,
  weeklyReviewEligibility,
  weeklyReviewOccurrenceKey
} from '../lib/domain/weeklyReview'
import {
  calculateNextDueUtc,
  localDateKey,
  reminderNotificationDataSchema
} from '../lib/domain/reminders'
import { nextReactivationStage, reactivationDueUtc, reactivationOccurrenceKey } from '../lib/domain/retention'
import { isPushEligibleResurfacingCard, type ResurfacingCardPayload } from '../lib/domain/home'
import { sanitizeAnalyticsProperties } from '../lib/domain/analytics'
import {
  cleanupRetentionOperationalState,
  countRetentionActiveDays,
  hasRecentRetentionSourceExposure,
  recordRetentionActivity,
  recordRetentionSourceExposure
} from '../server/db/repositories/retentionActivity'
import { getWeeklyReview, getWeeklyReviewNotificationEligibility, saveWeeklyReviewReflection } from '../server/db/repositories/weeklyReviews'
import { createReminderSchedule, ensureReminderAccountSettings, listReminderSchedules } from '../server/db/repositories/reminders'
import { claimEntitlementRefresh, saveBillingEntitlement, syncBillingRuntimeProjection } from '../server/db/repositories/billing'
import { createHabit, createHabitEntry, deleteHabit } from '../server/db/repositories/habits'
import { upsertPushDeviceToken } from '../server/db/repositories/pushDeviceTokens'
import { evaluateAndDispatchReminders, setReminderSenderForTesting } from '../server/utils/reminderScheduler'
import notificationResolverHandler from '../server/api/notifications/occurrences/[id].get'
import notificationObservationHandler from '../server/api/notifications/occurrences/[id]/observe.post'
import weeklyReviewHandler from '../server/api/reviews/weekly/index.get'
import weeklyReviewSummaryHandler from '../server/api/reviews/weekly/summary.get'
import weeklyReflectionHandler from '../server/api/reviews/weekly/reflection.put'
import weeklyHistorySeenHandler from '../server/api/reviews/weekly/history-seen.post'
import { setSupabaseServerAuthForTesting } from './support/supabase-server'
import { accountExportDataSchema, ACCOUNT_EXPORT_SCHEMA_VERSION } from '../lib/domain/accountExport'
import { accountExportDataChunks } from '../server/db/repositories/accountExports'
import { ACCOUNT_DELETION_DATABASE_TABLES } from '../server/utils/accountDeletionJobs'

async function setup() {
  const client = createClient({ url: ':memory:' })
  for (const table of Object.values(expectedSchema)) await client.execute(table.createSql)
  await client.execute('CREATE TABLE user_preferences (user_id TEXT PRIMARY KEY, prefs TEXT NOT NULL, updated_at TEXT NOT NULL)')
  for (const statement of expectedTriggersAndIndexes) await client.execute(statement)
  setDbClientForTesting(drizzle(client, { schema }) as any)
  const binding = {
    prepare(sql: string) {
      return { sql, args: [], bind: (...args: unknown[]) => ({ sql, args }) }
    },
    async batch(statements: Array<{ sql: string; args: unknown[] }>) {
      const results = await client.batch(statements as any, 'write')
      return results.map(result => ({ success: true, results: result.rows }))
    }
  }
  setD1BatchExecutorForTesting(statements => runNativeD1Batch(binding, statements))
  const previousQuota = process.env.NUXT_BILLING_QUOTA_ENFORCEMENT
  process.env.NUXT_BILLING_QUOTA_ENFORCEMENT = 'true'
  await syncBillingRuntimeProjection()
  return {
    client,
    close() {
      if (previousQuota === undefined) delete process.env.NUXT_BILLING_QUOTA_ENFORCEMENT
      else process.env.NUXT_BILLING_QUOTA_ENFORCEMENT = previousQuota
      setDbClientForTesting(null)
      setD1BatchExecutorForTesting(null)
      setSupabaseServerAuthForTesting(null)
      client.close()
    }
  }
}

const dailyHabit = (title: string, direction: 'at-least' | 'at-most' = 'at-least') => ({
  title,
  startDate: '2026-01-01',
  config: {
    trackingMode: 'boolean' as const,
    direction,
    boolean: { count: 1, oncePerDay: true, interval: 1, unit: 'day' as const }
  }
})

async function enableAccount(db: Awaited<ReturnType<typeof setup>>, userId: string, options: { reactivation?: boolean } = {}) {
  await ensureReminderAccountSettings(userId)
  await db.client.execute({
    sql: 'UPDATE reminder_account_settings SET delivery_opt_in=1,reactivation_enabled=? WHERE user_id=?',
    args: [options.reactivation ? 1 : 0, userId]
  })
  await upsertPushDeviceToken(userId, {
    deviceId: `${userId}-device`, fcmToken: `${userId}-token`, platform: 'ios', routingVersion: 2
  })
}

async function grantProjectedPro(db: Awaited<ReturnType<typeof setup>>, userId: string) {
  void db
  const lease = await claimEntitlementRefresh(userId)
  assert.ok(lease)
  const now = new Date()
  assert.equal(await saveBillingEntitlement(userId, {
    isPro: true,
    plan: 'pro',
    cadence: 'annual',
    source: 'paddle',
    status: 'active',
    productId: 'allmydays_pro_annual',
    subscriptions: [],
    trialStartsAt: null,
    trialEndsAt: null,
    currentPeriodStartsAt: now.toISOString(),
    currentPeriodEndsAt: new Date(now.getTime() + 365 * 24 * 60 * 60_000).toISOString(),
    graceEndsAt: null,
    billingIssueAt: null,
    cancelAtPeriodEnd: false,
    lastVerifiedAt: now.toISOString(),
    verifiedProjectId: ''
  }, lease), true)
}

async function downgradeProjectedFree(userId: string) {
  const lease = await claimEntitlementRefresh(userId)
  assert.ok(lease)
  const now = new Date().toISOString()
  assert.equal(await saveBillingEntitlement(userId, {
    isPro: false,
    plan: 'free',
    cadence: null,
    source: null,
    status: 'expired',
    productId: null,
    subscriptions: [],
    trialStartsAt: null,
    trialEndsAt: null,
    currentPeriodStartsAt: null,
    currentPeriodEndsAt: null,
    graceEndsAt: null,
    billingIssueAt: null,
    cancelAtPeriodEnd: false,
    lastVerifiedAt: now,
    verifiedProjectId: ''
  }, lease), true)
}

async function dueSchedule(
  db: Awaited<ReturnType<typeof setup>>,
  userId: string,
  input: Parameters<typeof createReminderSchedule>[1],
  due: Date
) {
  const schedule = await createReminderSchedule(userId, { ...input, enabled: true })
  await db.client.execute({ sql: 'UPDATE reminder_schedules SET next_due_utc=? WHERE id=?', args: [due.toISOString(), schedule.id] })
  return schedule
}

async function insertPendingCheckin(
  db: Awaited<ReturnType<typeof setup>>,
  userId: string,
  now: Date,
  options: { expiresAt?: string } = {}
) {
  await enableAccount(db, userId)
  const schedule = await createReminderSchedule(userId, {
    kind: 'checkin', destination: 'home', time: '20:30',
    daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC', enabled: true
  })
  await db.client.execute({ sql: 'UPDATE reminder_schedules SET next_due_utc=? WHERE id=?',
    args: [new Date(now.getTime() + 24 * 60 * 60_000).toISOString(), schedule.id] })
  const occurrenceId = crypto.randomUUID()
  const payload = {
    version: 2, kind: 'checkin', destination: 'home', localDate: localDateKey(now, 'UTC'),
    targetDate: localDateKey(now, 'UTC'), sourceKind: null, opaqueRecordId: null, occurrenceId,
    scheduleRefs: [{ id: schedule.id, revision: schedule.revision }], resurfacingKey: null,
    sourceIdentity: null, categoryRef: null, activityGeneration: null, weekStart: null
  }
  await db.client.execute({ sql: `INSERT INTO reminder_delivery_outbox
    (id,occurrence_key,schedule_id,schedule_revision,user_id,kind,local_day,due_utc,expires_at,target_device_id,
     status,next_attempt_at,payload,created_at,updated_at)
    VALUES (?,?,?,?,?,'checkin',?,?,?,?, 'pending',?,?,?,?)`, args: [
    occurrenceId, `checkin:${userId}:${occurrenceId}`, schedule.id, schedule.revision, userId,
    payload.localDate, now.toISOString(), options.expiresAt ?? new Date(now.getTime() + 15 * 60_000).toISOString(),
    `${userId}-device`, now.toISOString(), JSON.stringify(payload), now.toISOString(), now.toISOString()
  ] })
  return { occurrenceId, schedule }
}

test('calendar policy uses Sunday windows and timezone-aware DST instants', () => {
  assert.deepEqual(latestCompletedReviewWeek(new Date('2027-01-03T00:30:00Z'), 'UTC'), {
    weekStart: '2026-12-27', weekEndExclusive: '2027-01-03'
  })
  assert.deepEqual(latestCompletedReviewWeek(new Date('2027-01-03T00:30:00Z'), 'America/Los_Angeles'), {
    weekStart: '2026-12-20', weekEndExclusive: '2026-12-27'
  })
  assert.equal(reviewWeekEndExclusive('2028-02-27'), '2028-03-05')
  assert.throws(() => reviewWeekEndExclusive('2028-02-28'), RangeError)
  assert.equal(calculateNextDueUtc('02:30', [0], 'America/New_York', new Date('2026-03-08T05:00:00Z')), '2026-03-08T07:30:00.000Z')
  assert.equal(calculateNextDueUtc('01:30', [0], 'America/New_York', new Date('2026-11-01T04:00:00Z')), '2026-11-01T05:30:00.000Z')
  assert.equal(localDateKey(new Date('2026-01-01T00:30:00Z'), 'America/Los_Angeles'), '2025-12-31')
})

test('review and reactivation identities ignore schedule revisions and wall-clock changes', () => {
  assert.equal(weeklyReviewOccurrenceKey('u', '2026-09-06'), weeklyReviewOccurrenceKey('u', '2026-09-06'))
  assert.equal(reactivationOccurrenceKey('u', 4, 3), 'reactivation:u:4:day-3')
  assert.equal(reactivationDueUtc(new Date('2026-03-05T23:30:00Z'), 'America/New_York', '20:30', 3), '2026-03-09T00:30:00.000Z')
  assert.equal(nextReactivationStage({ baselineLocalDate: '2026-09-01', todayLocalDate: '2026-09-04', completedStage: 0 }), 3)
  assert.equal(nextReactivationStage({ baselineLocalDate: '2026-09-01', todayLocalDate: '2026-09-05', completedStage: 0 }), null)
  assert.equal(nextReactivationStage({ baselineLocalDate: '2026-09-01', todayLocalDate: '2026-09-08', completedStage: 3 }), 7)
  assert.equal(nextReactivationStage({ baselineLocalDate: '2026-09-01', todayLocalDate: '2026-09-09', completedStage: 3 }), null)
})

test('semantic review eligibility excludes editor shells and requires two distinct active days', () => {
  for (const empty of ['', '  ', '<p><br></p>', '<div>&nbsp;</div>', '<p>\n</p>']) assert.equal(semanticPlainText(empty), '')
  assert.equal(semanticPlainText('<p>A real day</p>'), 'A real day')
  assert.deepEqual(weeklyReviewEligibility(null), { eligible: false, meaningfulActivity: false, reason: 'activity_unknown' })
  assert.deepEqual(weeklyReviewEligibility(1), { eligible: false, meaningfulActivity: false, reason: 'insufficient_activity' })
  assert.deepEqual(weeklyReviewEligibility(2, null, false), { eligible: false, meaningfulActivity: true, reason: 'empty_review' })
  assert.deepEqual(weeklyReviewEligibility(2), { eligible: true, meaningfulActivity: true, reason: 'eligible' })
  assert.equal(weeklyReviewEligibility(2, '2026-09-13T08:00:00Z').reason, 'already_viewed')
})

test('leap-day and precision policy only permits high-confidence resurfacing pushes', () => {
  const base = {
    candidateKey: 'key', resurfacingKey: 'memory:key', sourceKind: 'journal-day', sourceId: 'day:2024-02-29',
    sourceDate: '2024-02-29', lookbackKind: 'elapsed-anniversary', dateLabel: '29 Feb 2024', badge: '2 years ago',
    headline: 'Leap day', snippet: null, longText: null, supportingText: null, layout: 'text-feature', media: [],
    accentColorKey: null, storyDetails: null, presentationVersion: 1
  } satisfies ResurfacingCardPayload
  assert.equal(isPushEligibleResurfacingCard(base, '2026-02-28'), true)
  assert.equal(isPushEligibleResurfacingCard({ ...base, lookbackKind: 'recent-three-days' }, '2026-02-28'), false)
  assert.equal(isPushEligibleResurfacingCard({ ...base, sourceKind: 'story-event', sourceId: 'event:e', storyDetails: {
    kind: 'event', eventDate: '2024-02-29', eventDatePrecision: 'month', eventDateApproximate: false
  } }, '2026-02-28'), false)
  assert.equal(isPushEligibleResurfacingCard({ ...base, resurfacingKey: 'example-resurfacing:1', sourceId: 'example-resurfacing' }, '2026-02-28'), false)
})

test('retention analytics has a closed privacy allowlist', () => {
  assert.deepEqual(sanitizeAnalyticsProperties('notification_opened', {
    category: 'habit', platform: 'ios', reason: 'opened', source_kind: 'habit-reminder',
    occurrence_id: 'opaque:123', delay_ms: 42, stage: '3', note: 'private note',
    title: 'private habit', email: 'person@example.test', token: 'secret', journal_date: '2026-09-01'
  } as any), {
    category: 'habit', platform: 'ios', reason: 'opened', source_kind: 'habit-reminder',
    occurrence_id: 'opaque:123', delay_ms: 42, stage: '3'
  })
  assert.equal(reminderNotificationDataSchema.safeParse({
    destination: 'review', date: '2026-09-13', recordId: '', occurrenceId: crypto.randomUUID(),
    kind: 'weekly_reflection', sourceKind: '', routeVersion: 2, weekStart: '2026-09-06'
  }).success, true)
})

test('activity records distinct local days, resets cycles, and enforces source cooldowns', async () => {
  const db = await setup()
  try {
    await ensureReminderAccountSettings('u')
    await db.client.execute("UPDATE reminder_account_settings SET timezone='America/Los_Angeles' WHERE user_id='u'")
    await recordRetentionActivity('u', { actionKind: 'journal', now: new Date('2026-09-07T01:00:00Z') })
    await recordRetentionActivity('u', { actionKind: 'habit', now: new Date('2026-09-07T02:00:00Z') })
    await recordRetentionActivity('u', { actionKind: 'story', now: new Date('2026-09-08T08:00:00Z') })
    assert.equal(await countRetentionActiveDays('u', '2026-09-06', '2026-09-13'), 2)
    const state = await db.client.execute("SELECT cycle_generation,completed_stage FROM retention_activity_state WHERE user_id='u'")
    assert.deepEqual([state.rows[0]!.cycle_generation, state.rows[0]!.completed_stage], [3, 0])
    assert.equal(await recordRetentionSourceExposure('u', { sourceIdentity: 'day:2025-09-07', surface: 'home', exposedOn: '2026-09-08' }), true)
    assert.equal(await hasRecentRetentionSourceExposure('u', 'day:2025-09-07', '2026-09-02'), true)
    assert.equal(await recordRetentionSourceExposure('u', { sourceIdentity: 'example-resurfacing:1', surface: 'review', exposedOn: '2026-09-08' }), false)
  } finally { db.close() }
})

test('check-in keeps pending habits actionable, suppresses resolved days, and sends private Today routing', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const now = new Date('2026-09-08T20:30:00.000Z')
    for (const userId of ['pending', 'resolved']) {
      await enableAccount(db, userId)
      const habit = await createHabit(userId, dailyHabit('Private habit'))
      assert.ok(habit)
      await db.client.execute({
        sql: 'INSERT INTO days(user_id,date,summary,color,created_at,updated_at) VALUES (?,?,?,?,?,?)',
        args: [userId, '2026-09-08', 'Private journal summary', 'none', now.toISOString(), now.toISOString()]
      })
      if (userId === 'resolved') {
        await createHabitEntry(userId, habit.id, { entryDate: '2026-09-08', valueCount: 1 })
      }
      await dueSchedule(db, userId, {
        kind: 'checkin', destination: 'home', time: '20:30',
        daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC'
      }, now)
    }
    const messages: any[] = []
    setReminderSenderForTesting((async (_event: unknown, message: unknown) => {
      messages.push(message)
      return { ok: true, messageId: 'accepted' }
    }) as any)
    const result = await evaluateAndDispatchReminders(undefined, now)
    assert.equal(result.accepted, 1)
    assert.equal(messages.length, 1)
    assert.deepEqual(messages[0].notification, { title: 'All My Days', body: 'A moment to check in with your day.' })
    assert.equal(messages[0].data.destination, 'home')
    assert.equal(messages[0].data.recordId, '')
    assert.equal(JSON.stringify(messages[0]).includes('Private habit'), false)
    assert.equal(JSON.stringify(messages[0]).includes('Private journal summary'), false)
    const rows = await db.client.execute('SELECT user_id,status,diagnostic_code FROM reminder_delivery_outbox ORDER BY user_id')
    assert.deepEqual(rows.rows.map(row => [row.user_id, row.status]), [['pending', 'accepted']])
  } finally {
    setReminderSenderForTesting(null)
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = previous
    db.close()
  }
})

test('habit delivery respects explicit zero, archive state, grouping, and logging routes', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const now = new Date('2026-09-08T20:30:00.000Z')
    const userId = 'habits'
    await enableAccount(db, userId)
    await grantProjectedPro(db, userId)
    const actionableA = await createHabit(userId, dailyHabit('Action A'))
    const actionableB = await createHabit(userId, dailyHabit('Action B'))
    const atMost = await createHabit(userId, dailyHabit('At most', 'at-most'))
    const archived = await createHabit(userId, dailyHabit('Archived'))
    const deleted = await createHabit(userId, dailyHabit('Deleted'))
    assert.ok(actionableA && actionableB && atMost && archived && deleted)
    for (const habit of [actionableA, actionableB, atMost, archived, deleted]) {
      await dueSchedule(db, userId, {
        kind: 'habit', habitId: habit.id, destination: 'habits', time: '20:30',
        daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC'
      }, now)
    }
    await createHabitEntry(userId, atMost.id, { entryDate: '2026-09-08', valueCount: 0 })
    await db.client.execute({ sql: 'UPDATE habits SET archived_at=? WHERE user_id=? AND id=?', args: [now.toISOString(), userId, archived.id] })
    await deleteHabit(userId, deleted.id)
    const messages: any[] = []
    setReminderSenderForTesting((async (_event: unknown, message: unknown) => {
      messages.push(message)
      return { ok: true, messageId: 'accepted' }
    }) as any)
    const result = await evaluateAndDispatchReminders(undefined, now)
    assert.equal(result.accepted, 1)
    assert.equal(messages.length, 1)
    assert.equal(messages[0].notification.body, 'A reminder you set is ready.')
    assert.equal(messages[0].data.destination, 'habits')
    assert.equal(messages[0].data.recordId, '')
    assert.equal(messages[0].data.sourceKind, 'habit-reminder')
    const stored = await db.client.execute("SELECT payload FROM reminder_delivery_outbox WHERE user_id='habits' AND status='accepted'")
    assert.equal(JSON.parse(String(stored.rows[0]!.payload)).scheduleRefs.length, 2)
  } finally {
    setReminderSenderForTesting(null)
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = previous
    db.close()
  }
})

test('habit delivery uses shared outstanding-report rules for binary counts, measured goals, and at-most limits', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const now = new Date('2026-09-08T20:30:00.000Z')
    const fixtures = [
      { userId: 'count-goal', input: {
        title: 'Count goal', startDate: '2026-01-01', config: {
          trackingMode: 'boolean' as const, direction: 'at-least' as const,
          boolean: { count: 3, oncePerDay: false, interval: 1, unit: 'day' as const }
        }
      } },
      { userId: 'measured-goal', input: {
        title: 'Measured goal', startDate: '2026-01-01', config: {
          trackingMode: 'measured' as const, direction: 'at-least' as const,
          measured: { category: 'distance' as const, unit: 'km', goalValue: 5, goalUnit: 'km',
            cadenceInterval: 1, cadenceUnit: 'day' as const }
        }
      } },
      { userId: 'at-most-report', input: {
        title: 'At most report', startDate: '2026-01-01', config: {
          trackingMode: 'measured' as const, direction: 'at-most' as const,
          measured: { category: 'count' as const, goalValue: 2,
            cadenceInterval: 1, cadenceUnit: 'day' as const }
        }
      } }
    ]
    const habitIds = new Map<string, string>()
    for (const fixture of fixtures) {
      await enableAccount(db, fixture.userId)
      await grantProjectedPro(db, fixture.userId)
      const habit = await createHabit(fixture.userId, fixture.input)
      assert.ok(habit)
      habitIds.set(fixture.userId, habit.id)
      await dueSchedule(db, fixture.userId, {
        kind: 'habit', habitId: habit.id, destination: 'habits', time: '20:30',
        daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC'
      }, now)
    }
    const messages: any[] = []
    setReminderSenderForTesting((async (_event: unknown, message: unknown) => {
      messages.push(message)
      return { ok: true, messageId: 'accepted' }
    }) as any)
    assert.equal((await evaluateAndDispatchReminders(undefined, now)).accepted, 2)
    assert.equal(messages.length, 2)
    for (const message of messages) {
      const userId = String(message.token).replace(/-token$/, '')
      assert.equal(message.notification.body, 'A reminder you set is ready.')
      assert.equal(message.data.recordId, habitIds.get(userId))
    }
    assert.equal((await db.client.execute("SELECT count(*) AS n FROM reminder_delivery_outbox WHERE user_id='at-most-report'")).rows[0]!.n, 0)
  } finally {
    setReminderSenderForTesting(null)
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = previous
    db.close()
  }
})

test('weekly review wins a simultaneous collision and requires Pro, content, activity, and an unviewed week', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const now = new Date('2026-09-13T20:30:00.000Z')
    const userId = 'weekly'
    await enableAccount(db, userId)
    await grantProjectedPro(db, userId)
    await db.client.execute({ sql: `INSERT INTO days(user_id,date,summary,color,created_at,updated_at)
      VALUES (?,?,?,?,?,?),(?,?,?,?,?,?)`, args: [
      userId, '2026-09-07', 'Monday', 'none', now.toISOString(), now.toISOString(),
      userId, '2026-09-09', 'Wednesday', 'none', now.toISOString(), now.toISOString()
    ] })
    await recordRetentionActivity(userId, { actionKind: 'journal', now: new Date('2026-09-07T12:00:00Z') })
    await recordRetentionActivity(userId, { actionKind: 'journal', now: new Date('2026-09-09T12:00:00Z') })
    await db.client.execute("DELETE FROM retention_activity_state WHERE user_id='weekly'")
    await dueSchedule(db, userId, {
      kind: 'weekly_reflection', destination: 'review', time: '20:30', daysOfWeek: [0], timezone: 'UTC'
    }, now)
    await dueSchedule(db, userId, {
      kind: 'checkin', destination: 'home', time: '20:30', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC'
    }, now)
    const messages: any[] = []
    setReminderSenderForTesting((async (_event: unknown, message: unknown) => {
      messages.push(message)
      return { ok: true, messageId: 'accepted' }
    }) as any)
    const result = await evaluateAndDispatchReminders(undefined, now)
    assert.equal(result.accepted, 1)
    assert.equal(messages[0].data.destination, 'review')
    assert.equal(messages[0].data.weekStart, '2026-09-06')
    assert.equal(messages[0].notification.body, 'Your week in All My Days is ready.')
    const rows = await db.client.execute('SELECT kind,status,diagnostic_code FROM reminder_delivery_outbox ORDER BY kind')
    assert.deepEqual(rows.rows.map(row => [row.kind, row.status, row.diagnostic_code]), [
      ['checkin', 'suppressed', 'delivery_spacing'], ['weekly_reflection', 'accepted', null]
    ])
    const stored = await db.client.execute("SELECT occurrence_key FROM reminder_delivery_outbox WHERE kind='weekly_reflection'")
    assert.equal(stored.rows[0]!.occurrence_key, 'weekly-review:weekly:2026-09-06')
  } finally {
    setReminderSenderForTesting(null)
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = previous
    db.close()
  }
})

test('downgrade pauses paid schedules without deleting or automatically resuming them', async () => {
  const db = await setup()
  try {
    const userId = 'downgrade'
    await ensureReminderAccountSettings(userId)
    await grantProjectedPro(db, userId)
    const weekly = await createReminderSchedule(userId, {
      kind: 'weekly_reflection', destination: 'review', time: '20:30',
      daysOfWeek: [0], timezone: 'UTC', enabled: true
    })
    await downgradeProjectedFree(userId)
    let schedules = await listReminderSchedules(userId)
    assert.deepEqual(schedules.map(item => [item.id, item.enabled, item.pausedDueToDowngrade]), [
      [weekly.id, false, true]
    ])
    await grantProjectedPro(db, userId)
    schedules = await listReminderSchedules(userId)
    assert.deepEqual(schedules.map(item => [item.id, item.enabled, item.pausedDueToDowngrade]), [
      [weekly.id, false, true]
    ])
  } finally { db.close() }
})

test('reactivation sends only exact day three and seven, deduplicates, and skips late catch-up', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const userId = 'reactivation'
    const baseline = new Date('2026-09-01T12:00:00.000Z')
    const dayThree = new Date('2026-09-04T20:30:00.000Z')
    await enableAccount(db, userId, { reactivation: true })
    await db.client.execute({ sql: `INSERT INTO retention_activity_state
      (user_id,last_action_at,baseline_at,cycle_generation,completed_stage,next_due_utc,created_at,updated_at)
      VALUES (?,?,?,1,0,?,?,?)`, args: [
      userId, baseline.toISOString(), baseline.toISOString(),
      reactivationDueUtc(baseline, 'UTC', '20:30', 3), baseline.toISOString(), baseline.toISOString()
    ] })
    const messages: any[] = []
    setReminderSenderForTesting((async (_event: unknown, message: unknown) => {
      messages.push(message)
      return { ok: true, messageId: 'accepted' }
    }) as any)
    assert.equal((await evaluateAndDispatchReminders(undefined, dayThree)).accepted, 1)
    assert.equal((await evaluateAndDispatchReminders(undefined, dayThree)).accepted, 0)
    let state = await db.client.execute("SELECT completed_stage,next_due_utc FROM retention_activity_state WHERE user_id='reactivation'")
    assert.deepEqual(state.rows[0], { completed_stage: 3, next_due_utc: '2026-09-08T20:30:00.000Z' })
    assert.equal((await evaluateAndDispatchReminders(undefined, new Date('2026-09-08T20:30:00.000Z'))).accepted, 1)
    state = await db.client.execute("SELECT completed_stage,next_due_utc FROM retention_activity_state WHERE user_id='reactivation'")
    assert.deepEqual(state.rows[0], { completed_stage: 7, next_due_utc: null })
    assert.deepEqual(messages.map(message => [message.data.kind, message.notification.body]), [
      ['reactivation', 'Pick up your day whenever you are ready.'],
      ['reactivation', 'Pick up your day whenever you are ready.']
    ])
    assert.deepEqual((await db.client.execute("SELECT occurrence_key FROM reminder_delivery_outbox WHERE user_id='reactivation' ORDER BY occurrence_key")).rows.map(row => row.occurrence_key), [
      'reactivation:reactivation:1:day-3', 'reactivation:reactivation:1:day-7'
    ])

    const lateUser = 'late'
    await enableAccount(db, lateUser, { reactivation: true })
    await db.client.execute({ sql: `INSERT INTO retention_activity_state
      (user_id,last_action_at,baseline_at,cycle_generation,completed_stage,next_due_utc,created_at,updated_at)
      VALUES (?,?,?,1,0,?,?,?)`, args: [
      lateUser, baseline.toISOString(), baseline.toISOString(),
      reactivationDueUtc(baseline, 'UTC', '20:30', 3), baseline.toISOString(), baseline.toISOString()
    ] })
    assert.equal((await evaluateAndDispatchReminders(undefined, new Date('2026-09-05T20:30:00.000Z'))).accepted, 0)
    assert.equal((await db.client.execute("SELECT count(*) AS n FROM reminder_delivery_outbox WHERE user_id='late'")).rows[0]!.n, 0)
    assert.deepEqual((await db.client.execute("SELECT completed_stage,next_due_utc FROM retention_activity_state WHERE user_id='late'")).rows[0], {
      completed_stage: 3, next_due_utc: '2026-09-08T20:30:00.000Z'
    })

    for (const candidate of [
      { userId: 'category-off', lastActionAt: baseline.toISOString(), reactivation: false, master: true },
      { userId: 'master-off', lastActionAt: baseline.toISOString(), reactivation: true, master: false },
      { userId: 'no-history', lastActionAt: null, reactivation: true, master: true }
    ]) {
      await enableAccount(db, candidate.userId, { reactivation: candidate.reactivation })
      if (!candidate.master) {
        await db.client.execute({ sql: 'UPDATE reminder_account_settings SET delivery_opt_in=0 WHERE user_id=?', args: [candidate.userId] })
      }
      await db.client.execute({ sql: `INSERT INTO retention_activity_state
        (user_id,last_action_at,baseline_at,cycle_generation,completed_stage,next_due_utc,created_at,updated_at)
        VALUES (?,?,?,1,0,?,?,?)`, args: [
        candidate.userId, candidate.lastActionAt, baseline.toISOString(),
        reactivationDueUtc(baseline, 'UTC', '20:30', 3), baseline.toISOString(), baseline.toISOString()
      ] })
    }
    assert.equal((await evaluateAndDispatchReminders(undefined, dayThree)).accepted, 0)
    for (const userId of ['category-off', 'master-off', 'no-history']) {
      assert.equal((await db.client.execute({
        sql: 'SELECT count(*) AS n FROM reminder_delivery_outbox WHERE user_id=?', args: [userId]
      })).rows[0]!.n, 0)
      assert.equal((await db.client.execute({
        sql: 'SELECT completed_stage FROM retention_activity_state WHERE user_id=?', args: [userId]
      })).rows[0]!.completed_stage, 3)
    }
  } finally {
    setReminderSenderForTesting(null)
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = previous
    db.close()
  }
})

test('a real action invalidates a queued reactivation generation while token refresh does not create activity', async () => {
  const db = await setup()
  try {
    const userId = 'cycle'
    const baseline = new Date('2026-09-01T12:00:00.000Z')
    const due = new Date('2026-09-04T20:30:00.000Z')
    await enableAccount(db, userId, { reactivation: true })
    assert.equal((await db.client.execute("SELECT count(*) AS n FROM retention_activity_state WHERE user_id='cycle'")).rows[0]!.n, 0)
    await db.client.execute({ sql: `INSERT INTO retention_activity_state
      (user_id,last_action_at,baseline_at,cycle_generation,completed_stage,next_due_utc,created_at,updated_at)
      VALUES (?,?,?,1,0,?,?,?)`, args: [userId, baseline.toISOString(), baseline.toISOString(), due.toISOString(), baseline.toISOString(), baseline.toISOString()] })
    const occurrenceId = crypto.randomUUID()
    const payload = { version: 2, kind: 'reactivation', destination: 'home', localDate: '2026-09-04', targetDate: '2026-09-04',
      sourceKind: null, opaqueRecordId: null, occurrenceId, scheduleRefs: [], resurfacingKey: null, sourceIdentity: null,
      categoryRef: 'reactivation', activityGeneration: 1, weekStart: null }
    await db.client.execute({ sql: `INSERT INTO reminder_delivery_outbox
      (id,occurrence_key,user_id,kind,local_day,category_ref,activity_generation,due_utc,expires_at,target_device_id,status,next_attempt_at,payload,created_at,updated_at)
      VALUES (?,?,'cycle','reactivation','2026-09-04','reactivation',1,?,?,?,'pending',?,?,?,?)`, args: [
      occurrenceId, reactivationOccurrenceKey(userId, 1, 3), due.toISOString(), new Date(due.getTime() + 15 * 60_000).toISOString(),
      'cycle-device', due.toISOString(), JSON.stringify(payload), due.toISOString(), due.toISOString()
    ] })
    await recordRetentionActivity(userId, { actionKind: 'journal', now: new Date('2026-09-04T20:29:00.000Z') })
    const changed = await db.client.execute("SELECT cycle_generation FROM retention_activity_state WHERE user_id='cycle'")
    assert.equal(changed.rows[0]!.cycle_generation, 2)
    const queued = await db.client.execute({ sql: 'SELECT status,diagnostic_code,submitted_at FROM reminder_delivery_outbox WHERE id=?', args: [occurrenceId] })
    assert.deepEqual(queued.rows[0], { status: 'suppressed', diagnostic_code: 'activity_cycle_reset', submitted_at: null })
  } finally { db.close() }
})

test('dispatch boundary rechecks consent, lifecycle, revision, and token ownership before send', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const now = new Date('2026-09-08T20:30:00.000Z')
    const optout = await insertPendingCheckin(db, 'optout-boundary', now)
    const revision = await insertPendingCheckin(db, 'revision-boundary', now)
    await insertPendingCheckin(db, 'token-boundary', now)
    await insertPendingCheckin(db, 'deleted-boundary', now)
    await db.client.execute("UPDATE reminder_account_settings SET delivery_opt_in=0 WHERE user_id='optout-boundary'")
    await db.client.execute({ sql: 'UPDATE reminder_schedules SET revision=revision+1 WHERE id=?', args: [revision.schedule.id] })
    await upsertPushDeviceToken('new-owner', { deviceId: 'new-device', fcmToken: 'token-boundary-token', platform: 'ios', routingVersion: 2 })
    await db.client.execute({ sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
      VALUES ('deleted-boundary','deleting',0,?,?)`, args: [now.toISOString(), now.toISOString()] })
    let sends = 0
    setReminderSenderForTesting((async () => { sends += 1; return { ok: true, messageId: 'unexpected' } }) as any)
    const result = await evaluateAndDispatchReminders(undefined, now)
    assert.equal(sends, 0)
    assert.equal(result.suppressed, 4)
    const rows = await db.client.execute({ sql: `SELECT user_id,status,diagnostic_code FROM reminder_delivery_outbox
      WHERE id IN (?,?,?,?) ORDER BY user_id`, args: [optout.occurrenceId, revision.occurrenceId,
      (await db.client.execute("SELECT id FROM reminder_delivery_outbox WHERE user_id='token-boundary'")).rows[0]!.id,
      (await db.client.execute("SELECT id FROM reminder_delivery_outbox WHERE user_id='deleted-boundary'")).rows[0]!.id] })
    assert.ok(rows.rows.every(row => row.status === 'suppressed'))
  } finally {
    setReminderSenderForTesting(null)
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = previous
    db.close()
  }
})

test('definite transient rejection retries, ambiguous submission is terminal, and expired TTL never sends', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const now = new Date('2026-09-08T20:30:00.000Z')
    const transient = await insertPendingCheckin(db, 'transient', now)
    const unknown = await insertPendingCheckin(db, 'unknown', now)
    const expired = await insertPendingCheckin(db, 'expired', now, { expiresAt: new Date(now.getTime() - 1).toISOString() })
    const attempted: string[] = []
    setReminderSenderForTesting((async (_event: unknown, message: any) => {
      attempted.push(message.token)
      return message.token === 'transient-token'
        ? { ok: false, kind: 'transient', code: 'provider_unavailable' }
        : { ok: false, kind: 'unknown', code: 'connection_lost_after_submit' }
    }) as any)
    const result = await evaluateAndDispatchReminders(undefined, now)
    assert.deepEqual([result.retried, result.unknown], [1, 1])
    assert.deepEqual(attempted.sort(), ['transient-token', 'unknown-token'])
    const rows = await db.client.execute({
      sql: 'SELECT id,status,submitted_at,diagnostic_code FROM reminder_delivery_outbox WHERE id IN (?,?,?)',
      args: [transient.occurrenceId, unknown.occurrenceId, expired.occurrenceId]
    })
    const byId = new Map(rows.rows.map(row => [row.id, row]))
    assert.deepEqual([byId.get(transient.occurrenceId)!.status, byId.get(transient.occurrenceId)!.submitted_at], ['pending', null])
    assert.deepEqual([byId.get(unknown.occurrenceId)!.status, byId.get(unknown.occurrenceId)!.diagnostic_code], ['unknown', 'connection_lost_after_submit'])
    assert.deepEqual([byId.get(expired.occurrenceId)!.status, byId.get(expired.occurrenceId)!.diagnostic_code], ['suppressed', 'occurrence_expired'])
  } finally {
    setReminderSenderForTesting(null)
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = previous
    db.close()
  }
})

test('notification resolver is account-owned and falls back safely when a target was deleted', async () => {
  const db = await setup()
  try {
    const now = new Date('2026-09-08T20:30:00.000Z')
    const owned = await insertPendingCheckin(db, 'owner', now)
    await insertPendingCheckin(db, 'other', now)
    for (const userId of ['owner', 'other']) {
      await db.client.execute({ sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
        VALUES (?,'active',0,?,?)`, args: [userId, now.toISOString(), now.toISOString()] })
    }
    const payload = JSON.parse(String((await db.client.execute({
      sql: 'SELECT payload FROM reminder_delivery_outbox WHERE id=?', args: [owned.occurrenceId]
    })).rows[0]!.payload))
    Object.assign(payload, { destination: 'story', sourceKind: 'story-event', opaqueRecordId: 'deleted-event' })
    await db.client.execute({ sql: 'UPDATE reminder_delivery_outbox SET payload=? WHERE id=?', args: [JSON.stringify(payload), owned.occurrenceId] })
    const eventFor = (id: string) => {
      const request = { method: 'GET', url: `/api/notifications/occurrences/${id}`, headers: {} }
      const response = { setHeader() {}, getHeader() {}, removeHeader() {} }
      const event = createH3Event(request as any, response as any)
      event.context.params = { id }
      return event
    }
    setSupabaseServerAuthForTesting({ user: { id: 'other' } })
    await assert.rejects(notificationResolverHandler(eventFor(owned.occurrenceId)), (error: any) => error.statusCode === 404)
    setSupabaseServerAuthForTesting({ user: { id: 'owner' } })
    const resolved = await notificationResolverHandler(eventFor(owned.occurrenceId))
    assert.deepEqual(resolved, {
      occurrenceId: owned.occurrenceId,
      target: { path: '/app/story' },
      unavailable: true
    })
  } finally { db.close() }
})

test('native receipt and open replays are idempotent and only opens create source exposure', async () => {
  const db = await setup()
  try {
    const now = new Date('2026-09-08T20:30:00.000Z')
    const owned = await insertPendingCheckin(db, 'observer', now)
    await db.client.execute({ sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
      VALUES ('observer','active',0,?,?)`, args: [now.toISOString(), now.toISOString()] })
    const stored = await db.client.execute({
      sql: 'SELECT payload FROM reminder_delivery_outbox WHERE id=?', args: [owned.occurrenceId]
    })
    const payload = JSON.parse(String(stored.rows[0]!.payload))
    payload.sourceIdentity = 'day:2025-09-08'
    await db.client.execute({
      sql: 'UPDATE reminder_delivery_outbox SET payload=? WHERE id=?',
      args: [JSON.stringify(payload), owned.occurrenceId]
    })
    const eventFor = (eventName: 'received' | 'opened') => {
      const request = { method: 'POST', url: `/api/notifications/occurrences/${owned.occurrenceId}/observe`, headers: {} }
      const response = { setHeader() {}, getHeader() {}, removeHeader() {} }
      const event = createH3Event(request as any, response as any)
      event.context.params = { id: owned.occurrenceId }
      ;(event as any).web = { request: new Request(`https://app.test${request.url}`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ event: eventName })
      }) }
      return event
    }
    setSupabaseServerAuthForTesting({ user: { id: 'observer' } })
    await notificationObservationHandler(eventFor('received'))
    await notificationObservationHandler(eventFor('received'))
    assert.equal((await db.client.execute("SELECT count(*) AS n FROM retention_source_exposures WHERE user_id='observer'")).rows[0]!.n, 0)
    await notificationObservationHandler(eventFor('opened'))
    await notificationObservationHandler(eventFor('opened'))
    const observed = await db.client.execute({
      sql: 'SELECT received_at,opened_at FROM reminder_delivery_outbox WHERE id=?', args: [owned.occurrenceId]
    })
    assert.ok(observed.rows[0]!.received_at)
    assert.ok(observed.rows[0]!.opened_at)
    assert.deepEqual((await db.client.execute(`SELECT event_name,count(*) AS n FROM billing_analytics_outbox
      WHERE user_id='observer' GROUP BY event_name ORDER BY event_name`)).rows, [
      { event_name: 'notification_opened', n: 1 },
      { event_name: 'notification_received', n: 1 }
    ])
    assert.equal((await db.client.execute("SELECT count(*) AS n FROM retention_source_exposures WHERE user_id='observer'")).rows[0]!.n, 1)
  } finally { db.close() }
})

test('weekly review distinguishes journal text, media-only days, additions, and reflection conflicts', async () => {
  const db = await setup()
  try {
    const userId = 'reviewer'
    const now = new Date('2026-09-13T10:00:00Z')
    await ensureReminderAccountSettings(userId)
    await db.client.execute({ sql: `INSERT INTO days(user_id,date,summary,journal_entry,color,status_selections_json,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?),(?,?,?,?,?,?,?,?)`, args: [
      userId, '2026-09-07', '', '<p><br></p>', 'none', '{"mood":["calm"]}', now.toISOString(), now.toISOString(),
      userId, '2026-09-08', 'A real Tuesday', '', 'none', null, now.toISOString(), now.toISOString()
    ] })
    await recordRetentionActivity(userId, { actionKind: 'journal', now: new Date('2026-09-08T12:00:00Z') })
    await recordRetentionActivity(userId, { actionKind: 'story', now: new Date('2026-09-10T12:00:00Z') })
    await db.client.execute({ sql: `INSERT INTO story_events
      (id,user_id,title,event_date,event_date_precision,event_date_approximate,category,color_key,revision,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`, args: [
      'event-1', userId, 'Backdated event', '2020-01-02', 'day', 0, 'none', 'violet', 1,
      '2026-09-10T12:00:00.000Z', '2026-09-10T12:00:00.000Z'
    ] })
    await db.client.execute({ sql: `INSERT INTO habits
      (id,user_id,title,start_date,missed_entry_mode,sort_order,created_at,updated_at,current_config_id)
      VALUES ('historical-habit',?,'Historical habit','2026-09-01','not-done',0,?,?,'weekly-config')`,
      args: [userId, now.toISOString(), now.toISOString()] })
    await db.client.execute({ sql: `INSERT INTO habit_config_versions
      (id,user_id,habit_id,effective_from,tracking_mode,direction,boolean_count,boolean_once_per_day,boolean_interval,boolean_unit,created_at,updated_at)
      VALUES ('daily-config',?,'historical-habit','2026-09-01','boolean','at-least',1,1,1,'day',?,?),
             ('weekly-config',?,'historical-habit','2026-09-09','boolean','at-least',1,0,2,'week',?,?)`,
      args: [userId, now.toISOString(), now.toISOString(), userId, now.toISOString(), now.toISOString()] })
    await db.client.execute({ sql: `INSERT INTO habit_entries
      (id,user_id,habit_id,entry_date,value_count,created_at,updated_at)
      VALUES ('daily-done',?,'historical-habit','2026-09-07',1,?,?),
             ('daily-zero',?,'historical-habit','2026-09-08',0,?,?)`,
      args: [userId, now.toISOString(), now.toISOString(), userId, now.toISOString(), now.toISOString()] })
    for (const mediaId of ['stored-video', 'stale-image']) {
      await db.client.execute({ sql: `INSERT INTO media
        (user_id,id,media_kind,original_fidelity,original_pathname,thumb_pathname,original_content_type,thumb_content_type,source,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`, args: [
        userId, mediaId, mediaId === 'stored-video' ? 'video' : 'image', 'source-preserved',
        `${userId}/${mediaId}/original`, `${userId}/${mediaId}/preview`,
        mediaId === 'stored-video' ? 'video/mp4' : 'image/jpeg', 'image/jpeg', 'upload', now.toISOString(), now.toISOString()
      ] })
      for (const role of ['original', 'preview']) {
        await db.client.execute({ sql: `INSERT INTO media_storage_objects
          (id,user_id,pathname,media_id,role,status,delete_attempts,created_at,updated_at)
          VALUES (?,?,?,?,?,'stored',0,?,?)`, args: [
          `${mediaId}-${role}`, userId, `${userId}/${mediaId}/${role}`, mediaId, role, now.toISOString(), now.toISOString()
        ] })
      }
    }
    await db.client.execute({ sql: `INSERT INTO day_media(user_id,day_date,media_id,sort_order,created_at)
      VALUES (?,?,?,0,?),(?,?,?,1,?)`, args: [
      userId, '2026-09-07', 'stored-video', '2026-09-09T10:00:00.000Z',
      userId, '2026-09-07', 'stale-image', '2026-09-09T11:00:00.000Z'
    ] })
    await db.client.execute({ sql: `INSERT INTO story_event_media(user_id,event_id,media_id,sort_order,created_at)
      VALUES (?,?,?,0,?)`, args: [userId, 'event-1', 'stored-video', '2026-09-10T13:00:00.000Z'] })
    await db.client.execute("UPDATE media_storage_objects SET status='pending_delete' WHERE media_id='stale-image' AND role='original'")
    const summary = await getWeeklyReviewNotificationEligibility(userId, now, { materialize: false })
    assert.equal(summary.eligibility.eligible, true)
    const review = await getWeeklyReview(userId, { now, markViewed: false })
    assert.deepEqual([review.weekStart, review.weekEndExclusive], ['2026-09-06', '2026-09-13'])
    await db.client.execute("UPDATE reminder_account_settings SET timezone='America/Los_Angeles' WHERE user_id='reviewer'")
    const afterTimezoneChange = await getWeeklyReview(userId, {
      weekStart: review.weekStart, now: new Date('2026-09-20T10:00:00Z'), markViewed: false
    })
    assert.equal(afterTimezoneChange.timezone, 'UTC')
    assert.deepEqual([review.facts.activeDays, review.facts.journaledDays, review.facts.mediaAdded, review.facts.storyAdded], [2, 1, 1, 1])
    // The three completed daily periods (Sun-Tue) use the old configuration;
    // the two-week period beginning under the new configuration is still open.
    assert.deepEqual([review.facts.habitPeriodsCompleted, review.facts.habitPeriodsEligible], [1, 3])
    const mediaOnly = review.chronology.find(item => item.ref.kind === 'journal-day' && item.ref.id === '2026-09-07')
    assert.deepEqual(mediaOnly?.media.map(item => item.id), ['stored-video'])
    assert.equal(review.chronology.some(item => item.ref.kind === 'story-event' && item.date === '2020-01-02'), true)
    const saved = await saveWeeklyReviewReflection(userId, {
      weekStart: review.weekStart, note: 'The Tuesday entry mattered.',
      selectedSource: { kind: 'journal-day', id: '2026-09-08' }, expectedRevision: 1
    })
    assert.equal(saved.reflection?.revision, 2)
    await assert.rejects(saveWeeklyReviewReflection(userId, {
      weekStart: review.weekStart, note: 'stale', selectedSource: null, expectedRevision: 1
    }), (error: any) => error.statusCode === 409)
    await db.client.execute("DELETE FROM days WHERE user_id='reviewer' AND date='2026-09-08'")
    const afterDelete = await getWeeklyReview(userId, { weekStart: review.weekStart, now, markViewed: false })
    assert.equal(afterDelete.reflection?.selectedSourceAvailable, false)
    await assert.rejects(saveWeeklyReviewReflection(userId, {
      weekStart: review.weekStart, note: 'x'.repeat(1001), selectedSource: null, expectedRevision: 2
    }))
    await ensureReminderAccountSettings('other-reviewer')
    await assert.rejects(saveWeeklyReviewReflection('other-reviewer', {
      weekStart: review.weekStart, note: '',
      selectedSource: { kind: 'story-event', id: 'event-1' }, expectedRevision: 1
    }), (error: any) => error.statusCode === 400)
  } finally { db.close() }
})

test('operational cleanup is bounded and preserves occurrence tombstones without private payload', async () => {
  const db = await setup()
  try {
    await ensureReminderAccountSettings('u')
    const old = '2026-01-01T00:00:00.000Z'
    await db.client.execute({ sql: `INSERT INTO reminder_schedules
      (id,user_id,kind,destination,time,days_of_week,timezone,enabled,revision,next_due_utc,created_at,updated_at)
      VALUES ('s','u','checkin','home','20:30','[0]','UTC',0,1,?,?,?)`, args: [old, old, old] })
    await db.client.execute({ sql: `INSERT INTO reminder_delivery_outbox
      (id,occurrence_key,schedule_id,schedule_revision,user_id,kind,local_day,due_utc,expires_at,status,payload,created_at,updated_at)
      VALUES ('o','key','s',1,'u','checkin','2026-01-01',?,?,'accepted',?,?,?)`, args: [old, old, '{"private":"text"}', old, old] })
    await recordRetentionSourceExposure('u', { sourceIdentity: 'day:old', surface: 'home', exposedOn: '2026-01-01', now: new Date(old) })
    await cleanupRetentionOperationalState(new Date('2026-09-13T00:00:00Z'))
    const outbox = await db.client.execute("SELECT occurrence_key,payload,diagnostic_code FROM reminder_delivery_outbox WHERE id='o'")
    assert.deepEqual(outbox.rows[0], { occurrence_key: 'key', payload: '{}', diagnostic_code: 'retained_tombstone' })
    assert.equal((await db.client.execute("SELECT count(*) AS n FROM retention_source_exposures")).rows[0]!.n, 0)
  } finally { db.close() }
})

test('account export v2 includes reflections and preferences but excludes operational retention state', async () => {
  const db = await setup()
  try {
    const userId = 'exporter'
    const stamp = '2026-09-13T00:00:00.000Z'
    await ensureReminderAccountSettings(userId)
    await db.client.execute("UPDATE reminder_account_settings SET delivery_opt_in=1,reactivation_enabled=1,contextual_offer_state='dismissed' WHERE user_id='exporter'")
    await db.client.execute({ sql: `INSERT INTO weekly_reviews
      (user_id,week_start,week_end_exclusive,timezone,note,selected_source_kind,selected_source_id,reflection_revision,created_at,updated_at)
      VALUES (?,?,?,?,?,'journal-day','2026-09-08',2,?,?)`, args: [
      userId, '2026-09-06', '2026-09-13', 'UTC', 'Private reflection', stamp, stamp
    ] })
    await recordRetentionActivity(userId, { actionKind: 'journal', now: new Date(stamp) })
    let json = ''
    for await (const chunk of accountExportDataChunks(userId, stamp)) json += chunk
    const parsed = accountExportDataSchema.parse(JSON.parse(json))
    assert.equal(parsed.schemaVersion, ACCOUNT_EXPORT_SCHEMA_VERSION)
    assert.deepEqual(parsed.settings.reminders.account && {
      deliveryOptIn: parsed.settings.reminders.account.deliveryOptIn,
      reactivationEnabled: parsed.settings.reminders.account.reactivationEnabled,
      contextualOfferState: parsed.settings.reminders.account.contextualOfferState
    }, { deliveryOptIn: true, reactivationEnabled: true, contextualOfferState: 'dismissed' })
    assert.deepEqual(parsed.weeklyReflections.map(item => ({ note: item.note, selectedSource: item.selectedSource })), [{
      note: 'Private reflection', selectedSource: { kind: 'journal-day', id: '2026-09-08' }
    }])
    assert.equal(json.includes('retention_activity_state'), false)
    assert.equal(json.includes('last_action_at'), false)
    for (const table of ['weekly_reviews', 'retention_activity_state', 'retention_activity_days', 'retention_source_exposures']) {
      assert.ok(ACCOUNT_DELETION_DATABASE_TABLES.includes(table), `missing account deletion owner ${table}`)
    }
  } finally { db.close() }
})

test('0036 migration preserves consent, rewrites unsent check-ins, and installs lifecycle constraints', async () => {
  const client = createClient({ url: ':memory:' })
  try {
    const files = [
      '0000_init.sql','0001_add-indexes.sql','0002_user_scope.sql','0003_enforce_user_scope.sql','0004_user_preferences.sql',
      '0005_rekey_days_to_user_scoped.sql','0006_fix_day_habits_fk.sql','0007_habits_v2.sql','0008_diary_search_fts.sql',
      '0009_journal_days_and_fks.sql','0010_boolean_once_per_day.sql','0011_milestones.sql','0012_milestone_bucket_items.sql',
      '0013_milestone_plans.sql','0014_milestone_event_plan_color.sql','0015_media.sql','0016_home_resurfacing.sql',
      '0017_home_resurfacing_seen.sql','0018_story.sql','0019_journal_status_tags.sql','0019_story_event_media_and_category.sql',
      '0020_media_dimensions.sql','0020_story_event_media_drafts.sql','0021_video_media.sql','0022_story_phase_media.sql',
      '0023_story_shared_categories.sql','0024_story_category_id_single_source.sql','0025_push_device_tokens.sql',
      '0026_habit_entry_date_uniqueness.sql','0027_story_date_precision.sql','0028_story_ingestion.sql',
      '0029_billing_entitlements_usage_limits.sql','0030_account_data_lifecycle.sql','0031_export_reliability.sql',
      '0032_storage_producers.sql','0033_story_record_revisions.sql','0034_home_resurfacing_suppression.sql','0035_story_detail_prompt_dismissal.sql'
    ]
    for (const file of files) await client.executeMultiple(readFileSync(resolve(process.cwd(), 'server/db/migrations', file), 'utf8'))
    const stamp = '2026-09-13T00:00:00.000Z'
    await client.execute({ sql: `INSERT INTO reminder_account_settings(user_id,delivery_opt_in,timezone,created_at,updated_at)
      VALUES ('u',1,'UTC',?,?)`, args: [stamp, stamp] })
    await client.execute({ sql: `INSERT INTO reminder_schedules
      (id,user_id,kind,destination,time,days_of_week,timezone,enabled,revision,next_due_utc,created_at,updated_at)
      VALUES ('s','u','checkin','journal','20:30','[0]','UTC',1,1,?,?,?)`, args: [stamp, stamp, stamp] })
    await client.execute({ sql: `INSERT INTO reminder_delivery_outbox
      (id,occurrence_key,schedule_id,schedule_revision,user_id,kind,local_day,due_utc,expires_at,status,payload,created_at,updated_at)
      VALUES ('o','key','s',1,'u','checkin','2026-09-13',?,?,'pending',?,?,?)`,
      args: [stamp, '2026-09-13T00:15:00.000Z', JSON.stringify({ destination: 'journal' }), stamp, stamp] })
    await client.executeMultiple(readFileSync(resolve(process.cwd(), 'server/db/migrations/0036_notifications_weekly_review_retention.sql'), 'utf8'))
    assert.deepEqual((await client.execute("SELECT delivery_opt_in,reactivation_enabled FROM reminder_account_settings WHERE user_id='u'")).rows[0], {
      delivery_opt_in: 1, reactivation_enabled: 0
    })
    assert.deepEqual((await client.execute("SELECT destination,revision FROM reminder_schedules WHERE id='s'")).rows[0], {
      destination: 'home', revision: 2
    })
    const migrated = (await client.execute("SELECT payload FROM reminder_delivery_outbox WHERE id='o'")).rows[0]!
    assert.equal(JSON.parse(String(migrated.payload)).destination, 'home')
    const columns = (await client.execute('PRAGMA table_info(reminder_delivery_outbox)')).rows.map(row => row.name)
    assert.ok(columns.includes('received_at') && columns.includes('opened_at') && columns.includes('activity_generation'))
    const objects = new Set((await client.execute("SELECT name FROM sqlite_master WHERE type IN ('index','trigger')")).rows.map(row => String(row.name)))
    for (const name of ['idx_retention_activity_due','idx_weekly_reviews_user_date','reminder_delivery_outbox_account_active_insert']) assert.ok(objects.has(name))
  } finally { client.close() }
})

test('deterministic UI and native contracts preserve responsive review, explicit consent, and replay guards', () => {
  const reviewPage = readFileSync(resolve(process.cwd(), 'app/pages/app/review.vue'), 'utf8')
  const reviewBody = readFileSync(resolve(process.cwd(), 'app/components/reviews/WeeklyReviewBody.vue'), 'utf8')
  const settings = readFileSync(resolve(process.cwd(), 'app/components/reminders/RemindersSettingsCard.vue'), 'utf8')
  const mobileSettings = readFileSync(resolve(process.cwd(), 'app/pages/app/settings/[section].vue'), 'utf8')
  const nativePlugin = readFileSync(resolve(process.cwd(), 'app/plugins/capacitor-native.client.ts'), 'utf8')
  const reminderState = readFileSync(resolve(process.cwd(), 'app/composables/useReminders.ts'), 'utf8')
  const contextualOffer = readFileSync(resolve(process.cwd(), 'app/composables/useContextualReminderOffer.ts'), 'utf8')
  const journalPage = readFileSync(resolve(process.cwd(), 'app/pages/app/journal.vue'), 'utf8')
  const storyPage = readFileSync(resolve(process.cwd(), 'app/pages/app/story.vue'), 'utf8')
  const scheduler = readFileSync(resolve(process.cwd(), 'server/utils/reminderScheduler.ts'), 'utf8')
  const reviewApi = readFileSync(resolve(process.cwd(), 'server/api/reviews/weekly/index.get.ts'), 'utf8')

  for (const handler of [weeklyReviewHandler, weeklyReviewSummaryHandler, weeklyReflectionHandler, weeklyHistorySeenHandler]) {
    assert.equal(typeof handler, 'function')
  }

  assert.match(reviewPage, /await useAsyncData/)
  assert.match(reviewPage, /MobileFullscreenHeader/)
  assert.match(reviewPage, /MobileScrollSurface/)
  assert.match(reviewPage, /onBeforeRouteLeave/)
  assert.match(reviewBody, /No entries for this week yet\./)
  assert.match(reviewBody, /maxlength="1000"/)
  assert.match(reviewBody, /whitespace-pre-wrap/)
  assert.doesNotMatch(reviewBody, /(?:^|\s)h-\d+[^\n]*\{\{ item\.(?:title|description)/)

  assert.match(settings, /only an installed mobile app with notification permission receives them/)
  assert.match(settings, /requestAndRegisterPushDevice\(\)/)
  assert.ok(settings.indexOf('requestAndRegisterPushDevice()') < settings.indexOf('updateSettings({ deliveryOptIn: enabled })'))
  assert.match(settings, />Paused on Free</)
  assert.match(settings, />Off</)
  assert.match(mobileSettings, /Unavailable in this build/)
  assert.match(mobileSettings, /Permission needed/)
  assert.doesNotMatch(mobileSettings, /setNotificationsEnabled\(true\)/)

  const authCheck = nativePlugin.indexOf('if (!sessionResult.session)')
  const openedGuard = nativePlugin.indexOf('if (openedOccurrences.has(data.occurrenceId))')
  assert.ok(authCheck >= 0 && openedGuard > authCheck, 'cold-auth taps must remain replayable after sign-in')
  assert.match(nativePlugin, /observedOccurrences\.clear\(\)/)
  assert.match(nativePlugin, /reportedOpenedOccurrences\.clear\(\)/)
  assert.match(nativePlugin, /openedOccurrences\.clear\(\)/)
  assert.match(nativePlugin, /observedOccurrences\.delete\(parsed\.data\.occurrenceId\)/)
  assert.match(nativePlugin, /reportedOpenedOccurrences\.delete\(data\.occurrenceId\)/)
  assert.match(nativePlugin, /openedOccurrences\.delete\(data\.occurrenceId\)/)
  assert.match(nativePlugin, /data\.routeVersion === 1 && !status/)
  assert.match(reminderState, /ownerUserId\.value !== initialUserId/)
  assert.match(reminderState, /resetReminderState\(\)/)
  assert.match(contextualOffer, /nativeCapabilities\.isNative\(\)/)
  assert.match(contextualOffer, /contextualOfferState !== 'available'/)
  assert.match(contextualOffer, /\/api\/reminders\/contextual-offer\/claim/)
  assert.doesNotMatch(contextualOffer, /requestAndRegisterPushDevice/)
  assert.match(journalPage, /contextualReminderOffer\.checkAfterMeaningfulAction\(\)/)
  assert.match(storyPage, /contextualReminderOffer\.checkAfterMeaningfulAction\(\)/)
  assert.match(scheduler, /reserveReminderSubmission\(row\.id, row\.leaseToken!, now\)/)
  assert.equal((scheduler.match(/reminderSender\(/g) ?? []).length, 1,
    'all categories must pass through the shared submission reservation before transport')
  assert.match(reviewApi, /const peek = query\.peek === '1' \|\| demo/)

  for (const relative of [
    'app/components/app/OptionsModal.vue',
    'app/components/mobile/MobileAppShell.vue',
    'app/components/reminders/RemindersSettingsCard.vue',
    'app/components/reviews/WeeklyReviewBody.vue',
    'app/components/reviews/WeeklyReviewRow.vue',
    'app/pages/app/index.vue',
    'app/pages/app/journal.vue',
    'app/pages/app/review.vue',
    'app/pages/app/settings/[section].vue',
    'app/pages/app/settings/index.vue',
    'app/pages/app/story.vue'
  ]) {
    const filename = resolve(process.cwd(), relative)
    const parsed = parseVueSfc(readFileSync(filename, 'utf8'), { filename })
    assert.deepEqual(parsed.errors, [], `${relative} SFC parse errors`)
    if (parsed.descriptor.scriptSetup) assert.doesNotThrow(() => compileScript(parsed.descriptor, { id: relative }))
    if (parsed.descriptor.template) {
      const compiled = compileTemplate({
        id: relative,
        filename,
        source: parsed.descriptor.template.content
      })
      assert.deepEqual(compiled.errors, [], `${relative} template compile errors`)
    }
  }
})
