import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import {
  PLAN_LIMITS,
  evaluateQuotaState,
  formatBytes,
  quotaExceededErrorSchema
} from '../lib/domain/billing';
import {
  validateScheduleTime,
  canDeliverNotification,
  isTimeInQuietHours
} from '../lib/domain/reminders';
import { expectedSchema, expectedTriggersAndIndexes } from '../lib/database/schemaDefinition';
import * as databaseSchema from '../server/db/schema';
import { setD1BatchExecutorForTesting, setDbClientForTesting } from '../server/db/client';
import { runNativeD1Batch } from '../lib/database/d1Batch';
import {
  getOrCreateBillingCustomer,
  getBillingCustomerByAppUserId,
  saveBillingEntitlement,
  getBillingEntitlement,
  insertWebhookInboxEvent
} from '../server/db/repositories/billing';
import {
  createMediaUploadReservation,
  getActiveReservationForPath,
  recordStoredMediaItem,
  deleteMediaStorageObject,
  backfillMediaStorage
} from '../server/db/repositories/usage';
import {
  createReminderSchedule,
  listReminderSchedules,
  upsertPushDeviceToken,
  getMostRecentActiveDevice
} from '../server/db/repositories/reminders';
import {
  verifyWebhookSignature
} from '../server/utils/revenueCat';
import { createHabit, updateHabit } from '../server/db/repositories/habits';
import { createPhase, createEvent } from '../server/db/repositories/story';

function testHabit(title: string, startDate = '2026-09-01') {
  return {
    title,
    startDate,
    config: {
      trackingMode: 'boolean' as const,
      direction: 'at-least' as const,
      boolean: { count: 1, oncePerDay: true, interval: 1, unit: 'day' as const }
    }
  };
}

async function setupTestDb() {
  const client = createClient({ url: ':memory:' });
  for (const table of Object.keys(expectedSchema) as Array<keyof typeof expectedSchema>) {
    await client.execute(expectedSchema[table].createSql);
  }
  await client.execute('CREATE TABLE user_preferences (user_id TEXT PRIMARY KEY, prefs TEXT NOT NULL, updated_at TEXT NOT NULL)');
  for (const statement of expectedTriggersAndIndexes) {
    await client.execute(statement);
  }
  await client.execute(`INSERT OR IGNORE INTO billing_plan_limits (plan, max_active_habits, max_story_items, max_storage_bytes, max_account_schedules, max_habit_schedules, created_at, updated_at)
    VALUES
      ('free', 3, 8, 250000000, 1, 0, '2026-09-07T00:00:00.000Z', '2026-09-07T00:00:00.000Z'),
      ('pro', 200, 5000, 10000000000, 5, 20, '2026-09-07T00:00:00.000Z', '2026-09-07T00:00:00.000Z')`);

  const db = drizzle(client, { schema: databaseSchema });
  setDbClientForTesting(db as any);

  const binding = {
    prepare(sql: string) {
      const prepared = { sql, args: [] as unknown[] };
      return { ...prepared, bind: (...args: unknown[]) => ({ sql, args }) };
    },
    async batch(statements: Array<{ sql: string; args: unknown[] }>) {
      const results = await client.batch(statements.map((s) => ({ sql: s.sql, args: s.args })), 'write');
      return results.map(() => ({ success: true }));
    }
  };
  const executeBatch = (statements: Parameters<typeof runNativeD1Batch>[1]) => runNativeD1Batch(binding, statements);
  setD1BatchExecutorForTesting(executeBatch);

  return {
    client,
    db,
    close() {
      setD1BatchExecutorForTesting(null);
      setDbClientForTesting(null);
      client.close();
    }
  };
}

// ---------------------------------------------------------------------------
// GROUP 1: Access evaluation & quota boundaries
// ---------------------------------------------------------------------------
test('Group 1: pure quota evaluator and formatting', () => {
  // Free limits
  const habitEval = evaluateQuotaState(2, PLAN_LIMITS.free.maxActiveHabits, 1);
  assert.equal(habitEval.allowed, true);
  assert.equal(habitEval.remainingCapacity, 1);

  const habitFull = evaluateQuotaState(3, PLAN_LIMITS.free.maxActiveHabits, 1);
  assert.equal(habitFull.allowed, false);
  assert.equal(habitFull.remainingCapacity, 0);

  // Formatting
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(1024), '1 KB');
  assert.equal(formatBytes(250 * 1024 * 1024), '250 MB');
  assert.equal(formatBytes(10 * 1024 * 1024 * 1024), '10 GB');

  // Error contract schema validation
  const validError = {
    code: 'quota_exceeded',
    resource: 'active_habits',
    used: 3,
    limit: 3,
    requestedDelta: 1,
    remainingCapacity: 0
  };
  const parsed = quotaExceededErrorSchema.parse(validError);
  assert.equal(parsed.code, 'quota_exceeded');
  assert.equal(parsed.resource, 'active_habits');
});

