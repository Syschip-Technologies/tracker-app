import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { expectedSchema, expectedTriggersAndIndexes } from '../lib/database/schemaDefinition';
import * as schema from '../server/db/schema';
import { setDbClientForTesting, setD1BatchExecutorForTesting } from '../server/db/client';
import { syncBillingRuntimeProjection } from '../server/db/repositories/billing';
import { getScheduledWork } from '../server/db/repositories/scheduledWork';
import { listMediaCleanupWork, markStaleUnattachedObjectForCleanup } from '../server/db/repositories/usage';
import { getStoryMediaTargetTitle } from '../server/db/repositories/story';
import { getBillingConfig } from '../server/utils/billingConfig';
import { guardPrivateMediaStream } from '../server/utils/privateMediaResponse';
import { createForegroundPoller } from '../app/utils/foregroundPoller';
import { setRuntimeConfigForTesting } from './support/nuxt-imports';

async function database() {
  const client = createClient({ url: ':memory:' });
  for (const table of Object.values(expectedSchema)) await client.execute(table.createSql);
  await client.execute('CREATE TABLE user_preferences (user_id TEXT PRIMARY KEY, prefs TEXT NOT NULL, updated_at TEXT NOT NULL)');
  for (const statement of expectedTriggersAndIndexes) await client.execute(statement);
  setDbClientForTesting(drizzle(client, { schema }) as any);
  setD1BatchExecutorForTesting(async statements => {
    const results = await client.batch(statements.map(s => ({ sql: s.sql, args: s.params ?? [] })) as any, 'write');
    return results.map(result => ({ success: true, results: result.rows }));
  });
  setRuntimeConfigForTesting({});
  await syncBillingRuntimeProjection();
  return {
    client,
    close() { setDbClientForTesting(null); setD1BatchExecutorForTesting(null); setRuntimeConfigForTesting(null); client.close(); }
  };
}

test('idle admission and unchanged runtime policy perform no writes', async () => {
  const db = await database();
  try {
    const before = (await db.client.execute('SELECT total_changes() AS n')).rows[0]!.n;
    const work = await getScheduledWork(getBillingConfig());
    assert.ok(Object.values(work).every(value => !value), JSON.stringify(work));
    await syncBillingRuntimeProjection();
    assert.equal((await db.client.execute('SELECT total_changes() AS n')).rows[0]!.n, before);
    const drift = await db.client.execute("UPDATE billing_plan_limits SET max_active_habits=999 WHERE plan='trial'");
    assert.equal(drift.rowsAffected, 1, 'the fixture must change one current plan');
    assert.equal((await getScheduledWork(getBillingConfig())).policy, 1);
    await syncBillingRuntimeProjection();
    assert.equal((await getScheduledWork(getBillingConfig())).policy, 0);
    await db.client.execute("UPDATE billing_plan_limits SET max_storage_bytes=10000000000 WHERE plan='pro'");
    assert.equal((await getScheduledWork(getBillingConfig())).policy, 1, 'old Pro storage policy must trigger reconciliation');
    await syncBillingRuntimeProjection();
    assert.equal((await db.client.execute("SELECT max_storage_bytes FROM billing_plan_limits WHERE plan='pro'"))
      .rows[0]!.max_storage_bytes, 20_000_000_000);
    assert.equal((await getScheduledWork(getBillingConfig())).policy, 0);
  } finally { db.close(); }
});

test('durable export and deletion admission survives disabled feature flags and respects leases', async () => {
  const db = await database();
  try {
    await db.client.execute(`INSERT INTO account_export_jobs
      (id,user_id,request_key,state,phase,generated_at,created_at,updated_at)
      VALUES ('export','user','request','queued','snapshot','2026-01-01','2026-01-01','2026-01-01')`);
    await db.client.execute(`INSERT INTO account_deletion_jobs
      (id,user_id,request_key,state,phase,accepted_at,created_at,updated_at)
      VALUES ('delete','other','request','queued','revoke','2026-01-01','2026-01-01','2026-01-01')`);
    const config = getBillingConfig();
    let work = await getScheduledWork(config);
    assert.equal(work.exports, 1);
    assert.equal(work.deletion, 1);
    await db.client.execute("UPDATE account_export_jobs SET lease_expires_at='2999-01-01'");
    await db.client.execute("UPDATE account_deletion_jobs SET next_attempt_at='2999-01-01'");
    work = await getScheduledWork(config);
    assert.equal(work.exports, 0);
    assert.equal(work.deletion, 0);
    await db.client.execute("UPDATE account_export_jobs SET state='ready',expires_at='2026-01-01'");
    assert.equal((await getScheduledWork(config)).exports, 1);
  } finally { db.close(); }
});

