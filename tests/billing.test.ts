import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { createEvent as createH3Event } from 'h3';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { expectedSchema, expectedTriggersAndIndexes } from '../lib/database/schemaDefinition';
import * as schema from '../server/db/schema';
import { setDbClientForTesting, setD1BatchExecutorForTesting } from '../server/db/client';
import { runNativeD1Batch, validateRemoteD1BatchResponse } from '../lib/database/d1Batch';
import { syncBillingRuntimeProjection, claimEntitlementRefresh, saveBillingEntitlement, trialConsumingEvidence,
  getBillingEntitlement, getOrCreateBillingCustomer, insertWebhookInboxEvent, recordAcquisitionOffer,
  claimAcquisitionOffer, claimClientBillingRefresh, claimWebhookInboxEvent, revokeSandboxApproval } from '../server/db/repositories/billing';
import { approveSandboxAccount, hasApprovedSandboxIdentity, sandboxPurchasesAllowed } from '../server/db/repositories/billingSandboxApprovals';
import { setDevelopmentBillingPlan } from '../server/db/repositories/billingDevelopment';
import { createHabit, createHabitEntryWithOutcome, getHabit, updateHabit } from '../server/db/repositories/habits';
import { getHabitPeriodStatus } from '../lib/domain/habitProgress';
import { getHabitStreak } from '../lib/domain/homeHabits';
import { createEvent, createPhase, updateEvent, deleteEvent } from '../server/db/repositories/story';
import { ensureAccountTrial, getAccountTrial } from '../server/db/repositories/accountTrials';
import { processTrialNotices, trialReminderStillDue } from '../server/utils/trialNotices';
import { upsertUserPreferences } from '../server/db/repositories/userPreferences';
import { setAccountEmailLookupForTesting } from '../server/utils/email/accountEmail';
import { createReminderSchedule, ensureReminderAccountSettings, updateReminderSchedule,
  updateReminderAccountSettings, listReminderSchedules } from '../server/db/repositories/reminders';
import { upsertPushDeviceToken, listEnabledPushDeviceTokens } from '../server/db/repositories/pushDeviceTokens';
import {
  bindMediaMultipartUpload,
  cancelMediaUploadReservation,
  completeMediaUploadReservation,
  createMediaUploadReservation,
  getActiveReservationForPath,
  getMediaUploadReservation,
  markMediaStorageObjectDeleted,
  markOrphanMediaForDeletion,
  recordMediaUploadPart,
  backfillMediaStorage
} from '../server/db/repositories/usage';
import { normalizeCustomerInfo, verifyWebhookSignature, type NormalizedEntitlementSnapshot } from '../server/utils/revenueCat';
import { getBillingConfig } from '../server/utils/billingConfig';
import { getAccountBillingStatus } from '../server/utils/entitlements';
import { calculateNextDueUtc, usesReminderQuietHours, reminderNotificationDataSchema, validateScheduleTime } from '../lib/domain/reminders';
import { reserveReminderSubmission, recoverUnknownReminderSubmissions } from '../server/db/repositories/reminderDelivery';
import { accountExportStream } from '../server/db/repositories/accountExport';
import { createBillingSession, billingPurchaseFailure } from '../lib/domain/billingClient';
import { claimBillingAnalytics, cleanupAnalyticsOutbox, enqueueBillingAnalytics, finishBillingAnalytics } from '../server/db/repositories/billingAnalytics';
import { resetFcmTokenCacheForTesting, sendFcmMessage } from '../server/utils/fcm';
import { billingMutationProblem } from '../lib/domain/billingErrors';
import { handleReservedMultipartUpload } from '../server/utils/reservedMultipartUpload';
import { evaluateAndDispatchReminders, setReminderSenderForTesting } from '../server/utils/reminderScheduler';
import { processRevenueCatInboxEvent, setRevenueCatCustomerFetcherForTesting } from '../server/utils/billingReconciliation';
import { setBlobDeleteForTesting, setBlobUploadPartForTesting } from './support/hub-blob';
import { commitStoryIngestionDraft } from '../server/db/repositories/storyIngestion';
import { saveAppData, upsertDayEntry } from '../server/db/repositories/appData';
import { useHabitsApi } from '../app/composables/useHabitsApi';
import { useBillingPaywall } from '../app/composables/useBillingPaywall';
import { useBilling } from '../app/composables/useBilling';
import { useAccessState } from '../app/composables/useAccessState';
import { useAppMultipartUpload } from '../app/composables/useAppMultipartUpload';
import { computed, ref } from 'vue';
import { visibleTrialPeriod } from '../app/utils/billingSdk';
import { setRuntimeConfigForTesting } from './support/nuxt-imports';
import { formatBytes, isPurchasableAccess, PLAN_LIMITS, TRIAL_DURATION_MS } from '../lib/domain/billing';
import { MEDIA_IMAGE_MAX_BYTES, MEDIA_VIDEO_MAX_BYTES, MEDIA_DISPLAY_MAX_BYTES,
  MEDIA_PREVIEW_MAX_BYTES, MEDIA_UPLOAD_PART_MAX_BYTES } from '../lib/domain/media';

// Every account owns one check-in (created with its reminder settings), so tests
// configure that row rather than creating a second one.
async function configureSchedule(userId: string, input: Parameters<typeof createReminderSchedule>[1]) {
  await ensureReminderAccountSettings(userId);
  const existing = input.kind === 'habit' ? null
    : (await listReminderSchedules(userId)).find(row => row.kind === input.kind);
  return existing
    ? await updateReminderSchedule(userId, existing.id, input)
    : await createReminderSchedule(userId, input);
}

async function setup() {
  setRuntimeConfigForTesting({
    public: { appEnv: 'test', analytics: { enabled: true }, posthog: { publicKey: 'public-test-key' } }
  });
  const client = createClient({ url: ':memory:' });
  for (const table of Object.values(expectedSchema)) await client.execute(table.createSql);
  await client.execute('CREATE TABLE user_preferences (user_id TEXT PRIMARY KEY, prefs TEXT NOT NULL, updated_at TEXT NOT NULL)');
  for (const statement of expectedTriggersAndIndexes) await client.execute(statement);
  setDbClientForTesting(drizzle(client, { schema }) as any);
  const binding = {
    prepare(sql: string) {
      return { sql, args: [], bind: (...args: unknown[]) => ({ sql, args }) };
    },
    async batch(statements: Array<{ sql: string; args: unknown[] }>) {
      const results = await client.batch(statements as any, 'write');
      return results.map((result) => ({ success: true, results: result.rows }));
    }
  };
  setD1BatchExecutorForTesting((statements) => runNativeD1Batch(binding, statements));
  const previous = process.env.NUXT_BILLING_QUOTA_ENFORCEMENT;
  process.env.NUXT_BILLING_QUOTA_ENFORCEMENT = 'true';
  await syncBillingRuntimeProjection();
  // T0051: final-slot races are exercised at small trial limits (the pre-trial Free numbers); the real
  // trial and Pro limits are asserted where a test re-syncs the policy.
  await client.execute("UPDATE billing_plan_limits SET max_active_habits=3, max_story_items=8, max_storage_bytes=250000000 WHERE plan='trial'");
  return {
    client,
    async count(table: string) {
      const result = await client.execute(`SELECT count(*) AS n FROM ${table}`);
      return Number(result.rows[0]!.n);
    },
    executeBatch: (statements: Parameters<typeof runNativeD1Batch>[1]) => runNativeD1Batch(binding, statements),
    close() {
      if (previous === undefined) delete process.env.NUXT_BILLING_QUOTA_ENFORCEMENT;
      else process.env.NUXT_BILLING_QUOTA_ENFORCEMENT = previous;
      setDbClientForTesting(null);
      setD1BatchExecutorForTesting(null);
      setRuntimeConfigForTesting(null);
      client.close();
    }
  };
}

test('production migration and reset definitions expose the same billing, media, reminder, and analytics contracts', async () => {
  const addedTables = [
    'billing_plan_limits',
    'billing_runtime_state',
    'billing_customers',
    'billing_entitlements',
    'billing_access_projection',
    'billing_webhook_inbox',
    'billing_acquisition_offers',
    'billing_analytics_outbox',
    'billing_sandbox_approvals',
    'account_trials',
    'analytics_consent',
    'account_analytics_measurement',
    'analytics_erasure_handoffs',
    'media_storage_objects',
    'media_upload_reservations',
    'reminder_account_settings',
    'reminder_schedules',
    'reminder_delivery_outbox',
    'push_device_tokens',
    'retention_activity_state',
    'retention_activity_intents',
    'retention_source_exposures'
  ] as const;
  const client = createClient({ url: ':memory:' });
  try {
    const migrations = resolve(process.cwd(), 'server/db/migrations');
    for (const file of readdirSync(migrations).filter(file => file.endsWith('.sql')).sort()) {
      await client.executeMultiple(readFileSync(resolve(migrations, file), 'utf8'));
    }

    for (const table of addedTables) {
      const columns = await client.execute(`PRAGMA table_info(${table})`);
      assert.deepEqual(columns.rows.map((row) => row.name).sort(), [...expectedSchema[table].columns].sort());
    }

    const objects = await client.execute("SELECT name FROM sqlite_master WHERE type IN ('trigger','index')");
    const names = new Set(objects.rows.map((row) => String(row.name)));
    const requiredObjects = [
      'idx_billing_customers_app_user_env',
      'idx_billing_inbox_identity',
      'idx_billing_inbox_due',
      'idx_billing_inbox_app_user',
      'idx_billing_analytics_dedupe',
      'idx_billing_analytics_due',
      'idx_media_storage_pathname',
      'idx_media_storage_user_status',
      'idx_media_storage_media_id',
      'idx_media_user_created_at',
      'idx_media_reservations_pathname',
      'idx_media_reservations_user_status',
      'idx_reminder_habit_once',
      'idx_reminder_schedules_user_kind',
      'idx_reminder_schedules_due',
      'idx_reminder_outbox_due',
      'idx_reminder_outbox_user_day',
      'idx_reminder_outbox_resurfacing_once',
      'media_allocation_immutable',
      'media_storage_allocation_immutable',
      'media_reservation_allocation_immutable',
      'day_media_accounting_guard',
      'story_event_media_accounting_guard',
      'story_phase_media_accounting_guard',
      'story_event_media_drafts_accounting_guard',
      'reminder_schedule_allocation_immutable',
      'reminder_schedule_insert_guard',
      'reminder_schedule_enable_guard',
      'habits_active_quota_insert',
      'habits_active_quota_update',
      'story_events_quota_insert',
      'story_phases_quota_insert',
      'media_reservation_accounting_guard',
      'media_reservation_quota_insert',
      'media_reservation_quota_complete',
      'push_device_tokens_single_owner_insert',
      'push_device_tokens_single_owner_update',
      'analytics_consent_account_active_insert',
      'analytics_consent_account_active_update',
      'account_analytics_measurement_account_active_insert',
      'account_analytics_measurement_account_active_update',
      'billing_sandbox_approvals_account_active_insert',
      'account_trials_account_active_insert',
      'idx_account_trials_ends'
    ];
    for (const required of requiredObjects) assert.ok(names.has(required), `missing migration invariant ${required}`);

    const runtime = await client.execute('SELECT environment, quota_enforcement_enabled, reminder_dispatch_enabled FROM billing_runtime_state');
    assert.deepEqual(runtime.rows[0], {
      environment: 'unconfigured',
      quota_enforcement_enabled: 0,
      reminder_dispatch_enabled: 0
    });
    const limits = await client.execute('SELECT plan, max_active_habits, max_story_items, max_storage_bytes FROM billing_plan_limits ORDER BY plan');
    assert.deepEqual(limits.rows, [
      { plan: 'archive', max_active_habits: 0, max_story_items: 0, max_storage_bytes: 0 },
      { plan: 'pro', max_active_habits: 200, max_story_items: 5000, max_storage_bytes: 10000000000 },
      { plan: 'trial', max_active_habits: 200, max_story_items: 5000, max_storage_bytes: 2000000000 }
    ]);
    // 0055: reminders are not a plan limit; the old columns remain only as nullable legacy columns.
    const legacy = (await client.execute('PRAGMA table_info(billing_plan_limits)')).rows
      .filter(row => row.name === 'max_account_schedules' || row.name === 'max_habit_schedules');
    assert.deepEqual(legacy.map(row => [row.name, row.notnull]), [['max_account_schedules', 0], ['max_habit_schedules', 0]]);
  } finally {
    client.close();
  }
});

test('explicit deployment environment switches override build-time runtime defaults', () => {
  setRuntimeConfigForTesting({
    billing: {
      enabled: true,
      environment: 'production',
      quotaEnforcementEnabled: false,
      webEnabled: true
    },
    reminders: { enabled: false }
  });
  const previous = {
    nodeEnvironment: process.env.NODE_ENV,
    environment: process.env.NUXT_BILLING_ENVIRONMENT,
    enabled: process.env.NUXT_BILLING_ENABLED,
    quota: process.env.NUXT_BILLING_QUOTA_ENFORCEMENT,
    web: process.env.NUXT_BILLING_WEB_ENABLED,
    reminders: process.env.NUXT_REMINDERS_ENABLED
  };
  Object.assign(process.env, {
    NODE_ENV: 'production',
    NUXT_BILLING_ENVIRONMENT: 'staging',
    NUXT_BILLING_ENABLED: 'false',
    NUXT_BILLING_QUOTA_ENFORCEMENT: 'true',
    NUXT_BILLING_WEB_ENABLED: 'false',
    NUXT_REMINDERS_ENABLED: 'true'
  });

  try {
    const config = getBillingConfig();
    assert.equal(config.environment, 'staging');
    assert.equal(config.enabled, false);
    assert.equal(config.quotaEnforcementEnabled, true);
    assert.equal(config.channels.web, false);
    assert.equal(config.reminders.enabled, true);
  } finally {
    for (const [name, value] of Object.entries({
      NODE_ENV: previous.nodeEnvironment,
      NUXT_BILLING_ENVIRONMENT: previous.environment,
      NUXT_BILLING_ENABLED: previous.enabled,
      NUXT_BILLING_QUOTA_ENFORCEMENT: previous.quota,
      NUXT_BILLING_WEB_ENABLED: previous.web,
      NUXT_REMINDERS_ENABLED: previous.reminders
    })) {
      if (value === undefined) Reflect.deleteProperty(process.env, name);
      else process.env[name] = value;
    }
    setRuntimeConfigForTesting(null);
  }
});

function snapshot(pro: boolean): NormalizedEntitlementSnapshot {
  return {
    isPro: pro, plan: pro ? 'pro' : 'free', cadence: pro ? 'annual' : null,
    source: pro ? 'web' : null, status: pro ? 'active' : 'expired',
    productId: pro ? 'allmydays_pro_annual' : null, subscriptions: [],
    trialStartsAt: null, trialEndsAt: null, currentPeriodStartsAt: null,
    currentPeriodEndsAt: pro ? new Date(Date.now() + 86_400_000).toISOString() : null,
    graceEndsAt: null, billingIssueAt: null, cancelAtPeriodEnd: false,
    lastVerifiedAt: new Date().toISOString(), verifiedProjectId: ''
  };
}

async function grant(userId: string, pro: boolean) {
  const lease = await claimEntitlementRefresh(userId);
  assert.ok(lease);
  assert.equal(await saveBillingEntitlement(userId, snapshot(pro), lease), true);
}

test('granted Pro persists despite the deployed source CHECK, reads back as promotional and gets Pro limits', async () => {
  const db = await setup();
  try {
    await syncBillingRuntimeProjection();
    const until = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const lease = await claimEntitlementRefresh('granted-user');
    assert.ok(lease);
    const granted: NormalizedEntitlementSnapshot = { ...snapshot(true), cadence: null, source: 'promotional', productId: 'rc_promo_pro_monthly',
      currentPeriodEndsAt: until, cancelAtPeriodEnd: true,
      subscriptions: [{ source: 'promotional', providerEnvironment: 'production', productId: 'rc_promo_pro_monthly', cadence: null,
        state: 'active', currentPeriodEndsAt: until, cancelAtPeriodEnd: true, isActive: true }] };
    assert.equal(await saveBillingEntitlement('granted-user', granted, lease), true);
    const stored = (await db.client.execute("SELECT source FROM billing_entitlements WHERE user_id='granted-user'")).rows[0];
    assert.equal(stored?.source, null, 'stored as NULL: the deployed CHECK admits only paddle/apple/google/multiple');
    const status = await getAccountBillingStatus('granted-user');
    assert.deepEqual([status.plan, status.source, status.usage.storageBytes.limitBytes], ['pro', 'promotional', 20_000_000_000]);
  } finally {
    db.close();
  }
});

test('storage quota is 20 decimal GB for Pro, 2 GB in the trial and none in the archive', async () => {
  assert.equal(PLAN_LIMITS.pro.maxStorageBytes, 20_000_000_000);
  assert.equal(PLAN_LIMITS.trial.maxStorageBytes, 2_000_000_000);
  assert.equal(PLAN_LIMITS.archive.maxStorageBytes, 0);
  assert.equal(formatBytes(PLAN_LIMITS.pro.maxStorageBytes), '20 GB');
  const db = await setup();
  try {
    await syncBillingRuntimeProjection();
    await grant('pro-user', true);
    await grant('free-user', false);
    assert.equal((await getAccountBillingStatus('pro-user')).usage.storageBytes.limitBytes, 20_000_000_000);
    assert.equal((await getAccountBillingStatus('free-user')).usage.storageBytes.limitBytes, 2_000_000_000);
    const projection = (await db.client.execute('SELECT * FROM billing_access_projection')).rows;
    await db.client.execute("UPDATE billing_plan_limits SET max_storage_bytes=10000000000 WHERE plan='pro'");
    await syncBillingRuntimeProjection();
    assert.equal((await db.client.execute("SELECT max_storage_bytes FROM billing_plan_limits WHERE plan='pro'"))
      .rows[0]!.max_storage_bytes, 20_000_000_000);
    assert.deepEqual((await db.client.execute('SELECT * FROM billing_access_projection')).rows, projection,
      'raising storage capacity must not invalidate existing entitlement projections');
  } finally { db.close(); }
});

test('Pro storage includes in-flight bytes and enforces the 20 GB boundary atomically', async () => {
  const db = await setup();
  try {
    await grant('u', true);
    // Seed aggregate existing usage without allocating any actual media objects.
    const now = new Date().toISOString();
    await db.client.execute({
      sql: `INSERT INTO media_storage_objects
        (id,user_id,pathname,media_id,role,byte_size,status,created_at,updated_at)
        VALUES ('existing','u','users/u/media/existing/original.mp4','existing','original',?,'stored',?,?)`,
      args: [19_900_000_000, now, now]
    });
    const reserve = (mediaId: string) => createMediaUploadReservation({
      userId: 'u', mediaId, expectedBytes: 100_000_000,
      contentType: 'video/mp4', allowedPathnames: [`users/u/media/${mediaId}/original.mp4`]
    });
    const results = await Promise.allSettled([reserve('first'), reserve('second')]);
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
    const failure = results.find(result => result.status === 'rejected') as PromiseRejectedResult;
    assert.equal(failure.reason.data?.code, 'quota_exceeded');
    const usage = (await getAccountBillingStatus('u')).usage.storageBytes;
    assert.equal(usage.reservedBytes, 100_000_000);
    assert.equal(usage.totalChargedBytes, 20_000_000_000);
    assert.equal(usage.isAtOrOverQuota, true);
    await assert.rejects(createMediaUploadReservation({
      userId: 'u', mediaId: 'over-limit', expectedBytes: 1,
      contentType: 'image/jpeg', allowedPathnames: ['users/u/media/over-limit/original.jpg']
    }), (error: any) => error.data?.code === 'quota_exceeded' && error.data?.limit === 20_000_000_000);
    // Bypass application preflight to prove the database guard rejects one byte over.
    await assert.rejects(db.client.execute(`INSERT INTO media_upload_reservations
      (id,user_id,media_id,pathname,expected_bytes,allowed_pathnames,status,
        lease_expires_at,absolute_expires_at,last_activity_at,created_at,updated_at)
      SELECT 'bypass',user_id,'bypass','users/u/media/bypass/original.jpg',1,'[]','active',
        lease_expires_at,absolute_expires_at,last_activity_at,created_at,updated_at
      FROM media_upload_reservations WHERE status='active'`), /quota_exceeded:storage_bytes/);
    const success = results.find(result => result.status === 'fulfilled') as PromiseFulfilledResult<Awaited<ReturnType<typeof reserve>>>;
    await cancelMediaUploadReservation('u', success.value.id);
    await reserve('after-cancel');
    assert.equal(await db.count('media_storage_objects'), 1, 'existing storage must remain intact');
  } finally { db.close(); }
});