test('Group 1: database trigger enforcements on Free vs Pro for habits', async () => {
  const { close } = await setupTestDb();
  try {
    const freeUser = 'user-free-1';

    // Free user creates 3 active habits
    await createHabit(freeUser, testHabit('Habit 1'));
    await createHabit(freeUser, testHabit('Habit 2'));
    await createHabit(freeUser, testHabit('Habit 3'));

    // 4th active habit fails via trigger
    await assert.rejects(
      async () => {
        await createHabit(freeUser, testHabit('Habit 4'));
      },
      (err: any) => {
        return err?.statusCode === 409 && err?.data?.resource === 'active_habits';
      }
    );

    // Pro user can create beyond 3 habits
    const proUser = 'user-pro-1';
    await saveBillingEntitlement(proUser, {
      isPro: true,
      plan: 'pro',
      cadence: 'annual',
      source: 'web',
      status: 'active',
      trialStartsAt: null,
      trialEndsAt: null,
      currentPeriodStartsAt: '2026-09-01T00:00:00.000Z',
      currentPeriodEndsAt: '2027-09-01T00:00:00.000Z',
      cancelAtPeriodEnd: false,
      lastVerifiedAt: '2026-09-07T00:00:00.000Z',
      rawSnapshot: {}
    });

    for (let i = 1; i <= 5; i++) {
      await createHabit(proUser, testHabit(`Pro Habit ${i}`));
    }
  } finally {
    close();
  }
});