test('due reminders, lost submissions, and activity are admitted independently', async () => {
  const db = await database();
  try {
    const config = getBillingConfig();
    config.reminders.enabled = true;
    await db.client.execute(`INSERT INTO reminder_schedules
      (id,user_id,kind,destination,time,days_of_week,timezone,enabled,next_due_utc,created_at,updated_at)
      VALUES ('schedule','user','checkin','home','12:00','[]','UTC',1,'2999-01-01','2026-01-01','2026-01-01')`);
    assert.equal((await getScheduledWork(config)).reminders, 0);
    await db.client.execute("UPDATE reminder_schedules SET next_due_utc='2026-01-01'");
    assert.equal((await getScheduledWork(config)).reminders, 1);
    await db.client.execute('DELETE FROM reminder_schedules');
    await db.client.execute(`INSERT INTO reminder_delivery_outbox
      (id,occurrence_key,schedule_id,schedule_revision,user_id,kind,local_day,due_utc,status,payload,expires_at,submitted_at,lease_expires_at,created_at,updated_at)
      VALUES ('outbox','occurrence','schedule',1,'user','checkin','2026-01-01','2026-01-01','processing','{}','2026-01-01','2026-01-01','2026-01-01','2026-01-01','2026-01-01')`);
    assert.equal((await getScheduledWork(config)).reminders, 1);
    config.reminders.enabled = false;
    assert.equal((await getScheduledWork(config)).reminders, 0);
    await db.client.execute(`INSERT INTO retention_activity_intents
      (id,user_id,action_kind,occurred_at,next_attempt_at,created_at,updated_at)
      VALUES ('intent','user','journal','2026-01-01','2026-01-01','2026-01-01','2026-01-01')`);
    assert.equal((await getScheduledWork(config)).activity, 1);
    await db.client.execute("UPDATE retention_activity_intents SET lease_expires_at='2999-01-01'");
    assert.equal((await getScheduledWork(config)).activity, 0);
  } finally { db.close(); }
});

test('orphan expiry is indexed and follows attachment, removal, and cleanup races', async () => {
  const db = await database();
  try {
    await db.client.execute(`INSERT INTO media_storage_objects
      (id,user_id,pathname,media_id,role,byte_size,status,created_at,updated_at)
      VALUES ('object','user','private/test','media','original',1,'stored','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')`);
    assert.equal((await getScheduledWork(getBillingConfig(), undefined, false)).media, 0);
    assert.equal((await getScheduledWork(getBillingConfig())).media, 1);
    assert.equal((await listMediaCleanupWork()).objects.length, 1);
    await db.client.execute(`INSERT INTO media
      (user_id,id,original_pathname,thumb_pathname,original_content_type,thumb_content_type,source,created_at,updated_at)
      VALUES ('user','media','private/test','private/thumb','image/jpeg','image/jpeg','desktop','2026-01-01','2026-01-01')`);
    assert.equal((await getScheduledWork(getBillingConfig())).media, 0);
    assert.equal(await markStaleUnattachedObjectForCleanup('user', 'private/test'), false);
    await db.client.execute("DELETE FROM media WHERE user_id='user'");
    const expiry = (await db.client.execute("SELECT unattached_expires_at FROM media_storage_objects")).rows[0]!.unattached_expires_at;
    assert.ok(String(expiry) > new Date().toISOString());
    const plan = await db.client.execute("EXPLAIN QUERY PLAN SELECT 1 FROM media_storage_objects WHERE status='stored' AND unattached_expires_at<='2026-09-28'");
    assert.match(JSON.stringify(plan.rows), /idx_media_storage_unattached/);
  } finally { db.close(); }
});

