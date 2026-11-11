# Ticket T0050 — Save a journal moment to My Story

Type: ui+api
Created: 2026-10-22 10:30

## Status

_As of 2026-11-11._ **Post-v1 (owner, 2026-11-11): not built for launch.** The plan below stays settled for when it is picked up; v1 copy makes no "save to your story" claim.

From the 2026-10-22 launch-strategy review (marketing plan: [docs/launch-marketing.md](../docs/launch-marketing.md)). Journal entries never become Story items today, so "your days grow your story" isn't true yet. This link is our honest differentiator against AI-timeline competitors. It also gives trial users a second reason to buy: their story visibly grows from their days.

**Extended 2026-10-27 for the free trial (T0051):** there is no Free plan any more. Saving to My Story works during the trial and with Pro; an archived account (trial ended, no purchase) can't save, and the action leads to the Pro offer instead. A4 changed accordingly.

Implementation plan reviewed with Astra and settled with the owner on 2026-10-22: Journal hands a prefilled draft to the Story page. The server creates the memory and links the chosen existing photos in one atomic batch.

**Budget:** about two engineering days plus about 3 hours of visual verification. If it runs over, cut new-photo uploads in this editor first. Never cut atomicity or save-failure handling. Stop and report if the autosave work grows beyond its step.

No implementation yet. No open decisions.

## User Summary

- A saved journal day with text or photos offers "Save to My Story". It opens My Story with the new-memory editor prefilled: the day's date, a title and an excerpt, all editable.
- The day's photos and videos come along preselected and can be unticked. They are linked, not copied, so storage is unchanged. New photos can be added as usual.
- After saving, the memory is on the timeline. It counts as one Story item. After the trial ends without a purchase, the action opens the Pro offer instead of saving.

## Worker Instructions

### Scope

- In:
  - the action on web and mobile journal days;
  - a handoff to the Story page, which opens the prefilled editor with preselected day media;
  - one atomic server save that creates the event and links the chosen existing media;
  - journal-origin analytics.
- Out:
  - automatic or AI conversion of entries;
  - a back-link from the memory to the journal day;
  - bulk saves;
  - phases;
  - restricting linkable media to the source day;
  - any data-model change (no migration);
  - prompts (T0049);
  - unrelated autosave refactoring.

### Decisions and dependencies

- Settled (owner, 2026-10-22): build it for v1, bounded to about two engineering days, never a launch blocker.
- Settled (owner, 2026-10-22): the day's media is preselected and removable, and is linked, not copied.
- Settled (owner, 2026-10-22): the action hands off to the Story page with the editor open. The user lands on their timeline after saving. Save orchestration (uploads, rollback, Pro offer) is reused, not duplicated in Journal.
- Settled (owner, 2026-10-22): the action shows on a saved day that has a summary, journal text, or media. Days with only habits, statuses or tags don't get it, and neither do read-only examples.
- Settled (owner, 2026-10-22): analytics is best-effort, with no migration (see Analytics).
- Settled (owner, 2026-10-22): new photos can be added in this editor through the normal post-create upload path. This is the first thing to cut if over budget.
- Settled (ui tickets, required): Browser verification — visual — developer, 2026-10-22.
- Planner defaults:
  - date = the journal day (day precision);
  - title = the summary (`text`) trimmed to 120 characters; otherwise the first line of `journalEntry`; otherwise the formatted date;
  - description = a word-safe excerpt of `journalEntry` of at most 2,000 characters, using `truncateTextAtWordBoundary` (`lib/utils/textExcerpt.ts`), not `storyExportExcerpt` (that one can split words).
- Dependency: T0051 (the trial and archive states). If T0051 hasn't landed, the existing quota error path still opens the Pro screen, so the work can proceed; A4 is checked against T0051's archive guard once it lands.

### Owners and contracts

- **Server**
  - `lib/domain/story.ts` `storyEventCreateSchema`: add optional `linkedMediaIds` (max `MAX_DAY_MEDIA_ITEMS`). De-duplicate them, keeping the first occurrence. Journal-origin saves always send the field, `[]` included.
  - `server/db/repositories/story.ts` `createEvent`:
    - insert the event and the `story_event_media` rows (in the requested order) in one `executeD1Batch`;
    - insert the requested IDs directly, never `INSERT … SELECT`, which would silently skip bad IDs.
  - Ownership and stored-state checks:
    - the authority is the composite foreign key (`schema.ts` ~200) plus the `story_event_media_accounting_guard` trigger (`0030_account_data_lifecycle.sql` ~394), which requires stored allocations;
    - pre-validate only to return a clear 400/409, and map `upload_reservation_required` and foreign-key failures to that error;
    - any owned, stored media is accepted.
  - **Idempotency:**
    - the current insert uses `onConflictDoNothing`. If links are batched after it, two different concurrent requests with the same ID could merge media into one event;
    - insert the event strictly instead. On a conflict, or on a quota rejection (a concurrent identical request may have used the last slot), re-read the event and compare it, including `eventDatePrecision` and, when `linkedMediaIds` was sent, the exact linked set;
    - a match returns the saved event; otherwise return 409 or the original error;
    - legacy creates without `linkedMediaIds` keep today's comparison.
  - Quota: the existing `assertQuotaAvailable` precheck plus the `story_events_quota_insert` trigger (`0029…sql` ~383) already handle the race; keep both.
  - Storage: no accounting write. Usage is per stored object, so a second link adds no bytes. Orphan cleanup (`usage.ts` ~550) already checks every link table.
