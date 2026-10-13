# T0028 — Final corrections before completion

Status: Complete — final review and authorized focused checks passed (2026-09-22).
Reviewed baseline: `a9c4e888f`, slot w4, 2026-09-22.
Parent: [Guided Life Setup](T0028__guided-life-setup.md).

## Assessment and scope

The user reports that user tests pass and is happy with the current experience. Preserve that accepted design and flow. The final source review found three bounded correctness gaps described below. This is a finishing pass, not a replacement implementation or another architecture/design exercise.

This review inspected the actual client review/save/recovery paths, shared date rules, extraction normalization, server review/commit validation, ordinary mobile editor callers, and relevant existing regression coverage. Findings below are based on source tracing; no new automated, browser, device, or paid-model tests were run. The recent dev-log excerpt contained no new Life Setup error; earlier auth retry warnings are not a reason to expand this ticket.

Read AGENTS.md, AGENTS.override.md, STRUCTURE.md, and the relevant design contracts before implementing. Later user decisions supersede historical ticket wording. In particular, retain day/month specificity only, no approximate flag or source-excerpt UI, required birth-date context, ten-minute recording, the current Gemini/low-thinking profile, web modal editing, mobile fullscreen editing, optional notes, and media only after setup. Keep the accepted validation timing, compact date controls, and absence of Clear date.

The reviewer has intentionally made no application-code changes. Implement the corrections below in the existing owners. Preserve unrelated/concurrent work. Do not sync, run the landing gate, deploy, open a PR, rebuild native apps, or call paid models as part of this pass unless separately requested.

## 1. Make mixed-precision date validation consistent

### Evidence and impact

`lib/domain/storyIngestion.ts:205–208`, in `deriveItemSemanticIssues()`, compares the raw date strings. Start `2020-05-15` at day precision and End `2020-05` at month precision incorrectly receive `contradictory_dates`, because the shorter end string sorts before the start string. This is a valid range under the existing Story interval rules: the end could be later in May.

This helper is used by both `LifeSetupFlow.vue` and `deriveReviewIssues()` in `server/db/repositories/storyIngestion.ts`. The incorrect issue is persisted by review saves; `selectedItemsOrThrow()` then rejects it before reaching the otherwise precision-aware commit validation. It therefore prevents a valid user entry from being added, rather than being merely a misleading label.

Provider normalization in `server/utils/storyExtraction.ts` already compares possible interval bounds, as does the later commit check. Reuse those established semantics; do not force both boundaries to have the same specificity.

The nearby editor paths also diverge: `PhaseModal.vue:431–434` bypasses phase-rule evaluation in draft mode, and its draft Done path only checks missing fields. `MobileStoryEditor.vue` evaluates date ordering before accepting a draft edit. Consequently web can close an editor with a reversed date range while mobile keeps it open.

### Required change

- Derive ordering from the existing shared date projections/possible bounds. A range is contradictory only if its latest possible end precedes its earliest possible start. Keep month precision intact; do not fabricate a user-visible exact date.
- Make the shared review validator, extraction normalization, editor date validation, and final commit agree on that rule. Prefer one small domain helper if needed to remove competing implementations; do not redesign the date subsystem.
- Preserve the existing handling of current-month completed ends, future dates, unknown boundaries, and explicit Ongoing. In particular, month-end projection beyond today must not make a valid completed-current-month phase invalid.
- Align web/mobile draft Done behavior for actual invalid dates: retain the edit form and show one useful error. Keep missing required-field highlights after Done, and preserve the current single-error presentation. Separate basic date validity from conflicts among the final selection: users must still be able to edit proposals and resolve selection conflicts in review.
- Preserve server-side validation as the authoritative protection. Do not solve the problem by deleting all date issues in the UI or weakening commit validation.

### Focused regression expectations

Cover day start/month end in the same month; month start/day end in the same month; a truly reversed pair in different months; leap-year February; current-month completion; Ongoing; and a wholly future boundary. Exercise review PATCH followed by confirmation using the real repository path for the same-month example, so a test of the formatter alone cannot mask a persisted blocking issue. Verify equivalent web/mobile draft validation through the actual production owner.

## 2. Preserve date specificity in the ordinary mobile Story editor

### Evidence and impact

