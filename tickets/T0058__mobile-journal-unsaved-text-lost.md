# Ticket T0058 — Journal text that could not be saved is lost when the app closes

Type: ui
Created: 2026-11-14 18:40

## Status

_As of 2026-11-18._ **Implemented (slot w2, not yet landed); left for testing (owner, 2026-11-18).** Unsaved phone journal text is kept on the device per account and day (`app/utils/journalDraftStore.ts`):
- **Leaving and restoring:** the entry may be left once its text is stored. Reopening the day restores the text and saves it.
- **Newer wins:** before a restored draft's first save, the day is re-read from the server, and any field another device changed keeps that newer value.
- **Retry:** a failed save is retried when the connection returns. An entry the server refuses as too large says so and stops retrying.
- **Sign-out:** warns and keeps the drafts.

Evidence: `pnpm -s test:day-writes` (draft store) passes, and a browser check on the w2 dev server in the phone layout passes 33/33 twice after the completion-review fixes. It covered offline typing, reopening, conflicts, a too-large entry and sign-out.

Known consequence of newer-wins: an offline edit made against an older cached copy of the day is dropped, with the Copy-text toast.

**Left for testing:**
- the offline paths on real phones, including the system ending the app;
- whether to keep the Copy-text toast for a dropped offline edit (implemented as recommended).

## User Summary

- Writing on a train or a flight and then closing the app loses the entry.
- After this ticket, unsaved journal text survives closing the app and is saved when the connection returns.

## Worker Instructions

### Scope

- In: keep the unsaved changes of a journal day on the device, restore them when that day is opened again, and save them.
- Out:
  - A general offline mode (reading without a connection, queued habit ticks, queued uploads).
  - Wiring `useOfflineCaptureQueue`.
  - Conflict screens (K32).

### Decisions and dependencies

- Settled (owner, 2026-11-16): **the newer server value wins.** A restored draft field is applied only if the server's value for that field still equals the draft's stored baseline value. Otherwise that field is dropped and the other fields still apply.
- Implemented, judged in testing (owner, 2026-11-18): never drop a field silently. Show the existing persistent error toast: "Your offline edit for <date> wasn't applied because the entry changed on another device", with a **Copy text** action. It reuses the toast pattern of `journal.vue:1096-1108`, so no new screen. The owner leaned towards no copy, and the reviewer pushed back: without it, offline writing can still vanish without a word.
- Settled (owner, 2026-11-16): at sign-out, warn about unsaved journal text (as for unsynced preferences, `app/composables/useSignOut.ts`). Drafts stay tied to that account on the device and sync when it signs in again. Account deletion removes them.
- Settled (owner, 2026-11-16): **this ticket blocks the external beta** (T0045 stage 4).
- Open: browser verification — runtime proposed — developer.
- Settled: a one-line notice when text is restored. Routine wording.
- Prerequisite: T0056. Restoring a draft must save only the fields the person changed, or a restored draft could overwrite newer text from another device.

### Owners and contracts

- `app/components/mobile/journal/MobileJournalEntryModal.vue`: `persistDraft` (360-374), `scheduleSave` (375-380), `syncFromEntry` (383-400), `prepareForDateChange` (439-447), the failed banner (1326-1334).
- `app/pages/app/journal.vue`: `saveMobileEntry` (1119-1124); the web path `saveModalPatch` (1083-1110) keeps the failed patch in a toast, in memory only.
- `app/composables/useDiaryData.ts` `runUpsertDay`: "Do not persist this optimistic state to storage until the server confirms" (831-833); rollback on failure (890-900). Keep this: the cache must hold confirmed days only.
- `app/utils/accountDeletionClient.ts`: the list of device keys removed on account deletion; add the new key prefix.
- `docs/account-data-ownership.md:9` and `docs/mobile-capacitor.md:50`: both mention offline captures.

### Evidence

1. A failed save sets `saveState = 'failed'` and shows the banner (`MobileJournalEntryModal.vue:368`, `1326`).
2. Closing is refused while the save has failed: `prepareForDateChange` returns `saveState.value !== 'failed'` (447), and `close` returns early on false (451-454).
3. The component never touches device storage: `grep -n "localStorage\|sessionStorage\|Preferences\." app/components/mobile/journal/MobileJournalEntryModal.vue` finds nothing.
4. The journal cache drops the unconfirmed text on failure (`useDiaryData.ts:890-900`) and is written to storage only after a confirmed save (914-923).
5. `useOfflineCaptureQueue` (`app/composables/useMobileNativeContracts.ts:216-302`) has no caller: `grep -rn "useOfflineCaptureQueue" app` finds only its definition.

**Triggering input:** phone in airplane mode → open today → type a paragraph → the banner appears → switch to another app until the system ends this one, or swipe it away → reopen → the day is empty.