async function allowAnalytics(db: Awaited<ReturnType<typeof setup>>, ...userIds: string[]) {
  const now = '2026-01-01T00:00:00.000Z';
  for (const userId of userIds) {
    await db.client.execute({
      sql: `INSERT OR IGNORE INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
        VALUES (?,'active',0,?,?)`, args: [userId, now, now]
    });
    await db.client.execute({
      sql: `INSERT OR IGNORE INTO analytics_consent(user_id,state,revision,decided_at,source,created_at,updated_at)
        VALUES (?,'allowed',1,?,'account',?,?)`, args: [userId, now, now, now]
    });
  }
}

function habit(title: string) {
  return { title, startDate: '2026-01-01', config: {
    trackingMode: 'boolean' as const, direction: 'at-least' as const,
    boolean: { count: 1, oncePerDay: true, interval: 1, unit: 'day' as const }
  } };
}

test('atomic final habit slot: one concurrent create wins and each habit has its config', async () => {
  const db = await setup();
  try {
    await createHabit('u', habit('One'));
    await createHabit('u', habit('Two'));
    const results = await Promise.allSettled([createHabit('u', habit('Three')), createHabit('u', habit('Four'))]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(await db.count('habits'), 3);
    assert.equal(await db.count('habit_config_versions'), 3);
  } finally { db.close(); }
});

test('local request configuration cannot disable the shared D1 quota policy', async () => {
  const db = await setup();
  try {
    const before = (await db.client.execute(
      'SELECT quota_enforcement_enabled, updated_at FROM billing_runtime_state WHERE id=1'
    )).rows[0]!;
    process.env.NUXT_BILLING_QUOTA_ENFORCEMENT = 'false';
    setRuntimeConfigForTesting({
      billing: { quotaEnforcementEnabled: false },
      public: { appEnv: 'development', analytics: { enabled: false }, posthog: {} }
    });

    await createHabit('u', habit('One'));
    await createHabit('u', habit('Two'));
    await createHabit('u', habit('Three'));
    await assert.rejects(createHabit('u', habit('Blocked')), (error: any) => (
      error.statusCode === 409 && error.data?.code === 'quota_exceeded'
    ));

    const after = (await db.client.execute(
      'SELECT quota_enforcement_enabled, updated_at FROM billing_runtime_state WHERE id=1'
    )).rows[0]!;
    assert.deepEqual(after, before);
  } finally { db.close(); }
});

test('missing shared quota policy fails closed for expanding mutations', async () => {
  const db = await setup();
  try {
    await db.client.execute('DELETE FROM billing_runtime_state WHERE id=1');
    await assert.rejects(createHabit('u', habit('Blocked')), (error: any) => (
      error.statusCode === 503 && error.data?.code === 'billing_unavailable'
    ));
    assert.equal(await db.count('habits'), 0);
  } finally { db.close(); }
});

test('late initial configuration failure rolls back habit creation', async () => {
  const db = await setup();
  try {
    await db.client.execute("CREATE TRIGGER test_config_failure BEFORE INSERT ON habit_config_versions BEGIN SELECT RAISE(ABORT, 'injected'); END");
    await assert.rejects(createHabit('u', habit('Rollback')));
    assert.equal(await db.count('habits'), 0);
    assert.equal(await db.count('habit_config_versions'), 0);
  } finally { db.close(); }
});

test('snapshot imports share the atomic habit allowance and replay existing IDs without charging', async () => {
  const db = await setup();
  try {
    await createHabit('u', habit('One'));
    await createHabit('u', habit('Two'));
    const payload = (id: string, title: string) => ({ version: 1 as const, days: [], habits: [{
      id, title, startDate: '2026-01-01', completedAt: null, description: null,
      createdAt: null, updatedAt: null
    }] });
    const results = await Promise.allSettled([
      saveAppData('u', payload('import-three', 'Three')),
      saveAppData('u', payload('import-four', 'Four'))
    ]);
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(await db.count('habits'), 3);
    const imported = await db.client.execute("SELECT id FROM habits WHERE id LIKE 'import-%'");
    assert.equal(imported.rows.length, 1);
    const id = String(imported.rows[0]!.id);
    await saveAppData('u', payload(id, 'Updated replay'));
    assert.equal(await db.count('habits'), 3);
    assert.equal((await db.client.execute({ sql: 'SELECT title FROM habits WHERE id=? AND user_id=?', args: [id, 'u'] })).rows[0]!.title, 'Updated replay');

    await assert.rejects(saveAppData('u', {
      version: 1,
      days: [{ date: '2026-01-02', text: 'must roll back', color: 'neutral',
        statusSelections: {}, tagIds: [], completedHabits: [], mediaCount: 0 }],
      habits: [
        payload('overflow-a', 'Overflow A').habits[0],
        payload('overflow-b', 'Overflow B').habits[0]
      ]
    }), (error: any) => error.statusCode === 409 && error.data?.resource === 'active_habits');
    assert.equal(await db.count('days'), 0);
    assert.equal(await db.count('habits'), 3);
  } finally { db.close(); }
});

test('event and phase share the final Story slot', async () => {
  const db = await setup();
  try {
    for (let i = 0; i < 7; i++) await createEvent('u', { title: `Event ${i}`, eventDate: '2026-01-01' });
    const results = await Promise.allSettled([
      createEvent('u', { title: 'Final event', eventDate: '2026-01-01' }),
      createPhase('u', { title: 'Final phase', startDate: '2025-01-01', endDate: '2025-12-31' })
    ]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(await db.count('story_events') + await db.count('story_phases'), 8);
  } finally { db.close(); }
});

function lifeSetupDraft(userId: string, suffix: string) {
  const now = '2026-09-08T00:00:00.000Z';
  const draftId = `33333333-3333-4333-8333-${suffix}`;
  const itemId = `44444444-4444-4444-8444-${suffix}`;
  const canonicalId = `55555555-5555-4555-8555-${suffix}`;
  return {
    userId,
    draftId,
    itemId,
    canonicalId,
    now,
    draft: {
      schemaVersion: 1,
      id: draftId,
      revision: 1,
      state: 'review',
      sourceKind: 'life_setup_text',
      typedText: null,
      createdAt: now,
      expiresAt: '2026-09-15T00:00:00.000Z',
      items: [{
        id: itemId,
        canonicalId,
        kind: 'memory',
        title: `Life Setup ${suffix}`,
        description: null,
        categoryId: null,
        eventDate: { value: '2020-01', precision: 'month' },
        startDate: null,
        endDate: null,
        phaseEndState: null,
        included: true,
        issues: []
      }],
      reviewEditCount: 0,
      issues: [],
      errorCode: null,
      receipt: null
    }
  };
}

async function insertLifeSetupDraft(db: Awaited<ReturnType<typeof setup>>, fixture: ReturnType<typeof lifeSetupDraft>) {
  await db.client.execute({
    sql: `INSERT INTO story_ingestion_drafts
      (id,user_id,request_id,state,revision,source_kind,draft_json,created_at,updated_at,expires_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`,
    args: [fixture.draftId, fixture.userId, crypto.randomUUID(), 'review', 1, 'life_setup_text',
      JSON.stringify(fixture.draft), fixture.now, fixture.now, fixture.draft.expiresAt]
  });
}

const quietLifeSetupEffects = {
  invalidateAppDataCache: async () => undefined,
  invalidateHomeResurfacingCache: async () => undefined,
  captureAnalyticsEvent: async () => undefined,
  syncAnalyticsUserProperties: async () => undefined
};

test('Guided Setup reports a final-slot race as quota and rolls its whole commit back', async () => {
  const db = await setup();
  const userId = 'guided-race';
  try {
    for (let index = 0; index < 7; index += 1) {
      await createEvent(userId, { title: `Existing ${index}`, eventDate: '2020-01-01' });
    }
    const fixture = lifeSetupDraft(userId, '111111111111');
    await insertLifeSetupDraft(db, fixture);
    let injected = false;
    setD1BatchExecutorForTesting(async (statements) => {
      if (!injected && statements.some((statement) => statement.sql.includes('story_commit_guards'))) {
        injected = true;
        await db.client.execute({
          sql: `INSERT INTO story_events
            (id,user_id,title,event_date,event_date_precision,category,color_key,created_at,updated_at)
            VALUES (?,?,?,?,?,'none','neutral',?,?)`,
          args: [crypto.randomUUID(), userId, 'Concurrent final item', '2021-01-01', 'day', fixture.now, fixture.now]
        });
      }
      return await db.executeBatch(statements);
    });

    await assert.rejects(commitStoryIngestionDraft({
      userId,
      draftId: fixture.draftId,
      expectedRevision: 1,
      confirmationId: '66666666-6666-4666-8666-111111111111',
      clock: { now: () => new Date('2026-09-08T12:00:00.000Z') },
      effects: quietLifeSetupEffects
    }), (error: any) => error.statusCode === 409
      && error.data?.code === 'quota_exceeded'
      && error.data?.resource === 'story_items'
      && error.data?.remainingCapacity === 0);
    assert.equal(await db.count('story_events'), 8);
    const row = await db.client.execute({
      sql: 'SELECT state, revision FROM story_ingestion_drafts WHERE id=?', args: [fixture.draftId]
    });
    assert.deepEqual([row.rows[0]!.state, Number(row.rows[0]!.revision)], ['review', 1]);
    assert.equal(await db.count('story_commit_guards'), 0);
  } finally { db.close(); }
});

test('Guided Setup replays a successful Pro receipt after downgrade', async () => {
  const db = await setup();
  const userId = 'guided-replay';
  try {
    for (let index = 0; index < 8; index += 1) {
      await createEvent(userId, { title: `Existing ${index}`, eventDate: '2020-01-01' });
    }
    await grant(userId, true);
    const fixture = lifeSetupDraft(userId, '222222222222');
    await insertLifeSetupDraft(db, fixture);
    const args = {
      userId,
      draftId: fixture.draftId,
      expectedRevision: 1,
      confirmationId: '66666666-6666-4666-8666-222222222222',
      clock: { now: () => new Date('2026-09-08T12:00:00.000Z') },
      effects: quietLifeSetupEffects
    };
    const receipt = await commitStoryIngestionDraft(args);
    assert.equal(await db.count('story_events'), 9);
    await grant(userId, false);
    assert.deepEqual(await commitStoryIngestionDraft(args), receipt);
    assert.equal(await db.count('story_events'), 9);
  } finally { db.close(); }
});

test('downgrade preserves over-quota habits and allows edits and archiving', async () => {
  const db = await setup();
  try {
    await grant('u', true);
    const created = [];
    for (let i = 0; i < 5; i++) created.push(await createHabit('u', habit(`Habit ${i}`)));
    await grant('u', false);
    assert.equal(await db.count('habits'), 5);
    await updateHabit('u', created[0]!.id, { title: 'Still editable' });
    await assert.rejects(createHabit('u', habit('Blocked')), (e: any) => e.statusCode === 409);
    for (const item of created.slice(0, 3)) await updateHabit('u', item.id, { archivedAt: new Date().toISOString() });
    await createHabit('u', habit('New slot'));
    await assert.rejects(updateHabit('u', created[0]!.id, { archivedAt: null }));
    assert.equal(await db.count('habits'), 6);
  } finally { db.close(); }
});

test('archive and restore are idempotent, retain history, and reject reports while archived', async () => {
  const db = await setup();
  try {
    const created = await createHabit('u', habit('Pause safely'));
    const today = new Date().toISOString().slice(0, 10);
    await createHabitEntryWithOutcome('u', created.id, { entryDate: today, valueCount: 1 });
    const archived = await updateHabit('u', created.id, { archivedAt: new Date().toISOString(), lifecycleDate: today });
    assert.ok(archived?.archivedAt);
    assert.equal(archived?.archivePeriods.length, 1);
    assert.equal(archived?.archivePeriods[0]?.startDate, today);
    await updateHabit('u', created.id, { archivedAt: new Date().toISOString(), lifecycleDate: today });
    assert.equal((await getHabit('u', created.id))?.archivePeriods.length, 1);
    await assert.rejects(createHabitEntryWithOutcome('u', created.id, { entryDate: today, valueCount: 0 }),
      (error: any) => error.statusCode === 409);
    const restored = await updateHabit('u', created.id, { archivedAt: null, lifecycleDate: today });
    assert.equal(restored?.archivedAt, null);
    assert.equal(restored?.archivePeriods[0]?.endDate, today);
    await updateHabit('u', created.id, { archivedAt: null, lifecycleDate: today });
    assert.equal((await getHabit('u', created.id))?.archivePeriods.length, 1);
    await createHabitEntryWithOutcome('u', created.id, { entryDate: today, valueCount: 1 });
  } finally { db.close(); }
});

test('archive migration backfills legacy habits and blocks reports on paused dates', async () => {
  const client = createClient({ url: ':memory:' });
  try {
    await client.execute(expectedSchema.habits.createSql.replace(/,\s*archive_periods_json TEXT NOT NULL DEFAULT '\[\]'/, ''));
    await client.execute(expectedSchema.habit_entries.createSql);
    await client.execute({
      sql: `INSERT INTO habits(id, title, start_date, archived_at, created_at, updated_at, user_id)
        VALUES ('h', 'Legacy', '2026-01-01', '2026-01-04T12:00:00.000Z', '2026-01-01', '2026-01-04', 'u')`,
      args: []
    });
    await client.executeMultiple(readFileSync(
      resolve(process.cwd(), 'server/db/migrations/0041_habit_archive_periods.sql'), 'utf8'
    ));
    const row = await client.execute("SELECT archive_periods_json AS periods FROM habits WHERE id = 'h'");
    assert.deepEqual(JSON.parse(String(row.rows[0]?.periods)), [{
      startedAt: '2026-01-04T12:00:00.000Z', startDate: '2026-01-04', endedAt: null, endDate: null
    }]);
    await assert.rejects(client.execute(`INSERT INTO habit_entries
      (id, user_id, habit_id, entry_date, created_at, updated_at)
      VALUES ('blocked', 'u', 'h', '2026-01-05', '2026-01-05', '2026-01-05')`), /habit_archived/);
    await client.execute(`UPDATE habits SET archived_at = NULL, archive_periods_json =
      json_set(archive_periods_json, '$[0].endedAt', '2026-01-09T12:00:00.000Z', '$[0].endDate', '2026-01-09')
      WHERE id = 'h'`);
    await assert.rejects(client.execute(`INSERT INTO habit_entries
      (id, user_id, habit_id, entry_date, created_at, updated_at)
      VALUES ('paused', 'u', 'h', '2026-01-05', '2026-01-05', '2026-01-05')`), /habit_archived/);
    await client.execute(`INSERT INTO habit_entries
      (id, user_id, habit_id, entry_date, created_at, updated_at)
      VALUES ('resumed', 'u', 'h', '2026-01-09', '2026-01-09', '2026-01-09')`);
  } finally { client.close(); }
});

test('paused habit days and crossing periods do not become missed progress after restoration', async () => {
  const db = await setup();
  try {
    const created = await createHabit('u', habit('History stays'));
    const restored = { ...created, archivePeriods: [{
      startedAt: '2026-01-04T12:00:00.000Z', startDate: '2026-01-04',
      endedAt: '2026-01-09T12:00:00.000Z', endDate: '2026-01-09'
    }] };
    assert.equal(getHabitPeriodStatus(restored, [], '2026-01-05').required, null);
    assert.equal(getHabitPeriodStatus(restored, [], '2026-01-09').required, 1);
    assert.equal(getHabitStreak(restored, [
      { entryDate: '2026-01-03', valueCount: 1 },
      { entryDate: '2026-01-09', valueCount: 1 }
    ] as any, '2026-01-09'), 1);
  } finally { db.close(); }
});

test('development plan override is account-scoped, reversible, and drives quota enforcement', async () => {
  const db = await setup();
  try {
    // Local development can share a deployment-owned preview D1. The override
    // and every quota reader must follow that active environment, not the
    // process's build-time environment.
    await db.client.execute("UPDATE billing_runtime_state SET environment='staging' WHERE id=1");
    await setDevelopmentBillingPlan('u', 'pro');
    const proStatus = await getAccountBillingStatus('u', true);
    assert.equal(proStatus.accessStatus, 'confirmed_pro');
    assert.equal(proStatus.plan, 'pro');
    assert.equal(proStatus.quotaEnforcementEnabled, true);
    assert.equal((await getBillingEntitlement('u', 'staging'))?.plan, 'pro');
    assert.deepEqual((await db.client.execute("SELECT environment,plan FROM billing_access_projection WHERE user_id='u'"))
      .rows[0], { environment: 'staging', plan: 'pro' });

    for (let index = 0; index < 4; index++) {
      await createHabit('u', habit(`Development habit ${index}`));
    }

    await setDevelopmentBillingPlan('u', 'free');
    const freeStatus = await getAccountBillingStatus('u', true);
    // T0051: not paying means the account's trial (here at the small test limits), never a Free plan.
    assert.equal(freeStatus.accessStatus, 'trial');
    assert.equal(freeStatus.plan, 'trial');
    assert.equal((await getAccountBillingStatus('other')).plan, 'trial');
    await assert.rejects(
      createHabit('u', habit('Blocked after development downgrade')),
      (error: any) => error.statusCode === 409 && error.data?.code === 'quota_exceeded'
    );
    await db.client.execute("UPDATE billing_runtime_state SET environment='production' WHERE id=1");
    await assert.rejects(
      setDevelopmentBillingPlan('u', 'pro'),
      (error: any) => error.statusCode === 403
    );
  } finally { db.close(); }
});

test('habit reactivation uses the app transport and rolls optimistic state back on quota failure', async () => {
  const globals = globalThis as any;
  const previous = new Map<string, unknown>();
  const names = ['useNuxtApp', 'useState', 'useUserPreferences', 'useHabitEntries',
    'useHabitChartCache', 'useSupabaseUser', 'computed'];
  for (const name of names) previous.set(name, globals[name]);
  const states = new Map<string, ReturnType<typeof ref>>();
  globals.useNuxtApp = () => ({});
  globals.useState = (key: string, initialize: () => unknown) => {
    if (!states.has(key)) states.set(key, ref(initialize()));
    return states.get(key);
  };
  globals.useUserPreferences = () => ({ weekStartsOn: ref(1) });
  globals.useHabitEntries = () => ({ setEntries: () => undefined });
  globals.useHabitChartCache = () => ({});
  globals.useSupabaseUser = () => ref({ id: 'u' });
  globals.computed = computed;
  const quotaError = { response: { status: 409, _data: { data: {
    code: 'quota_exceeded', resource: 'active_habits', message: 'Archive another habit before restoring this one.'
  } } } };
  const requests: Array<{ url: string; options: any }> = [];
  try {
    const api = useHabitsApi({ appApi: { fetchApi: async (url: string, options?: any) => {
      requests.push({ url, options });
      throw quotaError;
    } } as any });
    api.items.value = [{ id: 'archived', archivedAt: '2026-09-01T00:00:00.000Z' } as any];
    await assert.rejects(api.setArchived('archived', null), error => error === quotaError);
    assert.equal(api.items.value[0]!.archivedAt, '2026-09-01T00:00:00.000Z');
    assert.equal(requests.length, 1);
    assert.equal(requests[0]?.url, '/api/habits/archived');
    assert.equal(requests[0]?.options.method, 'PUT');
    assert.equal(requests[0]?.options.body.archivedAt, null);
    assert.match(requests[0]?.options.body.lifecycleDate, /^\d{4}-\d{2}-\d{2}$/);
  } finally {
    for (const name of names) globals[name] = previous.get(name);
  }
});

test('limit handoffs wait for the outgoing modal and ignore stale account or route actions', async () => {
  const globals = globalThis as any;
  const names = ['useNuxtApp', 'useState', 'useSupabaseUser', 'useRoute', 'useBilling'];
  const previous = new Map(names.map(name => [name, globals[name]]));
  const states = new Map<string, ReturnType<typeof ref>>();
  const app = {} as any;
  const user = ref({ id: 'u' });
  const route = { path: '/app/habits' };
  const status = ref({
    accessStatus: 'trial', isPro: false, quotaEnforcementEnabled: true,
    usage: { activeHabits: { used: 3, limit: 3 } }
  } as any);
  let failStatus = false;
  globals.useNuxtApp = () => app;
  globals.useState = (key: string, initialize: () => unknown) => {
    if (!states.has(key)) states.set(key, ref(initialize()));
    return states.get(key);
  };
  globals.useSupabaseUser = () => user;
  globals.useRoute = () => route;
  globals.useBilling = () => ({ status, fetchStatus: async () => {
    if (failStatus) throw new Error('Billing unavailable');
    return status.value;
  } });
  try {
    const paywall = useBillingPaywall();
    let freeActions = 0;
    let unlockedActions = 0;
    const request = { resource: 'active_habits' as const, action: 'create_habit' as const,
      onFree: () => { freeActions += 1; }, onUnlocked: () => { unlockedActions += 1; } };
    assert.equal(await paywall.admit(request), false);
    assert.equal(paywall.stage.value, 'limit');
    paywall.showDetails();
    assert.equal(paywall.stage.value, null);
    assert.equal(await paywall.admit(request), false);
    await paywall.afterLeave('limit');
    assert.equal(paywall.stage.value, 'details');
    paywall.returnToLimit();
    assert.equal(paywall.stage.value, null);
    await paywall.afterLeave('details');
    assert.equal(paywall.stage.value, 'limit');
    paywall.useFreeOption();
    assert.equal(paywall.stage.value, null);
    assert.equal(freeActions, 0);
    await paywall.afterLeave('limit');
    assert.equal(freeActions, 1);
    await paywall.afterLeave('limit');
    assert.equal(freeActions, 1);

    await paywall.admit(request);
    paywall.showDetails();
    await paywall.afterLeave('limit');
    failStatus = true;
    await paywall.completeUpgrade();
    assert.equal(paywall.stage.value, null);
    await paywall.afterLeave('details');
    assert.equal(paywall.stage.value, 'unavailable');
    failStatus = false;
    await paywall.retry();
    assert.equal(paywall.stage.value, null);
    await paywall.afterLeave('limit');
    assert.equal(paywall.stage.value, 'limit');

    paywall.showDetails();
    await paywall.afterLeave('limit');
    status.value = { ...status.value, isPro: true, accessStatus: 'confirmed_pro',
      usage: { activeHabits: { used: 3, limit: 10 } } };
    await paywall.completeUpgrade();
    assert.equal(unlockedActions, 0);
    await paywall.afterLeave('details');
    assert.equal(unlockedActions, 1);
    status.value = { ...status.value, isPro: false, accessStatus: 'trial',
      usage: { activeHabits: { used: 3, limit: 3 } } };

    await paywall.admit(request);
    paywall.useFreeOption();
    route.path = '/app/story';
    await paywall.afterLeave('limit');
    assert.equal(freeActions, 1);
    route.path = '/app/habits';
    await paywall.admit(request);
    paywall.useFreeOption();
    user.value = { id: 'other' };
    await paywall.afterLeave('limit');
    assert.equal(freeActions, 1);
  } finally {
    for (const name of names) globals[name] = previous.get(name);
  }
});

test('guided story limit uses known quota without refetching and guards parent modal during handoff', async () => {
  const globals = globalThis as any;
  const names = ['useNuxtApp', 'useState', 'useSupabaseUser', 'useRoute', 'useBilling'];
  const previous = new Map(names.map(name => [name, globals[name]]));
  const states = new Map<string, ReturnType<typeof ref>>();
  const status = ref({
    accessStatus: 'trial', isPro: false, quotaEnforcementEnabled: true,
    usage: { storyItems: { used: 7, limit: 8 } }
  } as any);
  let statusFetches = 0;
  globals.useNuxtApp = () => ({});
  globals.useState = (key: string, initialize: () => unknown) => {
    if (!states.has(key)) states.set(key, ref(initialize()));
    return states.get(key);
  };
  globals.useSupabaseUser = () => ref({ id: 'u' });
  globals.useRoute = () => ({ path: '/app/story' });
  globals.useBilling = () => ({ status, fetchStatus: async () => {
    statusFetches += 1;
    throw new Error('Status refresh failed');
  } });
  try {
    const paywall = useBillingPaywall();
    const request = { resource: 'story_items' as const, action: 'guided_story' as const, requestedDelta: 2 };
    assert.equal(paywall.showKnownLimit(request), true);
    assert.equal(statusFetches, 0);
    assert.equal(paywall.stage.value, 'limit');
    assert.equal(paywall.context.value?.action, 'guided_story');
    assert.equal(paywall.isPresenting(), true);
    paywall.showDetails();
    assert.equal(paywall.stage.value, null);
    assert.equal(paywall.isPresenting(), true);
    await paywall.afterLeave('limit');
    assert.equal(paywall.stage.value, 'details');
    paywall.returnToLimit();
    await paywall.afterLeave('details');
    paywall.useFreeOption();
    assert.equal(paywall.isPresenting(), true);
    await paywall.afterLeave('limit');
    assert.equal(paywall.isPresenting(), false);

    status.value = { ...status.value, usage: { storyItems: { used: 6, limit: 8 } } };
    assert.equal(paywall.showKnownLimit(request), false);
    assert.equal(statusFetches, 0);
  } finally {
    for (const name of names) globals[name] = previous.get(name);
  }
});

test('billing status coalesces reads and a refresh supersedes stale data and errors', async () => {
  const globals = globalThis as any;
  const names = ['useRequestFetch', 'useRuntimeConfig', 'useSupabaseClient', 'useSupabaseSession',
    'useSupabaseUser', 'useAnalytics', 'useNuxtApp', 'useState', 'isCapacitorNativeRuntime'];
  const previous = new Map(names.map(name => [name, globals[name]]));
  const states = new Map<string, ReturnType<typeof ref>>();
  const user = ref({ id: 'u' });
  const app = { payload: { state: {} } };
  const requests: Array<{ path: string; resolve: (value: any) => void; reject: (error: Error) => void }> = [];
  globals.useRequestFetch = () => (path: string) => new Promise((resolve, reject) => requests.push({ path, resolve, reject }));
  globals.useRuntimeConfig = () => ({ public: {} });
  globals.useSupabaseClient = () => ({});
  globals.useSupabaseSession = () => ref(null);
  globals.useSupabaseUser = () => user;
  globals.useAnalytics = () => ({});
  globals.useNuxtApp = () => app;
  globals.isCapacitorNativeRuntime = () => false;
  globals.useState = (key: string, initialize: () => unknown) => {
    if (!states.has(key)) states.set(key, ref(initialize()));
    return states.get(key);
  };
  try {
    const billing = useBilling();
    for (const staleFailure of [false, true]) {
      requests.length = 0;
      const old = billing.fetchStatus();
      const shared = billing.fetchStatus();
      await Promise.resolve();
      assert.equal(requests.length, 1);
      const refreshed = billing.fetchStatus(true);
      const sharedRefresh = billing.fetchStatus(true);
      await Promise.resolve();
      assert.equal(requests.length, 2);
      assert.equal(requests[1]!.path, '/api/billing/refresh');
      const pro = { isPro: true };
      requests[1]!.resolve(pro);
      assert.equal(await refreshed, pro);
      assert.equal(await sharedRefresh, pro);
      if (staleFailure) requests[0]!.reject(new Error('Old request failed'));
      else requests[0]!.resolve({ isPro: false });
      assert.equal(await old, pro);
      assert.equal(await shared, pro);
      assert.equal(billing.status.value?.isPro, true);
      assert.equal(billing.error.value, null);
      assert.equal(billing.isLoading.value, false);
    }
    const oldAccount = billing.fetchStatus();
    await Promise.resolve();
    user.value = { id: 'other' };
    const newAccount = billing.fetchStatus();
    await Promise.resolve();
    requests.at(-2)!.resolve({ isPro: true });
    await assert.rejects(oldAccount, /signed-in account changed/);
    assert.equal(billing.isLoading.value, true);
    requests.at(-1)!.resolve({ isPro: false });
    await newAccount;
    assert.equal(billing.status.value?.isPro, false);
  } finally {
    for (const name of names) globals[name] = previous.get(name);
  }
});

test('background status reads fail quietly; a check someone asked for reports, even when it joins one', async () => {
  const globals = globalThis as any;
  const names = ['useRequestFetch', 'useRuntimeConfig', 'useSupabaseClient', 'useSupabaseSession',
    'useSupabaseUser', 'useAnalytics', 'useNuxtApp', 'useState', 'isCapacitorNativeRuntime'];
  const previous = new Map(names.map(name => [name, globals[name]]));
  const states = new Map<string, ReturnType<typeof ref>>();
  const requests: Array<{ resolve: (value: any) => void; reject: (error: Error) => void }> = [];
  globals.useRequestFetch = () => () => new Promise((resolve, reject) => requests.push({ resolve, reject }));
  globals.useRuntimeConfig = () => ({ public: {} });
  globals.useSupabaseClient = () => ({});
  globals.useSupabaseSession = () => ref(null);
  globals.useSupabaseUser = () => ref({ id: 'u' });
  globals.useAnalytics = () => ({});
  globals.useNuxtApp = () => ({ payload: { state: {} } });
  globals.isCapacitorNativeRuntime = () => false;
  globals.useState = (key: string, initialize: () => unknown) => {
    if (!states.has(key)) states.set(key, ref(initialize()));
    return states.get(key);
  };
  try {
    const billing = useBilling();
    const background = billing.fetchStatus(true);
    await Promise.resolve();
    requests.at(-1)!.reject(new Error('offline'));
    await assert.rejects(background);
    assert.equal(billing.error.value, null, 'a background refresh never turns red');
    assert.equal(billing.statusReadFailed.value, true, 'Plan can still offer its quiet retry');

    const sdkRefresh = billing.fetchStatus(true);
    const asked = billing.recheckStatus(true);
    await Promise.resolve();
    assert.equal(requests.length, 2, 'the explicit check joined the background refresh');
    requests.at(-1)!.reject(new Error('offline'));
    await assert.rejects(sdkRefresh);
    await assert.rejects(asked);
    assert.match(String(billing.error.value), /could not be verified/, 'the check someone asked for is reported');

    const recovered = billing.fetchStatus();
    await Promise.resolve();
    requests.at(-1)!.resolve({ isPro: false });
    await recovered;
    assert.deepEqual([billing.error.value, billing.statusReadFailed.value], [null, false]);
  } finally {
    for (const name of names) globals[name] = previous.get(name);
  }
});

test('multipart requests use the app transport for reservations, parts and QR capability paths', async () => {
  const globals = globalThis as any;
  const previous = globals.useAppApi;
  const calls: Array<{ path: string; options: any }> = [];
  const prefix = 'users/u/media/media-one';
  globals.useAppApi = () => ({ fetchApi: async (path: string, options: any) => {
    calls.push({ path, options });
    if (path.endsWith('/reservations')) return { id: 'reservation-one' };
    if (path.includes('/create/')) return { pathname: `${prefix}/original.jpg`, uploadId: 'upload-one' };
    if (path.includes('/upload/')) return { etag: 'part-one' };
    if (path.includes('/complete/')) return { pathname: `${prefix}/original.jpg` };
    throw new Error('Unexpected request');
  } });
  try {
    const createUploader = useAppMultipartUpload({ blobProvider: 'r2', billingPaywall: { handleMutationError: () => undefined } });
    for (const baseURL of ['/api/media/blob', '/api/media/upload-session/capability/blob']) {
      calls.length = 0;
      const uploader = createUploader(baseURL, {
        prefix, fetchOptions: { headers: { 'x-test': 'preserved' }, query: { test: 'preserved' } }
      });
      const file = Object.assign(new Blob(['media'], { type: 'image/jpeg' }), { name: 'original.jpg' }) as File;
      assert.equal((await uploader(file).completed)?.pathname, `${prefix}/original.jpg`);
      assert.equal(calls[0]!.path, baseURL.replace(/\/blob$/, '/reservations'));
      assert.equal(calls[1]!.path, `${baseURL}/create/${prefix}/original.jpg`);
      for (const call of calls) {
        assert.equal(call.options.retry, 0);
        assert.equal(call.options.headers.get('x-test'), 'preserved');
        assert.equal(call.options.query.test, 'preserved');
      }
      assert.equal(calls[1]!.options.headers.get('x-nuxthub-file-content-type'), 'image/jpeg');
    }
  } finally { globals.useAppApi = previous; }
});

test('multipart completion preserves quota errors, invokes billing recovery and cleans up', async () => {
  const quotaError = { response: { status: 409, _data: { data: {
    code: 'quota_exceeded', resource: 'storage_bytes', message: 'Storage allowance reached.'
  } } } };
  const handled: unknown[] = [];
  const calls: Array<{ baseURL?: string; path: string; method?: string }> = [];
  const prefix = 'users/u/media/media-one';
  const uploader = useAppMultipartUpload({
    blobProvider: 'r2',
    billingPaywall: { handleMutationError: error => handled.push(error) },
    requestFactory: ((baseURL: string | undefined) => async (path: string, options: any = {}) => {
      calls.push({ ...(baseURL ? { baseURL } : {}), path, method: options.method });
      if (!baseURL && options.method === 'POST') return { id: 'reservation-one' };
      if (path.startsWith('/create/')) return { pathname: `${prefix}/memory.jpg`, uploadId: 'upload-one' };
      if (path.startsWith('/upload/')) return { etag: 'part-one' };
      if (path.startsWith('/complete/')) throw quotaError;
      if (path.startsWith('/abort/')) return { ok: true };
      throw new Error(`Unexpected multipart request: ${path}`);
    }) as any
  })('/api/media/upload-session/blob', { prefix, partSize: 10 });
  const file = Object.assign(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }), { name: 'memory.jpg' }) as File;
  const operation = uploader(file);
  await assert.rejects(operation.completed, error => error === quotaError);
  assert.deepEqual(handled, [quotaError]);
  assert.equal(calls.filter(call => call.path.startsWith('/complete/')).length, 1);
  assert.equal(calls.filter(call => call.path.startsWith('/abort/')).length, 1);
});