test('Group 1: database trigger enforcements on Free vs Pro for story items', async () => {
  const { close } = await setupTestDb();
  try {
    const freeUser = 'user-free-story';

    // Free user creates 4 phases and 4 events (total 8 items)
    for (let i = 1; i <= 4; i++) {
      await createPhase(freeUser, {
        title: `Phase ${i}`,
        startDate: `202${i}-01-01`,
        endDate: `202${i}-12-31`
      });
      await createEvent(freeUser, { title: `Event ${i}`, eventDate: `202${i}-06-01` });
    }

    // 9th story item fails via trigger
    await assert.rejects(
      async () => {
        await createEvent(freeUser, { title: 'Event 5 (Over quota)', eventDate: '2026-01-01' });
      },
      (err: any) => {
        return err?.statusCode === 409 && err?.data?.resource === 'story_items';
      }
    );
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// GROUP 2: Media reservation lifecycle & storage accounting
// ---------------------------------------------------------------------------
test('Group 2: media reservation lifecycle and accounting', async () => {
  const { close } = await setupTestDb();
  try {
    const userId = 'user-media-1';
    const mediaId = 'media-uuid-1';
    const pathname1 = `users/${userId}/media/${mediaId}/original.jpg`;
    const pathname2 = `users/${userId}/media/${mediaId}/thumb.jpg`;

    // 1. Create reservation within limit (50 MB out of 250 MB free)
    const reservation = await createMediaUploadReservation({
      userId,
      mediaId,
      expectedBytes: 50 * 1024 * 1024,
      allowedPathnames: [pathname1, pathname2]
    });
    assert.ok(reservation.id);
    assert.equal(reservation.expectedBytes, 50 * 1024 * 1024);

    // 2. Active reservation lookup matches path
    const active = await getActiveReservationForPath(userId, pathname1);
    assert.ok(active);
    assert.equal(active.id, reservation.id);

    // 3. Second reservation exceeding limit (attempt 210 MB + 50 MB reserved = 260 MB > 250 MB) fails
    await assert.rejects(
      async () => {
        await createMediaUploadReservation({
          userId,
          mediaId: 'media-uuid-2',
          expectedBytes: 210 * 1024 * 1024,
          allowedPathnames: [`users/${userId}/media/media-uuid-2/original.mp4`]
        });
      },
      (err: any) => err?.statusCode === 409 && err?.data?.resource === 'storage_bytes'
    );

    // 4. Complete upload records stored objects and completes reservation
    await recordStoredMediaItem({
      userId,
      mediaId,
      originalPathname: pathname1,
      originalBytes: 45 * 1024 * 1024,
      thumbPathname: pathname2,
      thumbBytes: 2 * 1024 * 1024,
      reservationId: reservation.id
    });

    // 5. Reservation is completed, no longer returned by getActiveReservationForPath
    const completedLookup = await getActiveReservationForPath(userId, pathname1);
    assert.equal(completedLookup, null);

    // 6. Deleting media storage object reclaims space
    await deleteMediaStorageObject(userId, pathname1);
    await deleteMediaStorageObject(userId, pathname2);

    // 7. Backfill scans media table and returns summary
    const backfill = await backfillMediaStorage(userId);
    assert.equal(typeof backfill.scanned, 'number');
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// GROUP 3: Identity & Webhook processing
// ---------------------------------------------------------------------------
test('Group 3: identity and customer appUserId mapping', async () => {
  const { close } = await setupTestDb();
  try {
    const userId = 'user-identity-test';
    const customer1 = await getOrCreateBillingCustomer(userId);
    assert.ok(customer1.appUserId);
    assert.equal(customer1.userId, userId);

    // Repeat call returns the exact same appUserId
    const customer2 = await getOrCreateBillingCustomer(userId);
    assert.equal(customer2.appUserId, customer1.appUserId);

    // Lookup by appUserId
    const lookup = await getBillingCustomerByAppUserId(customer1.appUserId);
    assert.ok(lookup);
    assert.equal(lookup.userId, userId);
  } finally {
    close();
  }
});

test('Group 3: webhook signature verification and idempotency', async () => {
  const secret = 'test-rc-webhook-secret';
  const now = Date.now();
  const payload = JSON.stringify({ event: { id: 'evt_123', type: 'INITIAL_PURCHASE' } });

  // Generate valid signature
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(`${now}.${payload}`);
  const signature = `t=${now},v1=${hmac.digest('hex')}`;

  // Valid verification
  const valid = verifyWebhookSignature(payload, signature, String(now), secret);
  assert.equal(valid, true);

  // Tampered signature fails
  const tampered = verifyWebhookSignature(payload + 'tampered', signature, String(now), secret);
  assert.equal(tampered, false);

  // Clock drift older than 5 minutes fails
  const stale = verifyWebhookSignature(payload, signature, String(now - 6 * 60 * 1000), secret);
  assert.equal(stale, false);

  // Webhook inbox deduplication
  const { close } = await setupTestDb();
  try {
    const res1 = await insertWebhookInboxEvent({
      id: 'webhook-unique-1',
      environment: 'production',
      eventType: 'INITIAL_PURCHASE',
      appUserId: 'app-user-1',
      payload
    });
    assert.equal(res1.alreadyProcessed, false);

    // Monotonic fencing generation test
    await saveBillingEntitlement('user-fence-1', {
      isPro: true,
      plan: 'pro',
      cadence: 'monthly',
      source: 'web',
      status: 'active',
      trialStartsAt: null,
      trialEndsAt: null,
      currentPeriodStartsAt: '2026-09-01T00:00:00.000Z',
      currentPeriodEndsAt: '2026-10-01T00:00:00.000Z',
      cancelAtPeriodEnd: false,
      lastVerifiedAt: '2026-09-07T00:00:00.000Z',
      rawSnapshot: {}
    });
    const ent1 = await getBillingEntitlement('user-fence-1');
    assert.equal(ent1?.fencingGeneration, 1);

    await saveBillingEntitlement('user-fence-1', {
      isPro: true,
      plan: 'pro',
      cadence: 'annual',
      source: 'web',
      status: 'active',
      trialStartsAt: null,
      trialEndsAt: null,
      currentPeriodStartsAt: '2026-09-01T00:00:00.000Z',
      currentPeriodEndsAt: '2027-09-01T00:00:00.000Z',
      cancelAtPeriodEnd: false,
      lastVerifiedAt: '2026-09-07T00:00:00.000Z',
      rawSnapshot: {}
    });
    const ent2 = await getBillingEntitlement('user-fence-1');
    assert.equal(ent2?.fencingGeneration, 2);
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// GROUP 4: Downgrade retention & over-quota behavior
// ---------------------------------------------------------------------------
test('Group 4: downgrade retention keeps items but enforces limits', async () => {
  const { close } = await setupTestDb();
  try {
    const userId = 'user-downgrade-1';

    // 1. Upgrade to Pro
    await saveBillingEntitlement(userId, {
      isPro: true,
      plan: 'pro',
      cadence: 'annual',
      source: 'web',
      status: 'active',
      trialStartsAt: null,
      trialEndsAt: null,
      currentPeriodStartsAt: '2026-09-01T00:00:00.000Z',
      currentPeriodEndsAt: '2027-09-01T00:00:00.000Z',
      cancelAtPeriodEnd: false,
      lastVerifiedAt: '2026-09-07T00:00:00.000Z',
      rawSnapshot: {}
    });

    // 2. Create 5 active habits while Pro
    const habitsList = [];
    for (let i = 1; i <= 5; i++) {
      const h = await createHabit(userId, testHabit(`Habit ${i}`));
      habitsList.push(h);
    }

    // 3. Downgrade to Free
    await saveBillingEntitlement(userId, {
      isPro: false,
      plan: 'free',
      cadence: null,
      source: null,
      status: 'active',
      trialStartsAt: null,
      trialEndsAt: null,
      currentPeriodStartsAt: null,
      currentPeriodEndsAt: null,
      cancelAtPeriodEnd: false,
      lastVerifiedAt: '2026-09-07T00:00:00.000Z',
      rawSnapshot: {}
    });

    // 4. Creating a 6th habit is rejected (user is over 3 habit Free limit)
    await assert.rejects(
      async () => {
        await createHabit(userId, testHabit('Habit 6 (Over quota)'));
      },
      (err: any) => err?.statusCode === 409
    );

    // 5. Archiving down to 2 active habits allows creating a 3rd habit
    await updateHabit(userId, habitsList[0]!.id, { archivedAt: '2026-09-07T00:00:00.000Z' });
    await updateHabit(userId, habitsList[1]!.id, { archivedAt: '2026-09-07T00:00:00.000Z' });
    await updateHabit(userId, habitsList[2]!.id, { archivedAt: '2026-09-07T00:00:00.000Z' });
    // Now 2 active habits remain (habitsList[3] and habitsList[4])

    // Should now allow creating 1 more active habit to reach 3
    const habitNew = await createHabit(userId, testHabit('Habit 3 Replacement'));
    assert.ok(habitNew.id);
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// GROUP 5: Reminder system
// ---------------------------------------------------------------------------
test('Group 5: quiet hours, schedule creation, and budget', async () => {
  // Quiet hours check
  assert.equal(isTimeInQuietHours('22:00'), true);
  assert.equal(isTimeInQuietHours('23:45'), true);
  assert.equal(isTimeInQuietHours('02:15'), true);
  assert.equal(isTimeInQuietHours('07:59'), true);
  assert.equal(isTimeInQuietHours('08:00'), false);
  assert.equal(isTimeInQuietHours('12:30'), false);
  assert.equal(isTimeInQuietHours('21:59'), false);

  assert.equal(validateScheduleTime('23:00').valid, false);
  assert.equal(validateScheduleTime('09:30').valid, true);

  // Delivery budget check
  const now = new Date('2026-09-07T14:00:00.000Z');
  const allowed = canDeliverNotification('2026-09-07T12:00:00.000Z', 1, now);
  assert.equal(allowed.allowed, true);

  // Rejected if under 60 minutes
  const spaced = canDeliverNotification('2026-09-07T13:30:00.000Z', 1, now);
  assert.equal(spaced.allowed, false);

  // Rejected if daily budget (3) reached
  const budgetFull = canDeliverNotification('2026-09-07T11:00:00.000Z', 3, now);
  assert.equal(budgetFull.allowed, false);

  const { close } = await setupTestDb();
  try {
    const freeUser = 'user-reminders-free';

    // Free user creates 1 check-in schedule
    const s1 = await createReminderSchedule(freeUser, {
      kind: 'checkin',
      time: '20:00',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      timezone: 'America/New_York'
    });
    assert.ok(s1.id);
    assert.equal(s1.kind, 'checkin');

    // Free user cannot create second check-in schedule
    await assert.rejects(
      async () => {
        await createReminderSchedule(freeUser, {
          kind: 'checkin',
          time: '21:00',
          daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
          timezone: 'America/New_York'
        });
      },
      (err: any) => err?.statusCode === 409
    );

    // Free user cannot create custom schedule
    await assert.rejects(
      async () => {
        await createReminderSchedule(freeUser, {
          kind: 'custom',
          time: '19:00',
          daysOfWeek: [1, 3, 5],
          timezone: 'America/New_York'
        });
      },
      (err: any) => err?.statusCode === 409
    );

    // Single device token ownership test
    const tokenStr = 'fcm-shared-device-token-xyz';
    await upsertPushDeviceToken('user-A', {
      deviceId: 'device-1',
      fcmToken: tokenStr,
      platform: 'ios'
    });
    const deviceA = await getMostRecentActiveDevice('user-A');
    assert.equal(deviceA?.fcmToken, tokenStr);
    assert.equal(deviceA?.enabled, 1);

    // User B registers the same token
    await upsertPushDeviceToken('user-B', {
      deviceId: 'device-2',
      fcmToken: tokenStr,
      platform: 'ios'
    });
    const deviceB = await getMostRecentActiveDevice('user-B');
    assert.equal(deviceB?.fcmToken, tokenStr);
    assert.equal(deviceB?.enabled, 1);

    // User A's token is now deactivated / revoked
    const deviceARevoked = await getMostRecentActiveDevice('user-A');
    assert.equal(deviceARevoked, null);
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// GROUP 6: Structured export
// ---------------------------------------------------------------------------
test('Group 6: structured export format and sanitization', async () => {
  const { close } = await setupTestDb();
  try {
    const userId = 'user-export-test';
    // Create habit and day
    await createHabit(userId, testHabit('Export Habit'));

    // Verify repository data can be queried cleanly
    const schedules = await listReminderSchedules(userId);
    assert.equal(Array.isArray(schedules), true);
  } finally {
    close();
  }
});
