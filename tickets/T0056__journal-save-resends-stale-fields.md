# Ticket T0056 — A journal save from a stale device erases text written on another device

Type: ui
Created: 2026-11-14 18:40

## Status

_As of 2026-11-16._ **Not started. Found by the pre-launch review (`_ops/research/2026-11-14-prelaunch-review.md`, finding 2); fix revised after Astra's review (2026-11-16). Severity: high. Blocks the beta.**

Every journal editor sends all of a day's fields on each save, including the ones the user did not touch. The server overwrites whatever it receives. A phone or browser tab that still shows an older copy of a day therefore wipes text written on another device as soon as the user changes anything on that day, even a tag.

This is worse than K32 records. K32 covers two devices editing the same field at once. Here one device changes a different field, minutes or hours later, and the other device's writing is gone with no history.

Verified by reading the code path (below). Not reproduced in a browser.

**Size:** medium, 1–2 days. A diff helper alone is not enough; each editor needs a confirmed baseline and a save acknowledgement.

**Decisions needed:** browser verification mode (proposed: runtime).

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

- [ ] A1: Given a day whose journal text changed on the server after an editor loaded it, when the user changes only a tag, status or summary in that editor, then the request does not contain `journalEntry`, and the server text is unchanged. This holds for the mobile editor, the web modal and Today.
- [ ] A2: A save sends exactly the fields that differ from the editor's confirmed baseline. Changing nothing sends no request.
- [ ] A3: Clearing a field on purpose sends that field with its empty value.
- [ ] A4: Edits made while a save is in flight are sent afterwards, including an edit that reverts the in-flight value. A failure keeps the baseline and every pending change.
- [ ] A5: Text and statuses changed on Today and then opened in the journal modal are still saved from the modal.
- [ ] A6: The save response reflects the committed row, so the client cache does not take a stale value for a field another device changed.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A2, A3, A4 | Component or composable tests:<br>• stale prop refresh<br>• an edit during an outstanding save<br>• a revert during that save<br>• a failure, then an edit to another field<br>• an explicit clear | Pending |
| A5 | Test or browser check of the Today → modal handoff: change summary and mood on Today, open details, change a tag; the PUT carries summary, statuses and tags | Pending |
| A6 | Repository test: interleave an update of `journal_entry` before the save batch; the returned `journalEntry` is the committed one | Pending |
| A1 | Two sessions of one account, the triggering steps above, PUT body read in the network panel | Pending |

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