test('downgrade keeps every reminder running: reminders are not a plan limit', async () => {
  const db = await setup();
  try {
    await grant('u', true);
    await grant('v', true);
    const habitRecord = await createHabit('u', habit('Exercise'));
    const daily = await configureSchedule('v', {
      kind: 'checkin', time: '20:00', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC', enabled: true
    });
    // A check-in on selected days used to be paused on downgrade; it now keeps running on Free.
    const weekly = await configureSchedule('u', {
      kind: 'checkin', time: '18:00', daysOfWeek: [0], timezone: 'UTC', enabled: true
    });
    const habitSchedule = await createReminderSchedule('u', {
      kind: 'habit', habitId: habitRecord.id, time: '08:00', daysOfWeek: [1, 3, 5], timezone: 'UTC', enabled: true
    });

    await grant('u', false);
    await grant('v', false);
    const schedules = await listReminderSchedules('u');
    const keptWeekly = schedules.find(row => row.id === weekly.id)!;
    assert.equal(keptWeekly.enabled, true);
    assert.equal(keptWeekly.pausedDueToDowngrade, false);
    assert.equal(keptWeekly.revision, weekly.revision);
    assert.equal(schedules.find(row => row.id === habitSchedule.id)!.enabled, true);
    assert.equal((await listReminderSchedules('v')).find(row => row.id === daily.id)!.enabled, true);
    const status = await getAccountBillingStatus('u');
    assert.equal('reminderSchedules' in status.usage, false);
  } finally { db.close(); }
});

test('expired refresh writer cannot replace newer projection', async () => {
  const db = await setup();
  try {
    const oldLease = await claimEntitlementRefresh('u');
    assert.ok(oldLease);
    await db.client.execute("UPDATE billing_entitlements SET refresh_lease_expires_at='1970-01-01T00:00:00.000Z'");
    const newLease = await claimEntitlementRefresh('u');
    assert.ok(newLease);
    assert.equal(await saveBillingEntitlement('u', snapshot(true), newLease), true);
    assert.equal(await saveBillingEntitlement('u', snapshot(false), oldLease), false);
    assert.equal((await getBillingEntitlement('u'))?.plan, 'pro');
    assert.equal((await db.client.execute('SELECT plan FROM billing_access_projection')).rows[0]!.plan, 'pro');
  } finally { db.close(); }
});