`MobileStoryEditor.vue` uses `StorySetupDateField` only when `isDraft` is true. Ordinary create/edit uses exact-day `DatePopoverPicker` controls. `resetDraft()` reads the persisted projected dates but ignores their precision; phase-rule evaluation supplies undefined precision for ordinary edits. `MobileStoryEditorSave` in `app/types/mobileStory.ts` has no precision fields, and `saveMobileStoryItem()` in `app/pages/app/story.vue` forwards none.

As a result, a month-only item created by setup appears to have an exact date when reopened in the ordinary mobile editor, and the user cannot edit it as a month-only date. A coarse phase is also evaluated as exact-day boundaries locally, which can falsely trigger the dense-boundary restriction. The repository already preserves precision when the date is unchanged, so do not claim every notes-only save corrupts stored data; the confirmed gaps are the editor's presentation, controls, validation context, and inability to submit explicit month precision.

### Required change

- Extend the existing mobile editor's shared date-field usage to ordinary memories/phases. Initialize values from `eventDatePrecision`, `startDatePrecision`, and `endDatePrecision`, using the established projection-to-input helpers. Legacy records without metadata remain day precision.
- Keep independent specificity for phase Start and End and the explicit Ongoing state. Use the accepted compact picker/Day–Month composition and existing mobile form layout. Do not create a second editor or add Clear date.
- Carry precision through `MobileStoryEditorSave`, the page save handler, and `useStoryData` create/update calls. Keep wire dates in the existing projected format and send the corresponding precision metadata explicitly. A null end must have null end precision.
- Pass the same precision to local phase-rule evaluation that will be persisted. Preserve unchanged dates/metadata when editing notes, title, category, or media.
- Keep ordinary editor media actions, upload retry behavior, cancellation, and setup's no-media contract intact.
- Inspect the existing repository/optimistic-update normalization before changing it; it already supports precision and probably needs no modification for this correction.

### Focused regression expectations

Start with a committed month-only memory and a mixed-precision phase. Reopen through the ordinary mobile editor and verify the field values and specificity; save a notes-only edit; change the month while retaining month precision; explicitly switch one boundary to day; toggle Ongoing; and round-trip through the real save payload/API mapping. Confirm that month boundaries do not become exact-boundary conflicts and remain ineligible for exact-day anniversaries. Cover one legacy exact-day record and an ordinary mobile create using month precision.

## 3. Make corrected-item auto-selection reactive and conflict-aware

### Evidence and impact

`LifeSetupFlow.vue:356–365` clones the edited item to a plain object, inserts it into the reactive array, calls `refreshIssues(next)`, then changes `next.included` directly on that plain object. `refreshIssues()` reads `phaseConflictIds`, which evaluates/caches `selectedPhaseDrafts` while the formerly invalid item is still excluded. Mutating the original plain object afterwards bypasses Vue's proxy notification, so the selection-dependent conflict calculation can retain the excluded-item result until a later array replacement/server response.

In addition, validity is checked before considering the consequences of selecting that item: an otherwise corrected phase may introduce a fourth overlapping phase, or a corrected memory may duplicate another selected proposal. Server validation remains protective, but the local selection and commit-button state must be correct immediately.

### Required change

- Apply the saved edit, derive current issues, and handle invalid-to-valid auto-selection through tracked reactive updates or an atomic replacement of a fully evaluated next state. Do not mutate the raw inserted object after calculating selection-dependent computed state.
- Evaluate prospective inclusion against the other selected proposals and existing Story records. Auto-select a corrected item only when it is valid in that selected set. If inclusion would introduce a blocking conflict, keep the previously excluded item excluded and provide the existing actionable review feedback; do not change other selections or dates automatically.
- Preserve the accepted rule: a valid item manually deselected by the user remains deselected after ordinary edits. An item still missing required data must not auto-select. Existing selected items that become invalid must continue to block final confirmation until resolved/excluded.
- Update the title/date pill, issue state, selected count, and confirmation availability from the same committed edit. Preserve serial draft persistence and protection against stale save responses.
- Keep the change within the current review owner or a small production helper actually used by it. Do not add a separate selection store.

### Focused regression expectations

Use actual Vue reactive state and the production edit path, not a copied miniature implementation. Check the invalid-to-valid memory and phase transitions, valid-but-manually-excluded preservation, still-invalid preservation, and corrected proposals whose inclusion would cause a duplicate or fourth-phase conflict. Read the relevant computed conflict state before the edit, then assert its correct value immediately after the edit/next Vue update with the save response held pending. This explicitly guards the cache issue. Also cover a stale server response arriving after the edit.

