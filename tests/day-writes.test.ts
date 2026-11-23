import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { expectedSchema } from '../lib/database/schemaDefinition';
import * as schema from '../server/db/schema';
import { runNativeD1Batch, type D1BatchStatement } from '../lib/database/d1Batch';
import { setDbClientForTesting, setD1BatchExecutorForTesting } from '../server/db/client';
import { fetchAppData, invalidateAppDataCache, upsertDayEntryWithOutcome } from '../server/db/repositories/appData';
import { attachMediaToDay, buildMediaAllocationStatement } from '../server/db/repositories/media';
import { changedJournalDayFields, journalDayFields } from '../lib/domain/journal';
import { createJournalSaveTracker } from '../app/utils/journalSaveTracker';
import {
  hasJournalDrafts, readJournalDraft, reconcileRestoredDraft, restoreJournalDraft, settleJournalDraft, writeJournalDraft
} from '../app/utils/journalDraftStore';

const DAY = '2026-11-10';
const NOW = '2026-11-10T10:00:00.000Z';

type Client = ReturnType<typeof createClient>;

/** In-memory D1 stand-in. `beforeFirstBatch` runs once, after the request has done its reads
 * and before its first batch commits: the window another request can write in. */
async function setup(beforeFirstBatch?: (client: Client) => Promise<void>) {
  const client = createClient({ url: ':memory:' });
  await client.execute('PRAGMA foreign_keys=ON');
  for (const table of Object.values(expectedSchema)) await client.execute(table.createSql);
  setDbClientForTesting(drizzle(client, { schema }) as any);
  const binding = {
    prepare(sql: string) { return { sql, args: [], bind: (...args: unknown[]) => ({ sql, args }) }; },
    async batch(statements: Array<{ sql: string; args: unknown[] }>) {
      const results = await client.batch(statements as any, 'write');
      return results.map(result => ({ success: true, results: result.rows }));
    }
  };
  const batches: D1BatchStatement[][] = [];
  let interleave = beforeFirstBatch;
  setD1BatchExecutorForTesting(async (statements) => {
    batches.push(statements);
    if (interleave) {
      const run = interleave;
      interleave = undefined;
      await run(client);
    }
    return runNativeD1Batch(binding, statements);
  });
  await client.execute(`INSERT INTO billing_runtime_state
    (id, environment, policy_version, quota_enforcement_enabled, reminder_dispatch_enabled, updated_at)
    VALUES (1, 'test', 1, 0, 0, '2026-11-10T00:00:00.000Z')`);
  return { client, batches, interleaveNext: (fn: (client: Client) => Promise<void>) => { interleave = fn; } };
}

