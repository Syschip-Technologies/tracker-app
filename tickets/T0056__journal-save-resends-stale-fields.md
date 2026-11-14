# Ticket T0056 — A journal save from a stale device erases text written on another device

Type: ui
Created: 2026-11-14 18:40

## Status

_As of 2026-11-14._ **Not started. Found by the pre-launch review (`_ops/research/2026-11-14-prelaunch-review.md`, finding 2). Severity: high.**

Every journal editor sends all of a day's fields on each save, including the ones the user did not touch. The server overwrites whatever it receives. A phone that still shows an older copy of a day therefore wipes text written on another device as soon as the user changes anything on that day, even a tag.

This is worse than K32 records. K32 covers two devices editing the same field at once. Here one device changes a different field, minutes or hours later, and the other device's writing is gone with no history.

Verified by reading the code path (below). Not reproduced in a browser.

**Decisions needed:** browser verification mode for this ticket (proposed: runtime).

## User Summary

- Someone writes a long entry on the laptop, then picks up the phone, where the same day is still open, and taps a mood or tag. The long entry disappears on every device.
- After this ticket, a save sends only what the user changed, so it cannot undo other fields.

## Worker Instructions

### Scope

- In: the three places that build a day save: the mobile entry editor, the web journal modal and the Today quick journal.
- Out:
  - A revision check on the day row (K32). Two devices editing the same field stay last-write-wins.
  - Server changes. `upsertDayEntryWithOutcome` already updates only the fields it receives.
  - Local draft storage (T0058).

### Decisions and dependencies

- Open: browser verification — runtime proposed — developer.
- Settled: the server contract stays as it is (`server/db/repositories/appData.ts:567-581`, "Only fields present in the patch are overwritten").
- Order: before T0058, which edits the same mobile component. Independent of T0057.

### Owners and contracts

- `app/components/mobile/journal/MobileJournalEntryModal.vue`: `draftPatch` (line 358), `syncFromEntry` (383-400), the open/date watcher (418-437).
- `app/components/journal/JournalModal.vue`: `emitSaveIfChanged` (686-702).
- `app/pages/app/index.vue`: `persistQuickJournal` (575-600).
- `server/db/repositories/appData.ts` `upsertDayEntryWithOutcome`: unchanged.

### Evidence

1. **Server:** `appData.ts:569-581` sets `text`, `journalEntry`, `statusSelectionsJson` and `tagIdsJson` only when that key is present in the patch.
2. **Mobile editor always sends all four:** `MobileJournalEntryModal.vue:358`
   `const draftPatch = () => ({ text: summary.value, journalEntry: journalEntry.value, statusSelections: {...}, tagIds: [...] })`.
3. **Its draft is copied from the cached day only when the editor opens:** `syncFromEntry` (383-400) runs from the watcher at 418-437, whose source is `{ open, dateKey, loading, example }`. Nothing watches `props.entry`, so a background refresh never reaches an open editor.
4. **Today quick journal resends the cached long entry:** `app/pages/app/index.vue:584-588`
   `await upsertDay(dateKey, { text: next.text, journalEntry: current.journalEntry, statusSelections: … })`.
5. **Web modal sends all four:** `JournalModal.vue:696-701`. It re-syncs from the entry at line 2260; that path was not traced.

**Triggering input (mobile):**
1. Phone: open today's entry (journal text empty). Send the app to the background with the editor open.
2. Laptop: write the day's journal text. It saves.
3. Phone: return to the app and tap a tag. The autosave sends `{"text":"","journalEntry":"","statusSelections":{},"tagIds":["t1"]}`.
4. The server sets `journal_entry` to NULL. The laptop's text is gone, and the next export no longer contains it.

### Acceptance criteria

- [ ] A1: Given a day whose journal text changed on the server after an editor loaded it, when the user changes only a tag, status or summary in that editor, then the request body does not contain `journalEntry`, and the server text is unchanged.
- [ ] A2: A save sends exactly the fields that differ from the entry the draft was last loaded from or last saved as. Changing nothing sends no request.
- [ ] A3: Clearing a field on purpose still clears it: the cleared field is in the patch with its empty value.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A2, A3 | Unit test of the new helper: equal base and draft give `{}`; one changed field gives only that key; a cleared field gives that key with `''`, `{}` or `[]` | Pending |
| A1 | Two sessions of one account: reproduce the steps above and read the PUT body in the network panel; then read the day in the other session | Pending |

### Proposed fix

1. Add one pure helper, for example `changedDayFields(base, draft)` in `lib/domain/journal.ts`. It returns only the keys among `text`, `journalEntry`, `statusSelections` and `tagIds` whose normalised value differs.
2. **Mobile editor:** keep a `baseline` object. Set it in `syncFromEntry` and after each successful save. `draftPatch` becomes `changedDayFields(baseline, draft)`. Skip the save when it is empty.
3. **Web modal:** in `emitSaveIfChanged`, send `changedDayFields(props.entry, draft)` instead of all four fields.
4. **Today:** delete `journalEntry: current.journalEntry` at `index.vue:586`. Today never edits that field.

**Alternatives rejected:**
- A server revision check with a conflict message: the right long-term fix (K32), but it needs a schema change and conflict screens. Without this ticket it would also turn every stale tag tap into a conflict.
- Re-syncing an open editor from every refresh: it can overwrite what the user is typing.

**What this leaves:** two devices changing the same field; the later save wins (K32).

**Size:** small, half a day. One helper, three call sites, one unit test.