test('billing identity is stable, opaque and environment scoped', async () => {
  const db = await setup();
  try {
    const first = await getOrCreateBillingCustomer('u');
    assert.match(first.appUserId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    assert.equal((await getOrCreateBillingCustomer('u')).appUserId, first.appUserId);
    assert.notEqual((await getOrCreateBillingCustomer('other')).appUserId, first.appUserId);
  } finally { db.close(); }
});

test('webhook signatures bind raw bytes and reject old delivery timestamps', () => {
  const now = Date.now();
  const timestamp = String(Math.floor(now / 1000));
  const body = '{"event":{"id":"one"}}';
  const secret = 'test-only';
  const signature = `t=${timestamp},v1=${crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`;
  assert.equal(verifyWebhookSignature(body, signature, secret, now), true);
  assert.equal(verifyWebhookSignature(body + ' ', signature, secret, now), false);
  assert.equal(verifyWebhookSignature(body, signature, secret, now + 301_000), false);
});

test('provider normalization covers lifecycle, source union, environment isolation and unknown products', () => {
  const config = getBillingConfig();
  config.environment = 'staging';
  config.revenueCat.projectId = 'project-staging';
  const now = new Date('2026-06-15T12:00:00.000Z');
  const future = '2026-07-15T12:00:00.000Z';
  const past = '2026-06-14T12:00:00.000Z';
  const baseFacts = {
    store: 'external',
    is_sandbox: true,
    expires_date: future,
    purchase_date: '2026-06-01T12:00:00.000Z'
  };
  const customer = (subscriptions: Record<string, unknown>, productId = 'pro_monthly') => ({
    subscriber: {
      entitlements: {
        pro: { product_identifier: productId, purchase_date: '2026-06-01T12:00:00.000Z', expires_date: future }
      },
      subscriptions
    }
  });

  const trial = normalizeCustomerInfo(customer({
    pro_monthly: { ...baseFacts, period_type: 'trial' }
  }), config, now);
  assert.deepEqual([trial.plan, trial.status, trial.cadence, trial.source], ['pro', 'trial', 'monthly', 'web']);

  const paid = normalizeCustomerInfo(customer({
    pro_annual: { ...baseFacts }
  }, 'pro_annual'), config, now);
  assert.deepEqual([paid.plan, paid.status, paid.cadence], ['pro', 'active', 'annual']);

  const canceled = normalizeCustomerInfo(customer({
    pro_monthly: { ...baseFacts, unsubscribe_detected_at: '2026-06-10T12:00:00.000Z' }
  }), config, now);
  assert.equal(canceled.status, 'canceled');
  assert.equal(canceled.cancelAtPeriodEnd, true);
  assert.equal(canceled.isPro, true);

  const grace = normalizeCustomerInfo({
    subscriber: {
      entitlements: { pro: { product_identifier: 'pro_monthly', expires_date: past,
        grace_period_expires_date: future } },
      subscriptions: { pro_monthly: { ...baseFacts, expires_date: past, grace_period_expires_date: future } }
    }
  }, config, now);
  assert.deepEqual([grace.isPro, grace.status, grace.currentPeriodEndsAt], [true, 'grace', future]);

  const refunded = normalizeCustomerInfo(customer({
    pro_monthly: { ...baseFacts, refunded_at: '2026-06-12T12:00:00.000Z' }
  }), config, now);
  assert.deepEqual([refunded.isPro, refunded.status], [false, 'refunded']);

  const multiple = normalizeCustomerInfo(customer({
    pro_monthly: { ...baseFacts },
    'co.allmydays.pro.annual': { ...baseFacts, store: 'app_store' }
  }), config, now);
  assert.deepEqual([multiple.isPro, multiple.source, multiple.subscriptions.length], [true, 'multiple', 2]);

  const foreignEnvironment = normalizeCustomerInfo(customer({
    pro_monthly: { ...baseFacts, is_sandbox: false }
  }), config, now);
  assert.deepEqual([foreignEnvironment.isPro, foreignEnvironment.plan], [false, 'free']);

  assert.throws(() => normalizeCustomerInfo(customer({
    unconfigured_product: { ...baseFacts }
  }, 'unconfigured_product'), config, now), (error: any) =>
    error.statusCode === 503 && error.statusMessage === 'Billing product mapping is not configured');

  const free = normalizeCustomerInfo({ subscriber: { entitlements: {}, subscriptions: {} } }, config, now);
  assert.deepEqual([free.isPro, free.status], [false, 'expired']);
});

test('sandbox purchases count on production only when the caller resolved an approval; preview is unchanged', () => {
  const config = getBillingConfig();
  config.revenueCat.projectId = 'project';
  const now = new Date('2026-06-15T12:00:00.000Z');
  const future = '2026-07-15T12:00:00.000Z';
  const later = '2026-08-15T12:00:00.000Z';
  const sandboxApple = { store: 'app_store', is_sandbox: true, expires_date: later, period_type: 'trial',
    purchase_date: '2026-06-14T12:00:00.000Z' };
  const productionWeb = { store: 'external', is_sandbox: false, expires_date: future, purchase_date: '2026-06-01T12:00:00.000Z' };
  const customer = (subscriptions: Record<string, unknown>, productId: string) => ({ subscriber: {
    entitlements: { pro: { product_identifier: productId, purchase_date: '2026-06-14T12:00:00.000Z', expires_date: later } },
    subscriptions
  } });
  const sandboxOnly = customer({ 'co.allmydays.pro.annual': sandboxApple }, 'co.allmydays.pro.annual');
  const mixed = customer({ 'co.allmydays.pro.annual': sandboxApple, pro_monthly: productionWeb }, 'co.allmydays.pro.annual');

  config.environment = 'production';
  const unapproved = normalizeCustomerInfo(sandboxOnly, config, now);
  assert.deepEqual([unapproved.isPro, unapproved.subscriptions.length], [false, 0]);
  const approved = normalizeCustomerInfo(sandboxOnly, config, now, { allowSandbox: true });
  assert.deepEqual([approved.isPro, approved.status, approved.source], [true, 'trial', 'apple']);
  assert.deepEqual(approved.subscriptions.map(item => item.providerEnvironment), ['sandbox']);
  // Unapproved: the production purchase still grants access; sandbox entitlement dates are not borrowed.
  const mixedUnapproved = normalizeCustomerInfo(mixed, config, now);
  assert.deepEqual([mixedUnapproved.isPro, mixedUnapproved.productId, mixedUnapproved.currentPeriodEndsAt],
    [true, 'pro_monthly', future]);
  assert.deepEqual([mixedUnapproved.trialStartsAt, mixedUnapproved.currentPeriodStartsAt], [null, null]);
  assert.deepEqual(mixedUnapproved.subscriptions.map(item => item.providerEnvironment), ['production']);
  const mixedApproved = normalizeCustomerInfo(mixed, config, now, { allowSandbox: true });
  assert.deepEqual(mixedApproved.subscriptions.map(item => [item.productId, item.providerEnvironment]).sort(),
    [['co.allmydays.pro.annual', 'sandbox'], ['pro_monthly', 'production']]);
  assert.equal(mixedApproved.source, 'multiple');

  // Preview/dev keep sandbox-only behaviour whatever the caller passes.
  config.environment = 'staging';
  assert.equal(normalizeCustomerInfo(sandboxOnly, config, now).isPro, true);
  assert.equal(normalizeCustomerInfo(customer({ pro_monthly: productionWeb }, 'pro_monthly'), config, now,
    { allowSandbox: true }).isPro, false);
});

async function withProductionBilling<T>(run: () => Promise<T>) {
  const previous = { node: process.env.NODE_ENV, billing: process.env.NUXT_BILLING_ENVIRONMENT };
  process.env.NODE_ENV = 'production';
  process.env.NUXT_BILLING_ENVIRONMENT = 'production';
  try {
    return await run();
  } finally {
    process.env.NODE_ENV = previous.node;
    if (previous.billing === undefined) delete process.env.NUXT_BILLING_ENVIRONMENT;
    else process.env.NUXT_BILLING_ENVIRONMENT = previous.billing;
  }
}

test('production sandbox approval: approved accounts only, no aliases, no analytics or conversion, revocation recomputes', async () => {
  const db = await setup();
  try {
    await allowAnalytics(db, 'approved', 'other');
    await withProductionBilling(async () => {
      const approvedCustomer = await getOrCreateBillingCustomer('approved');
      const otherCustomer = await getOrCreateBillingCustomer('other');
      await recordAcquisitionOffer('approved', null);
      assert.equal(await approveSandboxAccount({ userId: 'missing', environment: 'production', reason: 'beta' }), null);
      assert.equal((await approveSandboxAccount({ userId: 'approved', environment: 'production', reason: 'review' }))?.reason, 'review');
      assert.equal(await sandboxPurchasesAllowed('approved', 'production'), true);
      assert.equal(await sandboxPurchasesAllowed('other', 'production'), false);
      assert.equal(await sandboxPurchasesAllowed('other', 'staging'), true);
      assert.equal(await hasApprovedSandboxIdentity('production', [otherCustomer.appUserId]), false);
      assert.equal(await hasApprovedSandboxIdentity('production', [otherCustomer.appUserId, approvedCustomer.appUserId]), true);

      const expires = new Date(Date.now() + 86_400_000).toISOString();
      const productionExpires = new Date(Date.now() + 2 * 86_400_000).toISOString();
      const sandboxSubscription = { source: 'apple' as const, providerEnvironment: 'sandbox' as const,
        productId: 'co.allmydays.pro.annual', cadence: 'annual' as const, state: 'trial' as const,
        currentPeriodEndsAt: expires, cancelAtPeriodEnd: false, isActive: true };
      const fetched: Array<[string, boolean]> = [];
      setRevenueCatCustomerFetcherForTesting(async (appUserId, options) => {
        fetched.push([appUserId, options.allowSandbox]);
        return options.allowSandbox
          ? { ...snapshot(true), source: 'apple', status: 'trial', productId: sandboxSubscription.productId,
            currentPeriodEndsAt: expires, trialStartsAt: '2026-06-14T12:00:00.000Z', subscriptions: [sandboxSubscription] }
          : snapshot(false);
      });
      const sandboxEvent = async (eventId: string, appUserId: string, relatedAppUserIds: string[], eventType = 'INITIAL_PURCHASE') =>
        await insertWebhookInboxEvent({ provider: 'revenuecat', projectId: '', environment: 'production', eventId, eventType,
          eventTimestampAt: new Date().toISOString(), appUserId, relatedAppUserIds, userId: null,
          productId: sandboxSubscription.productId,
          metadata: { providerEnvironment: 'SANDBOX', periodType: 'TRIAL', transactionId: `${eventId}-tx` } });

      // Approved account (with an unapproved alias in the same event): only the approved account reconciles.
      const purchase = await sandboxEvent('sandbox-purchase', approvedCustomer.appUserId, [otherCustomer.appUserId]);
      assert.equal((await processRevenueCatInboxEvent(purchase.id)).status, 'processed');
      assert.deepEqual(fetched, [[approvedCustomer.appUserId, true]]);
      const entitlement = await getBillingEntitlement('approved');
      assert.equal(entitlement?.isPro, 1);
      assert.deepEqual(JSON.parse(entitlement!.subscriptionsJson).map((item: any) => item.providerEnvironment), ['sandbox']);
      assert.equal(entitlement?.trialEverStartedAt, null);
      assert.equal(entitlement?.lastEventAt, null);
      assert.equal(await getBillingEntitlement('other'), null);
      assert.equal(await db.count('billing_analytics_outbox'), 0);
      const offer = await db.client.execute("SELECT converted_at FROM billing_acquisition_offers WHERE user_id='approved'");
      assert.equal(offer.rows[0]?.converted_at, null);
      const projection = async (userId: string) => (await db.client.execute({
        sql: 'SELECT plan, valid_until FROM billing_access_projection WHERE user_id=?', args: [userId] })).rows[0];
      assert.equal((await projection('approved'))?.plan, 'pro');

      // Unapproved account: acknowledged and ignored without provider reads or writes.
      fetched.length = 0;
      const ignored = await sandboxEvent('sandbox-other', otherCustomer.appUserId, []);
      assert.equal((await processRevenueCatInboxEvent(ignored.id)).status, 'ignored');
      assert.deepEqual(fetched, []);
      const ignoredRow = await db.client.execute({ sql: 'SELECT diagnostic_code FROM billing_webhook_inbox WHERE id=?', args: [ignored.id] });
      assert.equal(ignoredRow.rows[0]?.diagnostic_code, 'sandbox_unapproved');
      assert.equal(await getBillingEntitlement('other'), null);

      // Production purchase on the same account keeps its analytics.
      const productionLease = await claimEntitlementRefresh('approved');
      const productionInbox = await insertWebhookInboxEvent({ provider: 'revenuecat', projectId: '', environment: 'production',
        eventId: 'production-renewal', eventType: 'RENEWAL', eventTimestampAt: new Date().toISOString(),
        appUserId: approvedCustomer.appUserId, relatedAppUserIds: [], userId: 'approved', productId: 'pro_monthly',
        metadata: { providerEnvironment: 'PRODUCTION' } });
      const productionClaim = await claimWebhookInboxEvent(productionInbox.id);
      const productionSubscription = { ...sandboxSubscription, source: 'web' as const, providerEnvironment: 'production' as const,
        productId: 'pro_monthly', cadence: 'monthly' as const, state: 'active' as const, currentPeriodEndsAt: productionExpires };
      assert.ok(productionLease && productionClaim);
      assert.equal(await saveBillingEntitlement('approved', { ...snapshot(true), source: 'multiple', productId: 'pro_monthly',
        currentPeriodEndsAt: productionExpires, subscriptions: [sandboxSubscription, productionSubscription] }, productionLease, {
        id: productionInbox.id, leaseToken: productionClaim.token, eventTimestampAt: new Date().toISOString(),
        eventType: 'RENEWAL', providerEnvironment: 'production' }), true);
      assert.equal(await db.count('billing_analytics_outbox'), 1);

      // Revocation invalidates an in-flight refresh and keeps only the production subscription.
      const inFlight = await claimEntitlementRefresh('approved');
      assert.ok(inFlight);
      assert.equal(await revokeSandboxApproval('approved'), true);
      assert.equal(await sandboxPurchasesAllowed('approved', 'production'), false);
      assert.equal(await saveBillingEntitlement('approved', { ...snapshot(true), subscriptions: [sandboxSubscription] }, inFlight), false);
      const revoked = await getBillingEntitlement('approved');
      assert.deepEqual(JSON.parse(revoked!.subscriptionsJson).map((item: any) => item.providerEnvironment), ['production']);
      assert.deepEqual([revoked?.isPro, revoked?.productId, revoked?.currentPeriodEndsAt, revoked?.refreshLeaseToken],
        [1, 'pro_monthly', productionExpires, null]);
      assert.deepEqual({ ...await projection('approved') }, { plan: 'pro', valid_until: productionExpires });

      // Sandbox-only access ends entirely on revocation.
      await approveSandboxAccount({ userId: 'approved', environment: 'production', reason: 'beta' });
      const sandboxOnlyLease = await claimEntitlementRefresh('approved');
      assert.ok(sandboxOnlyLease);
      assert.equal(await saveBillingEntitlement('approved', { ...snapshot(true), source: 'apple', productId: sandboxSubscription.productId,
        currentPeriodEndsAt: expires, subscriptions: [sandboxSubscription] }, sandboxOnlyLease), true);
      assert.equal(await revokeSandboxApproval('approved'), true);
      assert.deepEqual([(await getBillingEntitlement('approved'))?.isPro, (await projection('approved'))?.plan], [0, 'free']);
    });
  } finally {
    setRevenueCatCustomerFetcherForTesting(null);
    db.close();
  }
});

test('preview deployments keep reconciling sandbox events without approvals', async () => {
  const db = await setup();
  try {
    await allowAnalytics(db, 'preview');
    const customer = await getOrCreateBillingCustomer('preview');
    setRevenueCatCustomerFetcherForTesting(async () => snapshot(true));
    const inbox = await insertWebhookInboxEvent({ provider: 'revenuecat', projectId: '', environment: 'test',
      eventId: 'preview-sandbox', eventType: 'INITIAL_PURCHASE', eventTimestampAt: new Date().toISOString(),
      appUserId: customer.appUserId, relatedAppUserIds: [], userId: null, productId: 'allmydays_pro_annual',
      metadata: { providerEnvironment: 'SANDBOX', transactionId: 'preview-tx' } });
    assert.equal((await processRevenueCatInboxEvent(inbox.id)).status, 'processed');
    assert.equal((await getBillingEntitlement('preview'))?.isPro, 1);
    assert.equal(await db.count('billing_analytics_outbox'), 1);
  } finally {
    setRevenueCatCustomerFetcherForTesting(null);
    db.close();
  }
});

test('duplicate webhook intake retains unfinished durable work', async () => {
  const db = await setup();
  try {
    const event = { provider: 'revenuecat' as const, projectId: 'test', environment: 'test',
      eventId: 'one', eventType: 'RENEWAL', eventTimestampAt: new Date().toISOString(),
      appUserId: null, relatedAppUserIds: [], userId: null, productId: null, metadata: {} };
    const first = await insertWebhookInboxEvent(event);
    const second = await insertWebhookInboxEvent(event);
    assert.equal(first.id, second.id);
    assert.equal(second.status, 'pending');
    assert.equal(await db.count('billing_webhook_inbox'), 1);
  } finally { db.close(); }
});

test('trial periods are hidden once the account has used a trial', () => {
  assert.equal(visibleTrialPeriod(false, '7 days'), '7 days');
  assert.equal(visibleTrialPeriod(true, '7 days'), null);
});

test('verified lifecycle events are transactionally deduplicated and distinguish state transitions', async () => {
  const db = await setup();
  try {
    await allowAnalytics(db, 'u');
    let sequence = 0;
    const applyEvent = async (eventType: string, next: NormalizedEntitlementSnapshot) => {
      sequence += 1;
      const eventTimestampAt = new Date(Date.UTC(2026, 0, sequence)).toISOString();
      const inbox = await insertWebhookInboxEvent({
        provider: 'revenuecat', projectId: 'test', environment: 'test',
        eventId: `lifecycle-${sequence}`, eventType, eventTimestampAt,
        appUserId: 'provider-user', relatedAppUserIds: [], userId: 'u',
        productId: next.productId, metadata: {}
      });
      const inboxClaim = await claimWebhookInboxEvent(inbox.id);
      const refreshClaim = await claimEntitlementRefresh('u');
      assert.ok(inboxClaim);
      assert.ok(refreshClaim);
      assert.equal(await saveBillingEntitlement('u', next, refreshClaim, {
        id: inbox.id, leaseToken: inboxClaim.token, eventTimestampAt, eventType
      }), true);
      return inbox;
    };

    const trial = { ...snapshot(true), status: 'trial' as const,
      trialStartsAt: '2026-01-01T00:00:00.000Z', trialEndsAt: '2026-01-08T00:00:00.000Z' };
    await applyEvent('INITIAL_PURCHASE', trial);
    await applyEvent('RENEWAL', { ...snapshot(true), status: 'active' });
    await applyEvent('BILLING_ISSUE', { ...snapshot(true), status: 'billing_issue' });
    await applyEvent('RENEWAL', { ...snapshot(true), status: 'active' });
    await applyEvent('CANCELLATION', { ...snapshot(true), status: 'canceled', cancelAtPeriodEnd: true });
    await applyEvent('UNCANCELLATION', { ...snapshot(true), status: 'active' });
    await applyEvent('EXPIRATION', snapshot(false));
    await applyEvent('CANCELLATION', { ...snapshot(false), status: 'refunded' });

    const events = await db.client.execute('SELECT event_name, dedupe_key FROM billing_analytics_outbox ORDER BY created_at, event_name');
    assert.deepEqual(new Set(events.rows.map(row => String(row.event_name))), new Set([
      'billing_trial_started',
      'billing_verified_purchase',
      'billing_trial_converted',
      'billing_renewal_failed',
      'billing_renewal_recovered',
      'billing_cancellation_requested',
      'billing_cancellation_reversed',
      'billing_entitlement_expired',
      'billing_refunded_or_revoked'
    ]));
    const duplicate = await insertWebhookInboxEvent({
      provider: 'revenuecat', projectId: 'test', environment: 'test',
      eventId: 'lifecycle-8', eventType: 'CANCELLATION', eventTimestampAt: new Date(Date.UTC(2026, 0, 8)).toISOString(),
      appUserId: 'provider-user', relatedAppUserIds: [], userId: 'u', productId: null, metadata: {}
    });
    assert.equal(duplicate.status, 'processed');
    assert.equal((await db.client.execute('SELECT count(*) AS n FROM billing_analytics_outbox')).rows[0]!.n, 9);
  } finally { db.close(); }
});

test('trial and recovery analytics survive projection refreshes and delayed webhook order', async () => {
  const db = await setup();
  try {
    await allowAnalytics(db, 'ordered', 'late');
    const apply = async (userId: string, eventId: string, eventType: string, at: string,
      next: NormalizedEntitlementSnapshot, facts: Record<string, string | null> = {}) => {
      const inbox = await insertWebhookInboxEvent({
        provider: 'revenuecat', projectId: '', environment: 'test', eventId, eventType,
        eventTimestampAt: at, appUserId: `${userId}-provider`, relatedAppUserIds: [], userId,
        productId: next.productId, metadata: facts
      });
      const inboxClaim = await claimWebhookInboxEvent(inbox.id);
      const lease = await claimEntitlementRefresh(userId);
      assert.ok(inboxClaim && lease);
      assert.equal(await saveBillingEntitlement(userId, next, lease, {
        id: inbox.id, leaseToken: inboxClaim.token, eventTimestampAt: at, eventType,
        productId: next.productId, transactionId: facts.transactionId,
        originalTransactionId: facts.originalTransactionId, periodType: facts.periodType,
        cancelReason: facts.cancelReason
      }), true);
    };
    const refresh = async (userId: string, next: NormalizedEntitlementSnapshot) => {
      const lease = await claimEntitlementRefresh(userId);
      assert.ok(lease);
      assert.equal(await saveBillingEntitlement(userId, next, lease), true);
    };
    const trialAt = '2026-01-01T00:00:00.000Z';
    const trial = { ...snapshot(true), status: 'trial' as const, trialStartsAt: trialAt,
      trialEndsAt: '2026-01-08T00:00:00.000Z' };
    await apply('ordered', 'trial', 'INITIAL_PURCHASE', trialAt, trial,
      { transactionId: 'trial-tx', originalTransactionId: 'subscription-a', periodType: 'TRIAL' });
    await refresh('ordered', { ...snapshot(true), status: 'active' });
    await apply('ordered', 'conversion', 'RENEWAL', '2026-01-08T00:00:00.000Z', snapshot(true),
      { transactionId: 'renewal-1', originalTransactionId: 'subscription-a', periodType: 'NORMAL' });
    await apply('ordered', 'issue', 'BILLING_ISSUE', '2026-02-01T00:00:00.000Z',
      { ...snapshot(true), status: 'billing_issue' }, { originalTransactionId: 'subscription-a' });
    await refresh('ordered', snapshot(true));
    await apply('ordered', 'recovery', 'RENEWAL', '2026-02-02T00:00:00.000Z', snapshot(true),
      { transactionId: 'renewal-2', originalTransactionId: 'subscription-a' });
    await apply('ordered', 'issue-second', 'BILLING_ISSUE', '2026-02-03T00:00:00.000Z',
      { ...snapshot(true), status: 'billing_issue' },
      { transactionId: 'issue-2', originalTransactionId: 'subscription-a' });
    await refresh('ordered', snapshot(true));
    await apply('ordered', 'recovery-second', 'RENEWAL', '2026-02-04T00:00:00.000Z', snapshot(true),
      { transactionId: 'renewal-3', originalTransactionId: 'subscription-a' });
    await refresh('ordered', snapshot(false));

    const persisted = await getBillingEntitlement('ordered');
    assert.equal(persisted?.trialEverStartedAt, trialAt);
    assert.equal(persisted?.trialConvertedAt, '2026-01-08T00:00:00.000Z');
    assert.equal(persisted?.lastBillingRecoveryAt, '2026-02-04T00:00:00.000Z');
    assert.equal(persisted?.status, 'expired');
    const refunded = { ...snapshot(false), status: 'refunded' as const };
    await apply('ordered', 'refund-current', 'CANCELLATION', '2026-02-10T00:00:00.000Z', refunded,
      { transactionId: 'refund-tx', originalTransactionId: 'subscription-a', cancelReason: 'CUSTOMER_SUPPORT' });
    await apply('ordered', 'refund-delayed', 'CANCELLATION', '2026-02-05T00:00:00.000Z', refunded,
      { transactionId: 'older-tx', originalTransactionId: 'subscription-a', cancelReason: 'CUSTOMER_SUPPORT' });

    await apply('late', 'renewal-first', 'RENEWAL', '2026-03-08T00:00:00.000Z', snapshot(true),
      { transactionId: 'late-renewal', originalTransactionId: 'subscription-b' });
    await apply('late', 'trial-late', 'INITIAL_PURCHASE', '2026-03-01T00:00:00.000Z', snapshot(true),
      { transactionId: 'late-trial', originalTransactionId: 'subscription-b', periodType: 'TRIAL' });

    const rows = await db.client.execute(`SELECT user_id, event_name FROM billing_analytics_outbox
      WHERE user_id IN ('ordered', 'late') ORDER BY user_id, event_name`);
    const namesFor = (userId: string) => rows.rows.filter(row => row.user_id === userId).map(row => row.event_name);
    assert.deepEqual(new Set(namesFor('ordered')), new Set([
      'billing_trial_started', 'billing_trial_converted', 'billing_renewal_failed', 'billing_renewal_recovered',
      'billing_refunded_or_revoked', 'billing_verified_purchase'
    ]));
    assert.equal(namesFor('ordered').filter(name => name === 'billing_renewal_failed').length, 2);
    assert.equal(namesFor('ordered').filter(name => name === 'billing_renewal_recovered').length, 2);
    assert.equal(namesFor('ordered').filter(name => name === 'billing_refunded_or_revoked').length, 1);
    assert.deepEqual(new Set(namesFor('late')), new Set([
      'billing_renewed', 'billing_trial_started', 'billing_trial_converted'
    ]));
  } finally { db.close(); }
});

test('economic lifecycle identities deduplicate repeats and transfers reconcile every known account', async () => {
  const db = await setup();
  try {
    await allowAnalytics(db, 'transfer-a', 'transfer-b', 'repeat');
    const first = await getOrCreateBillingCustomer('transfer-a');
    const second = await getOrCreateBillingCustomer('transfer-b');
    setRevenueCatCustomerFetcherForTesting(async () => snapshot(true));
    const transfer = await insertWebhookInboxEvent({
      provider: 'revenuecat', projectId: '', environment: 'test', eventId: 'transfer-shared',
      eventType: 'TRANSFER', eventTimestampAt: '2026-04-01T00:00:00.000Z', appUserId: first.appUserId,
      relatedAppUserIds: [second.appUserId], userId: first.userId, productId: 'allmydays_pro_annual',
      metadata: { transactionId: 'transfer-tx', originalTransactionId: 'subscription-c' }
    });
    assert.equal((await processRevenueCatInboxEvent(transfer.id)).status, 'processed');
    const transferRows = await db.client.execute({
      sql: `SELECT user_id, dedupe_key FROM billing_analytics_outbox WHERE event_name='billing_subscription_transfer' ORDER BY user_id`,
      args: []
    });
    assert.deepEqual(transferRows.rows.map(row => row.user_id), ['transfer-a', 'transfer-b']);
    assert.equal(new Set(transferRows.rows.map(row => row.dedupe_key)).size, 2);
    assert.equal((await getBillingEntitlement('transfer-a'))?.isPro, 1);
    assert.equal((await getBillingEntitlement('transfer-b'))?.isPro, 1);

    const repeatUser = 'repeat';
    for (const eventId of ['renewal-repeat-a', 'renewal-repeat-b']) {
      const inbox = await insertWebhookInboxEvent({
        provider: 'revenuecat', projectId: '', environment: 'test', eventId,
        eventType: 'RENEWAL', eventTimestampAt: '2026-05-01T00:00:00.000Z', appUserId: null,
        relatedAppUserIds: [], userId: repeatUser, productId: 'allmydays_pro_annual', metadata: {}
      });
      const inboxClaim = await claimWebhookInboxEvent(inbox.id);
      const lease = await claimEntitlementRefresh(repeatUser);
      assert.ok(inboxClaim && lease);
      assert.equal(await saveBillingEntitlement(repeatUser, snapshot(true), lease, {
        id: inbox.id, leaseToken: inboxClaim.token, eventTimestampAt: '2026-05-01T00:00:00.000Z',
        eventType: 'RENEWAL', transactionId: 'same-economic-renewal', originalTransactionId: 'subscription-d'
      }), true);
    }
    const repeated = await db.client.execute(`SELECT count(*) AS n FROM billing_analytics_outbox
      WHERE user_id='repeat' AND event_name='billing_renewed'`);
    assert.equal(Number(repeated.rows[0]!.n), 1);
  } finally {
    setRevenueCatCustomerFetcherForTesting(null);
    db.close();
  }
});

test('media reservations admit larger originals but keep derivative and account limits', async () => {
  const db = await setup();
  try {
    await grant('u', true);
    for (const [id, contentType, role, maxBytes, extension] of [
      ['image', 'image/jpeg', 'original', MEDIA_IMAGE_MAX_BYTES, 'jpg'],
      ['heic', 'image/heic', 'original', MEDIA_IMAGE_MAX_BYTES, 'heic'],
      ['video', 'video/mp4', 'original', MEDIA_VIDEO_MAX_BYTES, 'mp4'],
      ['display', 'image/jpeg', 'display', MEDIA_DISPLAY_MAX_BYTES, 'jpg'],
      ['thumb', 'image/jpeg', 'thumb', MEDIA_PREVIEW_MAX_BYTES, 'jpg']
    ] as const) {
      const input = { userId: 'u', mediaId: id, expectedBytes: maxBytes, contentType,
        allowedPathnames: [`users/u/media/${id}/${role}.${extension}`] };
      await assert.rejects(createMediaUploadReservation({ ...input, expectedBytes: maxBytes + 1 }),
        (error: any) => error.statusCode === 413 && error.statusMessage.includes(`${maxBytes / 1024 / 1024} MB`));
      const reservation = await createMediaUploadReservation(input);
      assert.equal(reservation.expectedBytes, maxBytes);
      await cancelMediaUploadReservation('u', reservation.id);
    }
    await grant('free', false);
    await assert.rejects(createMediaUploadReservation({
      userId: 'free', mediaId: 'video', expectedBytes: MEDIA_VIDEO_MAX_BYTES,
      contentType: 'video/mp4', allowedPathnames: ['users/free/media/video/original.mp4']
    }), (error: any) => billingMutationProblem(error)?.resource === 'storage_bytes');
  } finally { db.close(); }
});

test('reservation cannot charge more than available bytes; unused cancellation is idempotent', async () => {
  const db = await setup();
  try {
    await assert.rejects(createMediaUploadReservation({
      userId: 'u', mediaId: 'oversized-image', expectedBytes: MEDIA_IMAGE_MAX_BYTES + 1,
      contentType: 'image/jpeg', allowedPathnames: ['users/u/media/oversized-image/original.jpg']
    }), (error: any) => error.statusCode === 413);
    await assert.rejects(createMediaUploadReservation({
      userId: 'u', mediaId: 'video-preview', expectedBytes: 100,
      contentType: 'video/mp4', allowedPathnames: ['users/u/media/video-preview/thumb.jpg']
    }), (error: any) => error.statusCode === 400);
    await assert.rejects(createMediaUploadReservation({
      userId: 'u', mediaId: 'bad/id', expectedBytes: 100,
      contentType: 'image/jpeg', allowedPathnames: ['users/u/media/bad/id/original.jpg']
    }), (error: any) => error.statusCode === 400);
    await assert.rejects(createMediaUploadReservation({
      userId: 'u', mediaId: 'wrong-role', expectedBytes: 100,
      contentType: 'image/jpeg', allowedPathnames: ['users/u/media/wrong-role/original.extra.jpg']
    }), (error: any) => error.statusCode === 400);
    await assert.rejects(createMediaUploadReservation({
      userId: 'u', mediaId: 'wrong-extension', expectedBytes: 100,
      contentType: 'image/jpeg', allowedPathnames: ['users/u/media/wrong-extension/original.png']
    }), (error: any) => error.statusCode === 400);
    const reserve = (id: string) => createMediaUploadReservation({ userId: 'u', mediaId: id,
      expectedBytes: 150_000_000, contentType: 'video/mp4', allowedPathnames: [`users/u/media/${id}/original.mp4`] });
    const results = await Promise.allSettled([reserve('one'), reserve('two')]);
    const successes = results.filter((r) => r.status === 'fulfilled');
    assert.equal(successes.length, 1, results.map((result) => result.status === 'rejected'
      ? String(result.reason?.message || result.reason) : 'fulfilled').join(' | '));
    const id = (successes[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof reserve>>>).value.id;
    await cancelMediaUploadReservation('u', id);
    await cancelMediaUploadReservation('u', id);
    const canceled = await getMediaUploadReservation('u', id);
    assert.equal(canceled?.status, 'canceled');
    assert.ok(canceled);
    const retried = await createMediaUploadReservation({
      userId: 'u',
      mediaId: canceled.mediaId,
      expectedBytes: canceled.expectedBytes,
      contentType: canceled.contentType!,
      allowedPathnames: [canceled.pathname]
    });
    assert.notEqual(retried.id, id);
    await cancelMediaUploadReservation('u', id);
    assert.deepEqual(
      await getMediaUploadReservation('u', retried.id).then(row => [row?.status, row?.uploadId, row?.acceptedBytes]),
      ['active', null, 0]
    );
  } finally { db.close(); }
});

test('concurrent reservation retries enforce quota atomically and preserve the losing allocation', async () => {
  const db = await setup();
  try {
    const reserve = (mediaId: string) => createMediaUploadReservation({
      userId: 'u', mediaId, expectedBytes: 150_000_000,
      contentType: 'video/mp4', allowedPathnames: [`users/u/media/${mediaId}/original.mp4`]
    });
    const old = [];
    for (const name of ['retry-one', 'retry-two']) {
      const reservation = await reserve(name);
      await cancelMediaUploadReservation('u', reservation.id);
      old.push(reservation);
    }
    const results = await Promise.allSettled([reserve('retry-one'), reserve('retry-two')]);
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
    const losingIndex = results.findIndex(result => result.status === 'rejected');
    const failure = results[losingIndex] as PromiseRejectedResult;
    assert.equal(failure.reason.data?.code, 'quota_exceeded');
    assert.equal((await getMediaUploadReservation('u', old[losingIndex]!.id))?.status, 'canceled');
    const charged = await db.client.execute("SELECT sum(expected_bytes) AS bytes FROM media_upload_reservations WHERE status='active'");
    assert.equal(Number(charged.rows[0]!.bytes), 150_000_000);
  } finally { db.close(); }
});

test('remote D1 batches preserve quota and conflict signals without returning query content', async () => {
  await assert.rejects(validateRemoteD1BatchResponse({
    success: false, errors: [{ message: 'quota_exceeded:storage_bytes: SQL omitted' }]
  }, 2), (error: Error) => error.message.endsWith('quota_exceeded:storage_bytes'));
  await assert.rejects(validateRemoteD1BatchResponse({
    success: true, result: [{ success: true }, { success: false, error: 'UNIQUE constraint failed: private query' }]
  }, 2), (error: Error) => error.message.endsWith('UNIQUE constraint failed'));
});

test('reservation retries wait for unresolved storage writes before reusing a path', async () => {
  const db = await setup();
  try {
    const args = {
      userId: 'u', mediaId: 'retry-pending', expectedBytes: 100,
      contentType: 'image/jpeg', allowedPathnames: ['users/u/media/retry-pending/original.jpg']
    };
    const old = await createMediaUploadReservation(args);
    await cancelMediaUploadReservation('u', old.id);
    await db.client.execute({
      sql: `INSERT INTO account_storage_producers
        (id,user_id,pathname,operation,state,started_at,deadline_at) VALUES (?,?,?,'create','uncertain',?,?)`,
      args: ['producer', 'u', old.pathname, new Date().toISOString(), new Date(Date.now() + 60_000).toISOString()]
    });
    await assert.rejects(createMediaUploadReservation(args), (error: any) => error.statusCode === 409);
    assert.equal((await getMediaUploadReservation('u', old.id))?.status, 'canceled');
    await db.client.execute("DELETE FROM account_storage_producers WHERE id='producer'");
    assert.notEqual((await createMediaUploadReservation(args)).id, old.id);
  } finally { db.close(); }
});

test('media upload ledger validates ownership, part retries, actual bytes, expiration and deletion accounting', async () => {
  const db = await setup();
  try {
    const pathname = 'users/u/media/media-one/original.heic';
    const reservation = await createMediaUploadReservation({
      userId: 'u', mediaId: 'media-one', expectedBytes: 100, contentType: 'image/heic', allowedPathnames: [pathname]
    });
    await bindMediaMultipartUpload({
      userId: 'u', reservationId: reservation.id, pathname, uploadId: 'upload-one', contentType: 'image/heic'
    });
    await recordMediaUploadPart({
      userId: 'u', reservationId: reservation.id, pathname, uploadId: 'upload-one', partNumber: 1, byteSize: 60
    });
    await recordMediaUploadPart({
      userId: 'u', reservationId: reservation.id, pathname, uploadId: 'upload-one', partNumber: 1, byteSize: 60
    });
    assert.equal((await getMediaUploadReservation('u', reservation.id))?.acceptedBytes, 60);
    await assert.rejects(recordMediaUploadPart({
      userId: 'u', reservationId: reservation.id, pathname, uploadId: 'upload-one', partNumber: 1, byteSize: 61
    }), (error: any) => error.statusCode === 409);
    await assert.rejects(recordMediaUploadPart({
      userId: 'u', reservationId: reservation.id, pathname, uploadId: 'upload-one', partNumber: 2, byteSize: 50
    }), (error: any) => error.statusCode === 409);
    await assert.rejects(completeMediaUploadReservation(reservation.id, [{
      pathname, mediaId: 'media-one', role: 'original', byteSize: 120
    }], 'other'), (error: any) => error.statusCode === 404);

    const stored = await completeMediaUploadReservation(reservation.id, [{
      pathname, mediaId: 'media-one', role: 'original', byteSize: 120
    }], 'u');
    const replay = await completeMediaUploadReservation(reservation.id, [{
      pathname, mediaId: 'media-one', role: 'original', byteSize: 120
    }], 'u');
    assert.equal(replay.id, stored.id);
    assert.equal(await db.count('media_storage_objects'), 1);
    assert.equal((await getMediaUploadReservation('u', reservation.id))?.status, 'completed');

    const previewPath = 'users/u/media/media-one/thumb.jpg';
    const previewReservation = await createMediaUploadReservation({
      userId: 'u', mediaId: 'media-one', expectedBytes: 20, contentType: 'image/jpeg', allowedPathnames: [previewPath]
    });
    await completeMediaUploadReservation(previewReservation.id, [{
      pathname: previewPath, mediaId: 'media-one', role: 'preview', byteSize: 20
    }], 'u');
    const displayPath = 'users/u/media/media-one/display.jpg';
    const displayReservation = await createMediaUploadReservation({
      userId: 'u', mediaId: 'media-one', expectedBytes: 30,
      contentType: 'image/jpeg', allowedPathnames: [displayPath]
    });
    await completeMediaUploadReservation(displayReservation.id, [{
      pathname: displayPath, mediaId: 'media-one', role: 'display', byteSize: 30
    }], 'u');
    const timestamp = new Date().toISOString();
    await db.client.execute({
      sql: `INSERT INTO media (user_id,id,original_pathname,display_pathname,thumb_pathname,
        original_content_type,display_content_type,thumb_content_type,original_bytes,display_bytes,
        thumb_bytes,source,created_at,updated_at)
        VALUES ('u','media-one',?,?,?,'image/heic','image/jpeg','image/jpeg',120,30,20,'journal',?,?)`,
      args: [pathname, displayPath, previewPath, timestamp, timestamp]
    });
    await markOrphanMediaForDeletion('u', 'media-one');
    const allocations = await db.client.execute({
      sql: 'SELECT role,status,byte_size FROM media_storage_objects WHERE media_id=? ORDER BY role', args: ['media-one']
    });
    assert.deepEqual(allocations.rows.map(row => [row.role, row.status, Number(row.byte_size)]), [
      ['display', 'pending_delete', 30],
      ['original', 'pending_delete', 120],
      ['preview', 'pending_delete', 20]
    ]);
    const allocation = await db.client.execute({ sql: 'SELECT status, byte_size FROM media_storage_objects WHERE pathname=?', args: [pathname] });
    assert.deepEqual([allocation.rows[0]!.status, Number(allocation.rows[0]!.byte_size)], ['pending_delete', 120]);
    await markMediaStorageObjectDeleted('u', pathname);
    assert.equal((await db.client.execute({ sql: 'SELECT count(*) AS n FROM media_storage_objects WHERE pathname=?', args: [pathname] })).rows[0]!.n, 0);

    const expiringPath = 'users/u/media/media-two/thumb.jpg';
    const expiring = await createMediaUploadReservation({
      userId: 'u', mediaId: 'media-two', expectedBytes: 10, contentType: 'image/jpeg', allowedPathnames: [expiringPath], leaseDurationMs: 1_000
    });
    await db.client.execute({ sql: "UPDATE media_upload_reservations SET lease_expires_at='1970-01-01T00:00:00.000Z' WHERE id=?", args: [expiring.id] });
    assert.equal(await getActiveReservationForPath('u', expiringPath, expiring.id), null);
  } finally { db.close(); }
});

test('legacy media accounting initialization includes optional display derivatives', async () => {
  const db = await setup();
  try {
    const now = new Date().toISOString();
    await db.client.execute({
      sql: `INSERT INTO media (user_id,id,original_pathname,display_pathname,thumb_pathname,
        original_content_type,display_content_type,thumb_content_type,original_bytes,display_bytes,
        thumb_bytes,source,created_at,updated_at)
        VALUES ('legacy-user','legacy-heic','users/legacy-user/media/legacy-heic/original.heic',
          'users/legacy-user/media/legacy-heic/display.jpg','users/legacy-user/media/legacy-heic/thumb.jpg',
          'image/heic','image/jpeg','image/jpeg',100,30,10,'journal',?,?)`,
      args: [now, now]
    });
    const reservation = await createMediaUploadReservation({
      userId: 'legacy-user', mediaId: 'new-media', expectedBytes: 10, contentType: 'image/jpeg',
      allowedPathnames: ['users/legacy-user/media/new-media/original.jpg']
    });
    const objects = await db.client.execute(
      "SELECT role,byte_size FROM media_storage_objects WHERE media_id='legacy-heic' ORDER BY role"
    );
    assert.deepEqual(objects.rows.map(row => [row.role, Number(row.byte_size)]), [
      ['display', 30], ['original', 100], ['preview', 10]
    ]);
    const projection = await db.client.execute(
      "SELECT media_accounting_state FROM billing_access_projection WHERE user_id='legacy-user'"
    );
    assert.equal(projection.rows[0]?.media_accounting_state, 'ready');
    await cancelMediaUploadReservation('legacy-user', reservation.id);
  } finally { db.close(); }
});

test('multipart upload path meters received bytes instead of trusting Content-Length', async () => {
  const db = await setup();
  try {
    await db.client.execute("INSERT INTO account_lifecycle VALUES ('u','active',0,NULL,NULL,'now','now')");
    const pathname = 'users/u/media/media-stream/original.jpg';
    const reservation = await createMediaUploadReservation({
      userId: 'u', mediaId: 'media-stream', expectedBytes: 5, contentType: 'image/jpeg', allowedPathnames: [pathname]
    });
    await bindMediaMultipartUpload({
      userId: 'u', reservationId: reservation.id, pathname, uploadId: 'upload-stream', contentType: 'image/jpeg'
    });
    let providerBytes = 0;
    setBlobUploadPartForTesting(async (partNumber, body) => {
      assert.equal(partNumber, 1);
      providerBytes = body.byteLength;
      return { partNumber, etag: 'actual-body' };
    });
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2]));
        controller.enqueue(new Uint8Array([3, 4]));
        controller.close();
      }
    });
    const request = { headers: { 'content-length': '1' }, method: 'PUT',
      url: `/api/media/blob/upload/${pathname}?reservationId=${reservation.id}&uploadId=upload-stream&partNumber=1` };
    const event = createH3Event(request as any, {} as any);
    (event as any).context.params = { action: 'upload', pathname };
    (event as any).web = { request: new Request(`https://example.test${request.url}`, {
      method: 'PUT', body, duplex: 'half'
    } as any) };

    const result = await handleReservedMultipartUpload(event, 'u', 'desktop');
    assert.equal((result as any).data.etag, 'actual-body');
    assert.equal(providerBytes, 4);
    assert.equal((await getMediaUploadReservation('u', reservation.id))?.acceptedBytes, 4);
  } finally {
    setBlobUploadPartForTesting(null);
    db.close();
  }
});

