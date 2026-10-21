import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'
import test from 'node:test'
import './notification-retention-client.test'
import './notification-media-runtime.test'
import { createEvent as createH3Event } from 'h3'
import { privateMediaResponse } from '../server/utils/privateMediaResponse'
import { compileScript, compileTemplate, parse as parseVueSfc } from 'vue/compiler-sfc'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { expectedSchema, expectedTriggersAndIndexes } from '../lib/database/schemaDefinition'
import * as schema from '../server/db/schema'
import { runNativeD1Batch } from '../lib/database/d1Batch'
import { setD1BatchExecutorForTesting, setDbClientForTesting } from '../server/db/client'
import {
  calculateNextDueUtc,
  localDateKey,
  reminderOccurrenceKey,
  reminderNotificationDataSchema,
  reminderNotificationBody,
  REMINDER_KINDS,
  reminderOutboxPayloadSchema,
  validateScheduleTime
} from '../lib/domain/reminders'
import { isHabitReminderActionable } from '../lib/domain/habitReminders'
import type { Habit, HabitEntry } from '../lib/domain/habits'
import { semanticJournalPlainText } from '../lib/domain/journal'
import { nextReactivationStage, reactivationDueUtc, reactivationOccurrenceKey, futureReturnReminderState } from '../lib/domain/retention'
import { isPushEligibleResurfacingCard, type ResurfacingCardPayload } from '../lib/domain/home'
import { sanitizeAnalyticsProperties } from '../lib/domain/analytics'
import {
  captureNotificationAttributedAction,
  cleanupRetentionOperationalState,
  hasRecentRetentionSourceExposure,
  processRetentionActivityIntents,
  recordRetentionActivity,
  recordRetentionActivityAfterCommit,
  recordRetentionSourceExposure,
  setRetentionActivityIntentRecorderForTesting
} from '../server/db/repositories/retentionActivity'
import { fetchResurfacingCard, invalidateHomeResurfacingCache } from '../server/db/repositories/home'
import {
  backfillMissingMemoriesSchedules,
  createReminderSchedule,
  deleteReminderSchedule,
  ensureReminderAccountSettings,
  getReminderSchedule,
  listReminderSchedules,
  updateReminderAccountSettings,
  updateReminderSchedule
} from '../server/db/repositories/reminders'
import { claimEntitlementRefresh, saveBillingEntitlement, syncBillingRuntimeProjection } from '../server/db/repositories/billing'
import { createHabit, createHabitEntry, deleteHabit, listHabitsForReminderDate, listHabitConfigVersions, listHabitEntriesBulkPage } from '../server/db/repositories/habits'
import { resolveHabitConfigForDate } from '../lib/domain/habitConfigHistory'
import { createEvent, createPhase, updateEvent, updatePhase } from '../server/db/repositories/story'
import { habitEntryMutationChangesReport, habitEntryMutationIncludesReport } from '../lib/domain/habits'
import { upsertPushDeviceToken } from '../server/db/repositories/pushDeviceTokens'
import { evaluateAndDispatchReminders, setReminderSenderForTesting } from '../server/utils/reminderScheduler'
import { reserveReminderSubmission, recoverUnknownReminderSubmissions } from '../server/db/repositories/reminderDelivery'
import notificationResolverHandler from '../server/api/notifications/occurrences/[id].get'
import notificationObservationHandler from '../server/api/notifications/occurrences/[id]/observe.post'
import { setSupabaseServerAuthForTesting } from './support/supabase-server'
import { setRuntimeConfigForTesting } from './support/nuxt-imports'
import { accountExportDataSchema, ACCOUNT_EXPORT_SCHEMA_VERSION } from '../lib/domain/accountExport'
import { accountExportDataChunks } from '../server/db/repositories/accountExports'
import { ACCOUNT_DELETION_DATABASE_TABLES } from '../server/utils/accountDeletionJobs'
import { upsertDayEntryWithOutcome } from '../server/db/repositories/appData'
import { authorizedReminderPreview, reminderPreviewUrl, resolveReminderPreview, signReminderPreview, verifyReminderPreview } from '../server/utils/reminderMediaPreview'
import reminderPreviewHandler from '../server/api/notifications/preview/[token].get'
import { sentryRouteTemplate } from '../lib/observability/sentry-scrub'

async function setup() {
  setRuntimeConfigForTesting({
    hubRemoteDev: {},
    public: {
      appEnv: 'test',
      webOrigin: 'http://app.example.test',
      analytics: { enabled: true },
      posthog: { publicKey: 'phc_test', host: 'https://us.i.posthog.com' }
    }
  })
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
    binding,
    close() {
      if (previousQuota === undefined) delete process.env.NUXT_BILLING_QUOTA_ENFORCEMENT
      else process.env.NUXT_BILLING_QUOTA_ENFORCEMENT = previousQuota
      setDbClientForTesting(null)
      setD1BatchExecutorForTesting(null)
      setSupabaseServerAuthForTesting(null)
      setRuntimeConfigForTesting(null)
      setRetentionActivityIntentRecorderForTesting(null)
      client.close()
    }
  }
}

async function allowAnalytics(
  db: Awaited<ReturnType<typeof setup>>,
  userId: string,
  now = new Date('2026-09-13T00:00:00.000Z')
) {
  const stamp = now.toISOString()
  await db.client.execute({
    sql: `INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
      VALUES (?,'active',0,?,?)`,
    args: [userId, stamp, stamp]
  })
  await db.client.execute({
    sql: `INSERT INTO analytics_consent(user_id,state,revision,decided_at,source,created_at,updated_at)
      VALUES (?,'allowed',1,?,'account',?,?)`,
    args: [userId, stamp, stamp, stamp]
  })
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

test('notification defaults are initialized once without delivery consent and preserve later opt-outs', async () => {
  const db = await setup()
  try {
    const results = await Promise.all(Array.from({ length: 3 }, () => ensureReminderAccountSettings('new-account', 'Asia/Kolkata')))
    for (const settings of results) assert.deepEqual({ delivery: settings.deliveryOptIn, returns: settings.reactivationEnabled,
      previews: settings.photoPreviewsEnabled }, { delivery: false, returns: true, previews: true })
    const schedules = await listReminderSchedules('new-account')
    assert.deepEqual(schedules.map(row => [row.kind, row.time, row.enabled]).sort(), [['checkin', '20:30', false], ['resurfacing', '09:00', true]])
    const memories = schedules.find(row => row.kind === 'resurfacing')!
    await updateReminderAccountSettings('new-account', { photoPreviewsEnabled: false })
    await updateReminderSchedule('new-account', memories.id, { enabled: false, time: '10:30' })
    await ensureReminderAccountSettings('new-account')
    assert.equal((await ensureReminderAccountSettings('new-account')).photoPreviewsEnabled, false)
    assert.deepEqual((await listReminderSchedules('new-account')).filter(row => row.kind === 'resurfacing').map(row => [row.time, row.enabled]), [['10:30', false]])
    await assert.rejects(deleteReminderSchedule('new-account', memories.id), /cannot be deleted/)
    await enableAccount(db, 'existing-account')
    const existing = await ensureReminderAccountSettings('existing-account')
    assert.equal(existing.reactivationEnabled, false)
    assert.deepEqual((await listReminderSchedules('existing-account')).map(row => [row.kind,row.enabled]), [['checkin',false]])

    // An iPhone ("Asia/Kolkata") and an Android phone ("Asia/Calcutta") in one zone must not keep re-saving it:
    // each change advances every schedule revision and cancels queued reminders.
    const revisions = async () => (await listReminderSchedules('new-account')).map(row => row.revision).join(',')
    const before = await revisions()
    assert.equal((await ensureReminderAccountSettings('new-account', 'Asia/Calcutta')).timezone, 'Asia/Kolkata')
    assert.equal(await revisions(), before)
  } finally { db.close() }
})

test('Memories backfill is concurrent-safe, timezone-aware and preserves consent and disabled schedules', async () => {
  const db = await setup(), now = new Date('2026-03-07T15:00:00.000Z'), stamp = now.toISOString()
  try {
    for (const [userId, timezone, state] of [
      ['missing-india', 'Asia/Kolkata', 'active'],
      ['missing-us', 'America/New_York', 'active'],
      ['opted-out', 'UTC', 'active'],
      ['deleting', 'UTC', 'deleting']
    ]) {
      await enableAccount(db, userId!)
      await db.client.execute({ sql: 'UPDATE reminder_account_settings SET timezone=?,delivery_opt_in=0 WHERE user_id=?', args: [timezone!,userId!] })
      await db.client.execute({ sql: 'INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at) VALUES (?,?,0,?,?)', args: [userId!,state!,stamp,stamp] })
    }
    const disabled = await createReminderSchedule('opted-out', {
      kind: 'resurfacing', destination: 'home', time: '10:30', daysOfWeek: [0,1,2,3,4,5,6], timezone: 'UTC', enabled: false
    })
    const beforeSettings = (await db.client.execute('SELECT * FROM reminder_account_settings ORDER BY user_id')).rows
    await Promise.all([backfillMissingMemoriesSchedules(now), backfillMissingMemoriesSchedules(now)])
    assert.deepEqual((await listReminderSchedules('missing-india')).filter(row => row.kind === 'resurfacing').map(row => [row.enabled,row.time,row.timezone,row.nextDueUtc]),
      [[true,'09:00','Asia/Kolkata','2026-03-08T03:30:00.000Z']])
    assert.deepEqual((await listReminderSchedules('missing-us')).filter(row => row.kind === 'resurfacing').map(row => [row.enabled,row.timezone,row.nextDueUtc]),
      [[true,'America/New_York','2026-03-08T13:00:00.000Z']])
    assert.deepEqual((await listReminderSchedules('opted-out')).filter(row => row.kind === 'resurfacing'), [disabled])
    assert.deepEqual(await listReminderSchedules('deleting'), [])
    assert.deepEqual((await db.client.execute('SELECT * FROM reminder_account_settings ORDER BY user_id')).rows, beforeSettings)
    assert.equal((await backfillMissingMemoriesSchedules(now)).processed, 0)
    await assert.rejects(deleteReminderSchedule('missing-india', (await listReminderSchedules('missing-india')).find(row => row.kind === 'resurfacing')!.id), /cannot be deleted/)
    await ensureReminderAccountSettings('missing-india')
    assert.equal((await listReminderSchedules('missing-india')).filter(row => row.kind === 'resurfacing').length, 1)
  } finally { db.close() }
})

test('Check-in is a disabled singleton on both plans with editable names and weekdays', async () => {
  const db = await setup()
  try {
    for (const userId of ['free-checkin', 'pro-checkin']) {
      await enableAccount(db, userId)
      if (userId === 'pro-checkin') await grantProjectedPro(db, userId)
      await Promise.all([ensureReminderAccountSettings(userId), ensureReminderAccountSettings(userId)])
      const initial = (await listReminderSchedules(userId)).find(row => row.kind === 'checkin')!
      assert.equal(initial.enabled, false)
      assert.equal(initial.time, '20:30')
      const edited = await updateReminderSchedule(userId, initial.id, {
        title: 'Evening reflection', daysOfWeek: [1,3,5], enabled: true, expectedRevision: initial.revision
      }, { now: new Date('2026-09-13T12:00:00Z') })
      assert.equal(edited.title, 'Evening reflection')
      assert.deepEqual(edited.daysOfWeek, [1,3,5])
      assert.equal(edited.nextDueUtc, '2026-09-14T20:30:00.000Z')
      await ensureReminderAccountSettings(userId)
      assert.deepEqual((await listReminderSchedules(userId)).find(row => row.id === initial.id), edited)
      await assert.rejects(deleteReminderSchedule(userId, initial.id), /cannot be deleted/)
      await assert.rejects(createReminderSchedule(userId, {kind:'checkin',time:'19:00',daysOfWeek:[0],timezone:'UTC'}), (error:any) => error.statusCode === 409)
      await assert.rejects(db.client.execute({sql: `INSERT INTO reminder_schedules
        SELECT 'duplicate-'||id,user_id,kind,habit_id,title,destination,time,days_of_week,habit_reminder_mode,timezone,
          enabled,paused_due_to_downgrade,revision,next_due_utc,last_delivered_at,created_at,updated_at
        FROM reminder_schedules WHERE id=?`,args:[initial.id]}), /reminder_already_exists|UNIQUE/)
    }
  } finally { db.close() }
})

test('return clock consumes elapsed calendar stages and keeps day zero separate from ordinary cycles', () => {
  const baselineAt = '2026-09-01T10:00:00.000Z'
  const initial = { baselineAt, completedStage: 0, firstNativeSeenAt: baselineAt, lastForegroundAt: baselineAt }
  assert.equal(futureReturnReminderState(initial, 'UTC', new Date(baselineAt)).nextDueUtc, '2026-09-01T20:30:00.000Z')
  const skipped = futureReturnReminderState({ ...initial, lastForegroundAt: '2026-09-01T19:00:00.000Z' }, 'UTC', new Date('2026-09-01T19:00:00Z'))
  assert.equal(skipped.nextDueUtc, '2026-09-02T20:30:00.000Z')
  assert.ok(skipped.dayZeroHandledAt)
  assert.equal(futureReturnReminderState({ ...initial, completedStage: 7, dayZeroHandledAt: baselineAt }, 'UTC',
    new Date('2026-09-11T12:00:00Z')).nextDueUtc, '2026-09-15T20:30:00.000Z')
  assert.equal(futureReturnReminderState({ ...initial, completedStage: 30, dayZeroHandledAt: baselineAt }, 'UTC',
    new Date('2026-10-15T12:00:00Z')).nextDueUtc, null)
  assert.equal(reactivationOccurrenceKey('same-account', 1, 0), reactivationOccurrenceKey('same-account', 9, 0))
  const dstBaseline = new Date('2026-03-07T15:00:00Z')
  assert.equal(reactivationDueUtc(dstBaseline, 'America/New_York', '20:30', 1), '2026-03-09T00:30:00.000Z')
})

test('concurrent native visits preserve the first anchor and latest activity, including short midnight resumes', async () => {
  const db = await setup()
  try {
    await ensureReminderAccountSettings('concurrent-native')
    await Promise.all([
      recordRetentionActivity('concurrent-native', { foreground: true, nativeForeground: true, now: new Date('2026-09-01T10:00:00Z') }),
      recordRetentionActivity('concurrent-native', { foreground: true, nativeForeground: true, now: new Date('2026-09-01T10:01:00Z') })
    ])
    const state = (await db.client.execute("SELECT first_native_seen_at,baseline_at,next_due_utc FROM retention_activity_state WHERE user_id='concurrent-native'")).rows[0]!
    assert.ok(['2026-09-01T10:00:00.000Z', '2026-09-01T10:01:00.000Z'].includes(String(state.first_native_seen_at)))
    assert.equal(state.baseline_at, '2026-09-01T10:01:00.000Z')
    assert.equal(state.next_due_utc, '2026-09-01T20:30:00.000Z')
    await recordRetentionActivity('concurrent-native', { foreground: true, now: new Date('2026-09-01T23:59:00Z') })
    await recordRetentionActivity('concurrent-native', { foreground: true, now: new Date('2026-09-02T00:01:00Z') })
    assert.equal((await db.client.execute("SELECT next_due_utc FROM retention_activity_state WHERE user_id='concurrent-native'")).rows[0]!.next_due_utc,
      '2026-09-03T20:30:00.000Z')
  } finally { db.close() }
})

test('day zero skips saved actions and late consent permanently without disabling future return stages', async () => {
  const prior = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    let sends = 0
    setReminderSenderForTesting((async () => { sends++; return { ok: true, name: 'accepted' } }) as any)
    for (const userId of ['saved-onboarding', 'late-consent']) {
      await ensureReminderAccountSettings(userId)
      await upsertPushDeviceToken(userId, { deviceId: userId, fcmToken: `${userId}-token`, platform: 'ios', routingVersion: 2 })
      await recordRetentionActivity(userId, { foreground: true, nativeForeground: true, now: new Date('2026-09-01T10:00:00Z') })
    }
    await updateReminderAccountSettings('saved-onboarding', { deliveryOptIn: true }, { now: new Date('2026-09-01T10:01:00Z') })
    await recordRetentionActivity('saved-onboarding', { actionKind: 'media', now: new Date('2026-09-01T10:02:00Z') })
    await evaluateAndDispatchReminders(undefined, new Date('2026-09-01T20:30:00Z'))
    assert.equal(sends, 0)
    await updateReminderAccountSettings('late-consent', { deliveryOptIn: true }, { now: new Date('2026-09-01T21:00:00Z') })
    await evaluateAndDispatchReminders(undefined, new Date('2026-09-01T21:00:00Z'))
    assert.equal(sends, 0)
    await evaluateAndDispatchReminders(undefined, new Date('2026-09-02T20:30:00Z'))
    assert.equal(sends, 2)
    assert.equal((await db.client.execute("SELECT count(*) AS n FROM reminder_delivery_outbox WHERE json_extract(payload,'$.reactivationStage')=0")).rows[0]!.n, 0)
  } finally {
    setReminderSenderForTesting(null)
    if (prior === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = prior
    db.close()
  }
})

test('thumbnail signatures are bounded, expiring, domain-separated and scrubbed from telemetry', async () => {
  const now = new Date(), secret = 'test-notification-secret-32-characters-long'
  const claims = { v: 1 as const, occurrenceId: crypto.randomUUID(), mediaId: 'opaque-photo', expires: now.getTime() + 60_000 }
  const token = await signReminderPreview(claims, secret)
  const { createHmac } = await import('node:crypto')
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url')
  const legacyToken = `${body}.${createHmac('sha256', secret).update('all-my-days:notification-thumbnail:v1:' + body).digest('base64url')}`
  assert.equal(token, legacyToken, 'Web Crypto must preserve capabilities minted with Node crypto')
  assert.deepEqual(await verifyReminderPreview(legacyToken, secret, now), claims)
  assert.equal(await verifyReminderPreview(token, secret + 'different', now), null)
  assert.equal(await verifyReminderPreview(`x${token}`, secret, now), null)
  assert.equal(await verifyReminderPreview(token, secret, new Date(claims.expires)), null)
  assert.equal(await verifyReminderPreview(await signReminderPreview({ ...claims, expires: now.getTime() + 3_600_001 }, secret), secret, now), null)
  assert.equal(await verifyReminderPreview('x'.repeat(1025), secret, now), null)
  assert.equal(sentryRouteTemplate(`https://app.test/api/notifications/preview/${token}`), '/api/notifications/preview/[capability]')
})

test('native rich-media wiring embeds the extension and declares the device-qualified capability (1, T0036)', () => {
  const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8')
  const cli = createRequire(require.resolve('@capacitor/cli/package.json'))
  const plist = cli('plist')
  const extensionInfo = plist.parse(read('ios/App/NotificationService/Info.plist'))
  const appInfo = plist.parse(read('ios/App/App/Info.plist'))
  assert.equal(extensionInfo.NSExtension.NSExtensionPointIdentifier, 'com.apple.usernotifications.service')
  assert.equal(extensionInfo.ReminderPreviewOrigin, appInfo.ReminderPreviewOrigin)
  assert.equal(appInfo.ReminderMediaVersion, '$(REMINDER_MEDIA_VERSION)')
  const project = read('ios/App/App.xcodeproj/project.pbxproj')
  assert.match(project, /NotificationService\.appex in Embed App Extensions/)
  assert.match(project, /PBXTargetDependency; target = 360000000000000000000008/)
  assert.match(project, /NotificationService\.swift in Sources/)
  assert.match(project, /APPLICATION_EXTENSION_API_ONLY = YES/)
  assert.match(project, /REMINDER_MEDIA_VERSION = 1/)
  const extension = read('ios/App/NotificationService/NotificationService.swift')
  assert.match(extension, /completion = nil/)
  assert.match(extension, /willPerformHTTPRedirection/)
  assert.match(extension, /completionHandler\(nil\)/)
  assert.match(extension, /serviceExtensionTimeWillExpire/)
  assert.match(extension, /httpCookieStorage = nil/)
  assert.match(extension, /maxBytes = 1_000_000/)
  assert.match(read('android/app/src/main/java/co/allmydays/app/NativeConfigPlugin.java'), /BuildConfig\.NOTIFICATION_MEDIA_VERSION/)
  assert.match(read('android/app/build.gradle'), /reminderMediaQualified'\) == 'false' \? "0" : "1"/)
  assert.match(read('app/composables/useNativeCapabilities.ts'), /notificationMediaVersion: capabilities\?\.notificationMediaVersion === 1 \? 1 : 0/)
})

test('empty native account receives day zero and the full bounded cadence without reinstall replay', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const userId = 'empty-native', firstVisit = new Date('2026-09-01T10:00:00Z')
    await ensureReminderAccountSettings(userId, 'UTC')
    await db.client.execute({ sql: 'UPDATE reminder_account_settings SET delivery_opt_in=1 WHERE user_id=?', args: [userId] })
    await upsertPushDeviceToken(userId, { deviceId: 'empty-native-device', fcmToken: 'empty-native-token', platform: 'ios', routingVersion: 2 })
    await recordRetentionActivity(userId, { foreground: true, nativeForeground: true, now: firstVisit })
    const messages: any[] = []
    setReminderSenderForTesting((async (_event: unknown, message: any) => { messages.push(message); return { ok: true, name: 'accepted' } }) as any)
    for (const stage of [0, 1, 3, 5, 7, 14, 30] as const) {
      const due = new Date(reactivationDueUtc(firstVisit, 'UTC', '20:30', stage))
      assert.equal((await evaluateAndDispatchReminders(undefined, due)).accepted, 1, `stage ${stage}`)
      assert.equal((await evaluateAndDispatchReminders(undefined, due)).accepted, 0, `stage ${stage} replay`)
    }
    assert.equal(messages.length, 7)
    assert.equal((await db.client.execute("SELECT last_action_at,next_due_utc,completed_stage FROM retention_activity_state WHERE user_id='empty-native'")).rows[0]!.next_due_utc, null)
    assert.equal((await evaluateAndDispatchReminders(undefined, new Date('2026-10-05T20:30:00Z'))).accepted, 0)
    await recordRetentionActivity(userId, { foreground: true, nativeForeground: true, now: new Date('2026-10-06T10:00:00Z') })
    const resumed = (await db.client.execute("SELECT first_native_seen_at,next_due_utc FROM retention_activity_state WHERE user_id='empty-native'")).rows[0]!
    assert.equal(resumed.first_native_seen_at, firstVisit.toISOString())
    assert.equal(resumed.next_due_utc, '2026-10-07T20:30:00.000Z')
    assert.equal((await db.client.execute("SELECT count(*) AS n FROM reminder_delivery_outbox WHERE occurrence_key='reactivation:empty-native:onboarding'")).rows[0]!.n, 1)
  } finally {
    setReminderSenderForTesting(null)
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = previous
    db.close()
  }
})

