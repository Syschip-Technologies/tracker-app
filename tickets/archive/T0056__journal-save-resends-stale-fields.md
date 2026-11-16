# Ticket T0056 — A journal save from a stale device erases text written on another device

Type: ui
Created: 2026-11-14 18:40

## Status

_As of 2026-11-16._ **Done (commits 9eba95cfc and the T0058 commit, slot w2, not yet landed).** Every journal editor now sends only the fields changed since its confirmed baseline:
- The mobile editor and the web modal share `app/utils/journalSaveTracker.ts`. The web modal now learns whether a save succeeded through a `saveEntry` callback.
- Today sends only the summary and statuses, and passes its baseline to the journal modal (`baseEntry`).
- The server's save response is built from the committed row.

Evidence:
- `pnpm -s test:day-writes`: the T0056 tests (stale editor, edits and undo during a save, failure, explicit clear, Today, handoff, committed response) pass.
- Browser check on the w2 dev server (29/29; 28/28 twice before the reconnect check was added): the web modal and Today never resend another device's journal text, and an undo during an in-flight save reaches the server.

Still open: two devices editing the **same** field remain last-write-wins (K32).

## User Summary

- Someone writes a long entry on the laptop, then picks up the phone, where the same day is still open, and taps a mood or tag. The long entry disappears on every device.
- After this ticket, a save sends only what the user changed since the editor last loaded or saved, so it cannot undo other fields.

## Worker Instructions

### Scope

- In:
  - The mobile entry editor, the web journal modal and the Today quick journal, including Today's midnight rollover and reset.
  - The Today-to-modal handoff.
  - The server's save response.
- Out:
  - A revision check on the day row (K32). Two devices editing the **same** field stay last-write-wins.
  - Local draft storage (T0058).
  - The clear-day race (T0057).

### Decisions and dependencies

- Open: browser verification — runtime proposed — developer.
- Settled: the server keeps updating only the fields present in a patch (`server/db/repositories/appData.ts:567-581`).
- Order: before T0058, which edits the same mobile component. Do it together with T0057 and T0060, which change the same server function.

### Owners and contracts

- `app/components/mobile/journal/MobileJournalEntryModal.vue`: `draftPatch` (358), `persistDraft` (360-374), `syncFromEntry` (383-400), the open/date watcher (418-437).
- `app/components/journal/JournalModal.vue`: `emitSaveIfChanged` (686-702), the entry watcher (2259-2267). The modal emits `save`; it has no success or failure acknowledgement.
- `app/pages/app/journal.vue`:
  - `saveModalPatch` (1083-1110) catches failures and does not propagate them.
  - `modalEntry` (304-330) merges Today's unsaved draft into the `entry` prop.
- `app/pages/app/index.vue`:
  - `saveRolledOverDraft` (554-570) and `persistQuickJournal` (575-600).
  - `openJournalDetails` (636-650) hands Today's unsaved draft to the modal.
- `server/db/repositories/appData.ts` `upsertDayEntryWithOutcome`: builds its response (599-615) from the pre-write read for unpatched fields.

### Evidence

1. **Server:** `appData.ts:569-581` sets `text`, `journalEntry`, `statusSelectionsJson` and `tagIdsJson` only when that key is present.
2. **Mobile always sends all four** (`MobileJournalEntryModal.vue:358`), from a draft copied from the cache only when the editor opens. The watcher at 418-437 watches `{ open, dateKey, loading, example }`, not `props.entry`.
3. **Web modal always sends all four** (`JournalModal.vue:696-701`). Its entry watcher (2259-2267) re-syncs only when the entry first arrives (`!previous && entry`), and never after the user has typed.
4. **Today resends the cached long entry and summary:** `index.vue:584-588` sends `{ text: next.text, journalEntry: current.journalEntry, statusSelections }`. A mood tap on Today therefore also resends a stale summary.
5. **Handoff:** `openJournalDetails` (`index.vue:640-648`) stores Today's unsaved summary and statuses. `modalEntry` (`journal.vue:317-330`) presents them to the modal as if they were the saved entry.
6. **Response:** for fields not in the patch, the response uses values from the read before the write (`appData.ts:497-500`, `599-615`). A concurrent change can survive in D1 but be replaced in the client's cache by this stale response.