test('an abort after a completed upload removes the unused object (the completion answer was lost)', async () => {
  const db = await setup();
  try {
    await db.client.execute("INSERT INTO account_lifecycle VALUES ('u','active',0,NULL,NULL,'now','now')");
    const pathname = 'users/u/media/media-lost/original.jpg';
    const reservation = await createMediaUploadReservation({
      userId: 'u', mediaId: 'media-lost', expectedBytes: 5, contentType: 'image/jpeg', allowedPathnames: [pathname]
    });
    await completeMediaUploadReservation(reservation.id, [{ pathname, mediaId: 'media-lost', role: 'original', byteSize: 5 }], 'u');
    const deleted: string[] = [];
    setBlobDeleteForTesting(async (path) => { deleted.push(path); });
    const url = `/api/media/blob/abort/${pathname}?reservationId=${reservation.id}&uploadId=upload-lost`;
    const event = createH3Event({ method: 'DELETE', headers: {}, url } as any, {} as any);
    event.context.params = { action: 'abort', pathname };
    assert.deepEqual(await handleReservedMultipartUpload(event, 'u', 'desktop'), { ok: true });
    assert.deepEqual(deleted, [pathname]);
    assert.equal(await db.count('media_storage_objects'), 0, 'no longer stored or charged');
  } finally { setBlobDeleteForTesting(null); db.close(); }
});

test('large reservations cannot buffer oversized multipart parts even without Content-Length', async () => {
  const db = await setup();
  try {
    await grant('u', true);
    const pathname = 'users/u/media/large-video/original.mp4';
    const reservation = await createMediaUploadReservation({ userId: 'u', mediaId: 'large-video',
      expectedBytes: MEDIA_VIDEO_MAX_BYTES, contentType: 'video/mp4', allowedPathnames: [pathname] });
    await bindMediaMultipartUpload({ userId: 'u', reservationId: reservation.id, pathname,
      uploadId: 'large-upload', contentType: 'video/mp4' });
    let providerCalls = 0;
    setBlobUploadPartForTesting(async () => { providerCalls += 1; return {}; });
    const body = new ReadableStream<Uint8Array>({ start(controller) {
      controller.enqueue(new Uint8Array(MEDIA_UPLOAD_PART_MAX_BYTES));
      controller.enqueue(new Uint8Array(1));
      controller.close();
    } });
    const url = `/api/media/blob/upload/${pathname}?reservationId=${reservation.id}&uploadId=large-upload&partNumber=1`;
    const event = createH3Event({ method: 'PUT', headers: {}, url } as any, {} as any);
    event.context.params = { action: 'upload', pathname };
    (event as any).web = { request: new Request(`https://example.test${url}`, { method: 'PUT', body, duplex: 'half' } as any) };
    await assert.rejects(handleReservedMultipartUpload(event, 'u', 'desktop'),
      (error: any) => error.statusCode === 413 && error.statusMessage.includes('10 MB'));
    assert.equal(providerCalls, 0);
    assert.equal((await getMediaUploadReservation('u', reservation.id))?.acceptedBytes, 0);
  } finally { setBlobUploadPartForTesting(null); db.close(); }
});