test('explicit schedules can send more than three times a day at intervals shorter than an hour', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const userId = 'explicit-times'
    await enableAccount(db, userId)
    await grantProjectedPro(db, userId)
    let sends = 0
    setReminderSenderForTesting((async () => { sends += 1; return { ok: true, name: 'accepted' } }) as any)
    for (const time of ['09:00', '09:15', '09:30', '09:45']) {
      const due = new Date(`2026-09-08T${time}:00Z`)
      const habit = await createHabit(userId, dailyHabit(`Habit at ${time}`))
      assert.ok(habit)
      await dueSchedule(db, userId, { kind: 'habit', habitId:habit.id, destination:'habits', time, timezone: 'UTC', daysOfWeek: [2] }, due)
      assert.equal((await evaluateAndDispatchReminders(undefined, due)).accepted, 1, time)
    }
    assert.equal(sends, 4)
  } finally {
    setReminderSenderForTesting(null)
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = previous
    db.close()
  }
})

test('habit reminder modes cover minimums, limits, checkbox reports and all measured categories', () => {
  const stamp = '2026-09-07T00:00:00.000Z'
  const config = (patch: Partial<NonNullable<Habit['currentConfig']>> = {}): Habit => ({
    id: 'habit', title: 'Goal', startDate: '2026-09-07', endDate: null,
    missedEntryMode: 'neutral', sortOrder: 0, createdAt: stamp, updatedAt: stamp,
    archivedAt: null, archivePeriods: [], hasEntries: false,
    currentConfig: { id: 'config', habitId: 'habit', effectiveFrom: '2026-09-07',
      trackingMode: 'boolean', direction: 'at-least',
      boolean: { count: 3, oncePerDay: true, interval: 1, unit: 'week' }, measured: null,
      createdAt: stamp, updatedAt: stamp, ...patch }
  })
  const entry = (date: string, values: Partial<HabitEntry> = {}): HabitEntry => ({
    id: date, habitId: 'habit', entryDate: date, valueCount: null, valueNumber: null,
    valueParts: null, note: null, createdAt: stamp, updatedAt: stamp, ...values
  })
  const eligible = (habit: Habit, entries: HabitEntry[], date: string) =>
    (['selected_days', 'when_due'] as const).map(mode => isHabitReminderActionable(habit, entries, date, mode, { weekStartsOn: 1 }))
  const weeklyChecks = config()
  assert.deepEqual(eligible(weeklyChecks, [], '2026-09-07'), [true, false])
  assert.deepEqual(eligible(weeklyChecks, [], '2026-09-11'), [true, true])
  assert.deepEqual(eligible(weeklyChecks, [entry('2026-09-11', { valueCount: 0 })], '2026-09-11'), [false, false])
  assert.deepEqual(eligible(weeklyChecks, [entry('2026-09-07', { valueCount: 3 })], '2026-09-11'), [false, false])
  const count = config({ boolean: { count: 3, oncePerDay: false, interval: 1, unit: 'day' } })
  assert.deepEqual(eligible(count, [entry('2026-09-07', { valueCount: 2 })], '2026-09-07'), [true, true])
  assert.deepEqual(eligible(count, [entry('2026-09-07', { valueCount: 3 })], '2026-09-07'), [false, false])
  const everyThreeDays = config({ boolean: { count: 1, oncePerDay: false, interval: 3, unit: 'day' } })
  assert.deepEqual(eligible(everyThreeDays, [], '2026-09-07'), [true, false])
  assert.deepEqual(eligible(everyThreeDays, [], '2026-09-09'), [true, true])
  for (const category of ['time', 'distance', 'volume', 'weight', 'energy', 'money', 'count'] as const) {
    for (const unit of ['week', 'month'] as const) {
      const measured = config({ trackingMode: 'measured', boolean: null,
        measured: { category, goalValue: 3, everyCount: 3, timeFormat: 'minutes', cadenceInterval: 1, cadenceUnit: unit } })
      const report = category === 'count' ? { valueCount: 2 } : { valueNumber: 2 }
      const complete = category === 'count' ? { valueCount: 3 } : { valueNumber: 3 }
      const end = unit === 'week' ? '2026-09-13' : '2026-09-30'
      assert.deepEqual(eligible(measured, [], '2026-09-07'), [true, false], `${category}/${unit} early`)
      assert.deepEqual(eligible(measured, [entry(end, report)], end), [true, true], `${category}/${unit} partial`)
      assert.deepEqual(eligible(measured, [entry(end, complete)], end), [false, false], `${category}/${unit} complete`)
      const limit = { ...measured, currentConfig: { ...measured.currentConfig!, direction: 'at-most' as const } }
      assert.deepEqual(eligible(limit, [], '2026-09-07'), [true, false], `${category}/${unit} limit early`)
      assert.deepEqual(eligible(limit, [entry('2026-09-07', report)], '2026-09-08')[0], true, `${category}/${unit} prior report`)
      assert.deepEqual(eligible(limit, [entry(end, report)], end), [false, false], `${category}/${unit} limit logged`)
      assert.deepEqual(eligible(limit, [], end), [true, true], `${category}/${unit} limit end`)
    }
  }
  const avoidance = config({ direction: 'at-most', boolean: { count: 1, oncePerDay: true, interval: 1, unit: 'day' } })
  assert.deepEqual(eligible(avoidance, [], '2026-09-07'), [true, true])
  for (const valueCount of [0, 1]) assert.deepEqual(eligible(avoidance, [entry('2026-09-07', { valueCount })], '2026-09-07'), [false, false])
  const missingGoal = config({ trackingMode: 'measured', boolean: null,
    measured: { category: 'count', cadenceInterval: 1, cadenceUnit: 'day' } })
  assert.deepEqual(eligible(missingGoal, [], '2026-09-07'), [false, false])
  for (const inactive of [
    { ...weeklyChecks, startDate: '2026-09-08' },
    { ...weeklyChecks, endDate: '2026-09-06' },
    { ...weeklyChecks, archivedAt: stamp }
  ]) assert.deepEqual(eligible(inactive, [], '2026-09-07'), [false, false])
})

test('the due filter preserves selected weekdays, fences edits and follows account time-zone changes', async () => {
  const db = await setup()
  try {
    const userId = 'mode-editor', now = new Date('2026-09-08T20:31:00Z')
    await enableAccount(db, userId)
    const habit = await createHabit(userId, dailyHabit('Mode'))
    const schedule = await createReminderSchedule(userId, { kind: 'habit', habitId: habit!.id,
      time: '20:30', daysOfWeek: [1], timezone: 'UTC', enabled: true })
    assert.equal(schedule.habitReminderMode, 'selected_days')
    const dueOnly = await updateReminderSchedule(userId, schedule.id,
      { expectedRevision: schedule.revision, habitReminderMode: 'when_due' }, { now })
    assert.equal(dueOnly.nextDueUtc, '2026-09-14T20:30:00.000Z')
    assert.deepEqual(dueOnly.daysOfWeek, [1])
    await assert.rejects(updateReminderSchedule(userId, schedule.id,
      { expectedRevision: schedule.revision, habitReminderMode: 'selected_days' }), /changed elsewhere/)
    await updateReminderAccountSettings(userId, { timezone: 'Asia/Kolkata' }, { now })
    const changed = (await listReminderSchedules(userId)).find(row => row.id === schedule.id)!
    assert.equal(changed.nextDueUtc, '2026-09-14T15:00:00.000Z')
    assert.equal(changed.habitReminderMode, 'when_due')
    const selected = await updateReminderSchedule(userId, schedule.id,
      { expectedRevision: changed.revision, habitReminderMode: 'selected_days' }, { now })
    assert.equal(selected.nextDueUtc, '2026-09-14T15:00:00.000Z')
    await assert.rejects(createReminderSchedule('other', { kind: 'checkin', time: '20:30',
      daysOfWeek: [0,1,2,3,4,5,6], timezone: 'UTC', habitReminderMode: 'when_due' }), /only for habit/)
    await db.client.execute({ sql: 'UPDATE habits SET archived_at=? WHERE id=?', args: [now.toISOString(), habit!.id] })
    await assert.rejects(db.client.execute({ sql: "UPDATE reminder_schedules SET habit_reminder_mode='when_due' WHERE id=?", args: [schedule.id] }), /habit_reminder_unavailable/)
  } finally { db.close() }
})

test('the due filter narrows eligibility and never sends on unselected weekdays', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const now = new Date('2026-09-08T20:30:00Z')
    const schedules = []
    for (const [userId, habitReminderMode, weekly, daysOfWeek] of [
      ['planned-weekly', 'selected_days', true, [2]], ['due-weekly', 'when_due', true, [2]],
      ['due-daily', 'when_due', false, [2]], ['due-off-day', 'when_due', false, [1]]
    ] as const) {
      await enableAccount(db, userId)
      const habit = await createHabit(userId, { ...dailyHabit(userId), config: {
        trackingMode: 'boolean', direction: 'at-least',
        boolean: { count: 1, oncePerDay: false, interval: 1, unit: weekly ? 'week' : 'day' }
      } })
      schedules.push(await dueSchedule(db, userId, { kind: 'habit', habitId: habit!.id,
        time: '20:30', daysOfWeek: [...daysOfWeek], habitReminderMode, timezone: 'UTC' }, now))
    }
    const tokens: string[] = []
    setReminderSenderForTesting((async (_event: unknown, message: any) => {
      tokens.push(message.token); return { ok: true, messageId: 'mode' }
    }) as any)
    assert.equal((await evaluateAndDispatchReminders(undefined, now)).accepted, 2)
    assert.deepEqual(tokens.sort(), ['due-daily-token', 'planned-weekly-token'])
    for (const schedule of schedules.filter(row => row.habitReminderMode === 'when_due')) {
      const current = (await listReminderSchedules(schedule.userId)).find(row => row.id === schedule.id)!
      assert.equal(current.nextDueUtc, schedule.userId === 'due-off-day'
        ? '2026-09-14T20:30:00.000Z' : '2026-09-15T20:30:00.000Z')
      assert.deepEqual(current.daysOfWeek, schedule.daysOfWeek)
    }
    assert.equal((await evaluateAndDispatchReminders(undefined, now)).accepted, 0)
  } finally {
    setReminderSenderForTesting(null)
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = previous
    db.close()
  }
})

