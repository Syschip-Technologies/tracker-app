# Ticket T0058 — Journal text that could not be saved is lost when the app closes

Type: ui
Created: 2026-11-14 18:40

## Status

_As of 2026-11-14._ **Not started. Found by the pre-launch review (`_ops/research/2026-11-14-prelaunch-review.md`, finding 4). Severity: medium to high for a journaling app on phones.**

Journal text exists only in the editor's memory until the server confirms it. With no connection, the phone app shows "not saved" with a Retry button and refuses to close the entry. If the person leaves the app and the system ends it, or they swipe it away, the text is gone. Nothing is written to the device.

The repository has an offline queue, but no code calls it. Two docs say offline captures are kept on the device, which is not true today.

Verified by reading the code path (below). Not reproduced on a device.

**Decisions needed (owner):**
1. When unsaved text is restored on reopening, show a short notice or restore silently? Proposed: a one-line notice.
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

- Open: restore notice — owner — A2.
- Open: browser verification — runtime proposed — developer.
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

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1, A2 | Mobile shell preview, DevTools network offline: type, reload the page, reopen the day, go online; the text is there and one PUT with only the changed fields succeeds; the storage key is gone afterwards | Pending |
| A3 | Sign in as a second account on the same browser: the day is empty; run the device cleanup used by account deletion and check the key is removed | Pending |
| A4 | Diff of the two doc lines | Pending |

### Proposed fix

1. In `MobileJournalEntryModal.vue`, on every `scheduleSave`, write the changed fields (T0056's helper) under a key such as `tracker.journal.unsaved.v1.<userId>.<dateKey>`, with the day's `updatedAt` as loaded. Skip writes above about 200 KB.
2. Remove the key when the save for that revision succeeds.
3. In `syncFromEntry`, if a stored draft exists for this account and date, apply its fields to the draft and schedule a save.
4. Let the person leave the entry while a save has failed, now that the text is kept. Keep the banner.
5. Add the key prefix to `app/utils/accountDeletionClient.ts`.
6. Correct the two doc lines, or remove the unused queue in a separate ticket.

**Alternatives rejected:**
- Wiring the generic offline queue for journal, status and habit actions: it needs replay ordering and conflict rules; too large before launch.
- Writing unconfirmed text into the journal cache: other screens would show unsaved text as saved, which the cache's contract forbids.
- Background sync through a service worker: not available in the iOS web view the app runs in.

**Size:** medium, one to two days with the device checks. After T0056.