test('new reminder configuration requires explicit consent and cannot bypass Free tier', async () => {
  const db = await setup();
  try {
    const settings = await ensureReminderAccountSettings('u', 'Asia/Kolkata');
    assert.equal(settings.deliveryOptIn, false);
    assert.equal(settings.timezone, 'Asia/Kolkata');
    const input = { kind: 'checkin' as const, time: '20:00', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC' };
    // Settings create the account's single check-in disabled; nothing grants delivery implicitly.
    const schedule = (await listReminderSchedules('u')).find(row => row.kind === 'checkin')!;
    assert.equal(schedule.enabled, false);
    await assert.rejects(createReminderSchedule('u', input), (e: any) => e.statusCode === 409);
    await assert.rejects(createReminderSchedule('u', { ...input, kind: 'custom' as any, title: 'Custom' }),
      (e: any) => [400, 409].includes(e.statusCode));
  } finally { db.close(); }
});

test('FCM token reassignment leaves one enabled account owner', async () => {
  const db = await setup();
  try {
    const input = { deviceId: 'device-one', fcmToken: 'test-fcm-token', platform: 'ios' as const };
    await upsertPushDeviceToken('a', input);
    await upsertPushDeviceToken('b', input);
    assert.equal((await listEnabledPushDeviceTokens('a')).length, 0);
    assert.equal((await listEnabledPushDeviceTokens('b')).length, 1);
  } finally { db.close(); }
});

test('FCM adapter classifies definitive, transient and ambiguous outcomes and emits safe deep-link data', async () => {
  const previous = {
    project: process.env.FCM_PROJECT_ID,
    email: process.env.FCM_CLIENT_EMAIL,
    key: process.env.FCM_PRIVATE_KEY
  };
  try {
    const keyPair = await crypto.webcrypto.subtle.generateKey(
      { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
      true,
      ['sign', 'verify']
    );
    const privateBytes = await crypto.webcrypto.subtle.exportKey('pkcs8', keyPair.privateKey);
    const base64 = Buffer.from(privateBytes).toString('base64').match(/.{1,64}/g)!.join('\n');
    process.env.FCM_PROJECT_ID = 'test-project';
    process.env.FCM_CLIENT_EMAIL = 'messaging@test-project.iam.gserviceaccount.com';
    process.env.FCM_PRIVATE_KEY = `-----BEGIN PRIVATE KEY-----\n${base64}\n-----END PRIVATE KEY-----`;
    const message = {
      token: 'opaque-device-token',
      notification: { title: 'All My Days', body: 'A gentle reminder is ready.' },
      data: {
        destination: 'habits', date: '2026-06-15', recordId: 'habit-id',
        occurrenceId: crypto.randomUUID(), kind: 'habit', sourceKind: 'habit-milestone'
      }
    };
    assert.equal(reminderNotificationDataSchema.safeParse(message.data).success, true);
    assert.equal(reminderNotificationDataSchema.safeParse({ ...message.data, destination: '/private/path' }).success, false);

    const outcome = async (sendResponse: () => Promise<Response>) => {
      resetFcmTokenCacheForTesting();
      let calls = 0;
      return await sendFcmMessage(undefined, message, {
        fetchImpl: (async () => {
          calls += 1;
          if (calls === 1) return Response.json({ access_token: 'access', expires_in: 3600 });
          return await sendResponse();
        }) as typeof fetch
      });
    };
    const invalid = await outcome(async () => Response.json({
      error: { status: 'INVALID_ARGUMENT', details: [{ errorCode: 'UNREGISTERED' }] }
    }, { status: 400 }));
    assert.deepEqual([invalid.ok, 'kind' in invalid ? invalid.kind : null], [false, 'invalid_token']);

    const mismatch = await outcome(async () => Response.json({
      error: { status: 'PERMISSION_DENIED', details: [{ errorCode: 'SENDER_ID_MISMATCH' }] }
    }, { status: 403 }));
    assert.deepEqual([mismatch.ok, 'kind' in mismatch ? mismatch.kind : null], [false, 'device_unreachable']);

    const apnsAuth = await outcome(async () => Response.json({
      error: { status: 'UNAUTHENTICATED', details: [{ errorCode: 'THIRD_PARTY_AUTH_ERROR' }] }
    }, { status: 401 }));
    assert.deepEqual([apnsAuth.ok, 'kind' in apnsAuth ? apnsAuth.kind : null], [false, 'device_unreachable']);

    resetFcmTokenCacheForTesting();
    const oauthOutage = await sendFcmMessage(undefined, message, {
      fetchImpl: (async () => { throw new Error('network unavailable'); }) as typeof fetch
    });
    assert.deepEqual([oauthOutage.ok, 'kind' in oauthOutage ? oauthOutage.kind : null], [false, 'transient']);

    const unknown = await outcome(async () => { throw new Error('connection reset after submit'); });
    assert.deepEqual([unknown.ok, 'kind' in unknown ? unknown.kind : null], [false, 'unknown']);
  } finally {
    resetFcmTokenCacheForTesting();
    if (previous.project === undefined) delete process.env.FCM_PROJECT_ID; else process.env.FCM_PROJECT_ID = previous.project;
    if (previous.email === undefined) delete process.env.FCM_CLIENT_EMAIL; else process.env.FCM_CLIENT_EMAIL = previous.email;
    if (previous.key === undefined) delete process.env.FCM_PRIVATE_KEY; else process.env.FCM_PRIVATE_KEY = previous.key;
  }
});

test('timezone primitives choose one repeated occurrence and preserve quiet hours', () => {
  const first = calculateNextDueUtc('01:30', [0], 'America/New_York', new Date('2026-11-01T04:00:00Z'));
  assert.equal(first, '2026-11-01T05:30:00.000Z');
  const next = calculateNextDueUtc('01:30', [0], 'America/New_York', new Date('2026-11-01T05:31:00Z'));
  assert.equal(next, '2026-11-08T06:30:00.000Z');
  // Chosen reminders honor their time; only automatic notifications keep quiet hours.
  assert.equal(validateScheduleTime('07:59').valid, true);
  assert.equal(validateScheduleTime('07:59', 'habit').valid, true);
  assert.equal(validateScheduleTime('7:59').valid, false);
  assert.equal(validateScheduleTime('23:59', 'custom' as any).valid, false);
  assert.equal(usesReminderQuietHours('checkin'), false);
  assert.equal(usesReminderQuietHours('resurfacing'), true);
});

test('chosen reminder submissions reserve once each, skip automatic spacing, and a lost sender becomes unknown', async () => {
  const db = await setup();
  try {
    await ensureReminderAccountSettings('u');
    await db.client.execute("UPDATE reminder_account_settings SET delivery_opt_in=1 WHERE user_id='u'");
    const schedule = await configureSchedule('u', {
      kind: 'checkin', time: '20:00', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC', enabled: true
    });
    const now = new Date('2026-09-08T20:00:00.000Z');
    for (const id of ['first', 'second']) {
      await db.client.execute({
        sql: `INSERT INTO reminder_delivery_outbox
          (id, occurrence_key, schedule_id, schedule_revision, user_id, kind, local_day,
           due_utc, expires_at, status, lease_token, lease_expires_at, payload, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'u', 'checkin', '2026-09-08', ?, ?, 'processing', ?, ?, ?, ?, ?)`,
        args: [id, id, schedule.id, schedule.revision, now.toISOString(), '2026-09-08T20:15:00.000Z', id,
          '2026-09-08T20:01:00.000Z', JSON.stringify({ scheduleRefs: [{ id: schedule.id, revision: schedule.revision }] }), now.toISOString(), now.toISOString()]
      });
    }
    const results = await Promise.all([
      reserveReminderSubmission('first', 'first', now), reserveReminderSubmission('second', 'second', now)
    ]);
    // Chosen check-ins are exempt from the automatic-notification spacing slot.
    assert.deepEqual(results, [true, true]);
    assert.equal(await reserveReminderSubmission('first', 'first', now), false);
    await recoverUnknownReminderSubmissions(new Date('2026-09-08T20:02:00.000Z'));
    const rows = await db.client.execute("SELECT status FROM reminder_delivery_outbox WHERE submitted_at IS NOT NULL");
    assert.deepEqual(rows.rows.map(row => row.status), ['unknown', 'unknown']);
    assert.equal(await reserveReminderSubmission('second', 'second', now), false);
  } finally { db.close(); }
});

test('production scheduler atomically enqueues and delivers one concurrent occurrence', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED;
  process.env.NUXT_REMINDERS_ENABLED = 'true';
  const db = await setup();
  try {
    await ensureReminderAccountSettings('scheduler');
    await db.client.execute("UPDATE reminder_account_settings SET delivery_opt_in=1 WHERE user_id='scheduler'");
    const schedule = await configureSchedule('scheduler', {
      kind: 'checkin', time: '20:00', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC', enabled: true
    });
    const now = new Date('2026-09-08T20:00:00.000Z');
    await db.client.execute({ sql: 'UPDATE reminder_schedules SET next_due_utc=? WHERE id=?',
      args: [now.toISOString(), schedule.id] });
    await upsertPushDeviceToken('scheduler', { deviceId: 'device', fcmToken: 'token', platform: 'ios' });
    let sends = 0;
    setReminderSenderForTesting((async () => { sends += 1; return { ok: true, messageId: 'sent' }; }) as any);

    const results = await Promise.all([
      evaluateAndDispatchReminders(undefined, now), evaluateAndDispatchReminders(undefined, now)
    ]);
    const rows = await db.client.execute("SELECT status, occurrence_key FROM reminder_delivery_outbox WHERE user_id='scheduler'");
    assert.equal(rows.rows.length, 1);
    assert.equal(rows.rows[0]!.status, 'accepted');
    assert.equal(sends, 1);
    assert.equal(results.reduce((sum, result) => sum + result.accepted, 0), 1);
    assert.notEqual((await listReminderSchedules('scheduler'))[0]!.nextDueUtc, now.toISOString());
  } finally {
    setReminderSenderForTesting(null);
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED; else process.env.NUXT_REMINDERS_ENABLED = previous;
    db.close();
  }
});

test('production scheduler suppresses content and opt-out before provider submission', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED;
  process.env.NUXT_REMINDERS_ENABLED = 'true';
  const db = await setup();
  try {
    const now = new Date('2026-09-08T20:00:00.000Z');
    for (const userId of ['content', 'optout']) {
      await ensureReminderAccountSettings(userId);
      if (userId === 'content') {
        await db.client.execute("UPDATE reminder_account_settings SET delivery_opt_in=1 WHERE user_id='content'");
        await db.client.execute({ sql: 'INSERT INTO days (user_id,date,summary,color,created_at,updated_at) VALUES (?,?,?,?,?,?)',
          args: [userId, '2026-09-08', 'Already checked in', 'none', now.toISOString(), now.toISOString()] });
      }
      const schedule = await configureSchedule(userId, {
        kind: 'checkin', time: '20:00', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC', enabled: true
      });
      await db.client.execute({ sql: 'UPDATE reminder_schedules SET next_due_utc=? WHERE id=?',
        args: [now.toISOString(), schedule.id] });
      await upsertPushDeviceToken(userId, { deviceId: 'device', fcmToken: `${userId}-token`, platform: 'ios' });
    }
    let sends = 0;
    setReminderSenderForTesting((async () => { sends += 1; return { ok: true, messageId: 'sent' }; }) as any);
    const result = await evaluateAndDispatchReminders(undefined, now);
    assert.equal(result.suppressed, 2);
    assert.equal(sends, 0);
    assert.equal(await db.count('reminder_delivery_outbox'), 0);
  } finally {
    setReminderSenderForTesting(null);
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED; else process.env.NUXT_REMINDERS_ENABLED = previous;
    db.close();
  }
});

test('production scheduler falls back from invalid tokens and records ambiguous submission as unknown', async () => {
  const previous = process.env.NUXT_REMINDERS_ENABLED;
  process.env.NUXT_REMINDERS_ENABLED = 'true';
  const db = await setup();
  try {
    const prepare = async (userId: string, now: Date) => {
      await ensureReminderAccountSettings(userId);
      await db.client.execute({ sql: 'UPDATE reminder_account_settings SET delivery_opt_in=1 WHERE user_id=?', args: [userId] });
      const schedule = await configureSchedule(userId, {
        kind: 'checkin', time: '20:00', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC', enabled: true
      });
      await db.client.execute({ sql: 'UPDATE reminder_schedules SET next_due_utc=? WHERE id=?', args: [now.toISOString(), schedule.id] });
      return schedule;
    };
    const firstNow = new Date('2026-09-08T20:00:00.000Z');
    await prepare('fallback', firstNow);
    await upsertPushDeviceToken('fallback', { deviceId: 'a-primary', fcmToken: 'invalid-token', platform: 'ios' });
    await upsertPushDeviceToken('fallback', { deviceId: 'b-backup', fcmToken: 'valid-token', platform: 'ios' });
    await db.client.execute("UPDATE push_device_tokens SET last_seen_at='2026-09-08T19:59:00.000Z' WHERE user_id='fallback' AND device_id='a-primary'");
    await db.client.execute("UPDATE push_device_tokens SET last_seen_at='2026-09-08T19:58:00.000Z' WHERE user_id='fallback' AND device_id='b-backup'");
    const attempted: string[] = [];
    setReminderSenderForTesting((async (_event: unknown, message: any) => {
      attempted.push(message.token);
      return message.token === 'invalid-token'
        ? { ok: false, kind: 'invalid_token', code: 'unregistered' }
        : { ok: true, messageId: 'fallback-sent' };
    }) as any);
    assert.equal((await evaluateAndDispatchReminders(undefined, firstNow)).accepted, 1);
    assert.deepEqual(attempted.sort(), ['invalid-token', 'valid-token']);
    assert.deepEqual((await listEnabledPushDeviceTokens('fallback')).map(token => token.fcmToken), ['valid-token']);
    await db.client.execute("UPDATE reminder_schedules SET enabled=0 WHERE user_id='fallback'");

    // Every enabled device rings once; one copy per token; one occurrence row.
    const everyNow = new Date('2026-09-08T20:00:00.000Z');
    await prepare('every', everyNow);
    await upsertPushDeviceToken('every', { deviceId: 'phone', fcmToken: 'phone-token', platform: 'ios' });
    await upsertPushDeviceToken('every', { deviceId: 'tablet', fcmToken: 'tablet-token', platform: 'android' });
    await upsertPushDeviceToken('every', { deviceId: 'tablet-reinstall', fcmToken: 'tablet-token', platform: 'android' });
    const everyAttempts: string[] = [];
    setReminderSenderForTesting((async (_event: unknown, message: any) => {
      everyAttempts.push(message.token);
      return { ok: true, messageId: 'sent' };
    }) as any);
    assert.equal((await evaluateAndDispatchReminders(undefined, everyNow)).accepted, 1);
    assert.deepEqual(everyAttempts.sort(), ['phone-token', 'tablet-token']);
    await db.client.execute("UPDATE reminder_schedules SET enabled=0 WHERE user_id='every'");

    // One accepted device makes the occurrence delivered; another's transient failure does not resend to all.
    const partialNow = new Date('2026-09-08T20:00:00.000Z');
    await prepare('partial', partialNow);
    await upsertPushDeviceToken('partial', { deviceId: 'ok', fcmToken: 'partial-ok', platform: 'ios' });
    await upsertPushDeviceToken('partial', { deviceId: 'busy', fcmToken: 'partial-busy', platform: 'android' });
    setReminderSenderForTesting((async (_event: unknown, message: any) => (message.token === 'partial-busy'
      ? { ok: false, kind: 'transient', code: 'UNAVAILABLE' }
      : { ok: true, messageId: 'sent' })) as any);
    const partial = await evaluateAndDispatchReminders(undefined, partialNow);
    assert.deepEqual([partial.accepted, partial.retried], [1, 0]);
    await db.client.execute("UPDATE reminder_schedules SET enabled=0 WHERE user_id='partial'");

    // Signing a device into another account takes it off the previous account, even under an older token.
    await upsertPushDeviceToken('previous-owner', { deviceId: 'shared-phone', fcmToken: 'old-token', platform: 'ios' });
    await upsertPushDeviceToken('current-owner', { deviceId: 'shared-phone', fcmToken: 'new-token', platform: 'ios' });
    assert.equal((await listEnabledPushDeviceTokens('previous-owner')).length, 0);

    // An iPhone whose APNs route is broken in Firebase does not stop the Pixel, and stays registered.
    const apnsNow = new Date('2026-09-08T20:00:00.000Z');
    await prepare('apns', apnsNow);
    await upsertPushDeviceToken('apns', { deviceId: 'a-iphone', fcmToken: 'apns-broken', platform: 'ios' });
    await upsertPushDeviceToken('apns', { deviceId: 'b-pixel', fcmToken: 'android-ok', platform: 'android' });
    await db.client.execute("UPDATE push_device_tokens SET last_seen_at='2026-09-08T19:59:00.000Z' WHERE user_id='apns' AND device_id='a-iphone'");
    await db.client.execute("UPDATE push_device_tokens SET last_seen_at='2026-09-08T19:58:00.000Z' WHERE user_id='apns' AND device_id='b-pixel'");
    const apnsAttempts: string[] = [];
    setReminderSenderForTesting((async (_event: unknown, message: any) => {
      apnsAttempts.push(message.token);
      return message.token === 'apns-broken'
        ? { ok: false, kind: 'device_unreachable', code: 'THIRD_PARTY_AUTH_ERROR' }
        : { ok: true, messageId: 'pixel-sent' };
    }) as any);
    assert.equal((await evaluateAndDispatchReminders(undefined, apnsNow)).accepted, 1);
    assert.deepEqual(apnsAttempts.sort(), ['android-ok', 'apns-broken']);
    assert.equal((await listEnabledPushDeviceTokens('apns')).length, 2);
    await db.client.execute("UPDATE reminder_schedules SET enabled=0 WHERE user_id='apns'");

    const secondNow = new Date('2026-09-09T20:00:00.000Z');
    await prepare('ambiguous', secondNow);
    await upsertPushDeviceToken('ambiguous', { deviceId: 'device', fcmToken: 'unknown-token', platform: 'android' });
    setReminderSenderForTesting((async () => ({ ok: false, kind: 'unknown', code: 'connection_lost_after_submit' })) as any);
    assert.equal((await evaluateAndDispatchReminders(undefined, secondNow)).unknown, 1);
    const unknown = await db.client.execute("SELECT status, diagnostic_code FROM reminder_delivery_outbox WHERE user_id='ambiguous'");
    assert.deepEqual([unknown.rows[0]!.status, unknown.rows[0]!.diagnostic_code], ['unknown', 'connection_lost_after_submit']);
  } finally {
    setReminderSenderForTesting(null);
    if (previous === undefined) delete process.env.NUXT_REMINDERS_ENABLED; else process.env.NUXT_REMINDERS_ENABLED = previous;
    db.close();
  }
});

test('legacy reminder migration is atomic, once-only and never grants delivery consent', async () => {
  const db = await setup();
  try {
    await db.client.execute({ sql: 'INSERT INTO user_preferences VALUES (?, ?, ?)',
      args: ['u', JSON.stringify({ dailyReminderEnabled: true, dailyReminderTime: '19:30', storyTimeZone: 'Asia/Kolkata' }), new Date().toISOString()] });
    await Promise.all([ensureReminderAccountSettings('u'), ensureReminderAccountSettings('u')]);
    const settings = await ensureReminderAccountSettings('u');
    assert.equal(settings.deliveryOptIn, false);
    // Settings own one migrated check-in plus the default memories schedule.
    const schedules = await listReminderSchedules('u');
    assert.deepEqual(schedules.map(row => row.kind).sort(), ['checkin', 'resurfacing']);
    const checkin = schedules.find(row => row.kind === 'checkin')!;
    assert.equal(checkin.enabled, false);
    assert.equal(checkin.time, '19:30');
    assert.equal(settings.timezone, 'Asia/Kolkata');
  } finally { db.close(); }
});