test('due-filter migration preserves legacy daily behavior, consent, lifecycle guards and historical exports', async () => {
  const db = await setup()
  try {
    for (const userId of ['due', 'paused', 'archived', 'inactive', 'all', 'selected']) {
      await db.client.execute({ sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
        VALUES (?,'active',0,'2026-10-05T00:00:00.000Z','2026-10-05T00:00:00.000Z')`, args: [userId] })
      await enableAccount(db, userId)
      const habit = await createHabit(userId, dailyHabit(userId))
      const schedule = await createReminderSchedule(userId, { kind: 'habit', habitId: habit!.id,
        habitReminderMode: userId === 'selected' ? 'selected_days' : 'when_due',
        time: '20:30', daysOfWeek: userId === 'all' ? [0,1,2,3,4,5,6] : [1,3], timezone: 'UTC', enabled: true })
      if (userId === 'paused') await db.client.execute({
        sql: 'UPDATE reminder_schedules SET enabled=0,paused_due_to_downgrade=1 WHERE id=?', args: [schedule.id] })
      if (userId === 'archived') await db.client.execute({
        sql: 'UPDATE habits SET archived_at=? WHERE id=?', args: ['2026-10-05T00:00:00.000Z', habit!.id] })
      if (userId === 'inactive') await db.client.execute("UPDATE account_lifecycle SET state='deleting' WHERE user_id='inactive'")
    }
    const stamp = '2026-10-05T00:00:00.000Z'
    await db.client.executeMultiple(`INSERT INTO account_export_jobs
      (id,user_id,request_key,state,phase,snapshot_cursor_json,generated_at,created_at,updated_at)
      VALUES ('partial','due','partial','preparing','archive','{"document":"data"}','${stamp}','${stamp}','${stamp}'),
      ('ready','due','ready','ready','archive',NULL,'${stamp}','${stamp}','${stamp}');`)
    const before = (await db.client.execute('SELECT * FROM reminder_schedules ORDER BY user_id')).rows
    const consent = (await db.client.execute('SELECT * FROM reminder_account_settings ORDER BY user_id')).rows
    const ready = (await db.client.execute("SELECT * FROM account_export_jobs WHERE id='ready'")).rows
    const objects = "SELECT name,type,sql FROM sqlite_master WHERE tbl_name='reminder_schedules' AND type IN ('index','trigger') ORDER BY name"
    const guards = (await db.client.execute(objects)).rows.map(row => ({ ...row, sql: String(row.sql).replace(/\s+/g, '').toLowerCase() }))
    await db.client.executeMultiple(readFileSync(resolve(process.cwd(), 'server/db/migrations/0047_habit_reminder_due_filter.sql'), 'utf8'))
    const after = (await db.client.execute('SELECT * FROM reminder_schedules ORDER BY user_id')).rows
    assert.deepEqual(after, before.map(row => row.kind !== 'habit' || row.user_id === 'all' || row.user_id === 'selected' ? row : {
      ...row, days_of_week: '[0,1,2,3,4,5,6]', revision: Number(row.revision) + 1,
      updated_at: after.find(updated => updated.id === row.id)!.updated_at
    }))
    assert.deepEqual((await db.client.execute('SELECT * FROM reminder_account_settings ORDER BY user_id')).rows, consent)
    assert.deepEqual((await db.client.execute("SELECT * FROM account_export_jobs WHERE id='ready'")).rows, ready)
    assert.deepEqual((await db.client.execute("SELECT state,phase,snapshot_cursor_json FROM account_export_jobs WHERE id='partial'")).rows[0], {
      state: 'preparing', phase: 'snapshot', snapshot_cursor_json: '{"document":"reset"}'
    })
    assert.deepEqual((await db.client.execute(objects)).rows.map(row => ({ ...row, sql: String(row.sql).replace(/\s+/g, '').toLowerCase() })), guards)
    await assert.rejects(db.client.execute("UPDATE reminder_schedules SET days_of_week='[1]' WHERE user_id='inactive'"), /account_inactive/)
    await assert.rejects(db.client.execute("UPDATE reminder_schedules SET days_of_week='[1]' WHERE user_id='archived'"), /habit_reminder_unavailable/)
    assert.deepEqual((await db.client.execute('PRAGMA foreign_key_check')).rows, [])
  } finally { db.close() }
})

async function enableAccount(db: Awaited<ReturnType<typeof setup>>, userId: string, options: { reactivation?: boolean } = {}) {
  // These pre-existing-account fixtures intentionally have no newly seeded schedule.
  await db.client.execute({ sql: `INSERT INTO reminder_account_settings
    (user_id,timezone,created_at,updated_at) VALUES (?,'UTC',?,?) ON CONFLICT DO NOTHING`,
    args: [userId, new Date().toISOString(), new Date().toISOString()] })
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
    source: 'web',
    status: 'active',
    productId: 'pro_annual',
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
  const schedule = await configureSchedule(userId, { ...input, enabled: true })
  await db.client.execute({ sql: 'UPDATE reminder_schedules SET next_due_utc=? WHERE id=?', args: [due.toISOString(), schedule.id] })
  return schedule
}

async function configureSchedule(userId: string, input: Parameters<typeof createReminderSchedule>[1]) {
  await ensureReminderAccountSettings(userId)
  const existing = input.kind === 'habit' ? null
    : (await listReminderSchedules(userId)).find(row => row.kind === input.kind)
  return existing
    ? await updateReminderSchedule(userId, existing.id, input)
    : await createReminderSchedule(userId, input)
}

async function insertPendingCheckin(
  db: Awaited<ReturnType<typeof setup>>,
  userId: string,
  now: Date,
  options: { expiresAt?: string } = {}
) {
  await enableAccount(db, userId)
  const schedule = await configureSchedule(userId, {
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
    sourceIdentity: null, categoryRef: null, activityGeneration: null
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

async function previewFixture(db: Awaited<ReturnType<typeof setup>>, now = new Date(), mediaKind: 'image' | 'video' = 'image') {
  const userId = 'photo-owner', stamp = now.toISOString()
  const localDay = localDateKey(now, 'UTC')
  const sourceDay = `${Number(localDay.slice(0, 4)) - 1}${localDay.slice(4)}`
  await enableAccount(db, userId)
  const pending = { occurrenceId: crypto.randomUUID(), schedule: await createReminderSchedule(userId, {
    kind: 'resurfacing', destination: 'journal', time: '09:00', daysOfWeek: [0,1,2,3,4,5,6], timezone: 'UTC', enabled: true
  }) }
  await allowAnalytics(db, userId, now)
  await db.client.execute("UPDATE reminder_account_settings SET photo_previews_enabled=1 WHERE user_id='photo-owner'")
  await db.client.execute("UPDATE push_device_tokens SET notification_media_version=1 WHERE user_id='photo-owner'")
  await db.client.execute({ sql: `INSERT INTO days(user_id,date,summary,journal_entry,color,created_at,updated_at)
    VALUES (?,?,'A memory','A meaningful day with enough remembered detail to make this moment worth revisiting together one year later.','none',?,?)`,
    args: [userId, sourceDay, stamp, stamp] })
  await db.client.execute({ sql: `INSERT INTO media(user_id,id,media_kind,original_fidelity,original_pathname,thumb_pathname,
    original_content_type,thumb_content_type,thumb_bytes,original_width,original_height,source,created_at,updated_at)
    VALUES (?,'photo',?,'source-preserved','photo/original','photo/preview',?,'image/jpeg',32,1200,900,'upload',?,?)`,
    args: [userId, mediaKind, mediaKind === 'video' ? 'video/mp4' : 'image/jpeg', stamp, stamp] })
  for (const role of ['original', 'preview']) {
    await db.client.execute({ sql: `INSERT INTO media_storage_objects(id,user_id,pathname,media_id,role,status,delete_attempts,created_at,updated_at)
      VALUES (?,?,?,'photo',?,'stored',0,?,?)`, args: [`photo-${role}`, userId, `photo/${role}`, role, stamp, stamp] })
  }
  await db.client.execute({ sql: `INSERT INTO day_media(user_id,day_date,media_id,sort_order,created_at) VALUES (?,?,'photo',0,?)`,
    args: [userId, sourceDay, stamp] })
  const card = await fetchResurfacingCard(userId, localDay)
  assert.ok(card)
  const payload = { version: 2, kind: 'resurfacing', destination: 'journal', localDate: localDay, targetDate: sourceDay,
    sourceKind: card.sourceKind, sourceIdentity: card.sourceId, opaqueRecordId: sourceDay, occurrenceId: pending.occurrenceId,
    scheduleRefs: [{ id: pending.schedule.id, revision: pending.schedule.revision }], resurfacingKey: card.resurfacingKey,
    categoryRef: null, activityGeneration: null }
  await db.client.execute({ sql: `INSERT INTO reminder_delivery_outbox
    (id,occurrence_key,schedule_id,schedule_revision,user_id,kind,local_day,resurfacing_key,due_utc,expires_at,target_device_id,status,next_attempt_at,payload,submitted_at,created_at,updated_at)
    VALUES (?,?,?,?,?,'resurfacing',?,?,?,?,'photo-owner-device','accepted',?,?,?,?,?)`,
    args: [pending.occurrenceId, pending.occurrenceId, pending.schedule.id, pending.schedule.revision, userId, localDay,
      card.resurfacingKey, stamp, new Date(now.getTime() + 15 * 60_000).toISOString(), stamp, JSON.stringify(payload), stamp, stamp, stamp] })
  const claims = { v: 1 as const, occurrenceId: pending.occurrenceId, mediaId: 'photo', expires: now.getTime() + 15 * 60_000 }
  setRuntimeConfigForTesting({ reminders: { richMediaEnabled: true, mediaSigningSecret: 'preview-test-secret-at-least-32-characters' },
    public: { webOrigin: 'https://app.example.test', appEnv: 'test' } })
  return { ...pending, userId, sourceDay, claims, now }
}

test('preview access is exact-source, revocable and bounded; supported delivery falls back to text safely', async () => {
  for (const mediaKind of ['image','video'] as const) {
    const db = await setup()
    try {
      const fixture = await previewFixture(db,new Date(),mediaKind)
      const { claims, now } = fixture
      assert.ok(await authorizedReminderPreview(claims, now))
      const url = await reminderPreviewUrl(claims.occurrenceId, { deviceId: 'photo-owner-device', notificationMediaVersion: 1 }, now)
      assert.ok(url)
      assert.ok(await resolveReminderPreview(url.split('/').pop()!, now))
      assert.equal(await reminderPreviewUrl(claims.occurrenceId, { deviceId: 'photo-owner-device', notificationMediaVersion: 0 }, now), null)
      assert.equal(await authorizedReminderPreview({ ...claims, mediaId: 'not-attached' }, now), null)
      for (const [disable, restore] of [
        ["UPDATE reminder_account_settings SET photo_previews_enabled=0 WHERE user_id='photo-owner'", "UPDATE reminder_account_settings SET photo_previews_enabled=1 WHERE user_id='photo-owner'"],
        ["UPDATE reminder_account_settings SET delivery_opt_in=0 WHERE user_id='photo-owner'", "UPDATE reminder_account_settings SET delivery_opt_in=1 WHERE user_id='photo-owner'"],
        ["UPDATE push_device_tokens SET enabled=0 WHERE user_id='photo-owner'", "UPDATE push_device_tokens SET enabled=1 WHERE user_id='photo-owner'"],
        ["UPDATE reminder_schedules SET enabled=0 WHERE user_id='photo-owner'", "UPDATE reminder_schedules SET enabled=1 WHERE user_id='photo-owner'"],
        ["UPDATE media SET thumb_bytes=1000001 WHERE user_id='photo-owner'", "UPDATE media SET thumb_bytes=32 WHERE user_id='photo-owner'"],
        ["UPDATE media SET thumb_bytes=NULL WHERE user_id='photo-owner'", "UPDATE media SET thumb_bytes=32 WHERE user_id='photo-owner'"],
        ["UPDATE media SET thumb_content_type='image/webp' WHERE user_id='photo-owner'", "UPDATE media SET thumb_content_type='image/jpeg' WHERE user_id='photo-owner'"],
        ["UPDATE reminder_delivery_outbox SET status='failed' WHERE user_id='photo-owner'", "UPDATE reminder_delivery_outbox SET status='accepted' WHERE user_id='photo-owner'"]
      ]) {
        await db.client.execute(disable)
        assert.equal(await authorizedReminderPreview(claims, now), null, disable)
        await db.client.execute(restore)
        assert.ok(await authorizedReminderPreview(claims, now), restore)
      }
      assert.equal(await authorizedReminderPreview(claims, new Date(claims.expires)), null)
      await db.client.execute({ sql: `INSERT INTO home_resurfacing_suppressions(user_id,scope,suppression_key,source_kind,source_id,for_date,created_at)
        VALUES ('photo-owner','source',?,'journal-day',?,?,?)`, args: [`journal-day:${fixture.sourceDay}`, fixture.sourceDay, localDateKey(now, 'UTC'), now.toISOString()] })
      assert.equal(await authorizedReminderPreview(claims, now), null)
      await db.client.execute("DELETE FROM home_resurfacing_suppressions WHERE user_id='photo-owner'")
      await db.client.execute("DELETE FROM day_media WHERE user_id='photo-owner'")
      assert.equal(await authorizedReminderPreview(claims, now), null, 'owning a photo does not authorize it for another source')
      await db.client.execute({ sql: "INSERT INTO day_media(user_id,day_date,media_id,sort_order,created_at) VALUES ('photo-owner',?,'photo',0,?)", args: [fixture.sourceDay, now.toISOString()] })
      await upsertPushDeviceToken('another-account', { deviceId: 'another-device', fcmToken: 'photo-owner-token', platform: 'ios', notificationMediaVersion: 1 })
      assert.equal(await authorizedReminderPreview(claims, now), null)
      await upsertPushDeviceToken('photo-owner', { deviceId: 'photo-owner-device', fcmToken: 'photo-owner-token', platform: 'ios', notificationMediaVersion: 1 })
      assert.ok(await authorizedReminderPreview(claims, now))
      await db.client.execute("UPDATE account_lifecycle SET state='deleting' WHERE user_id='photo-owner'")
      assert.equal(await authorizedReminderPreview(claims, now), null)
    } finally { db.close() }
    }
})

test('thumbnail endpoint streams only private bounded data and rechecks revocation after storage read', async () => {
  for (const mediaKind of ['image','video'] as const) {
    const db = await setup(), priorBucket = (globalThis as any).BLOB
    try {
      const fixture = await previewFixture(db,new Date(),mediaKind)
      const token = await signReminderPreview(fixture.claims, 'preview-test-secret-at-least-32-characters')
      const event = createH3Event({ method: 'GET', url: `/api/notifications/preview/${token}`, headers: {} } as any,
        { setHeader() {}, getHeader() {}, removeHeader() {} } as any)
      event.context.params = { token }
      let revoke = false
      ;(globalThis as any).BLOB = { get: async (path: string, options: any) => {
        assert.equal(path, 'photo/preview')
        assert.equal(options.range.length, 32)
        if (revoke) await db.client.execute("UPDATE reminder_account_settings SET photo_previews_enabled=0 WHERE user_id='photo-owner'")
        return { body: new Uint8Array(32), httpMetadata: { contentType: 'image/jpeg' } }
      } }
      const response = await reminderPreviewHandler(event) as Response
      assert.equal(response.headers.get('Cache-Control'), 'private, no-store')
      assert.equal(response.headers.get('Content-Length'), '32')
      assert.equal((await response.arrayBuffer()).byteLength, 32)
      assert.equal((await db.client.execute('SELECT count(*) AS n FROM retention_source_exposures')).rows[0]!.n, 0)
      revoke = true
      await assert.rejects(reminderPreviewHandler(event), (error: any) => error.statusCode === 404)
    } finally {
      if (priorBucket === undefined) delete (globalThis as any).BLOB
      else (globalThis as any).BLOB = priorBucket
      db.close()
    }
    }
})

test('cached media responses revalidate by ETag and serve a range only for the same representation', async () => {
  const priorBucket = (globalThis as any).BLOB
  const reads: Array<{ offset: number; length: number }> = []
  ;(globalThis as any).BLOB = { get: async (_path: string, options: any) => {
    reads.push(options.range)
    return { body: new Uint8Array(options.range.length), httpMetadata: { contentType: 'video/mp4' } }
  } }
  const respond = (headers: Record<string, string>, cacheSeconds?: number) => {
    const event = createH3Event({ method: 'GET', url: '/api/media/clip/display', headers } as any,
      { setHeader() {}, getHeader() {}, removeHeader() {} } as any)
    return privateMediaResponse(event, {
      pathname: 'users/u/media/clip/original.mp4', contentType: 'video/mp4', knownBytes: 100,
      mediaId: 'clip', userId: 'u', attachment: false, authorize: async () => true, cacheSeconds
    })
  }
  try {
    const full = await respond({}, 3600)
    const etag = full.headers.get('ETag')!
    assert.equal(etag, '"clip-100"')
    assert.equal(full.headers.get('Cache-Control'), 'private, max-age=3600')
    await full.arrayBuffer()
    assert.equal((await respond({ 'if-none-match': etag }, 3600)).status, 304)
    const ranged = await respond({ range: 'bytes=10-19', 'if-range': etag }, 3600)
    assert.equal(ranged.status, 206)
    assert.equal(ranged.headers.get('Content-Range'), 'bytes 10-19/100')
    await ranged.arrayBuffer()
    const stale = await respond({ range: 'bytes=10-19', 'if-range': '"other-100"' }, 3600)
    assert.equal(stale.status, 200, 'a mismatched If-Range gets the whole representation')
    await stale.arrayBuffer()
    const unsatisfiable = await respond({ range: 'bytes=500-' }, 3600)
    assert.equal(unsatisfiable.status, 416)
    assert.equal(unsatisfiable.headers.get('Cache-Control'), 'private, no-store')
    const uncached = await respond({ 'if-none-match': '"clip-100"' })
    assert.equal(uncached.status, 200, 'without opt-in there is no validator and no 304')
    assert.equal(uncached.headers.get('Cache-Control'), 'private, no-store')
    assert.equal(uncached.headers.get('ETag'), null)
    await uncached.arrayBuffer()
    assert.deepEqual(reads.map(read => [read.offset, read.length]), [[0, 100], [10, 10], [0, 100], [0, 100]])
  } finally {
    if (priorBucket === undefined) delete (globalThis as any).BLOB
    else (globalThis as any).BLOB = priorBucket
  }
})

test('dispatch attaches supported platform image fields only behind both preview and rollout gates', async () => {
  const prior = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  try {
    for (const mode of ['image', 'video', 'old-device', 'no-secret', 'rollout-off', 'unsupported-photo', 'unsupported-video'] as const) {
      const db = await setup()
      try {
        const now = new Date('2026-09-08T09:00:00Z'), fixture = await previewFixture(db, now, mode.includes('video') ? 'video' : 'image')
        await db.client.execute("UPDATE reminder_delivery_outbox SET submitted_at=NULL,status='pending' WHERE user_id='photo-owner'")
        if (mode === 'old-device') await db.client.execute("UPDATE push_device_tokens SET notification_media_version=0 WHERE user_id='photo-owner'")
        if (mode === 'unsupported-photo' || mode === 'unsupported-video') await db.client.execute("UPDATE media SET thumb_bytes=NULL WHERE user_id='photo-owner'")
        if (mode === 'no-secret' || mode === 'rollout-off') setRuntimeConfigForTesting({
          reminders: { richMediaEnabled: mode !== 'rollout-off', mediaSigningSecret: mode === 'no-secret' ? '' : 'preview-test-secret-at-least-32-characters' },
          public: { appEnv: 'test', webOrigin: 'https://app.example.test' }
        })
        const messages: any[] = []
        setReminderSenderForTesting((async (_event: unknown, message: any) => {
          messages.push(message)
          return { ok: true, name: 'accepted' }
        }) as any)
        const result = await evaluateAndDispatchReminders(undefined, now)
        assert.equal(result.accepted, 1, mode)
        assert.equal(messages.length, 1)
        assert.equal(messages[0].data.occurrenceId, fixture.occurrenceId)
        assert.equal(messages[0].android.notification.channelId, 'reminders', mode)
        assert.equal(messages[0].android.priority, 'HIGH')
        assert.equal(messages[0].apns.headers['apns-priority'], '10')
        assert.equal(messages[0].apns.headers['apns-push-type'], 'alert')
        if (mode === 'image' || mode === 'video') {
          assert.match(messages[0].android.notification.image, /^https:\/\/app\.example\.test\/api\/notifications\/preview\//)
          assert.equal(messages[0].apns.fcm_options.image, messages[0].android.notification.image)
          assert.equal(messages[0].apns.payload.aps['mutable-content'], 1)
          assert.ok(await resolveReminderPreview(messages[0].android.notification.image.split('/').pop(), now))
        } else {
          assert.equal(messages[0].android.notification.image, undefined, mode)
          assert.equal(messages[0].apns.fcm_options, undefined, mode)
        }
        assert.equal(JSON.stringify(messages).includes('photo/original'), false)
      } finally { db.close() }
    }
  } finally {
    setReminderSenderForTesting(null)
    if (prior === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = prior
  }
})

test('atomic automatic admission gives resurfacing priority, applies rolling 24 hours and fences source exposure', async () => {
  const db = await setup()
  try {
    const now = new Date('2026-09-08T20:30:00Z'), fixture = await previewFixture(db, now)
    await db.client.execute("UPDATE reminder_account_settings SET reactivation_enabled=1 WHERE user_id='photo-owner'")
    await db.client.execute({ sql: `INSERT INTO retention_activity_state(user_id,baseline_at,cycle_generation,completed_stage,created_at,updated_at)
      VALUES ('photo-owner','2026-09-07T10:00:00.000Z',1,1,?,?)`, args: [now.toISOString(), now.toISOString()] })
    const returning = crypto.randomUUID()
    const payload = { version: 2, kind: 'reactivation', destination: 'home', localDate: '2026-09-08', targetDate: '2026-09-08',
      sourceKind: null, opaqueRecordId: null, occurrenceId: returning, scheduleRefs: [], resurfacingKey: null,
      sourceIdentity: null, categoryRef: 'reactivation', activityGeneration: 1, reactivationStage: 1 }
    await db.client.execute({ sql: `INSERT INTO reminder_delivery_outbox(id,occurrence_key,user_id,kind,local_day,category_ref,activity_generation,
      due_utc,expires_at,target_device_id,status,next_attempt_at,payload,lease_token,lease_expires_at,created_at,updated_at)
      VALUES (?,?,'photo-owner','reactivation','2026-09-08','reactivation',1,?,?,'photo-owner-device','processing',?,?,'return-lease',?,?,?)`,
      args: [returning, returning, now.toISOString(), new Date(now.getTime() + 15 * 60_000).toISOString(), now.toISOString(), JSON.stringify(payload),
        new Date(now.getTime() + 60_000).toISOString(), now.toISOString(), now.toISOString()] })
    await db.client.execute({ sql: `UPDATE reminder_delivery_outbox SET submitted_at=NULL,status='processing',lease_token='photo-lease',lease_expires_at=? WHERE id=?`,
      args: [new Date(now.getTime() + 60_000).toISOString(), fixture.occurrenceId] })
    assert.deepEqual(await Promise.all([
      reserveReminderSubmission(returning, 'return-lease', now),
      reserveReminderSubmission(fixture.occurrenceId, 'photo-lease', now)
    ]), [false, true])
    await db.client.execute({ sql: `UPDATE reminder_delivery_outbox SET status='accepted',submitted_at=? WHERE id=?`,
      args: [new Date(now.getTime() - 23 * 60 * 60_000).toISOString(), fixture.occurrenceId] })
    assert.equal(await reserveReminderSubmission(returning, 'return-lease', now), false, 'yesterday may still be within 24h')
    await db.client.execute({ sql: `UPDATE reminder_delivery_outbox SET submitted_at=? WHERE id=?`,
      args: [new Date(now.getTime() - 24 * 60 * 60_000).toISOString(), fixture.occurrenceId] })
    assert.equal(await reserveReminderSubmission(returning, 'return-lease', now), true, 'exactly 24h on another day is allowed')
    await db.client.execute("UPDATE reminder_delivery_outbox SET status='suppressed',submitted_at=NULL WHERE kind='reactivation'")
    await db.client.execute({ sql: `UPDATE reminder_delivery_outbox SET status='processing',submitted_at=NULL WHERE id=?`, args: [fixture.occurrenceId] })
    const revision = Number((await db.client.execute("SELECT content_revision FROM account_lifecycle WHERE user_id='photo-owner'")).rows[0]!.content_revision)
    await db.client.execute("UPDATE days SET summary='A revised memory' WHERE user_id='photo-owner'")
    assert.equal(await reserveReminderSubmission(fixture.occurrenceId, 'photo-lease', now, revision), false, 'a changed eligibility snapshot cannot reserve')
    await recordRetentionSourceExposure('photo-owner', { sourceIdentity: `day:${fixture.sourceDay}`, surface: 'home', exposedOn: '2026-09-08', now })
    assert.equal(await reserveReminderSubmission(fixture.occurrenceId, 'photo-lease', now), false)
  } finally { db.close() }
})

test('automatic spacing yields to an upcoming actionable reminder, not a resolved habit or completed check-in', async () => {
  const prior = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  try {
    for (const mode of ['due-habit', 'resolved-habit', 'completed-checkin'] as const) {
      const db = await setup()
      try {
        const now = new Date('2026-09-08T09:00:00Z'), fixture = await previewFixture(db, now)
        await db.client.execute("UPDATE reminder_delivery_outbox SET submitted_at=NULL,status='pending' WHERE user_id='photo-owner'")
        const habit = mode === 'completed-checkin' ? null : await createHabit('photo-owner', dailyHabit('Practice'))
        if (mode === 'resolved-habit') await createHabitEntry('photo-owner', habit!.id, { entryDate: '2026-09-08', valueCount: 1 })
        if (mode === 'completed-checkin') await db.client.execute({ sql: `INSERT INTO days(user_id,date,summary,journal_entry,color,created_at,updated_at)
          VALUES ('photo-owner','2026-09-08','Saved today','A thought for today','none',?,?)`, args: [now.toISOString(), now.toISOString()] })
        await dueSchedule(db, 'photo-owner', { kind: habit ? 'habit' : 'checkin', habitId: habit?.id,
          time: '09:30', timezone: 'UTC', daysOfWeek: [0,1,2,3,4,5,6] }, new Date('2026-09-08T09:30:00Z'))
        setReminderSenderForTesting((async () => ({ ok: true, name: 'accepted' })) as any)
        assert.equal((await evaluateAndDispatchReminders(undefined, now)).accepted, mode === 'due-habit' ? 0 : 1, mode)
        if (mode === 'due-habit') assert.equal((await db.client.execute({ sql: 'SELECT diagnostic_code FROM reminder_delivery_outbox WHERE id=?',
          args: [fixture.occurrenceId] })).rows[0]!.diagnostic_code, 'user_schedule_priority')
      } finally { db.close() }
    }
  } finally {
    setReminderSenderForTesting(null)
    if (prior === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = prior
  }
})

test('reminder calendar policy uses timezone-aware DST instants', () => {
  assert.equal(calculateNextDueUtc('02:30', [0], 'America/New_York', new Date('2026-03-08T05:00:00Z')), '2026-03-08T07:30:00.000Z')
  assert.equal(calculateNextDueUtc('01:30', [0], 'America/New_York', new Date('2026-11-01T04:00:00Z')), '2026-11-01T05:30:00.000Z')
  assert.equal(localDateKey(new Date('2026-01-01T00:30:00Z'), 'America/Los_Angeles'), '2025-12-31')
})

test('reminder setups accept any chosen time, with strict time-format validation', () => {
  for (const kind of REMINDER_KINDS) {
    for (const time of ['00:00', '06:00', '07:59', '22:00', '23:59']) {
      assert.equal(validateScheduleTime(time, kind).valid, true, `${kind} ${time}`)
    }
    for (const time of ['08:00', '21:59']) assert.equal(validateScheduleTime(time, kind).valid, true)
    for (const time of ['', '6:00', '24:00', '12:60', 'not-a-time']) {
      assert.equal(validateScheduleTime(time, kind).valid, false, `${kind} ${time}`)
    }
  }
})

test('overnight habits and check-ins save, dispatch in the account zone, and never replay', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const messages: any[] = []
    setReminderSenderForTesting((async (_event: unknown, message: unknown) => {
      messages.push(message)
      return { ok: true, messageId: 'overnight' }
    }) as any)
    for (const [time, instant, timezone] of [
      ['02:30', '2026-03-08T07:30:00Z', 'America/New_York'],
      ['00:00', '2026-09-08T18:30:00Z', 'Asia/Kolkata'],
      ['06:00', '2026-09-09T00:30:00Z', 'Asia/Kolkata'],
      ['23:59', '2026-09-09T18:29:00Z', 'Asia/Kolkata'],
      ['01:30', '2026-11-01T05:30:00Z', 'America/New_York']
    ] as const) {
      const now = new Date(instant)
      const before = messages.length
      for (const kind of ['habit', 'checkin'] as const) {
        const userId = `overnight-${kind}-${time}`
        await enableAccount(db, userId)
        await updateReminderAccountSettings(userId, { timezone }, { now })
        for (let member = 0; member < (kind === 'habit' ? 2 : 1); member++) {
          const habit = kind === 'habit' ? await createHabit(userId, dailyHabit(`Night habit ${member}`)) : null
          const created = await configureSchedule(userId, {
            kind, habitId: habit?.id,
            time, daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone, enabled: true
          })
          assert.equal(created.time, time)
          const updated = await updateReminderSchedule(userId, created.id, {
            time, expectedRevision: created.revision
          }, { now: new Date(now.getTime() - 60_000) })
          assert.equal(updated.nextDueUtc, now.toISOString())
          assert.equal(updated.revision, created.revision + 1)
        }
      }
      const result = await evaluateAndDispatchReminders(undefined, now)
      const diagnosticRows = await db.client.execute('SELECT kind,status,diagnostic_code FROM reminder_delivery_outbox')
      assert.equal(result.accepted, 2, JSON.stringify({ instant, result, rows: diagnosticRows.rows }))
      assert.equal(messages.length - before, 2, 'same-minute habits coalesce; Check-in is independent')
      assert.deepEqual(messages.slice(before).map(message => message.data.kind), ['habit', 'checkin'])
      assert.ok(messages.slice(before).every(message => message.data.date === localDateKey(now, timezone)))
      assert.equal((await evaluateAndDispatchReminders(undefined, now)).accepted, 0)
      if (time === '01:30') {
        assert.equal((await evaluateAndDispatchReminders(undefined, new Date('2026-11-01T06:30:00Z'))).accepted, 0,
          'the repeated DST hour must not resend the same local-day occurrence')
      }
    }
  } finally {
    setReminderSenderForTesting(null)
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = previous
    db.close()
  }
})

test('chosen check-in retries cross quiet hours while automatic Journey alerts stay quiet', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const now = new Date('2026-09-08T21:59:00Z')
    const daysOfWeek = [0, 1, 2, 3, 4, 5, 6]
    for (const kind of ['checkin', 'resurfacing'] as const) {
      const userId = `quiet-${kind}`
      await enableAccount(db, userId)
      const schedule = await configureSchedule(userId, {
        kind, time: '06:00', daysOfWeek, timezone: 'UTC'
      })
      const updated = await updateReminderSchedule(userId, schedule.id, {
        time: '23:59', expectedRevision: schedule.revision
      })
      assert.equal(updated.time, '23:59')
      await dueSchedule(db, userId, { kind, time: '21:59', daysOfWeek, timezone: 'UTC' }, now)
      if (kind === 'resurfacing') {
        await db.client.execute({ sql: `INSERT INTO days(user_id,date,summary,journal_entry,color,created_at,updated_at)
          VALUES (?,'2025-09-08','A memory','A meaningful day with enough remembered detail to make this moment worth revisiting together one year later.','none',?,?)`,
          args: [userId, now.toISOString(), now.toISOString()] })
      }
    }
    const attempted: string[] = []
    setReminderSenderForTesting((async (_event: unknown, message: any) => {
      attempted.push(message.data.kind)
      return { ok: false, kind: 'transient', code: 'provider_unavailable' }
    }) as any)
    await evaluateAndDispatchReminders(undefined, now)
    assert.deepEqual(attempted.sort(), ['checkin', 'resurfacing'])
    assert.equal((await db.client.execute("SELECT count(*) AS n FROM reminder_delivery_outbox WHERE status='pending'")).rows[0]!.n, 2)
    await evaluateAndDispatchReminders(undefined, new Date('2026-09-08T22:00:00Z'))
    assert.deepEqual(attempted, ['checkin', 'resurfacing', 'checkin'], 'only automatic alerts stop at quiet hours')
    assert.equal((await db.client.execute("SELECT count(*) AS n FROM reminder_delivery_outbox WHERE status='suppressed'")).rows[0]!.n, 1)
  } finally {
    setReminderSenderForTesting(null)
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = previous
    db.close()
  }
})

test('late-night habit retries and missed occurrences cannot become the following day’s reminder', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const now = new Date('2026-09-08T23:59:00Z')
    for (const userId of ['midnight-retry', 'midnight-missed']) {
      await enableAccount(db, userId)
      const habit = await createHabit(userId, dailyHabit('Late habit'))
      assert.ok(habit)
      await dueSchedule(db, userId, {
        kind: 'habit', habitId: habit.id, time: '23:59', daysOfWeek: [0,1,2,3,4,5,6], timezone: 'UTC'
      }, now)
    }
    await db.client.execute("UPDATE reminder_schedules SET enabled=0 WHERE user_id='midnight-missed'")
    let attempts = 0
    setReminderSenderForTesting((async () => {
      attempts++
      return { ok: false, kind: 'transient', code: 'provider_unavailable' }
    }) as any)
    await evaluateAndDispatchReminders(undefined, now)
    assert.equal(attempts, 1)
    await db.client.execute("UPDATE reminder_schedules SET enabled=1 WHERE user_id='midnight-missed'")
    const afterMidnight = new Date('2026-09-09T00:00:00Z')
    await evaluateAndDispatchReminders(undefined, afterMidnight)
    assert.equal(attempts, 1)
    assert.equal((await db.client.execute("SELECT count(*) AS n FROM reminder_delivery_outbox WHERE user_id='midnight-missed'")).rows[0]!.n, 0)
    assert.equal((await db.client.execute("SELECT status FROM reminder_delivery_outbox WHERE user_id='midnight-retry'")).rows[0]!.status, 'suppressed')
    setReminderSenderForTesting((async () => ({ ok: true, messageId: 'next-day' })) as any)
    assert.equal((await evaluateAndDispatchReminders(undefined, new Date('2026-09-09T23:59:00Z'))).accepted, 2)
  } finally {
    setReminderSenderForTesting(null)
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = previous
    db.close()
  }
})

test('reactivation identities ignore schedule revisions and wall-clock changes', () => {
  assert.equal(reactivationOccurrenceKey('u', 4, 3), 'reactivation:u:4:day-3')
  assert.equal(reactivationDueUtc(new Date('2026-03-05T23:30:00Z'), 'America/New_York', '20:30', 3), '2026-03-09T00:30:00.000Z')
  assert.equal(nextReactivationStage({ baselineLocalDate: '2026-09-01', todayLocalDate: '2026-09-04', completedStage: 0 }), 3)
  assert.equal(nextReactivationStage({ baselineLocalDate: '2026-09-01', todayLocalDate: '2026-09-05', completedStage: 0 }), null)
  assert.equal(nextReactivationStage({ baselineLocalDate: '2026-09-01', todayLocalDate: '2026-09-08', completedStage: 3 }), 7)
  assert.equal(nextReactivationStage({ baselineLocalDate: '2026-09-01', todayLocalDate: '2026-09-09', completedStage: 3 }), null)
  assert.equal(reminderOccurrenceKey('checkin', 'u', '2026-09-08', ['schedule']), 'checkin:u:2026-09-08:schedule')
  assert.equal(reminderOccurrenceKey('habit', 'u', '2026-09-09', ['schedule']), 'habit:u:2026-09-09:schedule')
  assert.notEqual(
    reminderOccurrenceKey('checkin', 'u', '2026-09-08', ['schedule']),
    reminderOccurrenceKey('checkin', 'u', '2026-09-09', ['schedule'])
  )
})

test('journal content detection excludes empty editor shells', () => {
  for (const empty of ['', '  ', '<p><br></p>', '<div>&nbsp;</div>', '<p>\n</p>']) assert.equal(semanticJournalPlainText(empty), '')
  assert.equal(semanticJournalPlainText('<p>A real day</p>'), 'A real day')
})

test('habit activity only treats concrete reports, including zero, as meaningful', () => {
  assert.equal(habitEntryMutationIncludesReport({ note: 'shell' } as any), false)
  assert.equal(habitEntryMutationIncludesReport({ valueCount: null, note: 'note only' } as any), false)
  assert.equal(habitEntryMutationIncludesReport({ valueCount: 0 }), true)
  assert.equal(habitEntryMutationIncludesReport({ valueNumber: 0 }), true)
  assert.equal(habitEntryMutationIncludesReport({ valueParts: { hh: 0, mm: 0, ss: 0 } }), true)
  const current = { valueNumber: null, valueCount: 0, valueParts: null }
  assert.equal(habitEntryMutationChangesReport(current, { valueCount: 0 }), false)
  assert.equal(habitEntryMutationChangesReport(current, { valueCount: 1 }), true)
  assert.equal(habitEntryMutationChangesReport(current, { valueCount: null, note: 'shell' } as any), false)
})

test('Story mutation outcomes exclude semantic no-ops, prompt dismissal, and phase sorting', async () => {
  const db = await setup()
  try {
    const event = await createEvent('story-outcome', {
      title: 'Same title', eventDate: '2020-01-01', description: null
    })
    let eventResult = await updateEvent('story-outcome', event.id, {
      expectedRevision: event.revision, title: event.title
    })
    assert.equal(eventResult.meaningfulChanged, false)
    eventResult = await updateEvent('story-outcome', event.id, {
      expectedRevision: eventResult.value.revision, detailPromptDismissed: true
    })
    assert.equal(eventResult.meaningfulChanged, false)
    eventResult = await updateEvent('story-outcome', event.id, {
      expectedRevision: eventResult.value.revision, title: 'Changed title'
    })
    assert.equal(eventResult.meaningfulChanged, true)

    const phase = await createPhase('story-outcome', {
      title: 'Phase', startDate: '2019-01-01', sortOrder: 1
    })
    let phaseResult = await updatePhase('story-outcome', phase.id, {
      expectedRevision: phase.revision, sortOrder: 2
    })
    assert.equal(phaseResult.meaningfulChanged, false)
    phaseResult = await updatePhase('story-outcome', phase.id, {
      expectedRevision: phaseResult.value.revision, description: 'Meaningful detail'
    })
    assert.equal(phaseResult.meaningfulChanged, true)
  } finally { db.close() }
})

test('journal mutation outcomes exclude shells, metadata-only saves, clears, and unchanged text', async () => {
  const db = await setup()
  try {
    let outcome = await upsertDayEntryWithOutcome('journal-outcome', '2026-09-08', {
      text: '', journalEntry: '<p><br></p>', color: 'green'
    })
    assert.equal(outcome.meaningfulJournalChanged, false)
    outcome = await upsertDayEntryWithOutcome('journal-outcome', '2026-09-08', { text: 'A real entry' })
    assert.equal(outcome.meaningfulJournalChanged, true)
    outcome = await upsertDayEntryWithOutcome('journal-outcome', '2026-09-08', {
      text: 'A real entry', statusSelections: { mood: ['calm'] }
    })
    assert.equal(outcome.meaningfulJournalChanged, false)
    outcome = await upsertDayEntryWithOutcome('journal-outcome', '2026-09-08', { text: '' })
    assert.equal(outcome.meaningfulJournalChanged, false)
  } finally { db.close() }
})

test('leap-day and precision policy only permits high-confidence resurfacing pushes', () => {
  const base = {
    candidateKey: 'key', resurfacingKey: 'memory:key', sourceKind: 'journal-day', sourceId: 'day:2024-02-29',
    sourceDate: '2024-02-29', lookbackKind: 'elapsed-anniversary', dateLabel: '29 Feb 2024', badge: '2 years ago',
    headline: 'Leap day', snippet: null, longText: null, supportingText: null, layout: 'text-feature', media: [],
    accentColorKey: null, storyDetails: null, presentationVersion: 1
  } satisfies ResurfacingCardPayload
  assert.equal(isPushEligibleResurfacingCard(base, '2026-02-28'), true)
  assert.equal(isPushEligibleResurfacingCard({
    ...base, sourceKind: 'habit-milestone', sourceId: 'habit:h:completions:10',
    sourceDate: '2026-02-28', lookbackKind: 'recent-two-days'
  }, '2026-03-02'), true)
  assert.equal(isPushEligibleResurfacingCard({ ...base, lookbackKind: 'recent-three-days' }, '2026-02-28'), false)
  assert.equal(isPushEligibleResurfacingCard({ ...base, sourceKind: 'story-event', sourceId: 'event:e', storyDetails: {
    kind: 'event', eventDate: '2024-02-29', eventDatePrecision: 'month'
  } }, '2026-02-28'), false)
  assert.equal(isPushEligibleResurfacingCard({ ...base, resurfacingKey: 'example-resurfacing:1', sourceId: 'example-resurfacing' }, '2026-02-28'), false)
})

test('retention analytics has a closed privacy allowlist', () => {
  assert.deepEqual(sanitizeAnalyticsProperties('notification_opened', {
    category: 'habit', platform: 'ios', reason: 'opened', source_kind: 'habit-reminder',
    occurrence_id: '55555555-5555-4555-8555-555555555555', delay_ms: 42, stage: '3', note: 'private note',
    title: 'private habit', email: 'person@example.test', token: 'secret', journal_date: '2026-09-01'
  } as any), {
    category: 'habit', platform: 'ios', reason: 'opened', source_kind: 'habit-reminder',
    occurrence_id: '55555555-5555-4555-8555-555555555555', delay_ms: 42, stage: '3'
  })
  assert.deepEqual(sanitizeAnalyticsProperties('notification_eligibility', {
    reason: 'private-looking-but-valid-shape', source_kind: 'private-source'
  }), {})
  assert.equal(reminderNotificationDataSchema.safeParse({
    destination: 'review', date: '2026-09-13', recordId: '', occurrenceId: crypto.randomUUID(),
    kind: 'weekly_reflection', sourceKind: '', routeVersion: 2, weekStart: '2026-09-06'
  }).success, false)
})

test('activity resets cycles monotonically and enforces source cooldowns', async () => {
  const db = await setup()
  try {
    await ensureReminderAccountSettings('u')
    await db.client.execute("UPDATE reminder_account_settings SET timezone='America/Los_Angeles' WHERE user_id='u'")
    await recordRetentionActivity('u', { actionKind: 'journal', now: new Date('2026-09-07T01:00:00Z') })
    await recordRetentionActivity('u', { actionKind: 'habit', now: new Date('2026-09-07T02:00:00Z') })
    await recordRetentionActivity('u', { actionKind: 'story', now: new Date('2026-09-08T08:00:00Z') })
    const state = await db.client.execute("SELECT cycle_generation,completed_stage FROM retention_activity_state WHERE user_id='u'")
    assert.deepEqual([state.rows[0]!.cycle_generation, state.rows[0]!.completed_stage], [3, 0])
    await recordRetentionActivity('u', { actionKind: 'journal', now: new Date('2026-09-07T03:00:00Z') })
    await recordRetentionActivity('u', { foreground: true, todaySurface: true, now: new Date('2026-09-08T09:00:00Z') })
    await recordRetentionActivity('u', { foreground: true, now: new Date('2026-09-08T08:59:00Z') })
    const monotonic = await db.client.execute(`SELECT last_action_at,last_foreground_at,last_today_foreground_at,
      baseline_at,cycle_generation FROM retention_activity_state WHERE user_id='u'`)
    assert.deepEqual(monotonic.rows[0], {
      last_action_at: '2026-09-08T08:00:00.000Z',
      last_foreground_at: '2026-09-08T09:00:00.000Z',
      last_today_foreground_at: '2026-09-08T09:00:00.000Z',
      baseline_at: '2026-09-08T09:00:00.000Z',
      cycle_generation: 4
    })
    assert.equal(await recordRetentionSourceExposure('u', { sourceIdentity: 'day:2025-09-07', surface: 'home', exposedOn: '2026-09-08' }), true)
    assert.equal(await hasRecentRetentionSourceExposure('u', 'day:2025-09-07', '2026-09-02'), true)
    assert.equal(await recordRetentionSourceExposure('u', { sourceIdentity: 'example-resurfacing:1', surface: 'home', exposedOn: '2026-09-08' }), false)
  } finally { db.close() }
})

test('post-commit activity intent survives a transient processor failure and replays idempotently', async () => {
  const db = await setup()
  try {
    const occurredAt = new Date('2026-09-08T12:00:00.000Z')
    setRetentionActivityIntentRecorderForTesting(async () => { throw new Error('injected_activity_failure') })
    assert.deepEqual(await recordRetentionActivityAfterCommit('activity-intent', {
      actionKind: 'journal', now: occurredAt
    }), { queued: true, processed: false })
    const queued = (await db.client.execute(`SELECT id,attempts,next_attempt_at
      FROM retention_activity_intents WHERE user_id='activity-intent'`)).rows[0]!
    assert.equal(queued.attempts, 1)
    assert.equal((await db.client.execute(`SELECT count(*) AS n FROM retention_activity_state
      WHERE user_id='activity-intent'`)).rows[0]!.n, 0)

    await db.client.execute({ sql: `INSERT INTO retention_activity_intents
      (id,user_id,action_kind,foreground,today_surface,occurred_at,attempts,next_attempt_at,created_at,updated_at)
      VALUES ('deleting-intent','deleting-intent','journal',0,0,?,0,?,?,?)`, args: [
      occurredAt.toISOString(), queued.next_attempt_at, '2026-09-08T11:00:00.000Z', occurredAt.toISOString()
    ] })
    await db.client.execute({ sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
      VALUES ('deleting-intent','deleting',0,?,?)`, args: [occurredAt.toISOString(), occurredAt.toISOString()] })

    setRetentionActivityIntentRecorderForTesting(null)
    assert.deepEqual(await processRetentionActivityIntents(new Date(String(queued.next_attempt_at))), {
      evaluated: 1, processed: 1, deferred: 0
    })
    assert.deepEqual((await db.client.execute(`SELECT last_action_at,cycle_generation
      FROM retention_activity_state WHERE user_id='activity-intent'`)).rows[0], {
      last_action_at: occurredAt.toISOString(), cycle_generation: 1
    })
    assert.equal((await db.client.execute(`SELECT count(*) AS n FROM retention_activity_intents
      WHERE user_id='activity-intent'`)).rows[0]!.n, 0)
    assert.equal((await db.client.execute(`SELECT count(*) AS n FROM retention_activity_intents
      WHERE user_id='deleting-intent'`)).rows[0]!.n, 1)
    assert.deepEqual(await processRetentionActivityIntents(new Date(String(queued.next_attempt_at))), {
      evaluated: 0, processed: 0, deferred: 0
    })
  } finally { db.close() }
})

test('notification copy covers goal behavior, memory sources and return stages without journal content', () => {
  const base = { kind: 'habit' as const, sourceKind: null, destination: 'habits' as const, reactivationStage: null };
  assert.equal(reminderNotificationBody(base, { habitPrompts: ['report'] }), 'Time to log your habit. Record how today went.');
  assert.equal(reminderNotificationBody(base, { habitPrompts: ['due'] }), 'Your habit is due today. Open it to log an update.');
  assert.equal(reminderNotificationBody(base, { habitPrompts: ['progress'] }), 'Time for your habit. Log your progress when you’re ready.');
  assert.equal(reminderNotificationBody(base, { habitPrompts: ['practice'] }), 'Time for your habit. Take a small step toward your goal.');
  assert.equal(reminderNotificationBody(base, { habitPrompts: ['report', 'practice'] }), 'Time to check in on your habits. Open your reminders to log an update.');
  assert.equal(reminderNotificationBody(base, {habitPrompts:['due'],habitNames:['Read']}), 'Read is due today. Open it to log an update.');
  assert.equal(reminderNotificationBody(base, {habitPrompts:['report'],habitNames:['Limit tracking']}), 'Time to log Limit tracking. Record how today went.');
  assert.equal(reminderNotificationBody(base, {habitPrompts:['practice','report','progress'],habitNames:['Read','Walk','Sleep']}),
    'Habit reminders: Read, Walk, and more. Open your habits to log an update.');
  assert.match(reminderNotificationBody(base, {habitPrompts:['practice'],habitNames:['  Read\n\u202e more  ']}), /Time for Read more\./);
  assert.match(reminderNotificationBody(base, {habitPrompts:['practice'],habitNames:['A'.repeat(100)]}), new RegExp(`Time for ${'A'.repeat(59)}…\\.`));
  assert.match(reminderNotificationBody({...base,kind:'checkin'}, {localHour:9}), /^Take a moment for your day/);
  assert.match(reminderNotificationBody({...base,kind:'checkin'}, {localHour:20}), /^How was your day\?/);
  const memoryBodies = ['journal-day', 'media-day', 'story-event', 'phase-start', 'habit-milestone'].map(sourceKind =>
    reminderNotificationBody({...base,kind:'resurfacing',sourceKind:sourceKind as any}));
  assert.equal(new Set(memoryBodies).size, 5);
  assert.match(memoryBodies[0]!, /journal/);
  assert.match(memoryBodies[1]!, /moment you captured/);
  assert.match(memoryBodies[2]!, /anniversary/);
  assert.match(memoryBodies[3]!, /chapter/);
  assert.match(memoryBodies[4]!, /achievement/);
  const returnBodies = [0,1,3,5,7,14,30].map(reactivationStage =>
    reminderNotificationBody({...base,kind:'reactivation',reactivationStage:reactivationStage as any}));
  assert.equal(new Set(returnBodies).size, 7);
  const privatePayload = {...base, kind:'resurfacing' as const, sourceKind:'journal-day' as const,
    title:'Private title', journal:'Private journal', actual:99, target:100};
  assert.equal(reminderNotificationBody(privatePayload), memoryBodies[0]);
});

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
    assert.deepEqual(messages[0].notification, { title: 'All My Days', body: 'How was your day? Save a thought or check in on your habits.' })
    assert.equal(messages[0].data.destination, 'home')
    assert.equal(messages[0].data.recordId, '')
    assert.equal(messages[0].android.notification.channelId, 'reminders')
    assert.equal(messages[0].android.priority, 'HIGH')
    assert.equal(messages[0].android.ttl, '900s')
    assert.equal(messages[0].apns.headers['apns-priority'], '10')
    assert.equal(messages[0].apns.headers['apns-push-type'], 'alert')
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

test('check-in occurrences recur on consecutive local dates', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const userId = 'daily-recurrence'
    const first = new Date('2026-09-08T20:30:00.000Z')
    await enableAccount(db, userId)
    await dueSchedule(db, userId, {
      kind: 'checkin', destination: 'home', time: '20:30',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC'
    }, first)
    setReminderSenderForTesting((async () => ({ ok: true, messageId: 'accepted' })) as any)
    assert.equal((await evaluateAndDispatchReminders(undefined, first)).accepted, 1)
    assert.equal((await evaluateAndDispatchReminders(undefined, new Date('2026-09-09T20:30:00.000Z'))).accepted, 1)
    const keys = (await db.client.execute(`SELECT occurrence_key FROM reminder_delivery_outbox
      WHERE user_id='daily-recurrence' ORDER BY local_day`)).rows
    assert.equal(keys.length, 2)
    assert.match(String(keys[0]!.occurrence_key), /:2026-09-08:/)
    assert.match(String(keys[1]!.occurrence_key), /:2026-09-09:/)
  } finally {
    setReminderSenderForTesting(null)
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = previous
    db.close()
  }
})

