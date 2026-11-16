# Ticket T0057 — Clearing a day can delete a photo attached at the same moment

Type: api
Created: 2026-11-14 18:40

## Status

_As of 2026-11-16._ **Done (commit 9eba95cfc, slot w2, not yet landed).** A day is deleted only if it is still empty in the same batch that applies the clear, so a photo, habit tick or other field saved meanwhile keeps its day. A photo upload now creates its day in the same batch as its link, so a clear can no longer make the upload fail. One definition of an empty day (`buildEmptyDayDeleteStatement`, `server/db/repositories/media.ts`) serves both paths. Evidence: `pnpm -s test:day-writes` (T0057 A1–A5 and a plain clear) passes; account-data, notification-retention, media-upload, billing and security-privacy suites unchanged and passing.

Behaviour a client can notice: a clearing save can now answer 200 with the surviving day instead of 204.

## User Summary

- Someone removes the last word from a day while a photo for that day finishes uploading, from the same phone or from a second device. The photo vanishes.
- After this ticket, a day is deleted only if it is still empty at the moment of deletion.

## Worker Instructions

### Scope

- In:
  - The "day became empty" branch of `upsertDayEntryWithOutcome`.
  - Day creation in `attachMediaToDay`: move it into the same batch as the link.
- Out:
  - A revision check on day rows (K32).
  - Client changes.

### Decisions and dependencies

- Settled: reuse the emptiness condition that `maybeDeleteEmptyDay` already uses (`server/db/repositories/media.ts:256-267`), so there is one definition of an empty day.
- Settled (Astra, 2026-11-16): the clear path writes colour and statuses by T0060's rule. Do not force `color='neutral'`: an old colour-only row still has a mood.
- Order: together with T0056 and T0060, which change the same server function.

### Owners and contracts

- `server/db/repositories/appData.ts` `upsertDayEntryWithOutcome`: reads at 465-478, `hasContent` at 528-534, the unconditional delete at 539-547.
- `server/db/repositories/media.ts`: `attachMediaToDay` commits its link at 234-241; `maybeDeleteEmptyDay` at 256-267.
- `lib/database/schemaDefinition.ts:411`: `day_media` has `FOREIGN KEY (user_id, day_date) REFERENCES days … ON DELETE CASCADE`.
- `server/db/repositories/usage.ts:629-660` `reconcileUnreferencedMedia`, run daily at 03:00 UTC by `server/utils/scheduledWork.ts` `runScheduledHour`: marks stored media with no link for deletion once it is an hour old.

### Evidence

**Path:**
1. Request A (`PUT /api/day/2026-11-10`, body `{"text":"","journalEntry":"","statusSelections":{},"tagIds":[]}`) reads the day and finds no media (`appData.ts:465-478`).
2. Request B (`POST /api/day/2026-11-10/media`) commits the `media` row and the `day_media` link (`media.ts:234-241`).
3. Request A computes `hasContent === false` (528-534) and runs `DELETE FROM day_habits …; DELETE FROM days WHERE date=? AND user_id=?` (539-543).
4. The cascade removes the `day_media` link. The `media` row now has no reference.
5. The 03:00 UTC job marks its storage objects `pending_delete`, and the media cleanup deletes the files.

Foreign keys are enforced on D1 (`PRAGMA foreign_keys` returned 1 on preview, 2026-11-14).

**Failing test.** Save as `tests/day-clear-race.test.ts` and run it the way `scripts/test-public-funnel` runs its file. It fails today with `the photo is still attached to the day: 0 !== 1`.

```ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { expectedSchema } from '../lib/database/schemaDefinition';
import * as schema from '../server/db/schema';
import { runNativeD1Batch } from '../lib/database/d1Batch';
import { setDbClientForTesting, setD1BatchExecutorForTesting } from '../server/db/client';
import { upsertDayEntryWithOutcome } from '../server/db/repositories/appData';
import { buildMediaAllocationStatement } from '../server/db/repositories/media';

const USER = 'u1';
const DAY = '2026-11-10';
const NOW = '2026-11-10T10:00:00.000Z';

test('clearing a day must not delete a photo attached while the request was running', async () => {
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

  // A day that holds one line of text and no media.
  await client.execute({
    sql: `INSERT INTO days (user_id, date, summary, color, created_at, updated_at) VALUES (?, ?, 'one line', 'neutral', ?, ?)`,
    args: [USER, DAY, NOW, NOW]
  });

  // The other request (attachMediaToDay): its batch commits after the clearing request has read
  // "no media" and before the clearing request's DELETE runs.
  const attach = buildMediaAllocationStatement(USER, {
    mediaId: 'm1', mediaKind: 'image', originalPathname: `users/${USER}/media/m1/original.jpg`,
    thumbPathname: `users/${USER}/media/m1/thumb.webp`, originalContentType: 'image/jpeg',
    thumbContentType: 'image/webp', originalBytes: 10, thumbBytes: 5, source: 'phone'
  }, NOW);
  let interleaved = false;
  setD1BatchExecutorForTesting(async (statements) => {
    if (!interleaved) {
      interleaved = true;
      await client.execute({ sql: attach.sql, args: attach.params as any });
      await client.execute({
        sql: 'INSERT OR IGNORE INTO day_media (user_id, day_date, media_id, sort_order, created_at) VALUES (?, ?, ?, 0, ?)',
        args: [USER, DAY, 'm1', NOW]
      });
    }
    return runNativeD1Batch(binding, statements);
  });

  await upsertDayEntryWithOutcome(USER, DAY, { text: '', journalEntry: '', statusSelections: {}, tagIds: [] });

  const links = await client.execute({ sql: 'SELECT media_id FROM day_media WHERE user_id=? AND day_date=?', args: [USER, DAY] });
  const day = await client.execute({ sql: 'SELECT date FROM days WHERE user_id=? AND date=?', args: [USER, DAY] });
  assert.equal(links.rows.length, 1, 'the photo is still attached to the day');
  assert.equal(day.rows.length, 1, 'the day that now holds a photo still exists');
});
```

### Acceptance criteria

- [x] A1: The test above passes.
- [x] A2: Given a day with only text and no media, when a save clears the text, then the day row is deleted and the response is 204, as today.
- [x] A3: Given a save that clears only `text`, and another request that sets `journal_entry` in between, the day row survives with that journal text. (A clear that itself sends `journalEntry: ''` still wins over a concurrent write to the same field; that is K32.)
- [x] A4: A habit tick saved between the read and the delete survives.
- [x] A5: A photo attach that interleaves with a day-clearing save never fails because its day disappeared.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1, A3, A4 | The test file, plus cases that interleave an `UPDATE days SET journal_entry='x'` and an `INSERT INTO day_habits` instead of the attach | Passed 2026-11-16: `tests/day-writes.test.ts` "T0057 A1", "T0057 A3", "T0057 A4", plus legacy-colour and `completedHabits: []` cases |
| A2 | A case without interleaving: the row is gone and `value` is `null` | Passed 2026-11-16: "T0057 A2" (row deleted, `value: null`) |
| A5 | A case that runs the clear between the old `ensureDayExists` step and the link batch; after the fix there is no separate step, so check that the link and day commit together | Passed 2026-11-16: "T0057 A5" (one batch, day insert first; attach succeeds after a mid-request delete; failed on the old code with `SQLITE_CONSTRAINT_FOREIGNKEY`) |

### Proposed fix

In `server/db/repositories/appData.ts`, replace the batch at 540-543 with one batch of:

1. `UPDATE days SET …` for the fields present in the patch only: the same `set` object as the upsert at 571-580, with colour and statuses written together by T0060's rule.
2. `DELETE FROM day_habits …`, only when `patch.completedHabits` is an array.
3. The conditional delete from `maybeDeleteEmptyDay`. Move its statement into an exported builder in `media.ts`, for example `emptyDayDeleteStatement(userId, date)`, and use it in both places.

After the batch, read the day row. If it still exists, return it the way a normal save does (T0056 A6 also builds that response from the committed row). If not, return `value: null` as today.

In `attachMediaToDay` (`media.ts:191-242`), replace the separate `ensureDayExists` call with an `INSERT … ON CONFLICT DO NOTHING` into `days` as the first statement of the link batch at 234.

**Alternatives rejected:**
- A revision column on `days` with compare-and-set: larger, and it belongs to K32.
- Wrapping the read and the delete in a transaction: D1 has no interactive transactions; a batch is the only atomic unit.
- Excluding recently unlinked media from the nightly cleanup: it hides the loss for a while but the link is still gone.

**Size:** small to medium, most of a day including the five test cases.