test('concurrent schedule edits cannot silently overwrite each other; confirmed timezone recalculates work', async () => {
  const db = await setup();
  try {
    const schedule = await configureSchedule('u', { kind: 'checkin', time: '20:00',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC' });
    const edits = await Promise.allSettled([
      updateReminderSchedule('u', schedule.id, { time: '19:00' }),
      updateReminderSchedule('u', schedule.id, { time: '18:00' })
    ]);
    assert.equal(edits.filter((edit) => edit.status === 'fulfilled').length, 1);
    await updateReminderAccountSettings('u', { timezone: 'Asia/Kolkata', deliveryOptIn: true });
    const revised = (await listReminderSchedules('u')).find(row => row.id === schedule.id)!;
    assert.equal(revised.timezone, 'Asia/Kolkata');
    assert.equal(revised.revision, schedule.revision + 2);
    assert.equal(revised.enabled, false);
  } finally { db.close(); }
});

test('every retained habit can have one enabled reminder, with no independent paid quota', async () => {
  const db = await setup();
  try {
    await grant('u', true);
    const schedules = [];
    for (let index = 0; index < 21; index++) {
      const created = await createHabit('u', habit(`habit ${index}`));
      schedules.push(await createReminderSchedule('u', { kind: 'habit', habitId: created.id,
        time: '20:00', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC', enabled: index < 19 }));
    }
    await grant('u', false);
    const enabled = await Promise.allSettled(schedules.slice(19).map((schedule) =>
      updateReminderSchedule('u', schedule.id, { enabled: true })));
    assert.equal(enabled.filter((result) => result.status === 'fulfilled').length, 2);
    assert.equal((await listReminderSchedules('u')).filter((schedule) => schedule.kind === 'habit' && schedule.enabled).length, 21);
  } finally { db.close(); }
});

test('Free export streams every page with preferences and date precision, excludes other accounts and secrets', async () => {
  const db = await setup();
  try {
    const timestamp = new Date().toISOString();
    const inserts = Array.from({ length: 205 }, (_, index) => ({
      sql: 'INSERT INTO days (user_id, date, summary, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      args: ['u', new Date(Date.UTC(2020, 0, index + 1)).toISOString().slice(0, 10), `day ${index}`, 'none', timestamp, timestamp]
    }));
    await db.client.batch(inserts, 'write');
    await db.client.execute({ sql: inserts[0]!.sql, args: ['other', '2020-01-01', 'PRIVATE_OTHER_ACCOUNT', 'none', timestamp, timestamp] });
    await db.client.execute({ sql: 'INSERT INTO user_preferences VALUES (?, ?, ?)',
      args: ['u', JSON.stringify({ storyTimeZone: 'Asia/Kolkata' }), timestamp] });
    await createPhase('u', { title: 'A phase', startDate: '2019-01-01', startDatePrecision: 'month',
      endDate: '2019-12-31', endDatePrecision: 'month' });
    await getOrCreateBillingCustomer('u');
    const text = await new Response(accountExportStream('u')).text();
    const exported = JSON.parse(text);
    assert.equal(exported.version, 4);
    assert.equal(exported.days.length, 205);
    assert.equal(new Set(exported.days.map((day: { date: string }) => day.date)).size, 205);
    assert.equal(exported.phases[0].startDatePrecision, 'month');
    assert.equal(exported.preferences.storyTimeZone, 'Asia/Kolkata');
    assert.equal(text.includes('PRIVATE_OTHER_ACCOUNT'), false);
    assert.equal(Object.hasOwn(exported, 'billingCustomers'), false);
    assert.equal(Object.hasOwn(exported.days[0], 'userId'), false);
  } finally { db.close(); }
});

test('account switch invalidates late purchase results and serializes SDK identity changes behind the old sheet', async () => {
  const session = createBillingSession();
  session.setOwner('A');
  const old = session.capture();
  const events: string[] = [];
  let finish!: () => void;
  const sheet = new Promise<void>((resolve) => { finish = resolve; });
  const purchase = session.serial(async () => { old(); events.push('A sheet'); await sheet; old(); });
  await Promise.resolve();
  session.setOwner('B');
  const current = session.capture();
  const login = session.serial(async () => { current(); events.push('B identity'); });
  assert.deepEqual(events, ['A sheet']);
  finish();
  await assert.rejects(purchase, /account changed/);
  await login;
  assert.deepEqual(events, ['A sheet', 'B identity']);
  session.setOwner(null);
  assert.throws(current, /account changed/);
  assert.throws(() => session.capture(), /Sign in/);
});

test('purchase outcome classification uses provider codes, never message string matching', () => {
  assert.equal(billingPurchaseFailure({ errorCode: 1 }), 'cancelled');
  assert.equal(billingPurchaseFailure({ code: '20' }), 'pending');
  assert.equal(billingPurchaseFailure({ code: '7' }), 'account_mismatch');
  assert.equal(billingPurchaseFailure({ errorCode: 13 }), 'account_mismatch');
  assert.equal(billingPurchaseFailure({ message: 'Cancellation request failed' }), 'failed');
});

test('billing mutation errors preserve real H3 nesting and never turn outages into upgrade prompts', () => {
  assert.deepEqual(billingMutationProblem({
    response: {
      _data: {
        statusCode: 409,
        statusMessage: 'Quota exceeded for active_habits',
        data: { code: 'quota_exceeded', resource: 'active_habits', used: 3, limit: 3 }
      }
    }
  }), {
    code: 'quota_exceeded',
    resource: 'active_habits',
    used: 3,
    limit: 3,
    requestedDelta: null,
    remainingCapacity: null,
    message: 'Quota exceeded for active_habits'
  });
  assert.deepEqual(billingMutationProblem({
    data: {
      statusMessage: 'Billing verification is temporarily unavailable',
      data: { code: 'billing_unavailable', message: 'Retry billing verification before expanding this resource.' }
    }
  }), {
    code: 'billing_unavailable',
    resource: null,
    used: null,
    limit: null,
    requestedDelta: null,
    remainingCapacity: null,
    message: 'Retry billing verification before expanding this resource.'
  });
  assert.equal(billingMutationProblem(new Error('ordinary validation failure')), null);
});

test('media backfill is bounded, resumable, metadata-aware and rerun-safe', async () => {
  const db = await setup();
  try {
    const now = new Date().toISOString();
    const rows = Array.from({ length: 55 }, (_, index) => ({
      sql: `INSERT INTO media (user_id, id, original_pathname, thumb_pathname, original_content_type,
        thumb_content_type, original_bytes, thumb_bytes, source, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'image/jpeg', 'image/jpeg', ?, ?, 'journal', ?, ?)`,
      args: ['u', `m${String(index).padStart(3, '0')}`, `users/u/media/m${index}/original.jpg`,
        `users/u/media/m${index}/thumb.jpg`, index === 0 ? null : 100, index === 0 ? null : 10, now, now]
    }));
    rows.push({
      sql: `INSERT INTO media (user_id, id, original_pathname, display_pathname, thumb_pathname,
        original_content_type, display_content_type, thumb_content_type, original_bytes, display_bytes,
        thumb_bytes, source, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'image/heic', 'image/jpeg', 'image/jpeg', ?, ?, ?, 'journal', ?, ?)`,
      args: ['u', 'with-display', 'users/u/media/with-display/original.heic',
        'users/u/media/with-display/display.jpg', 'users/u/media/with-display/thumb.jpg',
        120, 30, 10, now, now]
    });
    await db.client.batch(rows, 'write');
    const resolver = async (pathname: string) => ({ size: pathname.includes('/thumb.') ? 10 : 100 });
    const dry = await backfillMediaStorage('u', { dryRun: true, limit: 25, resolveMetadata: resolver });
    assert.equal(dry.scanned, 25);
    assert.ok(dry.nextCursor);
    assert.equal(await db.count('media_storage_objects'), 0);

    let cursor: string | null = null;
    do {
      const page = await backfillMediaStorage('u', { cursor, limit: 25, finalize: true, resolveMetadata: resolver });
      cursor = page.nextCursor;
    } while (cursor);
    assert.equal(await db.count('media_storage_objects'), 113);
    const state = await db.client.execute("SELECT media_accounting_state FROM billing_access_projection WHERE user_id='u'");
    assert.equal(state.rows[0]!.media_accounting_state, 'ready');
    const recovered = await db.client.execute("SELECT original_bytes, thumb_bytes FROM media WHERE user_id='u' AND id='m000'");
    assert.deepEqual([Number(recovered.rows[0]!.original_bytes), Number(recovered.rows[0]!.thumb_bytes)], [100, 10]);
    const display = await db.client.execute(
      "SELECT role,byte_size FROM media_storage_objects WHERE media_id='with-display' ORDER BY role"
    );
    assert.deepEqual(display.rows.map(row => [row.role, Number(row.byte_size)]), [
      ['display', 30], ['original', 120], ['preview', 10]
    ]);

    cursor = null;
    do {
      const page = await backfillMediaStorage('u', { cursor, limit: 25, finalize: true, resolveMetadata: resolver });
      cursor = page.nextCursor;
    } while (cursor);
    assert.equal(await db.count('media_storage_objects'), 113);
  } finally { db.close(); }
});

test('acquisition offer requires verified rollout age and can be claimed only once across devices', async () => {
  const db = await setup();
  const previous = process.env.BILLING_ACQUISITION_ROLLOUT_AT;
  try {
    process.env.BILLING_ACQUISITION_ROLLOUT_AT = '2026-01-01T00:00:00.000Z';
    await recordAcquisitionOffer('old', '2025-12-31T23:59:59.000Z');
    assert.equal(await claimAcquisitionOffer('old'), false);
    await recordAcquisitionOffer('unknown', null);
    assert.equal(await claimAcquisitionOffer('unknown'), false);
    await recordAcquisitionOffer('new', '2026-01-01T00:00:00.000Z');
    const claims = await Promise.all([claimAcquisitionOffer('new'), claimAcquisitionOffer('new')]);
    assert.equal(claims.filter(Boolean).length, 1);
  } finally {
    if (previous === undefined) delete process.env.BILLING_ACQUISITION_ROLLOUT_AT;
    else process.env.BILLING_ACQUISITION_ROLLOUT_AT = previous;
    db.close();
  }
});

test('client reconciliation refresh is coalesced per account', async () => {
  const db = await setup();
  try {
    const claims = await Promise.all([claimClientBillingRefresh('u', 60_000), claimClientBillingRefresh('u', 60_000)]);
    assert.equal(claims.filter(Boolean).length, 1);
    assert.equal(await claimClientBillingRefresh('u', 60_000), false);
  } finally { db.close(); }
});

test('billing analytics outbox deduplicates, leases, bounds retries and retains payload-free tombstones', async () => {
  const db = await setup();
  try {
    await allowAnalytics(db, 'u');
    await enqueueBillingAnalytics('u', 'quota_hit', 'quota:u:story:8', { resource: 'story_items', usage: 8, limit: 8 });
    await enqueueBillingAnalytics('u', 'quota_hit', 'quota:u:story:8', { resource: 'story_items', usage: 9, limit: 8 });
    assert.equal(await db.count('billing_analytics_outbox'), 1);
    const first = await claimBillingAnalytics(10);
    assert.equal(first.length, 1);
    assert.equal((await claimBillingAnalytics(10)).length, 0);
    await finishBillingAnalytics(first[0]!.id, first[0]!.leaseToken!, false, 'provider_unavailable');
    await db.client.execute("UPDATE billing_analytics_outbox SET next_attempt_at='1970-01-01T00:00:00.000Z'");
    const retry = await claimBillingAnalytics(10);
    assert.equal(retry.length, 1);
    assert.notEqual(retry[0]!.leaseToken, first[0]!.leaseToken);
    await finishBillingAnalytics(retry[0]!.id, retry[0]!.leaseToken!, true);
    const completed = await db.client.execute('SELECT status, attempts FROM billing_analytics_outbox');
    assert.deepEqual([completed.rows[0]!.status, Number(completed.rows[0]!.attempts)], ['delivered', 2]);

    await enqueueBillingAnalytics('u', 'quota_hit', 'quota:u:story:10', { resource: 'story_items', usage: 10, limit: 8 });
    await db.client.execute("UPDATE billing_analytics_outbox SET attempts=9,next_attempt_at='1970-01-01T00:00:00.000Z' WHERE dedupe_key='quota:u:story:10'");
    const finalAttempt = await claimBillingAnalytics(10);
    assert.equal(finalAttempt.length, 1);
    assert.equal(Number(finalAttempt[0]!.attempts), 10);
    await finishBillingAnalytics(finalAttempt[0]!.id, finalAttempt[0]!.leaseToken!, false, 'provider_unavailable');
    assert.deepEqual((await db.client.execute({
      sql: 'SELECT status,properties_json,next_attempt_at FROM billing_analytics_outbox WHERE id=?',
      args: [finalAttempt[0]!.id]
    })).rows[0], { status: 'discarded', properties_json: '{}', next_attempt_at: null });

    await db.client.execute("UPDATE billing_analytics_outbox SET updated_at='2025-01-01T00:00:00.000Z'");
    assert.equal(await cleanupAnalyticsOutbox(new Date('2025-02-01T00:00:00.001Z')), 2);
    assert.equal(await db.count('billing_analytics_outbox'), 2);
    assert.ok((await db.client.execute('SELECT properties_json,diagnostic_code FROM billing_analytics_outbox')).rows
      .every(row => row.properties_json === '{}' && row.diagnostic_code === null));
    await enqueueBillingAnalytics('u', 'quota_hit', 'quota:u:story:8', { resource: 'story_items', usage: 8, limit: 8 });
    assert.equal((await claimBillingAnalytics(10)).length, 0, 'a delayed source cannot replay a purged payload');
  } finally { db.close(); }
});

// T0051: the 7-day free trial and the archive that follows it.
async function endTrial(client: { execute: (sql: string) => Promise<unknown> }, userId: string) {
  await client.execute(`UPDATE account_trials SET starts_at='2026-01-01T00:00:00.000Z', ends_at='2026-01-08T00:00:00.000Z' WHERE user_id='${userId}'`);
}

test('a trial starts once, lasts seven days and survives RevenueCat refreshes', async () => {
  const db = await setup();
  try {
    const [first, second] = await Promise.all([getAccountBillingStatus('t'), getAccountBillingStatus('t')]);
    assert.equal(await db.count('account_trials'), 1);
    assert.deepEqual(first.trial, second.trial);
    assert.equal(first.accessStatus, 'trial');
    assert.equal(first.plan, 'trial');
    assert.equal(first.isPro, false, 'a trial never reads as a confirmed purchase');
    assert.equal(Date.parse(first.trial!.endsAt) - Date.parse(first.trial!.startsAt), TRIAL_DURATION_MS);
    assert.ok(isPurchasableAccess(first.accessStatus), 'purchases can start during the trial');

    await grant('t', false);
    const afterRefresh = await getAccountBillingStatus('t');
    assert.equal(afterRefresh.accessStatus, 'trial', 'a refresh that finds no purchase keeps the trial');
    assert.deepEqual(afterRefresh.trial, first.trial, 'dates never move');
    assert.equal((await ensureAccountTrial('t', 'test', new Date(Date.now() + 86_400_000)))?.startsAt,
      (await getAccountTrial('t', 'test'))?.startsAt);

    await grant('t', true);
    const paid = await getAccountBillingStatus('t');
    assert.deepEqual([paid.accessStatus, paid.plan, paid.isPro], ['confirmed_pro', 'pro', true]);
  } finally { db.close(); }
});

test('buying Pro ends a running trial, so an ended subscription leaves the archive; grants keep the trial', async () => {
  const db = await setup();
  try {
    await syncBillingRuntimeProjection();
    const paidSubscription = (endsAt: string, active: boolean) => ({
      source: 'google' as const, providerEnvironment: 'production' as const, productId: 'pro_subscription', cadence: 'monthly' as const,
      state: active ? 'active' as const : 'expired' as const, currentPeriodEndsAt: endsAt, cancelAtPeriodEnd: !active, isActive: active
    });
    const save = async (userId: string, value: NormalizedEntitlementSnapshot) => {
      const lease = await claimEntitlementRefresh(userId);
      assert.ok(lease);
      assert.equal(await saveBillingEntitlement(userId, value, lease), true);
    };
    assert.equal((await getAccountBillingStatus('buyer')).accessStatus, 'trial');
    const originalEnd = (await getAccountTrial('buyer', 'test'))!.endsAt;

    const until = new Date(Date.now() + 86_400_000).toISOString();
    await save('buyer', { ...snapshot(true), source: 'google', productId: 'pro_subscription', currentPeriodEndsAt: until,
      subscriptions: [paidSubscription(until, true)] });
    assert.deepEqual([(await getAccountBillingStatus('buyer')).plan, (await getAccountBillingStatus('buyer')).isPro], ['pro', true]);
    const ended = (await getAccountTrial('buyer', 'test'))!;
    assert.ok(ended.endsAt < originalEnd && ended.endsAt <= new Date().toISOString(), 'the purchase ends the trial now');
    assert.ok(ended.endedRecordedAt, 'a purchase is not an unpaid trial end');

    const past = new Date(Date.now() - 1_000).toISOString();
    await save('buyer', { ...snapshot(false), subscriptions: [paidSubscription(past, false)] });
    const lapsed = await getAccountBillingStatus('buyer');
    assert.deepEqual([lapsed.accessStatus, lapsed.plan], ['archived', 'archive'], 'a cancelled subscription never brings the trial back');
    assert.equal((await getAccountTrial('buyer', 'test'))!.endsAt, ended.endsAt, 'later refreshes never move it again');

    assert.equal((await getAccountBillingStatus('granted')).accessStatus, 'trial');
    const grantedEnd = (await getAccountTrial('granted', 'test'))!.endsAt;
    await save('granted', { ...snapshot(true), source: 'promotional', productId: 'rc_promo_pro_monthly', currentPeriodEndsAt: until,
      subscriptions: [{ ...paidSubscription(until, true), source: 'promotional', productId: 'rc_promo_pro_monthly', cadence: null }] });
    assert.equal((await getAccountTrial('granted', 'test'))!.endsAt, grantedEnd, 'granted Pro is not a purchase');
  } finally { db.close(); }
});

test('only a paid period ends the trial: store trials, grants and production sandbox never do', () => {
  const at = (ms: number) => new Date(Date.now() + ms).toISOString();
  const sub = (over: Record<string, unknown>) => ({ source: 'google' as const, providerEnvironment: 'production' as const,
    productId: 'pro_subscription', cadence: 'monthly' as const, state: 'active' as const, currentPeriodEndsAt: at(86_400_000),
    cancelAtPeriodEnd: false, isActive: true, paid: true, ...over }) as any;
  assert.equal(trialConsumingEvidence([sub({ state: 'expired', isActive: false, paid: false, currentPeriodEndsAt: at(-1_000) })], 'staging'), null,
    'a lapsed, unpaid store trial');
  assert.equal(trialConsumingEvidence([sub({ state: 'trial', paid: false })], 'staging'), null, 'a running store trial');
  assert.equal(trialConsumingEvidence([sub({ providerEnvironment: 'sandbox' }),
    sub({ source: 'promotional', productId: 'rc_promo_pro_monthly', cadence: null, paid: undefined, currentPeriodEndsAt: at(9 * 86_400_000) })],
  'production'), null, 'approved sandbox on production plus a longer grant');
  const realEnd = at(86_400_000);
  assert.deepEqual(trialConsumingEvidence([sub({ currentPeriodEndsAt: realEnd }),
    sub({ providerEnvironment: 'sandbox', currentPeriodEndsAt: at(9 * 86_400_000) })], 'production'), { until: realEnd, current: true },
  'a production purchase counts even when longer sandbox access is primary');
  assert.equal(trialConsumingEvidence([sub({ providerEnvironment: 'sandbox' })], 'staging')?.current, true, 'sandbox counts on staging');
  assert.equal(trialConsumingEvidence([sub({ state: 'expired', isActive: false, currentPeriodEndsAt: at(-1_000) })], 'staging')?.current, false,
    'a lapsed paid period still proves payment');
  assert.ok(trialConsumingEvidence([sub({ state: 'refunded', isActive: false, paid: undefined })], 'staging'), 'a refund implies a charge');
  assert.equal(trialConsumingEvidence([sub({ state: 'expired', isActive: false, paid: undefined, currentPeriodEndsAt: at(-1_000) })], 'staging'), null,
    'an older stored period of unknown kind is not assumed paid');
});

test('a purchase before the first trial read, a lapse found by the first read, and webhook attribution', async () => {
  const db = await setup();
  const previousEnv = { key: process.env.REVENUECAT_SECRET_KEY, project: process.env.REVENUECAT_PROJECT_ID };
  try {
    await syncBillingRuntimeProjection();
    const until = new Date(Date.now() + 86_400_000).toISOString();
    const paid = (endsAt: string, active: boolean): NormalizedEntitlementSnapshot => ({ ...snapshot(active), source: active ? 'google' : null,
      productId: active ? 'pro_subscription' : null, currentPeriodEndsAt: active ? endsAt : null,
      subscriptions: [{ source: 'google', providerEnvironment: 'production', productId: 'pro_subscription', cadence: 'monthly',
        state: active ? 'active' : 'expired', currentPeriodEndsAt: endsAt, cancelAtPeriodEnd: !active, isActive: active, paid: true }] });
    const save = async (userId: string, value: NormalizedEntitlementSnapshot) => {
      const lease = await claimEntitlementRefresh(userId);
      assert.ok(lease);
      assert.equal(await saveBillingEntitlement(userId, value, lease), true);
    };

    // The purchase commits before any status read created the trial: the first read must not start a fresh one.
    await save('early', paid(until, true));
    assert.ok((await getAccountTrial('early', 'test'))!.endsAt <= new Date().toISOString());
    assert.equal((await getAccountBillingStatus('early')).plan, 'pro');
    await save('early', paid(new Date(Date.now() - 1_000).toISOString(), false));
    assert.equal((await getAccountBillingStatus('early')).accessStatus, 'archived');

    // A purchase that lapsed before any commit is found by the first verified read, which answers with the archive.
    assert.equal((await getAccountBillingStatus('late')).accessStatus, 'trial');
    // The trial began an hour ago; the purchase (10 minutes ago) and its lapse fall inside it.
    await db.client.execute({ sql: "UPDATE account_trials SET starts_at=? WHERE user_id='late'", args: [new Date(Date.now() - 3_600_000).toISOString()] });
    process.env.REVENUECAT_SECRET_KEY = 'sk_test';
    process.env.REVENUECAT_PROJECT_ID = 'proj_test';
    const lapsedAt = new Date(Date.now() - 1_000).toISOString();
    const startedAt = new Date(Date.now() - 600_000).toISOString();
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response(JSON.stringify({ subscriber: {
      entitlements: { pro: { product_identifier: 'pro_subscription', expires_date: lapsedAt, purchase_date: startedAt } },
      subscriptions: { pro_subscription: { store: 'play_store', product_plan_identifier: 'monthly', period_type: 'normal',
        purchase_date: startedAt, expires_date: lapsedAt, is_sandbox: true, unsubscribe_detected_at: startedAt } }
    } }), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch;
    let lapsed;
    try { lapsed = await getAccountBillingStatus('late', true); } finally { globalThis.fetch = realFetch; }
    assert.deepEqual([lapsed.accessStatus, lapsed.capabilities.canWrite], ['archived', false]);
  } finally {
    setRevenueCatCustomerFetcherForTesting(null);
    if (previousEnv.key === undefined) delete process.env.REVENUECAT_SECRET_KEY; else process.env.REVENUECAT_SECRET_KEY = previousEnv.key;
    if (previousEnv.project === undefined) delete process.env.REVENUECAT_PROJECT_ID; else process.env.REVENUECAT_PROJECT_ID = previousEnv.project;
    db.close();
  }
});

test('a purchase is attributed to the trial even when client verification ends the trial before the webhook', async () => {
  const db = await setup();
  try {
    await allowAnalytics(db, 'attr');
    assert.equal((await getAccountBillingStatus('attr')).accessStatus, 'trial');
    await db.client.execute({ sql: "UPDATE account_trials SET starts_at=? WHERE user_id='attr'", args: [new Date(Date.now() - 3_600_000).toISOString()] });
    const purchasedAt = new Date(Date.now() - 60_000).toISOString();
    const until = new Date(Date.now() + 86_400_000).toISOString();
    const bought: NormalizedEntitlementSnapshot = { ...snapshot(true), source: 'google', productId: 'pro_subscription',
      currentPeriodStartsAt: purchasedAt, currentPeriodEndsAt: until,
      subscriptions: [{ source: 'google', providerEnvironment: 'sandbox', productId: 'pro_subscription', cadence: 'monthly',
        state: 'active', currentPeriodEndsAt: until, cancelAtPeriodEnd: false, isActive: true, paid: true }] };
    const lease = await claimEntitlementRefresh('attr');
    assert.ok(lease);
    assert.equal(await saveBillingEntitlement('attr', bought, lease), true, 'client verification commits first');
    assert.ok((await getAccountTrial('attr', 'test'))!.endsAt <= new Date().toISOString());

    const customer = await getOrCreateBillingCustomer('attr');
    setRevenueCatCustomerFetcherForTesting(async () => bought);
    const inbox = await insertWebhookInboxEvent({ provider: 'revenuecat', projectId: '', environment: 'test',
      eventId: 'attr-initial', eventType: 'INITIAL_PURCHASE', eventTimestampAt: new Date().toISOString(),
      appUserId: customer.appUserId, relatedAppUserIds: [], userId: null, productId: 'pro_subscription',
      metadata: { providerEnvironment: 'SANDBOX', transactionId: 'attr-tx' } });
    assert.equal((await processRevenueCatInboxEvent(inbox.id)).status, 'processed');
    const rows = (await db.client.execute("SELECT properties_json FROM billing_analytics_outbox WHERE user_id='attr'")).rows;
    const attributed = rows.map(row => JSON.parse(String(row.properties_json))).filter(props => 'in_trial' in props);
    assert.ok(attributed.length > 0, 'the purchase event carries trial attribution');
    assert.ok(attributed.every(props => props.in_trial === true), 'bought during the trial, not after the client ended it');
  } finally {
    setRevenueCatCustomerFetcherForTesting(null);
    db.close();
  }
});

test('the archive blocks every content write, keeps deletes and archiving, and never shows during an outage', async () => {
  const db = await setup();
  try {
    await syncBillingRuntimeProjection();
    const today = new Date().toISOString().slice(0, 10);
    const created = await createHabit('a', habit('Kept'));
    const event = await createEvent('a', { title: 'Kept memory', eventDate: '2026-01-01' });
    await endTrial(db.client, 'a');

    const status = await getAccountBillingStatus('a');
    assert.deepEqual([status.accessStatus, status.plan, status.capabilities.canWrite], ['archived', 'archive', false]);
    assert.ok(isPurchasableAccess(status.accessStatus));
    assert.equal(status.usage.storyItems.limit, 0);

    const archived = (error: any) => error.statusCode === 403 && error.data?.code === 'access_archived';
    await assert.rejects(upsertDayEntry('a', today, { text: 'New words' }), archived);
    await assert.rejects(createHabit('a', habit('New')), archived);
    await assert.rejects(createHabitEntryWithOutcome('a', created.id, { entryDate: today, valueCount: 1 }), archived);
    await assert.rejects(updateHabit('a', created.id, { title: 'Renamed' }), archived);
    await assert.rejects(createEvent('a', { title: 'New memory', eventDate: '2026-01-02' }), archived);
    await assert.rejects(updateEvent('a', event.id, { title: 'Edited' }), archived);
    await assert.rejects(createMediaUploadReservation({
      userId: 'a', mediaId: 'archived-media', expectedBytes: 1_000,
      contentType: 'image/jpeg', allowedPathnames: ['users/a/media/archived-media/original.jpg']
    }), archived);
    await assert.rejects(configureSchedule('a', {
      kind: 'checkin', time: '20:00', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timezone: 'UTC', enabled: true
    }), archived);

    await updateEvent('a', event.id, { detailPromptDismissed: true });
    assert.ok((await updateHabit('a', created.id, { archivedAt: new Date().toISOString(), lifecycleDate: today }))?.archivedAt,
      'archiving stays available');
    await deleteEvent('a', event.id);
    assert.equal(await db.count('story_events'), 0);

    // A paid projection wins over an ended trial, and the guard reads it even when RevenueCat is down.
    await grant('a', true);
    await createEvent('a', { title: 'Paid memory', eventDate: '2026-01-03' });
  } finally { db.close(); }
});

test('trial notices remind once a day ahead, skip paying accounts and record unpaid ends', async () => {
  const db = await setup();
  const sent: string[] = [];
  setAccountEmailLookupForTesting(async (userId) => { sent.push(userId); return `${userId}@example.com`; });
  try {
    const now = new Date();
    await ensureAccountTrial('soon', 'test', new Date(now.getTime() - TRIAL_DURATION_MS + 3_600_000));
    await ensureAccountTrial('paid', 'test', new Date(now.getTime() - TRIAL_DURATION_MS + 3_600_000));
    await ensureAccountTrial('fresh', 'test', now);
    await ensureAccountTrial('over', 'test', new Date(now.getTime() - TRIAL_DURATION_MS - 3_600_000));
    await grant('paid', true);

    await processTrialNotices(now);
    await processTrialNotices(now);
    const emails = (await db.client.execute("SELECT user_id, template FROM email_outbox ORDER BY user_id")).rows;
    assert.deepEqual(emails.map(row => [row.user_id, row.template]), [['soon', 'billing.trial_ending']]);
    assert.deepEqual(sent, ['soon'], 'paying accounts and stamped trials are never looked up again');
    const stamps = (await db.client.execute(
      "SELECT user_id, reminder_sent_at IS NOT NULL AS reminded, ended_recorded_at IS NOT NULL AS ended FROM account_trials ORDER BY user_id"
    )).rows.map(row => [row.user_id, Number(row.reminded), Number(row.ended)]);
    assert.deepEqual(stamps, [['fresh', 0, 0], ['over', 0, 1], ['paid', 1, 0], ['soon', 1, 0]]);
  } finally {
    setAccountEmailLookupForTesting(null);
    db.close();
  }
});

test('the archive still deletes days and definitions, settles paid uncertainty first, and old workers see a trial', async () => {
  const db = await setup();
  try {
    const today = new Date().toISOString().slice(0, 10);
    const archived = (error: any) => error.statusCode === 403 && error.data?.code === 'access_archived';

    // Journal: clearing a day is its deletion; changing it is an edit.
    await upsertDayEntry('d', today, { text: 'Kept' });
    const { prefs } = await upsertUserPreferences('d', {
      journalTags: [{ id: 'one', label: 'One', swatch: 'blue', enabled: true, sortOrder: 0 },
        { id: 'two', label: 'Two', swatch: 'blue', enabled: true, sortOrder: 1 }]
    });
    await endTrial(db.client, 'd');
    await assert.rejects(upsertDayEntry('d', today, { text: 'Changed' }), archived);
    await upsertDayEntry('d', today, { text: '' });
    assert.equal(await db.count('days'), 0);

    // Definitions: removing (which renumbers the rest) works; adding or renaming does not.
    await upsertUserPreferences('d', { journalTags: prefs.journalTags.filter(tag => tag.id === 'two') });
    await assert.rejects(upsertUserPreferences('d', {
      journalTags: [{ id: 'two', label: 'Renamed', swatch: 'blue', enabled: true, sortOrder: 0 }]
    }), archived);
    await upsertUserPreferences('d', { weekStartsOn: 0 });

    // A former subscriber whose paid period lapsed is checked with RevenueCat before archiving; when that
    // can't be settled the write fails as billing-unavailable, never as an ended trial.
    await grant('p', true);
    await getAccountBillingStatus('p');
    await endTrial(db.client, 'p');
    await db.client.execute("UPDATE billing_access_projection SET valid_until='2026-01-01T00:00:00.000Z' WHERE user_id='p'");
    await db.client.execute("UPDATE billing_entitlements SET current_period_ends_at='2026-01-01T00:00:00.000Z' WHERE user_id='p'");
    await assert.rejects(createEvent('p', { title: 'Renewal pending', eventDate: '2026-01-01' }),
      (error: any) => error.statusCode === 503 && error.data?.code === 'billing_unavailable');

    // Another request holding the refresh lease is not a completed verification: still unsettled.
    const lease = await claimEntitlementRefresh('p');
    assert.ok(lease);
    await assert.rejects(createEvent('p', { title: 'Renewal pending', eventDate: '2026-01-01' }),
      (error: any) => error.statusCode === 503 && error.data?.code === 'billing_unavailable');

    // Removing one option inside a status series is a removal, not an edit.
    await upsertUserPreferences('s', { journalStatusSeries: [{ id: 'mood', label: 'Mood', source: 'custom', enabled: true, options: [
      { id: 'a', label: 'A', swatch: 'blue', sortOrder: 0 }, { id: 'b', label: 'B', swatch: 'blue', sortOrder: 1 },
      { id: 'c', label: 'C', swatch: 'blue', sortOrder: 2 }] }] });
    await endTrial(db.client, 's');
    await upsertUserPreferences('s', { journalStatusSeries: [{ id: 'mood', label: 'Mood', source: 'custom', enabled: true, options: [
      { id: 'a', label: 'A', swatch: 'blue', sortOrder: 0 }, { id: 'c', label: 'C', swatch: 'blue', sortOrder: 1 }] }] });
    await assert.rejects(upsertUserPreferences('s', { journalStatusSeries: [{ id: 'mood', label: 'Feeling', source: 'custom', enabled: true, options: [
      { id: 'a', label: 'A', swatch: 'blue', sortOrder: 0 }, { id: 'c', label: 'C', swatch: 'blue', sortOrder: 1 }] }] }), archived);

    // A worker on pre-trial code never writes account_trials: the triggers treat that account as in its trial.
    await db.client.execute(`INSERT INTO habits (id, user_id, title, start_date, created_at, updated_at)
      VALUES ('legacy', 'old-worker', 'Legacy', '2026-01-01', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`);
    assert.equal(await db.count('habits'), 1);

    // The reminder is re-checked at delivery.
    await ensureAccountTrial('r', 'test');
    const endsAt = (await getAccountTrial('r', 'test'))!.endsAt;
    assert.equal(await trialReminderStillDue('r', { endsAt }), true);
    await grant('r', true);
    assert.equal(await trialReminderStillDue('r', { endsAt }), false);
    assert.equal(await trialReminderStillDue('x', { endsAt: '2026-01-01T00:00:00.000Z' }), false);
  } finally { db.close(); }
});

test('Pro granted in RevenueCat counts as finite, non-renewing access on production only, alongside paid access', () => {
  const production = { ...getBillingConfig(), environment: 'production' as const };
  const now = new Date('2026-07-01T12:00:00.000Z');
  const grantUntil = '2026-09-30T12:00:00.000Z';
  const grant = { store: 'promotional', is_sandbox: false, period_type: 'normal', purchase_date: '2026-06-30T12:00:00.000Z', expires_date: grantUntil };
  const record = (subscriptions: Record<string, unknown>, productId = 'rc_promo_pro_three_month', entitlements = true) => ({
    subscriber: { entitlements: entitlements ? { pro: { product_identifier: productId, expires_date: grantUntil } } : {}, subscriptions }
  });

  const granted = normalizeCustomerInfo(record({ rc_promo_pro_three_month: grant }), production, now);
  assert.deepEqual([granted.isPro, granted.plan, granted.source, granted.cadence, granted.currentPeriodEndsAt, granted.cancelAtPeriodEnd],
    [true, 'pro', 'promotional', null, grantUntil, true], 'grant-only Pro: no cadence, ends at the grant, never renews');
  assert.equal(normalizeCustomerInfo(record({ rc_promo_pro_three_month: grant }), production, new Date(grantUntil)).isPro, false, 'ends exactly at its expiry');
  assert.equal(normalizeCustomerInfo(record({ rc_promo_pro_lifetime: { ...grant, expires_date: null } }, 'rc_promo_pro_lifetime'), production, now).isPro, false, 'a lifetime grant is not admitted');
  assert.equal(normalizeCustomerInfo(record({ rc_promo_other_monthly: grant }, 'rc_promo_other_monthly'), production, now).isPro, false, 'a grant of another entitlement');
  assert.equal(normalizeCustomerInfo(record({ rc_promo_pro_three_month: grant }, 'rc_promo_pro_three_month', false), production, now).isPro, false, 'no Pro entitlement on the customer');
  assert.throws(() => normalizeCustomerInfo(record({ rc_promo_pro_three_month: { ...grant, store: 'app_store' } }), production, now),
    /product mapping/, 'a store product named like a grant is an unmapped store product (configuration error), never a grant');
  assert.equal(normalizeCustomerInfo(record({ rc_promo_pro_three_month: grant }), getBillingConfig(), now).isPro, false, 'non-production deployments admit sandbox only');
  assert.equal(normalizeCustomerInfo(record({ rc_promo_pro_three_month: { ...grant, refunded_at: '2026-07-01T00:00:00.000Z' } }), production, now).isPro, false, 'revoked');

  // Paid access survives the grant ending or being revoked; the union keeps the later end.
  const paidUntil = '2026-07-31T12:00:00.000Z';
  const paid = { store: 'app_store', is_sandbox: false, expires_date: paidUntil, purchase_date: '2026-07-01T00:00:00.000Z' };
  const apple = getBillingConfig().catalog.products.apple.monthly;
  const both = normalizeCustomerInfo(record({ rc_promo_pro_three_month: grant, [apple]: paid }), production, now);
  assert.deepEqual([both.isPro, both.source, both.currentPeriodEndsAt], [true, 'multiple', grantUntil]);
  const revokedGrant = normalizeCustomerInfo(record({ rc_promo_pro_three_month: { ...grant, refunded_at: '2026-07-01T00:00:00.000Z' }, [apple]: paid }, apple), production, now);
  assert.deepEqual([revokedGrant.isPro, revokedGrant.source, revokedGrant.cadence, revokedGrant.currentPeriodEndsAt], [true, 'apple', 'monthly', paidUntil]);
});

test('archived copy distinguishes lapsed paid subscriptions from unpaid store trials and grants', () => {
  const globals = globalThis as Record<string, unknown>;
  const names = ['useBilling', 'useUserPreferences', 'useState'];
  const previous = new Map(names.map(name => [name, globals[name]]));
  const status = ref<any>(null);
  const pendingPurchase = ref(false);
  const isLoading = ref(false);
  const clock = ref(Date.now());

  globals.useBilling = () => ({ status, pendingPurchase, isLoading });
  globals.useUserPreferences = () => ({
    hydrated: ref(true),
    trialNoticeDismissed: ref(false),
    dismissTrialNotice: () => {}
  });
  globals.useState = (key: string, initialize: () => unknown) => {
    if (key === 'access-clock') return clock;
    return ref(initialize());
  };

  try {
    const access = useAccessState();
    const baseArchivedStatus = (subscriptions: any[]) => ({
      quotaEnforcementEnabled: true,
      accessStatus: 'archived',
      isPro: false,
      plan: 'archive',
      trial: { startsAt: '2026-11-01T00:00:00.000Z', endsAt: '2026-11-08T00:00:00.000Z' },
      cadence: null,
      source: null,
      subscriptionState: 'expired',
      trialEndsAt: null,
      currentPeriodEndsAt: null,
      cancelAtPeriodEnd: false,
      lastVerifiedAt: '2026-12-01T00:00:00.000Z',
      pendingSync: false,
      subscriptions,
      hasUsedTrial: false,
      purchaseChannels: { web: { enabled: true, reason: null }, apple: { enabled: true, reason: null }, google: { enabled: true, reason: null } },
      usage: {
        activeHabits: { used: 0, limit: 0, isApproachingQuota: false, isAtOrOverQuota: false },
        storyItems: { used: 0, limit: 0, isApproachingQuota: false, isAtOrOverQuota: false },
        storageBytes: { usedBytes: 0, reservedBytes: 0, totalChargedBytes: 0, limitBytes: 0, isApproachingQuota: false, isAtOrOverQuota: false }
      },
      capabilities: { canWrite: false, canCreateHabit: false, canCreateStoryItem: false }
    });

    // Lapsed unpaid store trial: must stay "Trial ended" / "Free trial", not "Pro ended".
    status.value = baseArchivedStatus([
      { source: 'google', providerEnvironment: 'production', productId: 'pro_subscription', cadence: 'monthly', state: 'expired', currentPeriodEndsAt: '2026-11-15T00:00:00.000Z', cancelAtPeriodEnd: true, isActive: false, paid: false }
    ]);
    assert.equal(access.planLabel.value, 'Trial ended');
    assert.equal(access.archiveSubject.value, 'Free trial');
    assert.equal(access.archiveTitle.value, 'Your free trial has ended');

    // Lapsed promotional grant: must stay "Trial ended".
    status.value = baseArchivedStatus([
      { source: 'promotional', providerEnvironment: 'production', productId: 'rc_promo_pro_monthly', cadence: null, state: 'expired', currentPeriodEndsAt: '2026-11-15T00:00:00.000Z', cancelAtPeriodEnd: true, isActive: false }
    ]);
    assert.equal(access.planLabel.value, 'Trial ended');
    assert.equal(access.archiveSubject.value, 'Free trial');

    // Lapsed paid subscription: names Pro.
    status.value = baseArchivedStatus([
      { source: 'google', providerEnvironment: 'production', productId: 'pro_subscription', cadence: 'monthly', state: 'expired', currentPeriodEndsAt: '2026-11-15T00:00:00.000Z', cancelAtPeriodEnd: true, isActive: false, paid: true }
    ]);
    assert.equal(access.planLabel.value, 'Pro ended');
    assert.equal(access.archiveSubject.value, 'Pro');
    assert.equal(access.archiveTitle.value, 'Your Pro subscription has ended');
  } finally {
    for (const name of names) globals[name] = previous.get(name);
  }
});