test('200 retained habits coalesce once on Free, with bounded queries and D1 parameters', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const userId = 'large-group', now = new Date('2026-09-08T20:30:00.000Z')
    await enableAccount(db, userId)
    await grantProjectedPro(db, userId)
    for (let index = 0; index < 200; index++) {
      const habit = await createHabit(userId, dailyHabit(`Habit ${index}`))
      await dueSchedule(db, userId, { kind: 'habit', habitId: habit!.id, destination: 'habits', time: '20:30',
        daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC' }, now)
    }
    await downgradeProjectedFree(userId)
    assert.equal((await listReminderSchedules(userId)).filter(row => row.enabled).length, 200)
    await dueSchedule(db, userId, { kind: 'checkin', destination: 'home', time: '20:30',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC' }, now)
    const originalExecute = db.client.execute.bind(db.client), originalBatch = db.client.batch.bind(db.client)
    let statements = 0
    const inspect = (query: any) => { statements++; assert.ok((query.args?.length ?? 0) <= 100, 'D1 bind parameter limit') }
    db.client.execute = (async (query: any) => { inspect(query); return originalExecute(query) }) as any
    db.client.batch = (async (queries: any[], mode: any) => { queries.forEach(inspect); return originalBatch(queries, mode) }) as any
    const messages: any[] = []
    setReminderSenderForTesting((async (_event: unknown, message: any) => {
      messages.push(message); return { ok: true, messageId: 'accepted' }
    }) as any)
    const result = await evaluateAndDispatchReminders(undefined, now)
    assert.equal(result.accepted, 1)
    assert.equal(messages.length, 1)
    assert.equal(messages[0].data.recordId, '')
    assert.ok(statements < 1000, `bounded request: ${statements} statements`)
    const stored = await db.client.execute("SELECT payload FROM reminder_delivery_outbox WHERE user_id='large-group'")
    assert.equal(stored.rows.length, 1)
    const payload = JSON.parse(String(stored.rows[0]!.payload))
    assert.equal(payload.scheduleRefs.length, 200)
    assert.equal(payload.memberIdentities.length, 200)
    await evaluateAndDispatchReminders(undefined, now)
    assert.equal(messages.filter(message => message.data.kind === 'habit').length, 1, 'no second half on a subsequent global due page')
    assert.equal(messages.filter(message => message.data.kind === 'checkin').length, 1, 'the explicit check-in is independently honored')
  } finally {
    setReminderSenderForTesting(null)
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = previous
    db.close()
  }
})

test('grouped habit readers match historical date/tie rules, ownership and raw-row truncation', async () => {
  const db = await setup()
  try {
    const habit = await createHabit('reader', dailyHabit('History'))
    assert.ok(habit)
    for (const [id, date, created] of [
      ['version-a', '2026-02-01', '2026-02-01T00:00:00Z'],
      ['version-b', '2026-02-01', '2026-02-01T00:00:00Z'],
      ['version-c', '2026-02-01', '2026-02-02T00:00:00Z'],
      ['version-future', '2026-12-01', '2026-12-01T00:00:00Z']
    ]) {
      await db.client.execute({ sql: `INSERT INTO habit_config_versions
        (id,user_id,habit_id,effective_from,tracking_mode,direction,boolean_count,boolean_interval,boolean_unit,boolean_once_per_day,created_at,updated_at)
        VALUES (?,'reader',?,?,'boolean','at-least',1,1,'day',1,?,?)`, args: [id, habit.id, date, created, created] })
    }
    const versions = await listHabitConfigVersions('reader', habit.id)
    for (const date of ['2025-12-01', '2026-01-01', '2026-02-01', '2026-03-01', '2026-12-01']) {
      const rows = await listHabitsForReminderDate('reader', [habit.id], date)
      assert.equal(rows[0]!.currentConfig!.id, resolveHabitConfigForDate(versions, date, habit.currentConfig)!.id)
    }
    assert.deepEqual(await listHabitsForReminderDate('other', [habit.id], '2026-02-01'), [])
    await createHabitEntry('reader', habit.id, { entryDate: '2026-02-01', valueCount: 1 })
    await createHabitEntry('reader', habit.id, { entryDate: '2026-02-02', valueCount: 0 })
    assert.equal((await listHabitEntriesBulkPage('reader', [habit.id], { limit: 1 })).truncated, true)
    assert.equal((await listHabitEntriesBulkPage('reader', [habit.id], { limit: 3 })).truncated, false)
  } finally { db.close() }
})

test('grouped habits are freshly revalidated after reservation and route to the sole remaining habit', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const userId = 'fresh-group', now = new Date('2026-09-08T20:30:00.000Z')
    await enableAccount(db, userId)
    const habits = []
    for (const title of ['Completed', 'Archived', 'Outstanding']) {
      const habit = await createHabit(userId, dailyHabit(title))
      assert.ok(habit); habits.push(habit)
      await dueSchedule(db, userId, { kind: 'habit', habitId: habit.id, destination: 'habits', time: '20:30',
        daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC' }, now)
    }
    let changed = false
    setD1BatchExecutorForTesting(async statements => {
      const result = await runNativeD1Batch(db.binding, statements)
      if (!changed && statements.some(statement => /SET submitted_at=/.test(statement.sql))) {
        changed = true
        await createHabitEntry(userId, habits[0]!.id, { entryDate: '2026-09-08', valueCount: 1 })
        await db.client.execute({ sql: 'UPDATE habits SET archived_at=? WHERE user_id=? AND id=?', args: [now.toISOString(), userId, habits[1]!.id] })
      }
      return result
    })
    const messages: any[] = []
    setReminderSenderForTesting((async (_event: unknown, message: any) => {
      messages.push(message); return { ok: true, messageId: 'accepted' }
    }) as any)
    await evaluateAndDispatchReminders(undefined, now)
    assert.equal(changed, true)
    assert.equal(messages.length, 1)
    assert.equal(messages[0].data.recordId, habits[2]!.id)
    const delivered = (await db.client.execute({ sql: 'SELECT habit_id FROM reminder_schedules WHERE user_id=? AND last_delivered_at IS NOT NULL', args: [userId] })).rows
    assert.deepEqual(delivered, [{ habit_id: habits[2]!.id }])
  } finally {
    setReminderSenderForTesting(null)
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = previous
    db.close()
  }
})

test('Free habit reminders enforce one owned active habit and preserve explicit disabled state', async () => {
  const db = await setup()
  try {
    const habit = await createHabit('free', dailyHabit('Free habit'))
    assert.ok(habit)
    const input = { kind: 'habit' as const, habitId: habit.id, time: '20:30', daysOfWeek: [1], timezone: 'UTC', enabled: true }
    const results = await Promise.allSettled([createReminderSchedule('free', input), createReminderSchedule('free', input)])
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
    const rejected = results.find(result => result.status === 'rejected') as PromiseRejectedResult
    assert.equal(rejected.reason.statusCode, 409)
    await assert.rejects(createReminderSchedule('other', input), (cause: any) => cause.statusCode === 400)
    const schedule = (await listReminderSchedules('free')).find(item => item.kind === 'habit')!
    await db.client.execute({ sql: 'UPDATE reminder_schedules SET enabled=0,paused_due_to_downgrade=1 WHERE id=?', args: [schedule.id] })
    assert.equal((await listReminderSchedules('free')).find(item => item.id === schedule.id)!.enabled, false)
    const reenabled = await updateReminderSchedule('free', schedule.id, { enabled: true, expectedRevision: schedule.revision })
    assert.equal(reenabled.enabled, true)
    assert.equal(reenabled.pausedDueToDowngrade, false)
    await db.client.execute({ sql: 'UPDATE habits SET archived_at=? WHERE id=?', args: ['2026-09-13T00:00:00Z', habit.id] })
    await assert.rejects(updateReminderSchedule('free', schedule.id, { time: '19:00' }), (cause: any) => cause.statusCode === 400)
    await assert.rejects(db.client.execute({ sql: 'UPDATE reminder_schedules SET time=? WHERE id=?', args: ['19:00', schedule.id] }), /habit_reminder_unavailable/)
    // Account-wide timezone/consent changes preserve archived schedules without
    // attempting to activate or edit their individual reminder configuration.
    await updateReminderAccountSettings('free', { timezone: 'Asia/Kolkata', deliveryOptIn: true })
    assert.equal((await listReminderSchedules('free'))[0]!.timezone, 'Asia/Kolkata')
    assert.equal((await updateReminderSchedule('free', schedule.id, { enabled: false })).enabled, false)
    await assert.rejects(createReminderSchedule('free', { ...input, kind: 'custom' as any, habitId: null }), (cause: any) => cause.statusCode === 400)
  } finally { db.close() }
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
    assert.match(messages[0].notification.body, /^Habit reminders: /)
    assert.ok(messages[0].notification.body.includes('Action A'))
    assert.ok(messages[0].notification.body.includes('Action B'))
    assert.ok(!messages[0].notification.body.includes('Archived'))
    assert.ok(!messages[0].notification.body.includes('At most'))
    assert.ok(!messages[0].notification.body.includes('Deleted'))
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

test('habit regrouping never resends a member already consumed on the local day', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const userId = 'habit-regroup'
    const first = new Date('2026-09-08T20:30:00.000Z')
    const second = new Date('2026-09-08T20:31:00.000Z')
    await enableAccount(db, userId)
    await grantProjectedPro(db, userId)
    const habits = await Promise.all(['A', 'B', 'C'].map(title => createHabit(userId, dailyHabit(title))))
    assert.ok(habits.every(Boolean))
    const scheduleA = await dueSchedule(db, userId, {
      kind: 'habit', habitId: habits[0]!.id, destination: 'habits', time: '20:30',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC'
    }, first)
    const scheduleB = await dueSchedule(db, userId, {
      kind: 'habit', habitId: habits[1]!.id, destination: 'habits', time: '20:30',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC'
    }, first)
    setReminderSenderForTesting((async () => ({ ok: true, messageId: 'accepted' })) as any)
    assert.equal((await evaluateAndDispatchReminders(undefined, first)).accepted, 1)
    await db.client.execute({ sql: 'UPDATE reminder_schedules SET next_due_utc=? WHERE id=?',
      args: [second.toISOString(), scheduleB.id] })
    await dueSchedule(db, userId, {
      kind: 'habit', habitId: habits[2]!.id, destination: 'habits', time: '20:31',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC'
    }, second)
    await evaluateAndDispatchReminders(undefined, second)
    const rows = await db.client.execute(`SELECT payload FROM reminder_delivery_outbox
      WHERE user_id='habit-regroup' ORDER BY created_at`)
    assert.equal(rows.rows.length, 2)
    const firstPayload = JSON.parse(String(rows.rows[0]!.payload))
    const secondPayload = JSON.parse(String(rows.rows[1]!.payload))
    assert.deepEqual(firstPayload.memberIdentities.sort(), [`habit:${habits[0]!.id}`, `habit:${habits[1]!.id}`].sort())
    assert.deepEqual(secondPayload.memberIdentities, [`habit:${habits[2]!.id}`])
    assert.equal(secondPayload.scheduleRefs.some((ref: { id: string }) => ref.id === scheduleA.id || ref.id === scheduleB.id), false)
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
      assert.equal(message.notification.body, userId === 'measured-goal'
        ? 'Time for Measured goal. Log your progress when you’re ready.'
        : 'Time for Count goal. Take a small step toward your goal.')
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

test('dispatch suppresses a frozen memory invalidated after enqueue', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const now = new Date('2026-09-13T20:30:00.000Z')
    const expiresAt = new Date(now.getTime() + 15 * 60_000).toISOString()
    const userId = 'memory-revalidation'
    await enableAccount(db, userId)
    await db.client.execute({ sql: `INSERT INTO days(user_id,date,summary,journal_entry,color,created_at,updated_at)
      VALUES (?,'2025-09-13','A memory','This was a meaningful day with enough remembered detail to make the moment worth revisiting together one year later.','none',?,?)`,
      args: [userId, now.toISOString(), now.toISOString()] })
    const schedule = await createReminderSchedule(userId, {
      kind: 'resurfacing', destination: 'home', time: '20:30', daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      timezone: 'UTC', enabled: true
    })
    await db.client.execute({ sql: 'UPDATE reminder_schedules SET next_due_utc=? WHERE id=?',
      args: [new Date(now.getTime() + 24 * 60 * 60_000).toISOString(), schedule.id] })
    const card = await fetchResurfacingCard(userId, '2026-09-13')
    assert.ok(card && card.sourceId === 'day:2025-09-13')
    const occurrenceId = crypto.randomUUID()
    const payload = {
      version: 2, kind: 'resurfacing', destination: 'journal', localDate: '2026-09-13',
      targetDate: card.sourceDate, sourceKind: card.sourceKind, opaqueRecordId: '2025-09-13',
      occurrenceId, scheduleRefs: [{ id: schedule.id, revision: schedule.revision }],
      memberIdentities: [], resurfacingKey: card.resurfacingKey, sourceIdentity: card.sourceId,
      categoryRef: null, activityGeneration: null
    }
    await db.client.execute({ sql: `INSERT INTO reminder_delivery_outbox
      (id,occurrence_key,schedule_id,schedule_revision,user_id,kind,local_day,resurfacing_key,due_utc,expires_at,target_device_id,status,next_attempt_at,payload,created_at,updated_at)
      VALUES (?,?,?,?,?,'resurfacing','2026-09-13',?,?,?,?,'pending',?,?,?,?)`, args: [
      occurrenceId, `resurfacing:${userId}:2026-09-13:${schedule.id}`, schedule.id,
      schedule.revision, userId, card.resurfacingKey, now.toISOString(), expiresAt,
      `${userId}-device`, now.toISOString(), JSON.stringify(payload), now.toISOString(), now.toISOString()
    ] })
    await db.client.execute("DELETE FROM days WHERE user_id='memory-revalidation' AND date='2025-09-13'")

    let sends = 0
    setReminderSenderForTesting((async () => { sends += 1; return { ok: true, messageId: 'unexpected' } }) as any)
    const result = await evaluateAndDispatchReminders(undefined, now)
    assert.equal(sends, 0)
    assert.equal(result.suppressed, 1)
    const outcome = (await db.client.execute({ sql: `SELECT status,diagnostic_code
      FROM reminder_delivery_outbox WHERE id=?`, args: [occurrenceId] })).rows[0]
    assert.deepEqual(outcome, { status: 'suppressed', diagnostic_code: 'content_or_entitlement_changed' })
  } finally {
    setReminderSenderForTesting(null)
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = previous
    db.close()
  }
})

test('an accepted but unopened source blocks a second unsolicited memory key', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const userId = 'memory-submission-cooldown'
    const now = new Date('2026-09-13T20:30:00.000Z')
    await enableAccount(db, userId)
    await db.client.execute({ sql: `INSERT INTO days(user_id,date,summary,journal_entry,color,created_at,updated_at)
      VALUES (?,'2025-09-13','A memory','This was a meaningful day with enough remembered detail to make the moment worth revisiting together one year later.','none',?,?)`,
      args: [userId, now.toISOString(), now.toISOString()] })
    const card = await fetchResurfacingCard(userId, '2026-09-13')
    assert.ok(card)
    const prior = await insertPendingCheckin(db, userId, new Date('2026-09-12T20:30:00.000Z'))
    const priorRow = await db.client.execute({ sql: 'SELECT payload FROM reminder_delivery_outbox WHERE id=?', args: [prior.occurrenceId] })
    const priorPayload = JSON.parse(String(priorRow.rows[0]!.payload))
    priorPayload.sourceIdentity = card.sourceId
    priorPayload.resurfacingKey = 'a-different-occurrence-key'
    await db.client.execute({ sql: `UPDATE reminder_delivery_outbox
      SET status='accepted',submitted_at=?,delivered_at=?,next_attempt_at=NULL,payload=? WHERE id=?`,
      args: [now.toISOString(), now.toISOString(), JSON.stringify(priorPayload), prior.occurrenceId] })
    await db.client.execute({ sql: 'UPDATE reminder_schedules SET next_due_utc=? WHERE id=?',
      args: [new Date(now.getTime() + 24 * 60 * 60_000).toISOString(), prior.schedule.id] })
    await dueSchedule(db, userId, {
      kind: 'resurfacing', destination: 'home', time: '20:30', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC'
    }, now)

    let sends = 0
    setReminderSenderForTesting((async () => { sends += 1; return { ok: true, messageId: 'unexpected' } }) as any)
    const result = await evaluateAndDispatchReminders(undefined, now)
    assert.equal(sends, 0)
    assert.equal(result.enqueued, 0)
    assert.equal((await db.client.execute(`SELECT count(*) AS n FROM reminder_delivery_outbox
      WHERE user_id='memory-submission-cooldown'`)).rows[0]!.n, 1)
    assert.equal((await db.client.execute(`SELECT count(*) AS n FROM home_resurfacing_seen
      WHERE user_id='memory-submission-cooldown'`)).rows[0]!.n, 0)
  } finally {
    setReminderSenderForTesting(null)
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = previous
    db.close()
  }
})

test('custom reminder retirement cancels unsent jobs, preserves history and excludes legacy records from active contracts', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const now = new Date('2026-09-08T20:30:00Z')
    await enableAccount(db,'retirement')
    const beforeSettings = (await db.client.execute("SELECT * FROM reminder_account_settings WHERE user_id='retirement'")).rows
    await ensureReminderAccountSettings('retirement')
    const beforeSupported = (await db.client.execute("SELECT * FROM reminder_schedules WHERE user_id='retirement'")).rows
    await db.client.execute('DROP TRIGGER reminder_schedule_supported_insert')
    await db.client.executeMultiple(`INSERT INTO reminder_schedules
      (id,user_id,kind,title,destination,time,days_of_week,timezone,enabled,revision,next_due_utc,created_at,updated_at)
      VALUES ('retired','retirement','custom','Legacy label','journal','20:30','[0,1,2,3,4,5,6]','UTC',1,1,'${now.toISOString()}','${now.toISOString()}','${now.toISOString()}');`)
    for (const [id,status,submittedAt] of [['unsent','pending',null],['leased','processing',null],['submitted','unknown',now.toISOString()]] as const) {
      await db.client.execute({sql:`INSERT INTO reminder_delivery_outbox
        (id,occurrence_key,schedule_id,schedule_revision,user_id,kind,local_day,due_utc,expires_at,status,submitted_at,payload,created_at,updated_at)
        VALUES (?,?, 'retired',1,'retirement','custom','2026-09-08',?,?,?,?, '{}',?,?)`,args:[
          id,`retired-${id}`,now.toISOString(),new Date(now.getTime()+900000).toISOString(),status,submittedAt,now.toISOString(),now.toISOString()
        ]})
    }
    const submittedBefore = (await db.client.execute("SELECT * FROM reminder_delivery_outbox WHERE id='submitted'")).rows
    assert.equal(reminderNotificationDataSchema.safeParse({kind:'custom'}).success,false)
    assert.equal(reminderOutboxPayloadSchema.safeParse({kind:'custom'}).success,false)
    assert.equal(validateScheduleTime('09:00','custom' as any).valid,false)
    await assert.rejects(createReminderSchedule('retirement',{kind:'custom' as any,time:'20:30',daysOfWeek:[0,1,2,3,4,5,6],timezone:'UTC'}), (error:any)=>error.statusCode===400)
    assert.ok((await listReminderSchedules('retirement')).every(s=>s.id!=='retired'))
    await assert.rejects(updateReminderSchedule('retirement','retired',{enabled:true}), (error:any)=>error.statusCode===404)
    let sends=0
    setReminderSenderForTesting((async()=>{sends++;return {ok:true,messageId:'unexpected'}}) as any)
    await evaluateAndDispatchReminders(undefined,now)
    assert.equal(sends,0,'stale custom schedules cannot dispatch even before migration')
    await db.client.executeMultiple(readFileSync(resolve(process.cwd(),'server/db/migrations/0049_retire_custom_reminders.sql'),'utf8'))
    assert.deepEqual((await db.client.execute("SELECT enabled,revision FROM reminder_schedules WHERE id='retired'")).rows,[{enabled:0,revision:2}])
    assert.deepEqual((await db.client.execute("SELECT status FROM reminder_delivery_outbox WHERE id='leased'")).rows,[{status:'suppressed'}])
    assert.deepEqual((await db.client.execute("SELECT * FROM reminder_delivery_outbox WHERE id='submitted'")).rows,submittedBefore)
    assert.deepEqual((await db.client.execute("SELECT * FROM reminder_account_settings WHERE user_id='retirement'")).rows,beforeSettings)
    assert.deepEqual((await db.client.execute("SELECT * FROM reminder_schedules WHERE user_id='retirement' AND id!='retired'")).rows,beforeSupported)
    await assert.rejects(db.client.execute("UPDATE reminder_schedules SET enabled=1 WHERE id='retired'"),/unsupported_reminder_category/)
    await assert.rejects(db.client.execute("INSERT INTO reminder_schedules SELECT 'another',user_id,kind,habit_id,title,destination,time,days_of_week,habit_reminder_mode,timezone,enabled,paused_due_to_downgrade,revision,next_due_utc,last_delivered_at,created_at,updated_at FROM reminder_schedules WHERE id='retired'"),/unsupported_reminder_category/)
    for (const file of ['0050_single_checkin_schedule.sql','0055_reminders_not_a_plan_limit.sql']) {
      await db.client.executeMultiple(readFileSync(resolve(process.cwd(),'server/db/migrations',file),'utf8'))
    }
    const checkin = await configureSchedule('retirement',{kind:'checkin',time:'20:30',daysOfWeek:[0,1,2,3,4,5,6],timezone:'UTC',enabled:false})
    assert.equal(checkin.kind,'checkin','retired records must not block the Check-in')
  } finally {
    setReminderSenderForTesting(null)
    if (previous===undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED=previous
    db.close()
  }
})

