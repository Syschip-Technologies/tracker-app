# Ticket T0060 — A cleared mood comes back after reload

Type: api
Created: 2026-11-16 10:30

## Status

_As of 2026-11-16._ **Not started. Found while checking Astra's review of T0057 (2026-11-16). Severity: medium. A core journal action does not stick, and nothing tells the user.**

When someone removes the mood from a day that still has text, the save looks fine. On the next load the old mood is back.

The day's mood is stored twice: in the status selections and in an older `color` column. A save updates the statuses but leaves the colour, and reading the day rebuilds the mood from the leftover colour.

Reproduced with a test that fails on the current code (below).

**Decisions needed:** none.

## User Summary

- Someone marks a day "great", later removes the mood, then reopens the app. The day says "great" again.
- After this ticket, clearing or changing a mood sticks.

## Worker Instructions

### Scope

- In: keep `color` and `status_selections_json` consistent on every day write that changes statuses or colour.
- Out:
  - Removing the legacy `color` column.
  - Changing how old colour-only rows are read. They should keep showing their mood.

### Decisions and dependencies

- Settled (Astra, 2026-11-16): colour and mood are one value stored twice. Write them together when a patch changes either one. Leave both untouched when it changes neither, so a concurrent status change on another device is preserved.
- Order: with T0057, which changes the same function. Write the T0057 clear path to the same rule.

### Owners and contracts

- `server/db/repositories/appData.ts` `upsertDayEntryWithOutcome`: the conflict `set` (571-580) writes `color` only when `patch.color` is present.
- `lib/domain/journal.ts`:
  - `normalizeJournalDayMetadata` (345-363): when no mood status is stored, it derives one from `color`.
  - `deriveLegacyColorFromStatusSelections` (320-328).

### Evidence

**Path:**
1. Save `{ text: 'a good day', statusSelections: { mood: 'great' } }`. The new row gets `color='green'` from the derived metadata (`appData.ts:560`).
2. Save `{ text: 'a good day', statusSelections: {} }`. The update writes `status_selections_json = NULL` but not `color`, because `patch.color` is undefined (`:574-577`). No editor sends `color`.
3. Read the day: `normalizeJournalDayMetadata` finds no mood status and applies the legacy `color='green'`, giving `{ mood: 'great' }` (`journal.ts:355-357`).

**Failing test** (fails today: `reread mood; stored row {"color":"green","status_selections_json":null}`, actual `{ mood: 'great' }`, expected `{}`). Run it like `scripts/test-public-funnel`.

```ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { expectedSchema } from '../lib/database/schemaDefinition';
import * as schema from '../server/db/schema';
import { runNativeD1Batch } from '../lib/database/d1Batch';
import { setDbClientForTesting, setD1BatchExecutorForTesting } from '../server/db/client';
import { fetchAppData, upsertDayEntryWithOutcome } from '../server/db/repositories/appData';

test('clearing a mood while the day keeps its text stays cleared', async () => {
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
  setD1BatchExecutorForTesting(statements => runNativeD1Batch(binding, statements));
  await client.execute("INSERT INTO billing_runtime_state (id, environment, policy_version, quota_enforcement_enabled, reminder_dispatch_enabled, updated_at) VALUES (1, 'test', 1, 0, 0, '2026-11-10T00:00:00.000Z')");
  // Same body the editors send: text plus statuses, no color.
  await upsertDayEntryWithOutcome('u1', '2026-11-10', { text: 'a good day', statusSelections: { mood: 'great' } });
  const cleared = await upsertDayEntryWithOutcome('u1', '2026-11-10', { text: 'a good day', statusSelections: {} });
  assert.deepEqual(cleared.value?.statusSelections, {}, 'the save response shows the mood cleared');
  const row = (await client.execute("SELECT color, status_selections_json FROM days WHERE user_id='u1'")).rows[0];
  const reread = await fetchAppData('u1', { from: '2026-11-10', to: '2026-11-10' });
  assert.deepEqual(reread.days[0]?.statusSelections, {}, `reread mood; stored row ${JSON.stringify(row)}`);
});
```

### Acceptance criteria

- [ ] A1: The test above passes.
- [ ] A2: Changing a mood from "great" to "okay" stores `color='yellow'`, and it reads back as "okay".
- [ ] A3: An old row with `color='red'` and no statuses still reads as mood "challenging", and a save that changes only its text leaves both columns as they were.
- [ ] A4: A save that changes only `tagIds` or `text` does not overwrite a mood changed concurrently by another request.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1–A4 | Repository tests in the same file; A4 interleaves an `UPDATE days SET status_selections_json=…` before the save batch | Pending |

### Proposed fix

In the conflict `set` (`appData.ts:571-580`): when `patch.statusSelections !== undefined || patch.color !== undefined`, write **both** `statusSelectionsJson` and `color: metadata.color`. Otherwise write neither. Apply the same rule in T0057's clear path.

**Alternatives rejected:**
- Stop deriving mood from `color` on read: old rows that only have a colour would lose their mood.
- Clients sending `color` with every save: it would undo T0056's "send only what changed".

**Size:** small, about two hours with the tests.