## Verification and completion record

The standing user instruction prohibits running tests, lint/typecheck, or browser checks until requested. This review does not grant new execution permission. Add the necessary focused regression coverage while implementing; execute it only when the user authorizes checks. Do not describe unexecuted cases as passing.

When authorized, run the existing `pnpm -s test:life-setup` command, plus only directly affected existing Story checks needed for these changes. Include component-level coverage or a narrow shared controller used by the component for the reactive/edit behavior. Avoid source-text assertions or tests that merely repeat the implementation. Use deterministic design-document review for formatting; the user's passed device/flow tests remain valid evidence for untouched behavior. No repeat paid model evaluation is needed unless the worker changes the provider contract/prompt, which this correction pass should not require.

Update the parent ticket with a concise current acceptance addendum and a link to this file. State explicitly that later decisions supersede old year/approximate/source-reference requirements and old recording limits. Record the user's 2026-09-22 report that user tests pass; do not invent a device matrix or fresh paid evaluation result. Keep historical evidence dated rather than rewriting it as current proof.

Completion requires:

- All three corrections implemented with the accepted UX preserved.
- Same-month mixed-precision ranges save and commit without false date errors.
- Ordinary mobile edits faithfully display, validate, and save setup-created date precision.
- Corrected-item selection and conflict feedback are immediately consistent before network responses.
- Focused regression results recorded when authorized; otherwise explicitly report that verification remains pending and do not declare fully verified completion.
- No newly identified material ticket-scoped defect remains. Stop after these fixes and their verification; do not invent an additional polishing phase or redo the already accepted user flow.

If all criteria pass, declare Guided Life Setup complete. Report release/deployment operations separately only if they are actually pending; this ticket does not authorize those operations.

## Implementation record — slot w4 (2026-09-22)

- Added one shared possible-bounds rule for mixed day/month ordering and wholly-future dates, then applied it to extraction normalization, review derivation, web/mobile draft editing, and authoritative commit validation.
- Ordinary mobile Story editing now initializes the shared Day/Month field from persisted precision, keeps independent phase-boundary precision and Ongoing state, and explicitly forwards precision through the existing create/update path. The shared picker retains the user's week-start preference.
- Review edits now use one production helper to atomically recalculate issues and prospective selection. Corrected invalid items auto-select only when duplicate and phase-conflict checks permit it; manual exclusions and stale-response reconciliation remain intact.
- Added focused regression coverage for mixed precision (including leap/current/future cases), real review PATCH→confirmation persistence, ordinary mobile precision round-trips, reactive invalid-to-valid selection, stale responses, duplicates, existing-item matches, and fourth-phase conflicts.
- The standing instruction forbids executing tests, typecheck/lint, or browser/device checks until requested. No such checks were run in this pass; the added coverage must not be described as passing. The user's previously reported flow tests remain accepted evidence only for the otherwise unchanged experience.

## Final review and completion — 2026-09-22

- Reviewed worker commit `af4d2bb12` against all three corrections. Fixed prospective inclusion so it also rejects newly introduced conflicts on other selected proposals, including asymmetric exact-boundary windows.
- Restored setup's explicit end-date choice on mobile: turning off Ongoing no longer invents today's date when no end was supplied. Ordinary mobile entry retains its existing default behavior.
- Fixed the shared date picker retaining an obsolete exact day after the month was changed or invalidated. Toggling specificity without changing the month still restores a genuinely known day.
- The user explicitly authorized the focused Life Setup suite during this final review. `pnpm -s test:life-setup`: **75/75 passed**. This includes real repository review PATCH followed by atomic confirmation, mobile precision/save mapping, reactive selection/conflicts, recovery/idempotency, recorder lifecycle, and provider validation using mocks.
- Corrected stale test expectations for definitely-active intervals and corpus version, pinned a missing test clock, and explicitly selected Write in text-submission tests now that capture defaults to audio. No production safeguard was relaxed to satisfy these fixtures.
- User flow tests were reported passed on 2026-09-22. No fresh browser/device or paid-provider checks, broad lint/typecheck, gate, sync, deployment, or PR were run in this final review.
- All final corrections are complete, focused verification passes, and no material ticket-scoped defect remains identified. Guided Life Setup is complete; release operations remain separately authorized.