test('return stages deduplicate, consume missed opportunities and allow accounts without saved history', async () => {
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
    assert.deepEqual(state.rows[0], { completed_stage: 3, next_due_utc: '2026-09-06T20:30:00.000Z' })
    assert.equal((await evaluateAndDispatchReminders(undefined, new Date('2026-09-08T20:30:00.000Z'))).accepted, 1)
    state = await db.client.execute("SELECT completed_stage,next_due_utc FROM retention_activity_state WHERE user_id='reactivation'")
    assert.deepEqual(state.rows[0], { completed_stage: 7, next_due_utc: '2026-09-15T20:30:00.000Z' })
    assert.deepEqual(messages.map(message => [message.data.kind, message.notification.body]), [
      ['reactivation', 'Pick up where you left off. Save a thought or memory.'],
      ['reactivation', 'Your story is here whenever you’re ready to add to it.']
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
      completed_stage: 3, next_due_utc: '2026-09-06T20:30:00.000Z'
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
    assert.equal((await evaluateAndDispatchReminders(undefined, dayThree)).accepted, 1)
    for (const userId of ['category-off', 'master-off', 'no-history']) {
      assert.equal((await db.client.execute({
        sql: 'SELECT count(*) AS n FROM reminder_delivery_outbox WHERE user_id=?', args: [userId]
      })).rows[0]!.n, userId === 'no-history' ? 1 : 0)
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

test('habit reminders and daily check-ins use the account week-start preference', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const now = new Date('2026-09-13T20:30:00Z')
    for (const kind of ['habit', 'checkin'] as const) {
      const userId = `monday-${kind}`
      await enableAccount(db, userId)
      await grantProjectedPro(db, userId)
      await db.client.execute({ sql: 'INSERT INTO user_preferences(user_id,prefs,updated_at) VALUES (?,?,?)',
        args: [userId, JSON.stringify({ weekStartsOn: 1 }), now.toISOString()] })
      const habit = await createHabit(userId, { ...dailyHabit('Weekly'), config: {
        trackingMode: 'boolean', direction: 'at-least', boolean: { count: 1, oncePerDay: false, interval: 1, unit: 'week' }
      } })
      assert.ok(habit)
      await createHabitEntry(userId, habit.id, { entryDate: '2026-09-07', valueCount: 1 })
      await db.client.execute({ sql: `INSERT INTO days(user_id,date,summary,color,created_at,updated_at)
        VALUES (?,'2026-09-13','Today captured','none',?,?)`, args: [userId, now.toISOString(), now.toISOString()] })
      await dueSchedule(db, userId, { kind, ...(kind === 'habit' ? { habitId: habit.id } : {}),
        ...(kind === 'habit' ? { habitReminderMode: 'when_due' } : {}),
        destination: kind === 'habit' ? 'habits' : 'home', time: '20:30', daysOfWeek: [0,1,2,3,4,5,6], timezone: 'UTC' }, now)
    }
    let sends = 0
    setReminderSenderForTesting((async () => { sends += 1; return { ok: true, messageId: 'unexpected' } }) as any)
    await evaluateAndDispatchReminders(undefined, now)
    assert.equal(sends, 0)
  } finally {
    setReminderSenderForTesting(null)
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = previous
    db.close()
  }
})

test('resurfacing retains its category and takes priority over simultaneous return reminders', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const userId = 'reactivation-memory'
    const now = new Date('2026-09-13T20:30:00.000Z')
    await enableAccount(db, userId, { reactivation: true })
    await recordRetentionActivity(userId, { actionKind: 'journal', now: new Date('2026-09-10T12:00:00Z') })
    await db.client.execute({ sql: `INSERT INTO days(user_id,date,summary,journal_entry,color,created_at,updated_at)
      VALUES (?,'2025-09-13','A memory','A meaningful day with enough remembered detail to make this moment worth revisiting together one year later.','none',?,?)`,
      args: [userId, now.toISOString(), now.toISOString()] })
    await dueSchedule(db, userId, { kind: 'resurfacing', destination: 'home', time: '20:30',
      daysOfWeek: [0,1,2,3,4,5,6], timezone: 'UTC' }, now)
    const messages: any[] = []
    setReminderSenderForTesting((async (_event: unknown, message: unknown) => {
      messages.push(message)
      return { ok: true, messageId: 'memory' }
    }) as any)
    assert.equal((await evaluateAndDispatchReminders(undefined, now)).accepted, 1)
    assert.deepEqual(messages.map(message => [message.data.kind, message.data.destination, message.data.date]),
      [['resurfacing', 'journal', '2025-09-13']])
  } finally {
    setReminderSenderForTesting(null)
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = previous
    db.close()
  }
})

test('schedule edits and deletion preserve the uncertain submission boundary', async () => {
  const db = await setup()
  try {
    const now = new Date('2026-09-13T20:30:00Z')
    for (const action of ['edit', 'delete']) {
      const pending = await insertPendingCheckin(db, `uncertain-${action}`, now)
      await db.client.execute({ sql: `UPDATE reminder_delivery_outbox
        SET status='processing',submitted_at=?,lease_token='lease',lease_expires_at=? WHERE id=?`,
        args: [now.toISOString(), now.toISOString(), pending.occurrenceId] })
      if (action === 'edit') await updateReminderSchedule('uncertain-edit', pending.schedule.id, { time: '21:00' }, { now })
      else {
        await assert.rejects(deleteReminderSchedule('uncertain-delete', pending.schedule.id), /cannot be deleted/)
        await updateReminderSchedule('uncertain-delete', pending.schedule.id, { enabled: false }, { now })
      }
      await recoverUnknownReminderSubmissions(now)
      assert.deepEqual((await db.client.execute({ sql: `SELECT status,diagnostic_code,submitted_at
        FROM reminder_delivery_outbox WHERE id=?`, args: [pending.occurrenceId] })).rows[0], {
        status: 'unknown', diagnostic_code: 'submission_worker_lost', submitted_at: now.toISOString()
      })
    }
  } finally { db.close() }
})

test('action and preference analytics remain distinct across accounts at the same instant', async () => {
  const db = await setup()
  try {
    const now = new Date('2026-09-13T12:00:00Z')
    for (const userId of ['analytics-a', 'analytics-b']) {
      await allowAnalytics(db, userId, now)
      await recordRetentionActivity(userId, { actionKind: 'journal', now })
      await updateReminderAccountSettings(userId, { deliveryOptIn: true }, { now })
    }
    const rows = await db.client.execute(`SELECT event_name,count(*) AS n FROM billing_analytics_outbox
      WHERE event_name IN ('retention_action_completed','notification_preference_changed') GROUP BY event_name ORDER BY event_name`)
    assert.deepEqual(rows.rows, [{ event_name: 'notification_preference_changed', n: 2 }, { event_name: 'retention_action_completed', n: 2 }])
  } finally { db.close() }
})

test('carry-forward memory reads current source content and cannot resurrect deleted text', async () => {
  const db = await setup()
  try {
    const stamp = '2026-09-13T12:00:00Z'
    await ensureReminderAccountSettings('carry-current')
    await db.client.execute({ sql: `INSERT INTO days(user_id,date,summary,journal_entry,color,created_at,updated_at)
      VALUES ('carry-current','2025-09-13','Memory','A long remembered moment worth revisiting together one year later, with enough detail to qualify as a real memory.','none',?,?)`, args: [stamp, stamp] })
    assert.ok(await fetchResurfacingCard('carry-current', '2026-09-13'))
    assert.ok(await fetchResurfacingCard('carry-current', '2026-09-14'))
    await db.client.execute("DELETE FROM days WHERE user_id='carry-current'")
    assert.equal(await fetchResurfacingCard('carry-current', '2026-09-14'), null)
  } finally { db.close() }
})

test('daily resurfacing selection survives unrelated source changes and replaces a deleted source', async () => {
  const db = await setup()
  try {
    const userId = 'stable-daily-resurfacing'
    const stamp = '2026-09-13T12:00:00.000Z'
    await ensureReminderAccountSettings(userId)
    await db.client.execute({ sql: `INSERT INTO days
      (user_id,date,summary,journal_entry,color,created_at,updated_at)
      VALUES (?,?,'A remembered anniversary','This was a meaningful day with enough remembered detail to make the moment worth revisiting together one year later.','none',?,?),
             (?,?,'','Another worthwhile memory with enough detail to qualify, but without media at first.','none',?,?)`, args: [
      userId, '2025-09-13', stamp, stamp,
      userId, '2024-09-13', stamp, stamp
    ] })

    const chosen = await fetchResurfacingCard(userId, '2026-09-13')
    assert.ok(chosen)
    assert.equal(chosen.sourceId, 'day:2025-09-13')

    await db.client.execute({ sql: `INSERT INTO media
      (user_id,id,media_kind,original_fidelity,original_pathname,thumb_pathname,
       original_content_type,thumb_content_type,original_width,original_height,source,created_at,updated_at)
      VALUES (?,?,'image','source-preserved',?,?,'image/jpeg','image/jpeg',1200,900,'upload',?,?)`, args: [
      userId, 'unrelated-upload', `${userId}/unrelated-upload/original`, `${userId}/unrelated-upload/preview`, stamp, stamp
    ] })
    for (const role of ['original', 'preview']) {
      await db.client.execute({ sql: `INSERT INTO media_storage_objects
        (id,user_id,pathname,media_id,role,status,delete_attempts,created_at,updated_at)
        VALUES (?,?,?,?,?,'stored',0,?,?)`, args: [
        `unrelated-upload-${role}`, userId, `${userId}/unrelated-upload/${role}`,
        'unrelated-upload', role, stamp, stamp
      ] })
    }
    await db.client.execute({ sql: `INSERT INTO day_media(user_id,day_date,media_id,sort_order,created_at)
      VALUES (?,?,'unrelated-upload',0,?)`, args: [userId, '2024-09-13', stamp] })
    await invalidateHomeResurfacingCache(userId)

    const afterUnrelatedChange = await fetchResurfacingCard(userId, '2026-09-13')
    assert.equal(afterUnrelatedChange?.resurfacingKey, chosen.resurfacingKey)
    assert.equal(afterUnrelatedChange?.sourceId, chosen.sourceId)

    await db.client.execute({ sql: `DELETE FROM days WHERE user_id=? AND date='2025-09-13'`, args: [userId] })
    await invalidateHomeResurfacingCache(userId)
    const replacement = await fetchResurfacingCard(userId, '2026-09-13')
    assert.equal(replacement?.sourceId, 'day:2024-09-13')
  } finally { db.close() }
})

test('re-enabling delivery and changing check-in time only schedule future inactivity stages', async () => {
  const db = await setup()
  try {
    const userId = 'future-reactivation'
    const baseline = new Date('2026-09-01T12:00:00.000Z')
    await ensureReminderAccountSettings(userId)
    await db.client.execute({ sql: 'UPDATE reminder_account_settings SET reactivation_enabled=0 WHERE user_id=?', args: [userId] })
    await allowAnalytics(db, userId, baseline)
    const schedule = await configureSchedule(userId, {
      kind: 'checkin', destination: 'home', time: '20:30',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC', enabled: true
    })
    await db.client.execute({ sql: `INSERT INTO retention_activity_state
      (user_id,last_action_at,baseline_at,cycle_generation,completed_stage,next_due_utc,created_at,updated_at)
      VALUES (?,?,?,1,0,?,?,?)`, args: [
      userId, baseline.toISOString(), baseline.toISOString(),
      reactivationDueUtc(baseline, 'UTC', '20:30', 3), baseline.toISOString(), baseline.toISOString()
    ] })
    const afterDayThree = new Date('2026-09-04T20:35:00.000Z')
    await updateReminderAccountSettings(userId, {
      deliveryOptIn: true, reactivationEnabled: true
    }, { now: afterDayThree })
    await updateReminderAccountSettings(userId, {
      deliveryOptIn: true, reactivationEnabled: true
    }, { now: new Date(afterDayThree.getTime() + 1_000) })
    assert.deepEqual((await db.client.execute(`SELECT properties_json FROM billing_analytics_outbox
      WHERE user_id='future-reactivation' AND event_name='notification_preference_changed'
      ORDER BY properties_json`)).rows.map(row => JSON.parse(String(row.properties_json))), [
      { category: 'master', reason: 'enabled' },
      { category: 'reactivation', reason: 'enabled' }
    ])
    assert.deepEqual((await db.client.execute(`SELECT completed_stage,next_due_utc
      FROM retention_activity_state WHERE user_id='future-reactivation'`)).rows[0], {
      completed_stage: 3,
      next_due_utc: '2026-09-06T20:30:00.000Z'
    })
    const updated = await updateReminderSchedule(userId, schedule.id, {
      expectedRevision: (await getReminderSchedule(userId, schedule.id))!.revision, time: '21:00'
    }, { now: new Date('2026-09-05T10:00:00.000Z') })
    assert.equal(updated.time, '21:00')
    assert.deepEqual((await db.client.execute(`SELECT completed_stage,next_due_utc
      FROM retention_activity_state WHERE user_id='future-reactivation'`)).rows[0], {
      completed_stage: 3,
      next_due_utc: '2026-09-06T20:30:00.000Z'
    })
  } finally { db.close() }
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
      categoryRef: 'reactivation', activityGeneration: 1 }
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

test('serialized submission permits explicit schedules together but rejects early work', async () => {
  const db = await setup()
  try {
    const now = new Date('2026-09-13T20:30:00.000Z')
    const lower = await insertPendingCheckin(db, 'priority-boundary', now)
    const lease = crypto.randomUUID()
    await db.client.execute({ sql: `UPDATE reminder_delivery_outbox
      SET status='processing',lease_token=?,lease_expires_at=? WHERE id=?`,
      args: [lease, new Date(now.getTime() + 60_000).toISOString(), lower.occurrenceId] })
    const higherId = crypto.randomUUID()
    await db.client.execute({ sql: `INSERT INTO reminder_delivery_outbox
      (id,occurrence_key,schedule_id,schedule_revision,user_id,kind,local_day,due_utc,expires_at,status,next_attempt_at,payload,created_at,updated_at)
      VALUES (?,?,?,1,'priority-boundary','custom','2026-09-13',?,?,'pending',?,'{}',?,?)`, args: [
      higherId, `custom:priority-boundary:2026-09-13`, lower.schedule.id, now.toISOString(),
      new Date(now.getTime() + 15 * 60_000).toISOString(), now.toISOString(), now.toISOString(), now.toISOString()
    ] })
    assert.equal(await reserveReminderSubmission(lower.occurrenceId, lease, now), true)
    await db.client.execute({ sql: 'UPDATE reminder_delivery_outbox SET submitted_at=NULL WHERE id=?', args: [lower.occurrenceId] })
    await db.client.execute({ sql: "UPDATE reminder_delivery_outbox SET status='suppressed' WHERE id=?", args: [higherId] })
    await db.client.execute({ sql: 'UPDATE reminder_delivery_outbox SET due_utc=? WHERE id=?',
      args: [new Date(now.getTime() + 60_000).toISOString(), lower.occurrenceId] })
    assert.equal(await reserveReminderSubmission(lower.occurrenceId, lease, now), false)
    await db.client.execute({ sql: 'UPDATE reminder_delivery_outbox SET due_utc=? WHERE id=?',
      args: [now.toISOString(), lower.occurrenceId] })
    assert.equal(await reserveReminderSubmission(lower.occurrenceId, lease, now), true)
  } finally { db.close() }
})

test('dispatch isolates a malformed first occurrence and still delivers healthy work', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const now = new Date('2026-09-13T20:30:00.000Z')
    const malformed = await insertPendingCheckin(db, 'malformed-first', new Date(now.getTime() - 1_000))
    const healthy = await insertPendingCheckin(db, 'healthy-second', now)
    await db.client.execute({ sql: `UPDATE reminder_delivery_outbox SET payload='{' WHERE id=?`, args: [malformed.occurrenceId] })
    const sent: string[] = []
    setReminderSenderForTesting((async (_event, message) => {
      sent.push(message.token)
      return { ok: true, messageId: 'healthy-message' }
    }) as any)

    const result = await evaluateAndDispatchReminders(undefined, now)
    assert.deepEqual([result.failed, result.accepted], [1, 1])
    assert.deepEqual(sent, ['healthy-second-token'])
    const statuses = await db.client.execute({ sql: `SELECT id,status FROM reminder_delivery_outbox
      WHERE id IN (?,?) ORDER BY id`, args: [malformed.occurrenceId, healthy.occurrenceId] })
    const byId = new Map(statuses.rows.map(row => [row.id, row.status]))
    assert.deepEqual([byId.get(malformed.occurrenceId), byId.get(healthy.occurrenceId)], ['failed', 'accepted'])
  } finally {
    setReminderSenderForTesting(null)
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED
    else process.env.NUXT_REMINDERS_ENABLED = previous
    db.close()
  }
})

