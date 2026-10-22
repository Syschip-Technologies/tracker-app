# Ticket T0050 — Save a journal moment to My Story

Type: ui+api
Created: 2026-10-22 10:30

## Status

_As of 2026-10-22._ Ready for a worker. **Not a launch blocker:** ship it with v1 if it lands in time, otherwise right after.

From the 2026-10-22 launch-strategy review (Astra consulted; the marketing plan is [docs/launch-marketing.md](../docs/launch-marketing.md)). Journal entries never become Story items today, so "your days grow your story" isn't true yet. LifeCharted and Lifecharts already do AI life timelines, so this link is our honest differentiator. It also gives Free users a second, later point where they meet the 8-item limit, after the day-0 offer in T0049.

**Budget:** about two engineering days plus focused verification. If it grows past that, stop and report back rather than widening scope.

No implementation yet. No open decisions.

## User Summary

- A saved journal day offers "Save to My Story". It opens the new-memory editor prefilled with the day's date, a title and an excerpt, all editable.
- The day's photos and videos come along preselected and can be unticked. They are linked, not copied, so storage is unchanged.
- Saving counts as one Story item. A Free user at the limit gets the same Pro offer as everywhere else (T0049).

## Worker Instructions

### Scope

- In:
  - the action on web and mobile journal days;
  - the prefilled new-memory editor with preselected day media;
  - one atomic server save that creates the event and links the chosen existing media;
  - a `source: 'journal'` marker on the analytics for the save.
- Out:
  - automatic or AI conversion of entries;
  - a back-link UI from the memory to the journal day;
  - bulk saves;
  - phases;
  - any change to journal or Story data models beyond the link rows;
  - prompts (T0049).

### Decisions and dependencies

- Settled (owner, 2026-10-22): build it for v1, bounded to about two engineering days, and never a launch blocker.
- Settled (owner, 2026-10-22): the day's media is preselected and removable; it is linked, not copied.
- Settled (ui tickets, required): Browser verification — visual — developer, 2026-10-22.
- Planner defaults (no owner input needed):
  - prefill date = the journal day (day precision);
  - title = the day summary, or the first line of the text, trimmed to 120 characters;
  - description = a word-safe excerpt of at most 2,000 characters (reuse the Story excerpt helper if it fits);
  - the action is hidden on read-only examples and on days with no saved content.
- Dependency: the T0049 Pro-screen changes are not required; the existing quota error path already opens the Pro screen.

### Owners and contracts

- **Entry points:**
  - web `app/components/journal/JournalModal.vue`;
  - mobile `app/components/mobile/journal/MobileJournalEntryModal.vue`.

  Respect their `Invariants:` comments (read-only examples, revisioned autosave). The action uses the *saved* entry: flush or await a pending autosave first.
- **Editors:** web `app/components/story/EventModal.vue` (`defaultDraft`, `defaultDate`) and mobile `MobileStoryEditor`. They open in create mode with prefills and a removable list of existing media.
- **Server:**
  - `server/api/story/events/index.post.ts` and `lib/domain/story.ts` `storyEventCreateSchema`: add an optional `linkedMediaIds` (bounded by `MAX_DAY_MEDIA_ITEMS`) and an optional `source: 'journal'`.
  - `server/db/repositories/story.ts` `createEvent`: create the event and insert `story_event_media` rows **in one batch**, so there is never an event whose links failed.
- **Scenarios to cover:**
  - every linked media ID must belong to the user and be stored, otherwise reject (no linking of other users' or deleted media);
  - duplicate IDs are de-duplicated;
  - a retried create with the same event `id` must not duplicate (the schema already allows a client UUID);
  - quota is checked by the existing `assertQuotaAvailable(…, 'story_items', 1)`, and a rejection maps to the existing quota error;
  - deleting the journal day or its media later keeps the object while the event links it (`buildOrphanMediaCleanupStatements` in `server/db/repositories/usage.ts` already checks every link table), and the reverse holds too;
  - storage usage is not double-counted, because the same object is linked twice.
- **Analytics** (`lib/domain/analytics.ts`): allow `source: 'journal'` on `first_memory_saved` and on the Story save signal used for retention. IDs and enums only, never text (`docs/lean-analytics.md`).

### Acceptance criteria

- [ ] A1: On a saved journal day with content (web and mobile), "Save to My Story" opens the new-memory editor with the date, title and excerpt prefilled and editable.
- [ ] A2: The day's media appears preselected in the editor. Unticking removes it from the save; saving links the chosen items to the new memory without uploading or copying, and storage usage is unchanged.
- [ ] A3: The event and its links save atomically. Media that is foreign, deleted or not owned is rejected with no event created. A retried save with the same ID does not duplicate.
- [ ] A4: A Free user at the Story limit gets the existing Pro offer, and nothing is saved.
- [ ] A5: Deleting the journal day's media after saving leaves the memory's copy viewable, and deleting the memory leaves the journal's copy intact.
- [ ] A6: The action is absent on read-only examples and on empty days.
- [ ] A7: Analytics marks journal-originated saves with `source: 'journal'`, with no content.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1, A2, A6 | Visual Playwright loop: web 1536 px (light and dark) and mobile 390 px. Journal day → action → prefilled editor with preselected media → save → memory on Story with the media. Screenshots in `_ops/artifacts/t0050/`; no console errors | Pending |
| A3, A5 | Focused repository/API tests: atomic create with links, foreign/deleted media rejected, duplicate ID idempotent, cross-delete keeps the other link's object | Pending |
| A4 | Test or runtime check: at 8/8 items the save is rejected through the quota path and the Pro screen opens | Pending |
| A2 (storage) | Test: usage bytes unchanged after linking | Pending |
| A7 | Unit test or inspection of the analytics schema and call site | Pending |

### Development plan

1. Server: schema fields, atomic create with ownership-checked links, and the tests for A3–A5.
2. Editors: create mode with prefills and the removable existing-media list (web and mobile).
3. Journal entry points: flush autosave, then hide the action on examples and empty days.
4. Analytics `source`.
5. Visual loop, then record the evidence.
