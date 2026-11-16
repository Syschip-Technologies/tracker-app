# Ticket T0058 — Journal text that could not be saved is lost when the app closes

Type: ui
Created: 2026-11-14 18:40

## Status

_As of 2026-11-16._ **Not started. Found by the pre-launch review (`_ops/research/2026-11-14-prelaunch-review.md`, finding 4); requirements tightened after Astra's review (2026-11-16). Severity: medium to high for a journaling app on phones.**

Journal text exists only in the editor's memory until the server confirms it. With no connection, the phone app shows "not saved" with a Retry button and refuses to close the entry. If the person leaves the app and the system ends it, or they swipe it away, the text is gone. Nothing is written to the device. A brief network error or the app being ended before a save finishes has the same effect.

The repository has an offline queue, but no code calls it. Two docs say offline captures are kept on the device, which is not true today.

Verified by reading the code path (below). Not reproduced on a device.

**Decided (owner, 2026-11-16):**
- The newer server value wins.
- Sign-out warns and keeps drafts per account.
- This blocks the external beta.

**Decisions needed:**
1. Confirm the Copy-text toast for a discarded draft (recommended; the owner leaned towards no copy).
2. Browser verification mode (proposed: runtime, mobile shell preview with the network switched off).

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
- Open, recommended: never drop a field silently. Show the existing persistent error toast: "Your offline edit for <date> wasn't applied because the entry changed on another device", with a **Copy text** action. It reuses the toast pattern of `journal.vue:1096-1108`, so no new screen. The owner leaned towards no copy, and the reviewer pushed back: without it, offline writing can still vanish without a word.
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

- [ ] A1: Given a save that failed or has not finished, when the app is closed and reopened and that day is opened, then the editor shows the unsaved text and saves it once a connection exists.
- [ ] A2: The restored text is saved as a change to its own fields only (T0056), and the stored copy is removed after the server confirms it.
- [ ] A3: A stored draft belongs to one account and one date. Another account on the same device never sees it, and account deletion on the device removes it.
- [ ] A4: The docs no longer say more than the app does about offline captures.
- [ ] A5: A save confirmation removes only the stored revision it saved; newer edits stay stored.
- [ ] A9: When the server's value of a field differs from the draft's stored baseline, the server value is kept and that draft field is not sent. If the toast is confirmed, it appears with Copy text.
- [ ] A10: Sign-out with unsaved journal text warns first. After signing back in to the same account, the text is restored and saved.
- [ ] A6: If the device cannot store the draft (storage full, storage unavailable, or the draft is too large), the person is told and the entry stays open. Leaving the entry with a failed save is allowed only once the draft is stored.
- [ ] A7: While the entry is open, a failed save is retried when the connection returns, without a tap.
- [ ] A8: A draft the server can never accept (the 64 KB request limit, `server/api/day/[date].put.ts:33` → 413) shows a clear message instead of retrying forever.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1, A2 | Mobile shell preview, DevTools network offline: type, reload the page, reopen the day, go online; the text is there and one PUT with only the changed fields succeeds; the storage key is gone afterwards | Pending |
| A3 | Sign in as a second account on the same browser: the day is empty; run the device cleanup used by account deletion and check the key is removed | Pending |
| A4 | Diff of the two doc lines | Pending |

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