**Triggering input (mobile):**
1. Phone: open today's entry, with the journal text empty. Send the app to the background with the editor open.
2. Laptop: write the day's journal text. It saves.
3. Phone: return to the app and tap a tag. The autosave sends `{"text":"","journalEntry":"","statusSelections":{},"tagIds":["t1"]}`.
4. The server sets `journal_entry` to NULL. The laptop's text is gone.

### Acceptance criteria

- [x] A1: Given a day whose journal text changed on the server after an editor loaded it, when the user changes only a tag, status or summary in that editor, then the request does not contain `journalEntry`, and the server text is unchanged. This holds for the mobile editor, the web modal and Today.
- [x] A2: A save sends exactly the fields that differ from the editor's confirmed baseline. Changing nothing sends no request.
- [x] A3: Clearing a field on purpose sends that field with its empty value.
- [x] A4: Edits made while a save is in flight are sent afterwards, including an edit that reverts the in-flight value. A failure keeps the baseline and every pending change.
- [x] A5: Text and statuses changed on Today and then opened in the journal modal are still saved from the modal.
- [x] A6: The save response reflects the committed row, so the client cache does not take a stale value for a field another device changed.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A2, A3, A4 | Component or composable tests:<br>• stale prop refresh<br>• an edit during an outstanding save<br>• a revert during that save<br>• a failure, then an edit to another field<br>• an explicit clear | Passed 2026-11-16: `tests/day-writes.test.ts` "T0056 A1"–"T0056 A5" tracker tests and the Today/normalisation cases |
| A5 | Test or browser check of the Today → modal handoff: change summary and mood on Today, open details, change a tag; the PUT carries summary, statuses and tags | Passed 2026-11-16: "T0056 A5" (handoff text is pending against the confirmed day); the modal schedules a save for it on open |
| A6 | Repository test: interleave an update of `journal_entry` before the save batch; the returned `journalEntry` is the committed one | Passed 2026-11-16: "T0056 A6" (tags-only save returns the other device's committed journal text) |
| A1 | Two sessions of one account, the triggering steps above, PUT body read in the network panel | Passed 2026-11-16, runtime check `_ops/artifacts/prelaunch-review/verify-journal.mjs` on the w2 dev server, scratch account, 28/28 twice, then 29/29 with the reconnect check: web modal PUT body `{"text":…}` only and the laptop's journal text survives; Today PUT bodies carry no `journalEntry` and the long entry survives; mobile restore leaves the other device's long entry untouched |

### Proposed fix

1. **Shared helper.** Add a pure `changedDayFields(baseline, draft)` to `lib/domain/journal.ts`. It returns only the keys among `text`, `journalEntry`, `statusSelections` and `tagIds` whose normalised value differs.
2. **Baseline rules**, the same in each editor:
   - Set the baseline to a normalised, independent copy when **confirmed** data initialises the draft.
   - Before sending, capture the patch and the draft revision.
   - On success, apply **only the submitted values** to the baseline. Never copy whatever the user has typed since.
   - Then recompute; send again if anything still differs.
   - On failure, keep the baseline and the pending changes.
   - When a recomputed patch is empty, mark the revision as saved so the drain loop in `prepareForDateChange` ends.
3. **Mobile:** apply the rules inside the existing `persistDraft` serialisation.
4. **Web:**
   - Change `save` from a fire-and-forget event to a promise callback prop, like mobile's `saveEntry`, so the modal knows when a save succeeded.
   - `saveModalPatch` keeps its Retry toast but rethrows to the modal.
5. **Today:**
   - Keep a baseline for summary and statuses and send only what changed.
   - Never send `journalEntry`.
   - Cover the rollover save (554-570) and reset the same way.
6. **Handoff:** the journal-details draft carries the confirmed baseline and the dirty fields. The modal starts from that baseline with those fields already dirty, so they are still sent.
7. **Server response:** after the batch in `upsertDayEntryWithOutcome`, re-read the day row and build the response from it. One extra read per save.

**Alternatives rejected:**
- `changedDayFields(props.entry, draft)` without a baseline (the first draft of this ticket). When the prop refreshes under an editor that still holds older text, the old text looks like an edit and is sent back.
- A server revision check with a conflict screen: the long-term fix (K32). It needs a schema change and conflict UI.
- Re-syncing an open editor from every refresh: it can overwrite what the user is typing.

**What this leaves:** two devices changing the same field; the later save wins (K32).