- **Handoff:**
  - extend `app/composables/useHomeComposerDrafts.ts` `MemoryDetailsDraft` with `eventDatePrecision`, `preselectedMedia` (items for display) and a stable client `id`;
  - consume it in `app/pages/app/story.vue` (the `compose` watcher, ~763) for web, and in the mobile Story editor entry, for both platforms;
  - keep the client `id` across retries.
- **Editors:**
  - web `app/components/story/EventModal.vue`: today `existingMedia` removal only works in edit mode (~150, ~625);
  - mobile `app/components/mobile/story/MobileStoryEditor.vue`: `DraftMedia.existing`, local removal ~315;
  - in create mode, preselected items are a local selection only: untick or reorder them, and send the retained IDs as `linkedMediaIds`. Never call a media delete endpoint for them.
- **Journal entry points:** web `app/components/journal/JournalModal.vue` and mobile `app/components/mobile/journal/MobileJournalEntryModal.vue`. Respect their `Invariants:` comments.
  - **Saved snapshot:** web `flushAutosave()` (~711) only emits, and its failure is caught by the parent (`pages/app/journal.vue` ~1076). Mobile starts follow-up saves without awaiting them (~355).
  - Add one awaitable save boundary per modal: drain pending revisions, report a failure, and capture the day.
  - Wait for media to finish loading, and block the action while uploads are in progress.
  - Do not treat optimistic `props.entry` as proof that the day is saved.
- **Analytics** (`lib/domain/analytics.ts`; IDs and enums only, per `docs/lean-analytics.md`):
  - pass `source: 'journal'` on `first_memory_saved` (the value is already allowed; today `index.post.ts` hard-codes `'story'`), when the create carried `source: 'journal'`;
  - add one best-effort server event per journal-origin save (for example `journal_moment_saved`, with only the linked media count band if any property is added);
  - the retention signal stays unchanged: it allows only `action_kind`, and its durable intent has no source field.

### Acceptance criteria

- [ ] A1: On a saved journal day with a summary, journal text or media (web and mobile), "Save to My Story" opens My Story with the new-memory editor prefilled (date, title, excerpt) and editable. A media-only day gets the date as the title.
- [ ] A2: The day's media appears preselected. Unticking removes it from this save only. Saving links the chosen items without uploading or copying, and storage usage is unchanged. Newly added photos upload as in the normal editor.
- [ ] A3: The event and its links save atomically. Foreign, deleted or unstored media is rejected with no event created. A retried save with the same ID and content returns the saved memory. The same ID with a different media set returns 409. Two concurrent different requests never merge.
- [ ] A4: In an archived account (trial ended, no purchase) the action opens the Pro offer and nothing is saved; the server rejects a direct create through T0051's archive guard. During the trial the save works, and linking existing media adds no storage against the 2 GB trial limit.
- [ ] A5: Deleting the journal day's media after saving leaves the memory's copy viewable; deleting the memory leaves the journal's copy intact.
- [ ] A6: The action is absent on read-only examples and on days with only habits, statuses or tags.
- [ ] A7: The action proceeds only after the journal day is confirmed saved. A failed or pending save shows an error and keeps the draft, and the editor does not open with unsaved text.
- [ ] A8: `first_memory_saved` carries `source: 'journal'` for journal-origin first memories, and each journal-origin save emits the best-effort event, with no content.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A3, A4, A5, A2 (storage) | Focused real-SQL repository tests using the billing fixture (see `tests/billing.test.ts` ~465): invalid allocation rolls back; identical retry returns the event; different-set retry is 409; concurrent different requests don't merge; archive rejects the create (T0051), trial allows it; cross-delete keeps the other link's object; usage bytes unchanged | Pending |
| A7 | Unit/component tests: a pending follow-up save is drained before handoff; a failed save blocks it | Pending |
| A1, A2, A6 | Visual Playwright loop: web 1536 px (light and dark) and mobile 390 px. Journal day → action → Story with prefilled editor and preselected media → untick one → save → memory on the timeline with the rest. Also: a media-only day, an example, and a habits-only day. Screenshots in `_ops/artifacts/t0050/`; no console errors | Pending |
| A8 | Inspect the analytics schema and the call site | Pending |

### Development plan

1. **Server** (about 3 hours): schema, strict insert with replay comparison, atomic batch, error mapping.
2. **Tests for A3–A5** (about 3 hours).
3. **Handoff and editors** (about 3 hours): draft fields, the Story page consumer on web and mobile, create-mode preselected media, a stable ID.
4. **Journal side** (about 4 hours): awaitable save boundary in both modals, the visibility rule, the prefill helper, A7 tests.
5. **Analytics** (about 1 hour).
6. **Visual loop** (about 3 hours), then record the evidence.