### Acceptance criteria

- [x] A1: Given a save that failed or has not finished, when the app is closed and reopened and that day is opened, then the editor shows the unsaved text and saves it once a connection exists.
- [x] A2: The restored text is saved as a change to its own fields only (T0056), and the stored copy is removed after the server confirms it.
- [x] A3: A stored draft belongs to one account and one date. Another account on the same device never sees it, and account deletion on the device removes it.
- [x] A4: The docs no longer say more than the app does about offline captures.
- [x] A5: A save confirmation removes only the stored revision it saved; newer edits stay stored.
- [x] A9: When the server's value of a field differs from the draft's stored baseline, the server value is kept and that draft field is not sent. If the toast is confirmed, it appears with Copy text.
- [x] A10: Sign-out with unsaved journal text warns first. After signing back in to the same account, the text is restored and saved.
- [x] A6: If the device cannot store the draft (storage full, storage unavailable, or the draft is too large), the person is told and the entry stays open. Leaving the entry with a failed save is allowed only once the draft is stored.
- [x] A7: While the entry is open, a failed save is retried when the connection returns, without a tap.
- [x] A8: A draft the server can never accept (the 64 KB request limit, `server/api/day/[date].put.ts:33` → 413) shows a clear message instead of retrying forever.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1, A2 | Mobile shell preview, DevTools network offline: type, reload the page, reopen the day, go online; the text is there and one PUT with only the changed fields succeeds; the storage key is gone afterwards | Passed 2026-11-16, runtime check `_ops/artifacts/prelaunch-review/verify-journal.mjs` on the w2 dev server, scratch account, 28/28 twice, then 29/29 with the reconnect check: offline banner says the text is kept; one record stored; after closing and reopening online the text is back, saved, and the record is removed |
| A3 | Sign in as a second account on the same browser: the day is empty; run the device cleanup used by account deletion and check the key is removed | Passed 2026-11-16 by test: "T0058 A3" (another account and another day read nothing; every key contains the account id, which `shouldPurgeAccountStorageKey` removes on deletion) |
| A4 | Diff of the two doc lines | Passed 2026-11-16: `docs/account-data-ownership.md` and `docs/mobile-capacitor.md` now say the queue is unused and where drafts live |
| A5, A6 | Unit tests | Passed 2026-11-16: "T0058 A5" (revision-scoped settle, baseline moves on) and "T0058 A6" (storage failure and oversize reported) |
| A7, A8 | Browser check | Passed 2026-11-16, runtime check `_ops/artifacts/prelaunch-review/verify-journal.mjs` on the w2 dev server, scratch account, 28/28 twice, then 29/29 with the reconnect check: a 70 KB entry shows "too long to save" and sends no further PUTs; with the entry left open, going back online saves the offline text by itself |
| A9 | Unit test and browser check | Passed 2026-11-16: "T0058 A9"; browser: the laptop's newer summary is kept on the server and in the editor, and the toast offers Copy text |
| A10 | Browser check | Passed 2026-11-16, runtime check `_ops/artifacts/prelaunch-review/verify-journal.mjs` on the w2 dev server, scratch account, 28/28 twice, then 29/29 with the reconnect check: with a stored draft, Settings → Sign out shows "Some changes haven't synced yet" and nothing is signed out before confirming |

### Proposed fix

1. In `MobileJournalEntryModal.vue`, on every `scheduleSave`, write the changed fields (T0056's helper) under a key such as `tracker.journal.unsaved.v1.<userId>.<dateKey>`, with the draft revision and the baseline's `updatedAt`. Catch storage errors and show them (A6). Never skip a write silently.
2. When the save for revision N succeeds, remove the stored draft only if its revision is still N.
3. In `syncFromEntry`, if a stored draft exists for this account and date:
   - apply each field whose server value still equals the draft's baseline;
   - drop the others, with the toast if confirmed;
   - show the notice and schedule a save.
4. Let the person leave the entry while a save has failed, once the draft is stored. Keep the banner.
5. Retry on reconnection with `useNativeNetworkState().reconnectTick` while the entry is open. Treat 413 as final (A8).
6. Sign-out: add unsaved journal drafts to the existing unsynced-changes check in `useSignOut` (`flushPendingChanges`), so the same dialog warns. Keep the keys. Add the key prefix to `app/utils/accountDeletionClient.ts`.
7. Correct the two doc lines, or remove the unused queue in a separate ticket.

**Alternatives rejected:**
- Wiring the generic offline queue for journal, status and habit actions: it needs replay ordering and conflict rules; too large before launch.
- Writing unconfirmed text into the journal cache: other screens would show unsaved text as saved, which the cache's contract forbids.
- Background sync through a service worker: not available in the iOS web view the app runs in.

**Size:** medium, two days with the device checks. After T0056.