async function insertDay(client: Client, userId: string, fields: Record<string, string | null> = {}) {
  const row = { summary: '', journal_entry: null, color: 'neutral', status_selections_json: null, tag_ids_json: null, ...fields };
  await client.execute({
    sql: `INSERT INTO days (user_id, date, summary, journal_entry, color, status_selections_json, tag_ids_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [userId, DAY, row.summary, row.journal_entry, row.color, row.status_selections_json, row.tag_ids_json, NOW, NOW]
  });
}

async function storedDay(client: Client, userId: string) {
  const result = await client.execute({
    sql: 'SELECT summary, journal_entry, color, status_selections_json, tag_ids_json FROM days WHERE user_id=? AND date=?',
    args: [userId, DAY]
  });
  return result.rows[0] ? { ...result.rows[0] } : undefined;
}

async function rereadDay(userId: string) {
  invalidateAppDataCache(userId);
  return (await fetchAppData(userId, { from: DAY, to: DAY })).days[0];
}

async function insertHabit(client: Client, userId: string, id: string) {
  await client.execute({
    sql: 'INSERT INTO habits (id, title, start_date, created_at, updated_at, user_id) VALUES (?, ?, ?, ?, ?, ?)',
    args: [id, id, '2026-01-01', NOW, NOW, userId]
  });
}

const mediaInput = (userId: string, mediaId: string) => ({
  mediaId, mediaKind: 'image' as const, originalPathname: `users/${userId}/media/${mediaId}/original.jpg`,
  thumbPathname: `users/${userId}/media/${mediaId}/thumb.webp`, originalContentType: 'image/jpeg',
  thumbContentType: 'image/webp', originalBytes: 10, thumbBytes: 5, source: 'phone' as const
});

/** A photo committed the way attachMediaToDay commits it (media row + link), as raw SQL. */
async function attachPhotoDirectly(client: Client, userId: string, mediaId: string) {
  const attach = buildMediaAllocationStatement(userId, mediaInput(userId, mediaId), NOW);
  await client.execute({ sql: attach.sql, args: attach.params as any });
  await client.execute({
    sql: 'INSERT OR IGNORE INTO day_media (user_id, day_date, media_id, sort_order, created_at) VALUES (?, ?, ?, 0, ?)',
    args: [userId, DAY, mediaId, NOW]
  });
}

// ---- T0060: colour and mood are one value ----

test('T0060 A1: clearing a mood while the day keeps its text stays cleared', async () => {
  const { client } = await setup();
  const user = 't0060-a1';
  await upsertDayEntryWithOutcome(user, DAY, { text: 'a good day', statusSelections: { mood: 'great' } });
  const cleared = await upsertDayEntryWithOutcome(user, DAY, { text: 'a good day', statusSelections: {} });
  assert.deepEqual(cleared.value?.statusSelections, {}, 'the save response shows the mood cleared');
  const row = await storedDay(client, user);
  const reread = await rereadDay(user);
  assert.deepEqual(reread?.statusSelections, {}, `reread mood; stored row ${JSON.stringify(row)}`);
  assert.equal(row?.color, 'neutral');
});

test('T0060 A2: changing a mood from great to okay stores yellow and reads back okay', async () => {
  const { client } = await setup();
  const user = 't0060-a2';
  await upsertDayEntryWithOutcome(user, DAY, { text: 'day', statusSelections: { mood: 'great' } });
  assert.equal((await storedDay(client, user))?.color, 'green');
  const saved = await upsertDayEntryWithOutcome(user, DAY, { statusSelections: { mood: 'okay' } });
  assert.deepEqual(saved.value?.statusSelections, { mood: 'okay' });
  assert.equal(saved.value?.color, 'yellow');
  assert.deepEqual(await storedDay(client, user), {
    summary: 'day', journal_entry: null, color: 'yellow', status_selections_json: '{"mood":"okay"}', tag_ids_json: null
  });
  assert.deepEqual((await rereadDay(user))?.statusSelections, { mood: 'okay' });
});

test('T0060 A3: a legacy colour-only row keeps its mood, and a text-only save leaves both columns', async () => {
  const { client } = await setup();
  const user = 't0060-a3';
  await insertDay(client, user, { summary: 'old day', color: 'red' });
  assert.deepEqual((await rereadDay(user))?.statusSelections, { mood: 'challenging' });
  const saved = await upsertDayEntryWithOutcome(user, DAY, { text: 'old day, edited' });
  assert.deepEqual(saved.value?.statusSelections, { mood: 'challenging' });
  const row = await storedDay(client, user);
  assert.equal(row?.color, 'red');
  assert.equal(row?.status_selections_json, null);
  assert.equal(row?.summary, 'old day, edited');
  assert.deepEqual((await rereadDay(user))?.statusSelections, { mood: 'challenging' });
});

test('T0060 A4: a text-only or tags-only save keeps a mood changed concurrently elsewhere', async () => {
  const { client, interleaveNext } = await setup();
  const user = 't0060-a4';
  await upsertDayEntryWithOutcome(user, DAY, { text: 'day', statusSelections: { mood: 'great' } });

  const concurrentMood = (mood: string, color: string) => async (c: Client) => {
    await c.execute({
      sql: 'UPDATE days SET status_selections_json=?, color=? WHERE user_id=? AND date=?',
      args: [JSON.stringify({ mood }), color, user, DAY]
    });
  };

  interleaveNext(concurrentMood('okay', 'yellow'));
  const textSave = await upsertDayEntryWithOutcome(user, DAY, { text: 'day, more words' });
  assert.deepEqual((await storedDay(client, user))?.status_selections_json, '{"mood":"okay"}');
  assert.equal((await storedDay(client, user))?.color, 'yellow');
  assert.deepEqual(textSave.value?.statusSelections, { mood: 'okay' }, 'the response shows the committed mood');

  interleaveNext(concurrentMood('challenging', 'red'));
  const tagSave = await upsertDayEntryWithOutcome(user, DAY, { tagIds: ['t1'] });
  assert.deepEqual(await storedDay(client, user), {
    summary: 'day, more words', journal_entry: null, color: 'red',
    status_selections_json: '{"mood":"challenging"}', tag_ids_json: '["t1"]'
  });
  assert.deepEqual(tagSave.value?.statusSelections, { mood: 'challenging' });
  assert.deepEqual((await rereadDay(user))?.statusSelections, { mood: 'challenging' });
});

// ---- T0057: a day is deleted only if it is still empty when the delete runs ----

test('T0057 A1: clearing a day keeps a photo attached while the request was running', async () => {
  const user = 't0057-a1';
  const { client } = await setup(c => attachPhotoDirectly(c, user, 'm1'));
  await insertDay(client, user, { summary: 'one line' });
  const outcome = await upsertDayEntryWithOutcome(user, DAY, { text: '', journalEntry: '', statusSelections: {}, tagIds: [] });

  const links = await client.execute({ sql: 'SELECT media_id FROM day_media WHERE user_id=? AND day_date=?', args: [user, DAY] });
  assert.equal(links.rows.length, 1, 'the photo is still attached to the day');
  const row = await storedDay(client, user);
  assert.ok(row, 'the day that now holds a photo still exists');
  assert.equal(row.summary, '', 'the clear itself was applied');
  assert.equal(outcome.value?.mediaCount, 1, 'the response is the surviving day');
  assert.equal(outcome.value?.text, '');
  assert.equal(outcome.existed, true);
});

test('T0057 A2: clearing a day with only text deletes it and returns no value', async () => {
  const { client } = await setup();
  const user = 't0057-a2';
  await upsertDayEntryWithOutcome(user, DAY, { text: 'one line', statusSelections: { mood: 'great' } });
  const outcome = await upsertDayEntryWithOutcome(user, DAY, { text: '', statusSelections: {} });
  assert.equal(outcome.value, null);
  assert.equal(outcome.existed, true);
  assert.equal(outcome.meaningfulJournalChanged, false);
  assert.equal(await storedDay(client, user), undefined);
});

test('T0057: clearing only the text of a legacy colour-only day keeps it (the colour is its mood)', async () => {
  const { client } = await setup();
  const user = 't0057-legacy';
  await insertDay(client, user, { summary: 'words', color: 'green' });
  const outcome = await upsertDayEntryWithOutcome(user, DAY, { text: '' });
  assert.deepEqual(outcome.value?.statusSelections, { mood: 'great' });
  assert.equal((await storedDay(client, user))?.color, 'green');
});

test('T0057 A3: a journal text written while a clear runs survives', async () => {
  const user = 't0057-a3';
  const { client } = await setup(async (c) => {
    await c.execute({ sql: "UPDATE days SET journal_entry='x' WHERE user_id=? AND date=?", args: [user, DAY] });
  });
  await insertDay(client, user, { summary: 'one line' });
  const outcome = await upsertDayEntryWithOutcome(user, DAY, { text: '' });
  const row = await storedDay(client, user);
  assert.equal(row?.journal_entry, 'x');
  assert.equal(row?.summary, '');
  assert.equal(outcome.value?.journalEntry, 'x');
});

test('T0057 A4: a habit tick saved while a clear runs survives', async () => {
  const user = 't0057-a4';
  const { client } = await setup(async (c) => {
    await c.execute({ sql: 'INSERT INTO day_habits (day_date, habit_id, user_id) VALUES (?, ?, ?)', args: [DAY, 'h1', user] });
  });
  await insertHabit(client, user, 'h1');
  await insertDay(client, user, { summary: 'one line' });
  const outcome = await upsertDayEntryWithOutcome(user, DAY, { text: '', journalEntry: '', statusSelections: {}, tagIds: [] });
  const ticks = await client.execute({ sql: 'SELECT habit_id FROM day_habits WHERE user_id=? AND day_date=?', args: [user, DAY] });
  assert.equal(ticks.rows.length, 1, 'the tick is kept');
  assert.ok(await storedDay(client, user), 'its day is kept');
  assert.deepEqual(outcome.value?.completedHabits, ['h1']);
});

test('T0057: a clear that sends completedHabits [] removes ticks and deletes the day', async () => {
  const { client } = await setup();
  const user = 't0057-habits';
  await insertHabit(client, user, 'h1');
  await upsertDayEntryWithOutcome(user, DAY, { text: 'x', completedHabits: ['h1'] });
  const outcome = await upsertDayEntryWithOutcome(user, DAY, { text: '', completedHabits: [] });
  assert.equal(outcome.value, null);
  assert.equal(await storedDay(client, user), undefined);
});

test('T0057 A5: a photo attach never fails because a clear removed its day mid-request', async () => {
  const user = 't0057-a5';
  // The clear lands after attach's reads and before its link batch: in the old code the
  // day had been created in a separate step by then, so the link hit a missing day.
  const { client, batches } = await setup(async (c) => {
    await c.execute({ sql: 'DELETE FROM days WHERE user_id=? AND date=?', args: [user, DAY] });
  });
  for (const [id, role, pathname, bytes] of [
    ['o', 'original', `users/${user}/media/m1/original.jpg`, 10],
    ['p', 'preview', `users/${user}/media/m1/thumb.webp`, 5]
  ] as const) {
    await client.execute({
      sql: `INSERT INTO media_storage_objects (id, user_id, pathname, media_id, role, byte_size, status, created_at, updated_at)
        VALUES (?, ?, ?, 'm1', ?, ?, 'stored', ?, ?)`,
      args: [id, user, pathname, role, bytes, NOW, NOW]
    });
  }
  await insertDay(client, user, { summary: 'one line' });

  await attachMediaToDay(user, DAY, mediaInput(user, 'm1'));

  assert.equal(batches.length, 1, 'day creation and the link commit in one batch');
  assert.match(batches[0]![0]!.sql, /insert into "days"/i);
  const links = await client.execute({ sql: 'SELECT media_id FROM day_media WHERE user_id=? AND day_date=?', args: [user, DAY] });
  assert.equal(links.rows.length, 1);
  assert.deepEqual(await storedDay(client, user), {
    summary: '', journal_entry: null, color: 'neutral', status_selections_json: null, tag_ids_json: null
  });
});

// ---- T0056 A6: the save response is the committed row ----

test('T0056 A6: a tags-only save returns journal text another device committed meanwhile', async () => {
  const user = 't0056-a6';
  const { client } = await setup(async (c) => {
    await c.execute({ sql: "UPDATE days SET journal_entry='other device' WHERE user_id=? AND date=?", args: [user, DAY] });
  });
  await insertDay(client, user, { summary: 'one line', journal_entry: 'old' });
  const outcome = await upsertDayEntryWithOutcome(user, DAY, { tagIds: ['t1'] });
  assert.equal(outcome.value?.journalEntry, 'other device');
  assert.deepEqual(outcome.value?.tagIds, ['t1']);
  assert.equal((await storedDay(client, user))?.journal_entry, 'other device');
});

test('a normal save round-trips and matches a later read', async () => {
  const { client } = await setup();
  const user = 'round-trip';
  await insertHabit(client, user, 'h1');
  const outcome = await upsertDayEntryWithOutcome(user, DAY, {
    text: '  a day  ', journalEntry: '<p>long</p>', statusSelections: { mood: 'okay' }, tagIds: ['t1', 't2'],
    completedHabits: ['h1', 'unknown']
  });
  assert.equal(outcome.existed, false);
  assert.equal(outcome.meaningfulJournalChanged, true);
  assert.equal(outcome.value?.text, 'a day');
  assert.equal(outcome.value?.journalEntry, '<p>long</p>');
  assert.equal(outcome.value?.color, 'yellow');
  assert.deepEqual(outcome.value?.completedHabits, ['h1']);
  assert.equal(outcome.value?.mediaCount, 0);
  assert.deepEqual(outcome.value, await rereadDay(user));
});

// ---- T0056: what a journal editor sends (app/utils/journalSaveTracker.ts, lib/domain/journal.ts) ----

const fields = (value: Parameters<typeof journalDayFields>[0]) => journalDayFields(value);

test('T0056 A2: nothing changed sends nothing; one changed field sends only that field', () => {
  const tracker = createJournalSaveTracker();
  const loaded = fields({ text: 'a', journalEntry: '<p>long</p>', statusSelections: { mood: 'great' }, tagIds: ['t1'] });
  tracker.reset(loaded);
  assert.equal(tracker.begin(loaded), null);
  const save = tracker.begin({ ...loaded, tagIds: ['t1', 't2'] });
  assert.deepEqual(save?.patch, { tagIds: ['t1', 't2'] });
});

test('T0056 A1: a stale editor that changes a tag never sends the journal text it still holds', () => {
  const tracker = createJournalSaveTracker();
  // The editor loaded the day before another device wrote the journal text; the cache refreshing does not reset it.
  const loaded = fields({ text: '', journalEntry: '', tagIds: [] });
  tracker.reset(loaded);
  const save = tracker.begin({ ...loaded, tagIds: ['t1'] });
  assert.deepEqual(save?.patch, { tagIds: ['t1'] });
  assert.equal('journalEntry' in (save?.patch ?? {}), false);
});

test('T0056 A3: clearing a field on purpose sends it with its empty value', () => {
  const tracker = createJournalSaveTracker();
  const loaded = fields({ text: 'a', journalEntry: '<p>x</p>', statusSelections: { mood: 'okay' }, tagIds: ['t1'] });
  tracker.reset(loaded);
  assert.deepEqual(tracker.begin(fields(null))?.patch, { text: '', journalEntry: '', statusSelections: {}, tagIds: [] });
});

test('T0056 A4: an edit during an in-flight save is sent next, and one that undoes the in-flight value too', () => {
  const tracker = createJournalSaveTracker();
  const loaded = fields({ text: 'a' });
  tracker.reset(loaded);
  const first = tracker.begin({ ...loaded, text: 'ab' });
  assert.deepEqual(first?.patch, { text: 'ab' });
  // Typed more while the first save runs: only the new value goes, once.
  const second = tracker.begin({ ...loaded, text: 'abc' });
  assert.deepEqual(second?.patch, { text: 'abc' });
  assert.equal(tracker.begin({ ...loaded, text: 'abc' }), null);
  // Undo back to the original while both are in flight: the original must be sent, or 'abc' would stick.
  const undo = tracker.begin(loaded);
  assert.deepEqual(undo?.patch, { text: 'a' });
  first!.confirm(); second!.confirm(); undo!.confirm();
  assert.equal(tracker.begin(loaded), null);
});

test('T0056 A4: a failed save keeps its fields unsent, and the next save carries them with later edits', () => {
  const tracker = createJournalSaveTracker();
  const loaded = fields({ text: 'a', tagIds: [] });
  tracker.reset(loaded);
  const failed = tracker.begin({ ...loaded, text: 'b' });
  failed!.fail();
  const next = tracker.begin({ ...loaded, text: 'b', tagIds: ['t1'] });
  assert.deepEqual(next?.patch, { text: 'b', tagIds: ['t1'] });
});

test('T0056: an answer for the previous day never moves the new day\'s baseline', () => {
  const tracker = createJournalSaveTracker();
  tracker.reset(fields({ text: 'day one' }));
  const old = tracker.begin(fields({ text: 'day one edited' }));
  tracker.reset(fields({ text: 'day two' }));
  old!.confirm();
  assert.deepEqual(tracker.begin(fields({ text: 'day one edited' }))?.patch, { text: 'day one edited' });
});

test('T0056 A5: text handed over unsaved from Today is pending against the confirmed day', () => {
  const tracker = createJournalSaveTracker();
  const confirmed = fields({ text: 'saved', statusSelections: {}, journalEntry: '<p>long</p>', tagIds: ['t1'] });
  tracker.reset(confirmed);
  const handedOver = fields({ text: 'typed on Today', statusSelections: { mood: 'great' }, journalEntry: '<p>long</p>', tagIds: ['t1'] });
  assert.equal(tracker.hasPending(handedOver), true);
  const save = tracker.begin({ ...handedOver, tagIds: ['t1', 't2'] });
  assert.deepEqual(save?.patch, { text: 'typed on Today', statusSelections: { mood: 'great' }, tagIds: ['t1', 't2'] });
});

test('T0056: Today sends only summary and statuses, whatever else it holds', () => {
  const base = fields({ text: 'a', statusSelections: { mood: 'okay' } });
  const draft = fields({ text: 'a', statusSelections: {}, journalEntry: '<p>stale</p>', tagIds: ['x'] });
  assert.deepEqual(changedJournalDayFields(base, draft, ['text', 'statusSelections']), { statusSelections: {} });
});

test('T0056: status order and a legacy colour-only mood compare as equal values', () => {
  assert.deepEqual(changedJournalDayFields(
    fields({ statusSelections: { a: '1', mood: 'great' } }),
    fields({ statusSelections: { mood: 'great', a: '1' } })
  ), {});
  assert.deepEqual(changedJournalDayFields(fields({ color: 'green' }), fields({ statusSelections: { mood: 'great' } })), {});
});

// ---- T0058: unsaved journal text kept on the device (app/utils/journalDraftStore.ts) ----
function memoryStorage(options: { failWrites?: boolean } = {}) {
  const map = new Map<string, string>();
  return {
    map,
    get length() { return map.size; },
    key: (index: number) => [...map.keys()][index] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (options.failWrites) throw new Error('QuotaExceededError');
      map.set(key, value);
    },
    removeItem: (key: string) => { map.delete(key); }
  };
}

test('T0058 A3: a draft belongs to one account and one day', () => {
  const storage = memoryStorage();
  const baseline = fields({ text: '' });
  assert.equal(writeJournalDraft({ userId: 'u1', dateKey: DAY, revision: 1, baseline, draft: fields({ text: 'offline words' }) }, storage), 'stored');
  assert.equal(readJournalDraft('u1', DAY, storage)?.draft.text, 'offline words');
  assert.equal(readJournalDraft('u2', DAY, storage), null);
  assert.equal(readJournalDraft('u1', '2026-11-11', storage), null);
  assert.equal(hasJournalDrafts('u1', storage), true);
  assert.equal(hasJournalDrafts('u2', storage), false);
  // Account deletion on the device removes every key that contains the account id.
  assert.ok([...storage.map.keys()].every(key => key.includes('u1')));
});

test('T0058 A5: a confirmed save removes only the revision it sent; newer edits stay with a moved baseline', () => {
  const storage = memoryStorage();
  const baseline = fields({ text: '' });
  writeJournalDraft({ userId: 'u1', dateKey: DAY, revision: 3, baseline, draft: fields({ text: 'abc' }) }, storage);
  // The save of revision 2 ('ab') confirms after revision 3 was stored.
  settleJournalDraft({ userId: 'u1', dateKey: DAY, revision: 2, confirmed: fields({ text: 'ab' }) }, storage);
  const kept = readJournalDraft('u1', DAY, storage);
  assert.equal(kept?.draft.text, 'abc');
  assert.equal(kept?.baseline.text, 'ab');
  settleJournalDraft({ userId: 'u1', dateKey: DAY, revision: 3, confirmed: fields({ text: 'abc' }) }, storage);
  assert.equal(readJournalDraft('u1', DAY, storage), null);
});

test('T0058 A6: a draft the device cannot store is reported, never skipped silently', () => {
  const result = writeJournalDraft(
    { userId: 'u1', dateKey: DAY, revision: 1, baseline: fields(null), draft: fields({ text: 'words' }) },
    memoryStorage({ failWrites: true })
  );
  assert.equal(result, 'unavailable');
  assert.equal(writeJournalDraft(
    { userId: 'u1', dateKey: DAY, revision: 1, baseline: fields(null), draft: fields({ text: 'x'.repeat(1_100_000) }) },
    memoryStorage()
  ), 'too_large');
  assert.equal(writeJournalDraft(
    { userId: 'u1', dateKey: DAY, revision: 1, baseline: fields(null), draft: fields({ text: 'words' }) }, null
  ), 'unavailable');
});

test('T0058 A9: on restore, a field changed on another device keeps the server value and the edit is dropped', () => {
  const stored = {
    v: 1 as const, userId: 'u1', dateKey: DAY, revision: 4,
    baseline: fields({ text: 'old', journalEntry: '<p>old</p>', tagIds: [] }),
    draft: fields({ text: 'phone summary', journalEntry: '<p>phone text</p>', tagIds: ['t1'] })
  };
  // The laptop rewrote the journal text meanwhile; summary and tags are untouched on the server.
  const server = fields({ text: 'old', journalEntry: '<p>laptop text</p>', tagIds: [] });
  const { apply, dropped } = restoreJournalDraft(stored, server);
  assert.deepEqual(apply, { text: 'phone summary', tagIds: ['t1'] });
  assert.deepEqual(dropped, { journalEntry: '<p>phone text</p>' });
});

test('T0058: an edit the server already holds is neither re-applied nor reported as dropped', () => {
  const stored = {
    v: 1 as const, userId: 'u1', dateKey: DAY, revision: 2,
    baseline: fields({ text: 'old' }), draft: fields({ text: 'saved already' })
  };
  assert.deepEqual(restoreJournalDraft(stored, fields({ text: 'saved already' })), { apply: {}, dropped: {} });
});

test('T0058: a draft with nothing unsaved removes its record', () => {
  const storage = memoryStorage();
  writeJournalDraft({ userId: 'u1', dateKey: DAY, revision: 1, baseline: fields(null), draft: fields({ text: 'a' }) }, storage);
  writeJournalDraft({ userId: 'u1', dateKey: DAY, revision: 2, baseline: fields(null), draft: fields(null) }, storage);
  assert.equal(readJournalDraft('u1', DAY, storage), null);
});

// ---- Completion review r20261116083331-9dr ----
test('review F1: a restored summary sends only the summary and keeps the newer body from the server', () => {
  const stored = {
    v: 1 as const, userId: 'u1', dateKey: DAY, revision: 2,
    baseline: fields({ text: 'old summary', journalEntry: '<p>old journal</p>' }),
    draft: fields({ text: 'offline summary', journalEntry: '<p>old journal</p>' })
  };
  // The phone opened the day from an older cached copy; the laptop has since rewritten the body.
  const loaded = fields({ text: 'old summary', journalEntry: '<p>old journal</p>' });
  const server = fields({ text: 'old summary', journalEntry: '<p>newer journal from the laptop</p>' });
  const { apply } = restoreJournalDraft(stored, loaded);
  const current = { ...loaded, ...apply };
  const { fields: editor, dropped } = reconcileRestoredDraft({ stored, loaded, applied: apply, current, server });
  assert.equal(editor.journalEntry, '<p>newer journal from the laptop</p>');
  assert.equal(editor.text, 'offline summary');
  assert.deepEqual(dropped, {});
  const tracker = createJournalSaveTracker();
  tracker.reset(server);
  assert.deepEqual(tracker.begin(editor)?.patch, { text: 'offline summary' });
});

test('review F1: an edit made after the restore stands; a restored edit the server overrode is reported', () => {
  const stored = {
    v: 1 as const, userId: 'u1', dateKey: DAY, revision: 2,
    baseline: fields({ text: 'old', tagIds: [] }), draft: fields({ text: 'offline', tagIds: ['t1'] })
  };
  const loaded = fields({ text: 'old', tagIds: [] });
  const server = fields({ text: 'laptop', tagIds: [] });
  const { apply } = restoreJournalDraft(stored, loaded);
  const current = { ...loaded, ...apply, tagIds: ['t1', 't2'] };
  const { fields: editor, dropped } = reconcileRestoredDraft({ stored, loaded, applied: apply, current, server });
  assert.equal(editor.text, 'laptop');
  assert.deepEqual(editor.tagIds, ['t1', 't2']);
  assert.deepEqual(dropped, { text: 'offline' });
});

test('review F2: a saved trailing space is not mistaken for another device\'s change', () => {
  const storage = memoryStorage();
  const tracker = createJournalSaveTracker();
  tracker.reset(fields({ text: '' }));
  const first = tracker.begin(fields({ text: 'first ' }));
  first!.confirm();
  // Offline after that save: the continuation is stored against the confirmed baseline.
  writeJournalDraft({ userId: 'u1', dateKey: DAY, revision: 2, baseline: tracker.confirmed(), draft: fields({ text: 'first next' }) }, storage);
  const stored = readJournalDraft('u1', DAY, storage)!;
  // The server stores the first save trimmed.
  const { apply, dropped } = restoreJournalDraft(stored, fields({ text: 'first' }));
  assert.deepEqual(apply, { text: 'first next' });
  assert.deepEqual(dropped, {});
});

test('review F3: a failed save followed by a successful one still sends a later undo', () => {
  const tracker = createJournalSaveTracker();
  tracker.reset(fields({ text: 'a' }));
  const first = tracker.begin(fields({ text: 'b' }));
  const second = tracker.begin(fields({ text: 'c' }));
  first!.fail();
  second!.confirm();
  assert.deepEqual(tracker.begin(fields({ text: 'a' }))?.patch, { text: 'a' });
});

test('review F3: a failed save\'s other fields stay unsent while a later save is in flight', () => {
  const tracker = createJournalSaveTracker();
  tracker.reset(fields({ text: 'a', tagIds: [] }));
  const first = tracker.begin(fields({ text: 'a', tagIds: ['t1'] }));
  const second = tracker.begin(fields({ text: 'b', tagIds: ['t1'] }));
  assert.deepEqual(second?.patch, { text: 'b' });
  first!.fail();
  second!.confirm();
  assert.deepEqual(tracker.begin(fields({ text: 'b', tagIds: ['t1'] }))?.patch, { tagIds: ['t1'] });
});