test('dispatch batch limit cannot hide a simultaneous higher-priority occurrence', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED
  process.env.NUXT_REMINDERS_ENABLED = 'true'
  const db = await setup()
  try {
    const userId = 'batch-edge'
    const now = new Date('2026-09-13T20:30:00.000Z')
    const low = await insertPendingCheckin(db, userId, now)
    await grantProjectedPro(db, userId)
    const habit = await createHabit(userId,dailyHabit('High priority'))
    assert.ok(habit)
    const highSchedule = await createReminderSchedule(userId, {
      kind: 'habit', habitId:habit.id, destination: 'habits', time: '20:30',
      daysOfWeek: [0], timezone: 'UTC', enabled: true
    })
    await db.client.execute({ sql: `UPDATE reminder_schedules SET next_due_utc=? WHERE id IN (?,?)`, args: [
      new Date(now.getTime() + 24 * 60 * 60_000).toISOString(), low.schedule.id, highSchedule.id
    ] })
    const stored = await db.client.execute({ sql: `SELECT payload FROM reminder_delivery_outbox WHERE id=?`, args: [low.occurrenceId] })
    const lowPayload = JSON.parse(String(stored.rows[0]!.payload))
    for (let index = 1; index < 50; index += 1) {
      const id = crypto.randomUUID()
      const payload = { ...lowPayload, occurrenceId: id }
      await db.client.execute({ sql: `INSERT INTO reminder_delivery_outbox
        (id,occurrence_key,schedule_id,schedule_revision,user_id,kind,local_day,due_utc,expires_at,target_device_id,status,next_attempt_at,payload,created_at,updated_at)
        VALUES (?,?,?,?,?,'checkin',?,?,?,?, 'pending',?,?,?,?)`, args: [
        id, `batch-low-key-${index}`, low.schedule.id, low.schedule.revision, userId, lowPayload.localDate,
        now.toISOString(), new Date(now.getTime() + 15 * 60_000).toISOString(), `${userId}-device`,
        now.toISOString(), JSON.stringify(payload), new Date(now.getTime() - 60_000).toISOString(), now.toISOString()
      ] })
    }
    const highId = crypto.randomUUID()
    const highPayload = {
      ...lowPayload,
      occurrenceId: highId,
      kind: 'habit',
      destination: 'habits',
      scheduleRefs: [{ id: highSchedule.id, revision: highSchedule.revision }]
    }
    await db.client.execute({ sql: `INSERT INTO reminder_delivery_outbox
      (id,occurrence_key,schedule_id,schedule_revision,user_id,kind,local_day,due_utc,expires_at,target_device_id,status,next_attempt_at,payload,created_at,updated_at)
      VALUES (?,?,?,?,?,'habit',?,?,?,?, 'pending',?,?,?,?)`, args: [
      highId, 'batch-high-key', highSchedule.id, highSchedule.revision, userId, lowPayload.localDate,
      now.toISOString(), new Date(now.getTime() + 15 * 60_000).toISOString(), `${userId}-device`,
      now.toISOString(), JSON.stringify(highPayload), now.toISOString(), now.toISOString()
    ] })
    let sends = 0
    setReminderSenderForTesting((async () => {
      sends += 1
      return { ok: true, messageId: 'high-priority-message' }
    }) as any)

    const result = await evaluateAndDispatchReminders(undefined, now)
    const high = (await db.client.execute({ sql: `SELECT status,diagnostic_code FROM reminder_delivery_outbox
      WHERE id=?`, args: [highId] })).rows[0]!
    assert.deepEqual({ accepted: result.accepted, sends, high }, {
      accepted: 50, sends: 50, high: { status: 'accepted', diagnostic_code: null }
    })
    assert.equal((await db.client.execute(`SELECT count(*) AS n FROM reminder_delivery_outbox
      WHERE user_id='batch-edge' AND kind='checkin' AND status='pending'`)).rows[0]!.n, 1)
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

test('memory notification opens Today for active and unseen carried cards, otherwise its source', async () => {
  const db = await setup()
  try {
    const fixture = await previewFixture(db, new Date('2026-09-13T12:00:00Z'))
    setSupabaseServerAuthForTesting({ user: { id: fixture.userId } })
    const resolveFor = (forDate: string) => {
      const event = createH3Event({ method: 'GET', url: `/api/notifications/occurrences/${fixture.occurrenceId}?forDate=${forDate}`, headers: {} } as any,
        { setHeader() {}, getHeader() {}, removeHeader() {} } as any)
      event.context.params = { id: fixture.occurrenceId }
      return notificationResolverHandler(event)
    }
    assert.deepEqual((await resolveFor('2026-09-13')).target, { path: '/app' })
    assert.deepEqual((await resolveFor('2026-09-14')).target, { path: '/app' })
    await db.client.execute({ sql: `INSERT INTO home_resurfacing_suppressions(user_id,scope,suppression_key,for_date,created_at) VALUES (?,'day','2026-09-14', ?, ?)`,
      args: [fixture.userId, '2026-09-14', fixture.now.toISOString()] })
    const fallback = { path: '/app/journal', query: { entry: 'page', tab: 'media', date: fixture.sourceDay } }
    assert.deepEqual((await resolveFor('2026-09-14')).target, fallback)
    assert.deepEqual((await resolveFor('2026-10-20')).target, fallback)
  } finally { db.close() }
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
    await db.client.execute({ sql: `INSERT INTO days(user_id,date,summary,color,created_at,updated_at)
      VALUES ('owner','2025-09-08','Memory','none',?,?)`, args: [now.toISOString(), now.toISOString()] })
    Object.assign(payload, {
      destination: 'home', sourceKind: 'media-day', opaqueRecordId: '2025-09-08', targetDate: '2025-09-08'
    })
    await db.client.execute({ sql: 'UPDATE reminder_delivery_outbox SET payload=? WHERE id=?',
      args: [JSON.stringify(payload), owned.occurrenceId] })
    assert.deepEqual(await notificationResolverHandler(eventFor(owned.occurrenceId)), {
      occurrenceId: owned.occurrenceId,
      target: { path: '/app/journal', query: { entry: 'page', tab: 'media', date: '2025-09-08' } },
      unavailable: false
    })
    Object.assign(payload, {
      destination: 'habits', sourceKind: 'habit-reminder', opaqueRecordId: null, targetDate: '2026-09-08'
    })
    await db.client.execute({ sql: 'UPDATE reminder_delivery_outbox SET payload=? WHERE id=?',
      args: [JSON.stringify(payload), owned.occurrenceId] })
    assert.deepEqual(await notificationResolverHandler(eventFor(owned.occurrenceId)), {
      occurrenceId: owned.occurrenceId,
      target: { path: '/app/habits', query: { date: '2026-09-08' } },
      unavailable: false
    })
    const archivedHabit = await createHabit('owner', dailyHabit('Archived route'))
    assert.ok(archivedHabit)
    await db.client.execute({ sql: `UPDATE habits SET archived_at=? WHERE user_id='owner' AND id=?`,
      args: [now.toISOString(), archivedHabit.id] })
    Object.assign(payload, {
      destination: 'habits', sourceKind: 'habit-reminder', opaqueRecordId: archivedHabit.id,
      targetDate: '2026-09-08'
    })
    await db.client.execute({ sql: 'UPDATE reminder_delivery_outbox SET payload=? WHERE id=?',
      args: [JSON.stringify(payload), owned.occurrenceId] })
    assert.deepEqual(await notificationResolverHandler(eventFor(owned.occurrenceId)), {
      occurrenceId: owned.occurrenceId,
      target: { path: '/app/habits' },
      unavailable: true
    })
    payload.sourceKind = 'habit-milestone'
    await db.client.execute({ sql: 'UPDATE reminder_delivery_outbox SET payload=? WHERE id=?',
      args: [JSON.stringify(payload), owned.occurrenceId] })
    assert.deepEqual(await notificationResolverHandler(eventFor(owned.occurrenceId)), {
      occurrenceId: owned.occurrenceId,
      target: { path: '/app/habits' },
      unavailable: false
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
    await allowAnalytics(db, 'observer', now)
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
      const request = {
        method: 'POST',
        url: `/api/notifications/occurrences/${owned.occurrenceId}/observe`,
        headers: { authorization: 'Bearer native-test-token' }
      }
      const response = { setHeader() {}, getHeader() {}, removeHeader() {} }
      const event = createH3Event(request as any, response as any)
      event.context.params = { id: owned.occurrenceId }
      ;(event as any).web = { request: new Request(`https://app.test${request.url}`, {
        method: 'POST', headers: {
          authorization: 'Bearer native-test-token',
          'content-type': 'application/json'
        }, body: JSON.stringify({ event: eventName })
      }) }
      return event
    }
    setSupabaseServerAuthForTesting({
      client: { auth: { getUser: async (token: string) => ({
        data: { user: token === 'native-test-token' ? { id: 'observer' } : null },
        error: token === 'native-test-token' ? null : new Error('invalid token')
      }) } }
    })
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

test('notification attribution preserves different capture actions independently', async () => {
  const db = await setup()
  try {
    const opened = new Date('2026-09-13T10:00:00.000Z')
    const owned = await insertPendingCheckin(db, 'attribution', opened)
    await allowAnalytics(db, 'attribution', opened)
    await db.client.execute({ sql: `UPDATE reminder_delivery_outbox
      SET opened_at=?,status='accepted' WHERE id=?`, args: [opened.toISOString(), owned.occurrenceId] })
    assert.equal(await captureNotificationAttributedAction('attribution', 'habit', opened), true)
    assert.equal(await captureNotificationAttributedAction('attribution', 'journal', new Date(opened.getTime() + 60_000)), true)
    assert.equal(await captureNotificationAttributedAction('attribution', 'journal', new Date(opened.getTime() + 60_000)), true)
    const events = await db.client.execute(`SELECT dedupe_key,properties_json FROM billing_analytics_outbox
      WHERE user_id='attribution' AND event_name='notification_attributed_action' ORDER BY dedupe_key`)
    assert.equal(events.rows.length, 2)
    assert.deepEqual(events.rows.map(row => JSON.parse(String(row.properties_json)).action_kind).sort(), ['habit', 'journal'])
    assert.equal(await captureNotificationAttributedAction('attribution', 'habit',
      new Date(opened.getTime() + 24 * 60 * 60_000 + 1)), false)
  } finally { db.close() }
})

test('operational cleanup is bounded and preserves occurrence tombstones without private payload', async () => {
  const db = await setup()
  try {
    await ensureReminderAccountSettings('u')
    const old = '2026-01-01T00:00:00.000Z'
    await db.client.execute({ sql: `UPDATE reminder_schedules SET id='s',days_of_week='[0]',next_due_utc=?,created_at=?,updated_at=?
      WHERE user_id='u' AND kind='checkin'`, args: [old, old, old] })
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

test('account export includes reminder preferences without retired or operational retention state', async () => {
  const db = await setup()
  try {
    const userId = 'exporter'
    const stamp = '2026-09-13T00:00:00.000Z'
    await ensureReminderAccountSettings(userId)
    await db.client.execute("UPDATE reminder_account_settings SET delivery_opt_in=1,reactivation_enabled=1,contextual_offer_state='dismissed' WHERE user_id='exporter'")
    const habit = await createHabit(userId, dailyHabit('Exported reminder'))
    await createReminderSchedule(userId, { kind: 'habit', habitId: habit!.id, time: '20:30', daysOfWeek: [1],
      habitReminderMode: 'when_due', timezone: 'UTC', enabled: true })
    await recordRetentionActivity(userId, { actionKind: 'journal', now: new Date(stamp) })
    let json = ''
    for await (const chunk of accountExportDataChunks(userId, stamp)) json += chunk
    const parsed = accountExportDataSchema.parse(JSON.parse(json))
    assert.equal(parsed.schemaVersion, ACCOUNT_EXPORT_SCHEMA_VERSION)
    assert.equal(parsed.settings.reminders.schedules.find(item => item.kind === 'habit')!.habitReminderMode, 'when_due')
    assert.deepEqual(parsed.settings.reminders.schedules.find(item => item.kind === 'habit')!.daysOfWeek, [1])
    assert.deepEqual(parsed.settings.reminders.account && {
      deliveryOptIn: parsed.settings.reminders.account.deliveryOptIn,
      reactivationEnabled: parsed.settings.reminders.account.reactivationEnabled
    }, { deliveryOptIn: true, reactivationEnabled: true })
    assert.equal(json.includes('contextualOfferState'), false)
    assert.equal(json.includes('weeklyReflections'), false)
    assert.equal(json.includes('retention_activity_state'), false)
    assert.equal(json.includes('last_action_at'), false)
    for (const table of [
      'retention_activity_state', 'retention_activity_intents',
      'retention_source_exposures', 'home_resurfacing_suppressions'
    ]) {
      assert.ok(ACCOUNT_DELETION_DATABASE_TABLES.includes(table), `missing account deletion owner ${table}`)
    }
  } finally { db.close() }
})

test('migration chain removes Weekly Review and safely preserves remaining delivery and export state', async () => {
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

    await client.executeMultiple(readFileSync(resolve(process.cwd(), 'server/db/migrations/0037_notification_retention_corrections.sql'), 'utf8'))
    await client.executeMultiple(`
      INSERT OR REPLACE INTO billing_runtime_state(id,environment,policy_version,updated_at) VALUES (1,'staging',1,'${stamp}');
      INSERT INTO billing_access_projection(user_id,environment,plan,valid_until,policy_version,updated_at)
        VALUES ('u','staging','pro','2099-01-01T00:00:00.000Z',1,'${stamp}');
      INSERT INTO account_lifecycle(user_id,created_at,updated_at) VALUES ('u','${stamp}','${stamp}');
      INSERT INTO reminder_schedules
        (id,user_id,kind,destination,time,days_of_week,timezone,enabled,revision,next_due_utc,created_at,updated_at)
        VALUES ('weekly','u','weekly_reflection','review','20:30','[0]','UTC',1,4,'${stamp}','${stamp}','${stamp}');
      INSERT INTO reminder_schedules
        (id,user_id,kind,title,destination,time,days_of_week,timezone,enabled,revision,next_due_utc,created_at,updated_at)
        VALUES ('custom','u','custom','Capture','review','20:30','[0]','UTC',0,2,'${stamp}','${stamp}','${stamp}');
      INSERT INTO weekly_reviews(user_id,week_start,week_end_exclusive,timezone,note,created_at,updated_at)
        VALUES ('u','2026-09-06','2026-09-13','UTC','Saved reflection','${stamp}','${stamp}');
      INSERT INTO retention_activity_days(user_id,local_date,action_kind,occurred_at)
        VALUES ('u','2026-09-13','journal','${stamp}');
      INSERT INTO retention_source_exposures(user_id,source_identity,surface,exposed_on,exposed_at)
        VALUES ('u','day:1','review','2026-09-13','${stamp}'),('u','day:2','home','2026-09-13','${stamp}');
      INSERT INTO reminder_delivery_outbox
        (id,occurrence_key,schedule_id,schedule_revision,user_id,kind,local_day,due_utc,expires_at,status,payload,created_at,updated_at)
        SELECT 'weekly-out','weekly-key','weekly',4,user_id,'weekly_reflection',local_day,due_utc,expires_at,'pending',
          '{"destination":"review","weekStart":"2026-09-06"}',created_at,updated_at FROM reminder_delivery_outbox WHERE id='o';
      INSERT INTO reminder_delivery_outbox
        (id,occurrence_key,user_id,kind,category_ref,activity_generation,local_day,due_utc,expires_at,status,payload,created_at,updated_at)
        SELECT 'reactivation-out','reactivation-key',user_id,'reactivation','reactivation',1,local_day,due_utc,expires_at,'processing',
          '{"destination":"review","weekStart":"2026-09-06"}',created_at,updated_at FROM reminder_delivery_outbox WHERE id='o';
      INSERT INTO reminder_delivery_outbox
        (id,occurrence_key,schedule_id,schedule_revision,user_id,kind,local_day,due_utc,expires_at,status,payload,created_at,updated_at)
        SELECT 'malformed','malformed-key',schedule_id,schedule_revision,user_id,kind,local_day,due_utc,expires_at,status,
          'invalid-json',created_at,updated_at FROM reminder_delivery_outbox WHERE id='o';
      INSERT INTO billing_analytics_outbox(id,user_id,environment,event_name,dedupe_key,properties_json,created_at,updated_at)
        VALUES ('old','u','staging','weekly_review_viewed','old','{}','${stamp}','${stamp}'),
          ('action','u','staging','notification_attributed_action','action','{"action_kind":"review_view"}','${stamp}','${stamp}'),
          ('keep','u','staging','notification_opened','keep','{}','${stamp}','${stamp}');
      INSERT INTO account_export_jobs(id,user_id,request_key,state,phase,snapshot_cursor_json,generated_at,created_at,updated_at)
        VALUES ('inflight','u','export-key','preparing','archive','{"document":"data","state":{"section":"weekly-reflections"}}','${stamp}','${stamp}','${stamp}'),
          ('ready','u','ready-key','ready','archive',NULL,'${stamp}','${stamp}','${stamp}');
    `)
    const migrationDirectory = resolve(process.cwd(), 'server/db/migrations')
    for (const file of readdirSync(migrationDirectory).filter(file => /^00(38|39|40|41|42)_.*\.sql$/.test(file)).sort()) {
      await client.executeMultiple(readFileSync(resolve(migrationDirectory, file), 'utf8'))
    }
    const preservedIndexes = ['idx_reminder_outbox_expiry', 'idx_reminder_outbox_lease',
      'idx_reminder_outbox_cleanup', 'idx_retention_source_exposures_cleanup']
    for (const name of preservedIndexes) assert.equal((await client.execute({
      sql: "SELECT name FROM sqlite_master WHERE type='index' AND name=?", args: [name]
    })).rows.length, 1)
    // 0042 is not replayable once its media column exists, as on staging.
    await assert.rejects(client.executeMultiple(readFileSync(resolve(migrationDirectory, '0042_scheduled_work_indexes.sql'), 'utf8')), /duplicate column/)
    const removal = readFileSync(resolve(migrationDirectory, '0043_remove_weekly_review.sql'), 'utf8')
    await client.execute({ sql: "UPDATE reminder_delivery_outbox SET submitted_at=? WHERE id='weekly-out'", args: [new Date().toISOString()] })
    await assert.rejects(client.executeMultiple(removal), /retired_review_submissions_require_48h_cooldown/)
    assert.equal((await client.execute("SELECT count(*) AS n FROM weekly_reviews")).rows[0]!.n, 1)
    await client.execute({ sql: "UPDATE reminder_delivery_outbox SET submitted_at=? WHERE id='weekly-out'", args: [stamp] })
    const beforeRevision = Number((await client.execute("SELECT content_revision FROM account_lifecycle WHERE user_id='u'")).rows[0]!.content_revision)
    await client.executeMultiple(removal)
    assert.equal((await client.execute("SELECT count(*) AS n FROM sqlite_master WHERE name IN ('weekly_reviews','retention_activity_days','removal_submission_guard')")).rows[0]!.n, 0)
    assert.deepEqual((await client.execute("SELECT id,destination,revision,enabled FROM reminder_schedules ORDER BY id")).rows, [
      { id: 'custom', destination: 'home', revision: 3, enabled: 0 },
      { id: 's', destination: 'home', revision: 2, enabled: 1 }
    ])
    assert.equal((await client.execute("SELECT content_revision FROM account_lifecycle WHERE user_id='u'")).rows[0]!.content_revision, beforeRevision + 1)
    assert.equal((await client.execute("SELECT delivery_opt_in FROM reminder_account_settings WHERE user_id='u'")).rows[0]!.delivery_opt_in, 1)
    assert.equal((await client.execute("SELECT count(*) AS n FROM reminder_delivery_outbox WHERE kind='weekly_reflection'")).rows[0]!.n, 0)
    assert.deepEqual((await client.execute("SELECT status,payload FROM reminder_delivery_outbox WHERE id='reactivation-out'")).rows[0], {
      status: 'suppressed', payload: '{"destination":"home"}'
    })
    assert.equal((await client.execute("SELECT payload FROM reminder_delivery_outbox WHERE id='malformed'")).rows[0]!.payload, 'invalid-json')
    assert.equal((await client.execute("SELECT status FROM reminder_delivery_outbox WHERE id='o'")).rows[0]!.status, 'pending')
    assert.deepEqual((await client.execute("SELECT surface FROM retention_source_exposures")).rows, [{ surface: 'home' }])
    assert.deepEqual((await client.execute("SELECT id FROM billing_analytics_outbox")).rows, [{ id: 'keep' }])
    assert.deepEqual((await client.execute("SELECT state,phase,snapshot_cursor_json FROM account_export_jobs WHERE id='inflight'")).rows[0], {
      state: 'preparing', phase: 'snapshot', snapshot_cursor_json: '{"document":"reset"}'
    })
    assert.equal((await client.execute("SELECT state FROM account_export_jobs WHERE id='ready'")).rows[0]!.state, 'ready')
    await client.executeMultiple(readFileSync(resolve(migrationDirectory, '0044_account_export_v5_reset.sql'), 'utf8'))
    assert.equal((await client.execute("SELECT snapshot_cursor_json FROM account_export_jobs WHERE id='inflight'")).rows[0]!.snapshot_cursor_json, '{"document":"reset"}')
    assert.equal((await client.execute("SELECT state FROM account_export_jobs WHERE id='ready'")).rows[0]!.state, 'ready')

    await client.executeMultiple(readFileSync(resolve(migrationDirectory, '0045_habit_reminders_all_plans.sql'), 'utf8'))
    assert.equal((await client.execute("SELECT delivery_opt_in FROM reminder_account_settings WHERE user_id='u'")).rows[0]!.delivery_opt_in, 1)
    assert.deepEqual((await client.execute("SELECT id,revision,enabled FROM reminder_schedules ORDER BY id")).rows, [
      { id: 'custom', revision: 3, enabled: 0 }, { id: 's', revision: 2, enabled: 1 }
    ])

    await client.executeMultiple(`INSERT INTO habits(id,user_id,title,start_date,created_at,updated_at)
      VALUES ('mode-habit','u','Saved habit','2026-01-01','2026-09-13T00:00:00.000Z','2026-09-13T00:00:00.000Z');
      INSERT INTO reminder_schedules(id,user_id,kind,habit_id,destination,time,days_of_week,timezone,enabled,revision,next_due_utc,created_at,updated_at)
      VALUES ('mode-schedule','u','habit','mode-habit','habits','20:30','[1,3]','UTC',1,7,
        '2026-09-14T20:30:00.000Z','2026-09-13T00:00:00.000Z','2026-09-13T00:00:00.000Z');`)
    const beforeModes = (await client.execute('SELECT * FROM reminder_schedules ORDER BY id')).rows
    const readyArchive = (await client.execute("SELECT * FROM account_export_jobs WHERE id='ready'")).rows[0]
    await client.executeMultiple(readFileSync(resolve(migrationDirectory, '0046_habit_reminder_modes.sql'), 'utf8'))
    assert.deepEqual((await client.execute('SELECT * FROM reminder_schedules ORDER BY id')).rows,
      beforeModes.map(row => ({ ...row, habit_reminder_mode: 'selected_days' })))
    assert.deepEqual((await client.execute("SELECT * FROM account_export_jobs WHERE id='ready'")).rows[0], readyArchive)
    assert.equal((await client.execute("SELECT snapshot_cursor_json FROM account_export_jobs WHERE id='inflight'")).rows[0]!.snapshot_cursor_json, '{"document":"reset"}')
    await assert.rejects(client.execute("UPDATE reminder_schedules SET habit_reminder_mode='invalid' WHERE id='s'"), /CHECK constraint/)
    await assert.rejects(client.execute("UPDATE reminder_schedules SET habit_reminder_mode='when_due' WHERE id='custom'"), /CHECK constraint/)
    const contentRevision = (await client.execute("SELECT content_revision FROM account_lifecycle WHERE user_id='u'")).rows[0]!.content_revision as number
    await client.execute("UPDATE reminder_schedules SET habit_reminder_mode='when_due' WHERE id='mode-schedule'")
    assert.equal((await client.execute("SELECT content_revision FROM account_lifecycle WHERE user_id='u'")).rows[0]!.content_revision, contentRevision + 1)

    await client.executeMultiple(readFileSync(resolve(migrationDirectory, '0047_habit_reminder_due_filter.sql'), 'utf8'))
    assert.deepEqual((await client.execute("SELECT days_of_week,revision FROM reminder_schedules WHERE id='mode-schedule'")).rows[0], {
      days_of_week: '[0,1,2,3,4,5,6]', revision: 8
    })
    assert.deepEqual((await client.execute("SELECT * FROM account_export_jobs WHERE id='ready'")).rows[0], readyArchive)

    await client.executeMultiple(`
      INSERT INTO retention_activity_state(user_id,last_foreground_at,last_action_at,baseline_at,cycle_generation,completed_stage,next_due_utc,created_at,updated_at)
        VALUES ('u','2026-09-13T10:00:00.000Z','2026-09-13T10:00:00.000Z','2026-09-13T10:00:00.000Z',4,3,'2026-09-20T20:30:00.000Z','${stamp}','${stamp}');
      INSERT INTO account_lifecycle(user_id,created_at,updated_at) VALUES ('uninitialized-legacy','${stamp}','${stamp}');
      INSERT INTO reminder_delivery_outbox(id,occurrence_key,user_id,kind,local_day,category_ref,activity_generation,due_utc,expires_at,status,payload,submitted_at,created_at,updated_at)
        VALUES ('legacy-unsent','legacy-unsent','u','reactivation','2026-09-13','reactivation',4,'${stamp}','${stamp}','pending','{}',NULL,'${stamp}','${stamp}'),
          ('legacy-submitted','legacy-submitted','u','reactivation','2026-09-13','reactivation',4,'${stamp}','${stamp}','unknown','{}','${stamp}','${stamp}','${stamp}');
    `)
    const submittedBefore = (await client.execute("SELECT * FROM reminder_delivery_outbox WHERE id='legacy-submitted'")).rows[0]
    const schedulesBeforeCadence = (await client.execute('SELECT * FROM reminder_schedules ORDER BY id')).rows
    await client.executeMultiple(readFileSync(resolve(migrationDirectory, '0048_notification_cadence_and_photo_preferences.sql'), 'utf8'))
    await client.executeMultiple(readFileSync(resolve(migrationDirectory, '0049_retire_custom_reminders.sql'), 'utf8'))
    await client.executeMultiple(readFileSync(resolve(migrationDirectory, '0050_single_checkin_schedule.sql'), 'utf8'))
    assert.deepEqual((await client.execute('SELECT * FROM reminder_schedules ORDER BY id')).rows, schedulesBeforeCadence)
    assert.deepEqual((await client.execute("SELECT * FROM reminder_delivery_outbox WHERE id='legacy-submitted'")).rows[0], submittedBefore)
    assert.equal((await client.execute("SELECT status FROM reminder_delivery_outbox WHERE id='legacy-unsent'")).rows[0]!.status, 'suppressed')
    const migratedCadence = (await client.execute("SELECT baseline_at,cycle_generation,completed_stage,policy_version,first_native_seen_at,day_zero_handled_at FROM retention_activity_state WHERE user_id='u'")).rows[0]!
    assert.equal(migratedCadence.baseline_at, '2026-09-13T10:00:00.000Z')
    assert.equal(migratedCadence.cycle_generation, 5)
    assert.equal(migratedCadence.completed_stage, 3)
    assert.equal(migratedCadence.policy_version, 0)
    assert.equal(migratedCadence.first_native_seen_at, null)
    assert.ok(migratedCadence.day_zero_handled_at)
    assert.deepEqual((await client.execute("SELECT delivery_opt_in,photo_previews_enabled,notification_defaults_version FROM reminder_account_settings WHERE user_id='u'")).rows[0], {
      delivery_opt_in: 1, photo_previews_enabled: 0, notification_defaults_version: 0
    })
    assert.equal((await client.execute("SELECT notification_defaults_version FROM reminder_account_settings WHERE user_id='uninitialized-legacy'")).rows[0]!.notification_defaults_version, 0)
    assert.deepEqual((await client.execute("SELECT * FROM account_export_jobs WHERE id='ready'")).rows[0], readyArchive)
    assert.equal((await client.execute("SELECT snapshot_cursor_json FROM account_export_jobs WHERE id='inflight'")).rows[0]!.snapshot_cursor_json, '{"document":"reset"}')
    assert.deepEqual((await client.execute('PRAGMA foreign_key_check')).rows, [])
    // 0054: existing account zones start following the device until the user picks one.
    await client.executeMultiple(readFileSync(resolve(migrationDirectory, '0054_reminder_timezone_source.sql'), 'utf8'))
    assert.equal((await client.execute("SELECT timezone_source FROM reminder_account_settings WHERE user_id='u'")).rows[0]!.timezone_source, 'device')
    // 0055: reminders stop being a plan limit; earlier downgrade pauses lose their marker but stay
    // off, and an account being deleted is skipped (its lifecycle guard forbids edits).
    await client.execute("UPDATE reminder_schedules SET enabled=0, paused_due_to_downgrade=1 WHERE id='s'")
    await client.execute({ sql: `INSERT INTO reminder_schedules
      (id,user_id,kind,destination,time,days_of_week,timezone,enabled,paused_due_to_downgrade,revision,next_due_utc,created_at,updated_at)
      VALUES ('leaving-s','leaving','checkin','home','20:30','[0]','UTC',0,1,1,?,?,?)`, args: [stamp, stamp, stamp] })
    await client.execute({ sql: "INSERT OR REPLACE INTO account_lifecycle (user_id,state,created_at,updated_at) VALUES ('leaving','deleting',?,?)", args: [stamp, stamp] })
    await client.executeMultiple(readFileSync(resolve(migrationDirectory, '0055_reminders_not_a_plan_limit.sql'), 'utf8'))
    assert.deepEqual((await client.execute("SELECT enabled,paused_due_to_downgrade FROM reminder_schedules WHERE id='s'")).rows[0], { enabled: 0, paused_due_to_downgrade: 0 })
    assert.equal((await client.execute("SELECT paused_due_to_downgrade FROM reminder_schedules WHERE id='leaving-s'")).rows[0]!.paused_due_to_downgrade, 1)
    await client.execute("UPDATE reminder_schedules SET enabled=1 WHERE id='s'") // later assertions start from an enabled schedule
    await assert.rejects(client.execute({ sql: `INSERT INTO reminder_schedules
      (id,user_id,kind,destination,time,days_of_week,timezone,enabled,revision,next_due_utc,created_at,updated_at)
      VALUES ('dup','u','checkin','home','20:30','[0]','UTC',0,1,NULL,'x','x')`, args: [] }), /reminder_already_exists|UNIQUE/)

    // Rebuilt tables must retain the same indexes and lifecycle/quota fences as a clean install.
    const clean = await setup()
    try {
      for (const table of ['reminder_schedules', 'reminder_delivery_outbox', 'retention_source_exposures', 'retention_activity_state', 'reminder_account_settings', 'push_device_tokens']) {
        const query = { sql: "SELECT name,type FROM sqlite_master WHERE tbl_name=? AND type IN ('index','trigger') ORDER BY name", args: [table] }
        assert.deepEqual((await client.execute(query)).rows, (await clean.client.execute(query)).rows, table)
        assert.deepEqual((await client.execute(`PRAGMA table_info(${table})`)).rows, (await clean.client.execute(`PRAGMA table_info(${table})`)).rows, table)
      }
    } finally { clean.close() }
    await assert.rejects(client.execute("UPDATE reminder_schedules SET kind='weekly_reflection' WHERE id='custom'"))
    await assert.rejects(client.execute("UPDATE reminder_schedules SET destination='review' WHERE id='custom'"), /CHECK constraint/)
    await client.execute("UPDATE billing_access_projection SET plan='free' WHERE user_id='u'")
    await assert.rejects(client.execute("UPDATE reminder_schedules SET enabled=1 WHERE id='custom'"), /unsupported_reminder_category/)
    await client.execute("UPDATE account_lifecycle SET state='deleting' WHERE user_id='u'")
    await assert.rejects(client.execute("UPDATE retention_activity_state SET completed_stage=5 WHERE user_id='u'"), /account_inactive/)
    await assert.rejects(client.execute("UPDATE reminder_schedules SET enabled=0,habit_reminder_mode='selected_days' WHERE id='mode-schedule'"), /account_inactive/)
    await assert.rejects(client.execute("UPDATE reminder_schedules SET title='changed' WHERE id='custom'"), /account_inactive/)
    await client.execute("UPDATE reminder_schedules SET enabled=0 WHERE id='s'")
  } finally { client.close() }
})


test('deterministic UI and native contracts preserve explicit consent and replay guards', () => {
  const settings = readFileSync(resolve(process.cwd(), 'app/components/reminders/RemindersSettingsCard.vue'), 'utf8')
  assert.match(settings, /return 'From Your Journey'/)
  assert.match(settings, /mediaPreviewsInfo/)
  assert.doesNotMatch(settings, /About Memories notifications|memory notifications/)
  const channelResources = readFileSync(resolve(process.cwd(), 'android/app/src/main/res/values/strings.xml'), 'utf8')
  const nativeActivity = readFileSync(resolve(process.cwd(), 'android/app/src/main/java/co/allmydays/app/MainActivity.java'), 'utf8')
  assert.match(channelResources, /default_notification_channel_id">reminders</)
  assert.match(nativeActivity, /ensureReminderNotificationChannel\(\)/)
  assert.match(nativeActivity, /getString\(R\.string\.default_notification_channel_id\)/)
  assert.match(nativeActivity, /NotificationManager\.IMPORTANCE_HIGH/)
  const mobileSettings = readFileSync(resolve(process.cwd(), 'app/pages/app/settings/[section].vue'), 'utf8')
  const nativePlugin = readFileSync(resolve(process.cwd(), 'app/plugins/capacitor-native.client.ts'), 'utf8')
  const reminderState = readFileSync(resolve(process.cwd(), 'app/composables/useReminders.ts'), 'utf8')
  const contextualOffer = readFileSync(resolve(process.cwd(), 'app/composables/useContextualReminderOffer.ts'), 'utf8')
  const journalPage = readFileSync(resolve(process.cwd(), 'app/pages/app/journal.vue'), 'utf8')
  const storyPage = readFileSync(resolve(process.cwd(), 'app/pages/app/story.vue'), 'utf8')
  const scheduler = readFileSync(resolve(process.cwd(), 'server/utils/reminderScheduler.ts'), 'utf8')
  const analyticsIdentity = readFileSync(resolve(process.cwd(), 'app/plugins/observability-user.client.ts'), 'utf8')
  const analyticsPrompt = readFileSync(resolve(process.cwd(), 'app/components/analytics/AnalyticsConsentPrompt.vue'), 'utf8')
  const habitReminderControl = readFileSync(resolve(process.cwd(), 'app/components/reminders/HabitReminderControl.vue'), 'utf8')
  const habitReminderEditor = readFileSync(resolve(process.cwd(), 'app/composables/useHabitReminderEditor.ts'), 'utf8')
  const mobileHabitFlow = readFileSync(resolve(process.cwd(), 'app/components/mobile/habits/MobileHabitCreateFlow.vue'), 'utf8')
  const goalStep = mobileHabitFlow.slice(mobileHabitFlow.indexOf('<section v-else-if="step === 3"'),
    mobileHabitFlow.indexOf('<section v-else-if="step === 4"'))
  const scheduleStep = mobileHabitFlow.slice(mobileHabitFlow.indexOf('<section v-else-if="step === 4"'),
    mobileHabitFlow.indexOf('<section v-else class="mobile-habit-wizard-step">'))
  assert.match(goalStep, /v-if="scopeSelectorVisible"[\s\S]*Which entries should use the new goal\?/)
  assert.doesNotMatch(scheduleStep, /Goal change scope|Which entries should use the new goal\?/)
  assert.match(goalStep, /label="If you do not log"/)
  assert.match(goalStep, /<strong>Repeat target<\/strong>/)
  assert.doesNotMatch(scheduleStep, /missedEntryMode|scopeSelectorVisible/)
  assert.match(scheduleStep, /When does it start\?/)
  assert.ok(scheduleStep.indexOf('label="Start date"') < scheduleStep.indexOf('<HabitReminderControl'))
  const webHabitFlow = readFileSync(resolve(process.cwd(), 'app/components/habits/AddHabitModal.vue'), 'utf8')
  const webGoalStep = webHabitFlow.slice(webHabitFlow.indexOf('<section v-else-if="currentStep === 3"'),
    webHabitFlow.indexOf('<section v-else-if="currentStep === 4"'))
  const webDatesStep = webHabitFlow.slice(webHabitFlow.indexOf('<section v-else-if="currentStep === 4"'),
    webHabitFlow.indexOf('<section v-else class="space-y-4">'))
  assert.match(webGoalStep, /If you do not log anything/)
  assert.match(webGoalStep, /v-if="scopeSelectorVisible"[\s\S]*Which entries should use the new goal\?/)
  assert.match(webGoalStep, />Repeat target<\/p>/)
  assert.doesNotMatch(webDatesStep, /missedEntryMode|scopeSelectorVisible/)
  assert.ok(webDatesStep.indexOf('label="Start date"') < webDatesStep.indexOf('<HabitReminderControl'))
  assert.match(webHabitFlow, /label: 'Schedule'/)
  assert.doesNotMatch(webHabitFlow, /blankDaySummary|>Blank days</)
  assert.doesNotMatch(mobileHabitFlow, /reviewBlankDays|>Blank days</)
  assert.match(webHabitFlow, /v-if="scopeSelectorVisible"\s+type="button"[\s\S]*?@click="goToStep\(3\)"/)
  assert.doesNotMatch(webHabitFlow, /Back to review|isEditMode\.value \? 5 : currentStep\.value - 1/)
  const advanceStep = webHabitFlow.slice(webHabitFlow.indexOf('const advanceStep ='), webHabitFlow.indexOf('const retreatStep ='))
  assert.doesNotMatch(advanceStep, /isEditMode|currentStep\.value = 5/)
  assert.match(advanceStep, /validateStep\(currentStep\.value\)/)
  assert.match(webHabitFlow, /v-if="currentStep > 1"/)
  for (const flow of [webHabitFlow, mobileHabitFlow]) {
    const footer = flow.slice(flow.indexOf(flow === webHabitFlow ? '<footer ' : '<template #footer>'))
    assert.match(footer, /v-if="isEditMode"[\s\S]*?@click="goToStep\(5\)"/)
    assert.ok(footer.indexOf('Review changes') < footer.indexOf('Next'), 'Review shortcut precedes Next')
  }
  assert.match(mobileHabitFlow, /scopeSelectorVisible\.value \? applyScope\.value : 'future'/)

  assert.doesNotMatch(habitReminderControl, /ReminderTimeZoneControl|Change account time zone|settingsContent/)
  assert.match(habitReminderEditor, /const timezone = computed\(\(\) => reminders\.settings\.value\?\.timezone/)
  assert.match(habitReminderControl, /v-if="editor\.loading\.value && !editor\.ready\.value"/)
  assert.doesNotMatch(habitReminderControl, /08:00|21:59|min="|max="/)
  assert.match(habitReminderEditor, /validateScheduleTime\(time\.value, 'habit'\)/)
  const modeControl = readFileSync(resolve(process.cwd(), 'app/components/reminders/HabitReminderModeControl.vue'), 'utf8')
  assert.match(modeControl, /<UCheckbox/)
  assert.match(modeControl, /label="Only remind when due"/)
  assert.doesNotMatch(modeControl, /MobileSegmentedControl|<USelect|Follows Today’s due status and skips resolved days\.|truncate|line-clamp/)
  assert.doesNotMatch(habitReminderControl, /v-if="editor\.habitReminderMode\.value === 'selected_days'"/)
  assert.doesNotMatch(settings, /formKind !== 'habit' \|\| formHabitReminderMode === 'selected_days'/)
  assert.doesNotMatch(habitReminderControl, /Daily or recurring push notifications|Local time|type="time"/)
  assert.doesNotMatch(settings, /Local time|type="time"/)
  const timeInput = readFileSync(resolve(process.cwd(), 'app/components/reminders/ReminderTimeInput.vue'), 'utf8')
  const deliveryNotice = readFileSync(resolve(process.cwd(), 'app/components/reminders/ReminderMobileDeliveryNotice.vue'), 'utf8')
  assert.match(timeInput, /<UInputTime/)
  assert.doesNotMatch(timeInput, /icon=|i-lucide-clock/)
  assert.match(deliveryNotice, /text-amber|text-warning|color="warning"/)
  assert.match(deliveryNotice, /text-center/)
  assert.match(settings, /validateScheduleTime\(formTime\.value, formKind\.value\)/)
  assert.match(habitReminderControl, /v-if="isNative && \(!editor\.deliveryOptIn\.value \|\| editor\.permissionPending\.value\)"/)
  assert.match(deliveryNotice, /Receive reminders in the iOS or Android app\./)
  assert.match(deliveryNotice, /Enable notifications in the iOS or Android app to receive reminders\./)
  assert.match(habitReminderControl, /v-if="isNative && editor\.permissionMessage\.value && editor\.deliveryOptIn\.value && !editor\.permissionPending\.value" role="status"/)
  for (const control of [habitReminderControl, settings]) {
    assert.match(control, /const \{ weekStartsOn \} = useUserPreferences\(\)/)
    assert.match(control, /orderWeekdayLabels\(\[0, 1, 2, 3, 4, 5, 6\] as const, weekStartsOn\.value\)/)
    assert.match(control, /v-for="day in weekdayOrder"/)
    // Mobile shows one letter, web three; one template or separate mobile/web branches.
    assert.match(control, /weekdays\[day\]\.slice\(0, (useMobileShell \? 1 : 3|1)\)/)
    assert.match(control, /:aria-label="weekdays\[day\]"/)
  }

  const registration = mobileSettings.indexOf('await push.register()')
  const consent = mobileSettings.indexOf('await reminders.updateSettings({ deliveryOptIn: true })')
  assert.ok(registration >= 0 && consent > registration, 'native permission and registration must precede delivery consent')
  assert.doesNotMatch(settings, /Paused on Free|pausedDueToDowngrade/)
  assert.match(mobileSettings, /Unavailable in this build/)
  assert.match(mobileSettings, /Permission needed/)
  assert.doesNotMatch(mobileSettings, /setNotificationsEnabled\(true\)/)

  const authCheck = nativePlugin.indexOf('if (!sessionResult.session)')
  const openedGuard = nativePlugin.indexOf('openedOccurrences.value.has(data.occurrenceId)')
  assert.ok(authCheck >= 0 && openedGuard > authCheck, 'cold-auth taps must remain replayable after sign-in')
  assert.match(nativePlugin, /observedOccurrences\.value\.clear\(\)/)
  assert.match(nativePlugin, /presentedOccurrences\.value\.clear\(\)/)
  assert.match(nativePlugin, /reportedOpenedOccurrences\.value\.clear\(\)/)
  assert.match(nativePlugin, /openedOccurrences\.value\.clear\(\)/)
  assert.match(nativePlugin, /observedOccurrences\.value\.delete\(parsed\.data\.occurrenceId\)/)
  assert.match(nativePlugin, /reportedOpenedOccurrences\.value\.delete\(data\.occurrenceId\)/)
  assert.match(nativePlugin, /openedOccurrences\.value\.delete\(data\.occurrenceId\)/)
  assert.match(nativePlugin, /error instanceof AccountClientOperationInvalidatedError/)
  assert.doesNotMatch(nativePlugin, /router\.push\(reminderRoute\(data\)\)/)
  assert.match(reminderState, /ownerUserId\.value !== initialUserId/)
  assert.match(reminderState, /resetReminderState\(\)/)
  assert.match(contextualOffer, /nativeCapabilities\.isNative\(\)/)
  assert.match(contextualOffer, /contextualOfferState !== 'available'/)
  assert.match(contextualOffer, /\/api\/reminders\/contextual-offer\/claim/)
  assert.doesNotMatch(contextualOffer, /requestAndRegisterPushDevice/)
  assert.match(journalPage, /contextualReminderOffer\.checkAfterMeaningfulAction\('journal'\)/)
  assert.match(storyPage, /contextualReminderOffer\.checkAfterMeaningfulAction\(\)/)
  assert.match(scheduler, /reserveReminderSubmission\(row\.id, row\.leaseToken!, now, budget\.contentRevision\)/)
  assert.equal((scheduler.match(/reminderSender\(/g) ?? []).length, 1,
    'all categories must pass through the shared submission reservation before transport')
  assert.match(analyticsIdentity, /watch\(\[authReady, user\]/)
  assert.match(analyticsIdentity, /consent\.pauseForSessionResolution\(\)/)
  assert.match(analyticsIdentity, /if \(!ready\)/)
  assert.match(analyticsPrompt, /waitUntilReady\(\)/)
  assert.match(analyticsPrompt, /ready\.value && authReady\.value/)

  for (const relative of [
    'app/components/analytics/AnalyticsConsentControl.vue',
    'app/components/analytics/AnalyticsConsentPrompt.vue',
    'app/components/app/OptionsModal.vue',
    'app/components/mobile/MobileAppShell.vue',
    'app/components/reminders/RemindersSettingsCard.vue',
    'app/components/reminders/HabitReminderControl.vue',
    'app/components/reminders/HabitReminderModeControl.vue',
    'app/components/reminders/ReminderTimeInput.vue',
    'app/components/reminders/ReminderMobileDeliveryNotice.vue',
    'app/components/reminders/ReminderTimeZoneControl.vue',
    'app/components/habits/AddHabitModal.vue',
    'app/components/mobile/habits/MobileHabitCreateFlow.vue',
    'app/components/mobile/habits/MobileHabitsView.vue',
    'app/pages/app/habits.vue',
    'app/pages/app/index.vue',
    'app/pages/app/journal.vue',
    'app/pages/app/settings/data.vue',
    'app/pages/app/settings/[section].vue',
    'app/pages/app/settings/index.vue',
    'app/pages/app/story.vue',
    'app/pages/confirm.vue',
    'app/pages/login.vue',
    'app/pages/privacy/index.vue',
    'app/pages/privacy/choices.vue',
    'app/pages/subprocessors.vue',
    'app/pages/terms.vue',
    'app/pages/privacy/index.vue',
    'app/pages/subprocessors.vue'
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