test('0042 upgrades existing ledgers and matches reset columns and triggers', async () => {
  const client = createClient({ url: ':memory:' });
  try {
    for (const [name, table] of Object.entries(expectedSchema)) {
      await client.execute(name === 'media_storage_objects'
        ? table.createSql.replace(',\n      unattached_expires_at TEXT', '') : table.createSql);
    }
    // 0042 predates Weekly Review removal; the legacy activity table existed then.
    await client.execute(`CREATE TABLE retention_activity_days (
      user_id TEXT NOT NULL, local_date TEXT NOT NULL, action_kind TEXT NOT NULL,
      occurred_at TEXT NOT NULL, PRIMARY KEY (user_id,local_date,action_kind)
    )`);
    await client.execute(`INSERT INTO media_storage_objects
      (id,user_id,pathname,media_id,role,byte_size,status,created_at,updated_at)
      VALUES ('legacy','user','private/legacy','media','original',1,'stored','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')`);
    await client.executeMultiple(readFileSync('server/db/migrations/0042_scheduled_work_indexes.sql', 'utf8'));
    const columns = (await client.execute('PRAGMA table_info(media_storage_objects)')).rows.map(row => row.name);
    assert.deepEqual(columns, expectedSchema.media_storage_objects.columns);
    assert.equal(
      (await client.execute("SELECT unattached_expires_at FROM media_storage_objects WHERE id='legacy'")).rows[0]!.unattached_expires_at,
      '2026-01-02T00:00:00.000Z'
    );
    for (const name of ['media_storage_track_unattached', 'media_storage_clear_unattached', 'media_storage_retrack_unattached']) {
      assert.equal((await client.execute({ sql: "SELECT name FROM sqlite_master WHERE type='trigger' AND name=?", args: [name] })).rows.length, 1);
    }
  } finally { client.close(); }
});

test('QR title lookup stays scoped to its owner and requested object', async () => {
  const db = await database();
  try {
    await db.client.execute(`INSERT INTO story_events (id,user_id,title,event_date,created_at,updated_at)
      VALUES ('event','user','Test memory','2026-01-01','2026-01-01','2026-01-01')`);
    assert.equal(await getStoryMediaTargetTitle('user', 'memory', 'event'), 'Test memory');
    assert.equal(await getStoryMediaTargetTitle('other', 'memory', 'event'), null);
    assert.equal(await getStoryMediaTargetTitle('user', 'phase', 'event'), null);
  } finally { db.close(); }
});

test('media stream preserves bytes, rejects truncation/overrun, revokes slow reads and cancels upstream', async () => {
  const valid = guardPrivateMediaStream(new Uint8Array([1, 2, 3]), 3, async () => true);
  assert.deepEqual(new Uint8Array(await new Response(valid).arrayBuffer()), new Uint8Array([1, 2, 3]));
  for (const length of [2, 4]) {
    await assert.rejects(new Response(guardPrivateMediaStream(new Uint8Array([1, 2, 3]), length, async () => true)).arrayBuffer(), /media_storage_incomplete/);
  }
  let clock = 0;
  let cancelled = false;
  const slow = new ReadableStream<Uint8Array>({
    pull(controller) { clock += 6000; controller.enqueue(new Uint8Array([1])); },
    cancel() { cancelled = true; }
  });
  await assert.rejects(new Response(guardPrivateMediaStream(slow, 3, async () => false, () => clock)).arrayBuffer(), /media_access_revoked/);
  assert.equal(cancelled, true);
  let checks = 0;
  const threshold = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new Uint8Array(8 * 1024 * 1024)); controller.close(); }
  });
  await assert.rejects(
    new Response(guardPrivateMediaStream(threshold, 8 * 1024 * 1024, async () => ++checks < 1)).arrayBuffer(),
    /media_access_revoked/
  );
  assert.equal(checks, 1);
  cancelled = false;
  const upstream = new ReadableStream<Uint8Array>({ cancel() { cancelled = true; } });
  await guardPrivateMediaStream(upstream, 10, async () => true).cancel();
  assert.equal(cancelled, true);
});

test('foreground polling backs off, never overlaps, pauses offline/hidden and stops cleanly', async () => {
  let available = true;
  let active = true;
  let queued: (() => Promise<void>) | undefined;
  let wait = -1;
  let calls = 0;
  let release: (() => void) | undefined;
  const poller = createForegroundPoller({
    isActive: () => active, isAvailable: () => available,
    poll: async () => { calls++; await new Promise<void>(resolve => { release = resolve; }); return 'unchanged'; },
    schedule: ((callback: () => Promise<void>, delay: number) => { queued = callback; wait = delay; return 1; }) as any,
    cancel: (() => { queued = undefined; }) as any
  });
  poller.start();
  const first = queued!(); queued = undefined;
  poller.wake();
  assert.equal(queued, undefined);
  release!(); await first;
  assert.equal(wait, 0);
  const second = queued!(); queued = undefined; release!(); await second;
  assert.equal(wait, 3750);
  available = false; poller.wake();
  assert.equal(queued, undefined);
  available = true; poller.wake();
  assert.equal(wait, 0);
  const third = queued!(); queued = undefined;
  poller.stop(); release!(); await third;
  assert.equal(queued, undefined);
  assert.equal(calls, 3);
  active = false; poller.start();
  assert.equal(queued, undefined);
});
