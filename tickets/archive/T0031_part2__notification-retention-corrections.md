# T0031 Part 2 — Correct recurrence, review facts, and retention flow gaps

Scope update (2026-09-30): Weekly Review has been removed from T0031; review-specific requirements below are superseded. See the parent ticket and notification retention runbook for the removal migration.

Status: Implemented
Parent: [T0031](T0031__notifications-weekly-review-and-retention.md)
Review baseline: implementation commit `dbdf52718`, reviewed 2026-09-13 in slot w5.
Review verification: `pnpm -s test:notification-retention` passed 22/22. These passing tests do not establish the missing behaviors below.

## Review decision and scope

A continuation is required. The first pass contains substantial useful implementation, but the parent completion report overstates functional coverage. The issues below affect ordinary recurrence, review accuracy, saved notes, destinations, and delivery safety; they are not formatting or polish requests. Parent acceptance remains open until this continuation is completed.

Retain the existing Cloudflare/D1/FCM pipeline, atomic submission owner, account-owned review/reflection model, shared habit and resurfacing domain rules, native capability versioning, generic notification copy, export/deletion integration, Free review access, and consent defaults. Separating provider acceptance from observed receipt is correct. Preserving a materialized review's timezone is also correct. Do not replace these foundations or reopen resolved product decisions.

The principal course correction is to make these contracts work through actual callers and state transitions. A helper's presence, a source-code regex, SFC compilation, or an assertion whose expectation is copied from current output is not behavioral evidence. Preserve useful existing tests and add focused regressions that fail on the reviewed baseline.

Use the parent's focused verification scope. No build, lint, typecheck, broad/integration/E2E suite, browser formatting checks, live migration, provider activation, gate, sync, or PR is authorized by this continuation. Stub external services and exercise real local domain/repository/controller boundaries. External signed-device/provider qualification remains separate.

## 1. Restore recurring occurrence identity and upgrade compatibility

Evidence: `server/utils/reminderScheduler.ts:occurrenceKey` interpolates `evaluation.targetDate`. Successful check-in and custom evaluations return only `{ eligible: true }`. Consequently every day of a given schedule has the same key, such as `checkin:user:undefined:schedule`. The outbox unique key suppresses all later days after the first enqueued occurrence, including when that first occurrence was suppressed. The payload's later local-date fallback does not repair the key.

- Normalize the logical occurrence date before constructing the key or payload. Put required recurrence identity in a typed domain contract; do not allow an optional content destination date to stand in for the occurrence date.
- Keep account + week dedup for Weekly Review and account + generation + stage for reactivation. For ordinary schedules, preserve once-per-configured-schedule/per-local-date behavior across revisions and clock/zone changes. Habit grouping must not permit a previously consumed member to resend merely because the group membership changed; use durable member identity if needed, without building a second delivery pipeline.
- Cover consecutive days with the same check-in and custom schedule, same-day reruns/time edits, independently configured Pro schedules, and changed habit group membership.
- Correct legacy Weekly Review routing. Migration 0036 changes check-ins only; existing `weekly_reflection` schedules can still have `destination='story'`. Enqueue copies that destination and the resolver opens Story even though a weekStart is present. Normalize/migrate legacy weekly schedules and relevant unsubmitted work while preserving enabled state and chosen day/time. Custom Story destinations remain valid.
- Inspect existing logical keys when planning correction deployment. Preserve consumed-day/week evidence and terminal unknown outcomes; do not manufacture backlog or erase dedup tombstones. Add a subsequent additive migration for schema/data corrections; never rewrite applied migrations.

## 2. Compute accurate bounded weekly facts and preserve source truth

Evidence: `server/db/repositories/weeklyReviews.ts:habitFacts` loads entries only from review start through review end, then evaluates full habit periods ending inside that window. A Monday-Sunday period ending on the review's first Sunday loses the preceding Monday-Saturday reports. Monthly and multiweek periods have the same defect. The same truncated entries are passed to cumulative/streak achievement builders. Configuration changes can also leave an old configuration evaluated through an end that occurs after the replacement configuration became effective.

- Enumerate the actual completed eligible periods first using existing cadence/configuration history semantics. Fetch the union of their required report ranges, including portions before the review start. Count each actual period once, with correct start/end/archive/configuration boundaries and explicit-zero/missing-report semantics.
- Do not derive cumulative achievements from one week's entries. Load only the history needed by the authoritative achievement calculation, use a trustworthy existing result, or omit a fact that cannot be computed reliably. No fabricated thresholds or partial-history streak claims.
- The lightweight eligibility reader currently calls the full `habitFacts`, including achievement work, before short-circuiting on activity/viewed status. Make eligibility a genuinely bounded facts path: check reliable activity/view metadata first, then minimal necessary content existence/aggregates. Avoid repeated full-history queries per due schedule.
- `fetchResurfacingCard` and `fetchWeeklyReviewHistoryCard` still load all events, phases, and habit reports (including media hydrated by existing list owners); the latter repeats selection for seven dates. Narrow candidate reads to the source/date windows needed by the policy and cap excerpt/media loading before hydration. A limit of ten response cards alone is not a query bound.
- Chronology currently sorts all sources by original date before selection; many newly added backdated Story items can occupy all ten slots and displace this week's journal. Implement the parent selection priority (journal, Story additions, reliable achievements), the initial two-per-date rule and final chronological order as separate steps.
- Preserve Story date precision/approximation in the normalized chronology and displayed date. The current normalized item stores a bare YYYY-MM-DD and the UI renders a full exact date, so a year-only or approximate Story record appears falsely precise.
- Enforce earliest-real-content bounds server-side for explicit review requests, while retaining access to saved reflections if source content is later deleted. Current navigation disables Previous in the UI, but arbitrary older Sundays can still materialize empty review rows.
- Validate frozen historical candidates against current owned source data. A frozen selection identity must not return deleted text/media from a cached snapshot. Keep Home's stable-selection contract; rehydrate/validate that identity instead of broadly changing its ranking.

Required regressions: a completed week/month/multiweek period spanning review start; historical configuration replacement; archive/end boundaries; lifetime achievement with pre-review reports; >10 competing Story additions plus journal days; approximate/year-only Story dates; deleted frozen source/media; rejected out-of-range requests and retained reflection access. Verify bounded query behavior with realistic account history fixtures.

## 3. Complete reflection editing and safe navigation

Evidence: `getWeeklyReview` returns `reflection: null` after clearing both note and selection, although the stored revision increments. `app/pages/app/review.vue` then sends `expectedRevision: 1`; the next nonempty save conflicts forever. A 409 only sets an error string; retry continues using the stale revision. The page guards route leave but not same-component week query updates; its save response assigns to the currently active async-data ref without checking the saved week.

- Return the authoritative reflection revision even when the reflection is empty (as review metadata or a consistently present empty reflection). Use it for every save.
- Implement usable conflict recovery: preserve the local draft, obtain the current server version/revision, and let the user explicitly reload or reapply their draft. Do not silently overwrite a concurrent edit or provide a Retry that repeats the same impossible request.
- Capture owner, week, revision, and submitted draft at save start. A response for week A must not replace week B, nor discard typing made after the save started. Disable dependent navigation during save or fence application of the response, consistent with existing UI conventions.
- Guard same-route week changes, browser back/forward, route leave, and unload. The one-off `navigationConfirmed` flag must not bypass an unrelated later navigation when a same-route update never ran the leave guard.
- Determine selected-source availability by current owned existence/validity, not membership in today's capped ten-item chronology. An existing source that is displaced by another candidate is not deleted.
- Use the same injected clock through reflection repository operations in tests; avoid current-wall-clock-dependent fixtures.

Required regressions: save -> clear -> save again; stale client -> conflict -> explicit recovery; delayed save while changing week; typing during save; browser week-history transition with a dirty draft; selected content still exists but falls outside the current preview cap.

## 4. Repair source-aware delivery and revalidation

Evidence: `resurfacingEligible` supplies source kind/ID/date, but enqueue copies `primary.destination`; new Memories schedules default to Home. Journal memories therefore open Today, and old Story-default schedules can send journal/media memories to Story. Reactivation repeats the same destination-copy mistake. In `deliverClaimed`, reactivation checks only category/generation, skipping review-viewed and memory exclusion/seen/source revalidation before submission.

- Derive destinations from validated content source semantics in one typed owner shared by enqueue/resolver/native compatibility code. Journal/media -> correct source date/tab; event/phase -> owned Story source; habit reminder -> actual log; achievement -> habit/history context. Custom schedules retain intentionally chosen destinations.
- Revalidate the exact selected review week or memory immediately before reservation/provider submission, including viewed status, source availability/precision, permanent exclusion, current-day dismissal, cooldown, and Memories consent when reactivation selected a memory. Suppress a now-invalid occurrence or apply the parent's explicitly allowed fallback with consistent payload/copy; do not send stale content claims.
- Preserve the selected week's identity during a weekly retry. Rechecking whatever week is now latest is not proof that the payload's stored week remains eligible.
- Include previous submissions/unknown outcomes in unsolicited source cooldown, separately from exposure. Current cooldown reads only viewed source exposure, so the same unopened source can be sent under another lookback key. Do not mark an accepted-but-unopened source seen or remove it from Home.
- Fix the two-day achievement filter: the shared builder emits `recent-two-days`, but `isPushEligibleResurfacingCard` accepts only `recent-day`. Preserve the existing significant-achievement policy.
- Grouped habit destinations lose the date when there is no single record ID; the Habits route only consumes date together with habitId. Add the relevant-date grouped route behavior and distinguish archived/unavailable reminder targets from valid achievement-history access.

Required regressions: each source category through scheduler payload -> authenticated resolver -> actual route consumer; legacy weekly/memory schedules; memory/review changed between enqueue and submission; unseen accepted source under a second key; a two-day-old eligible achievement; grouped reminder opened after local midnight; archived target fallback.

## 5. Make operational activity and due-stage transitions trustworthy

Evidence: activity writes are appended to API handlers with `Promise.allSettled`; failures are discarded, although those facts drive notification correctness. `recordRetentionActivity` unconditionally overwrites baseline/timestamps from a clock captured before reads, so an older delayed operation can move state backwards. Foreground coalescing is a read-then-write check. Story update handlers count detail-prompt dismissal as capture, and habit handlers can count an entry without an actual report. The native contextual offer is not invoked by the main Habits page/log flow.

- Audit all canonical journal/habit/Story/media commit callers and classify successful meaningful mutations. Count explicit zero reports; exclude no-op/empty allocations, note-only habit shells without a report, detail-prompt preference changes, imports, failed commits, and background work. Preserve legitimate backdated edits.
- Establish reliable recording at the canonical commit boundary or a small durable post-commit intent processed idempotently. Optional analytics may fail without affecting product saves, but operational activity must not be silently best effort. Do not turn an already committed content save into a misleading retry error.
- Enforce monotonic activity timestamps/baseline and coalesced foreground updates at the serialized DB boundary. An old write must not regress next due time or invalidate the wrong generation. Preserve Today visibility information when a recent foreground report came from another surface.
- Trace native launch/resume and visible web navigation, not just document visibility assumptions. Foreground callbacks must not become background polling, and token/auth refresh remains ineligible.
- Finish the one-time offer through actual Habits logging as well as Home/Journal/Story. Show it after the save UI settles, keep the conditional DB claim, handle dismissal failure, and ensure toast callbacks cannot change a different account's preferences after an account switch.
- Re-enabling master/category delivery must advance only future work. Current settings updates do not reschedule on master enable, allowing a due occurrence from before opt-in within the 15-minute window.
- Changing daily check-in time must recompute the appropriate inactivity due time without resetting consumed stages. Currently old `nextDueUtc` is selected, then a later recalculated due time is accepted because only maximum lateness is checked (negative lateness passes). Enforce due <= now < expires at the reservation boundary as well.
- Isolate malformed account/source failures per unit. Reactivation's loop has no per-account error boundary, and dispatch can throw before processing unrelated candidates. Safely diagnose/advance or terminally suppress the affected work while preserving submission uncertainty.

Required regressions: injected post-commit activity failure/recovery; reordered activity writes; concurrent foreground reports; no-op/detail-dismissal/missing-report vs explicit-zero; actual Habits save offer; account switch with offer pending; enable within 15 minutes after due; check-in time moved later/earlier; bad first due account followed by a healthy account.

## 6. Enforce delivery ordering and native ownership through the whole operation

Evidence: `winsConcurrentBudget` considers only processing rows. `reserveReminderSubmission` enforces spacing/caps but not category priority. A lower-priority worker can reserve while a higher-priority due occurrence is still pending. Enqueue selects 100 oldest schedules before priority, so batch boundaries can also exclude the higher-priority work. Native fallback on `routeVersion === 1 && !status` trusts raw record routing on any statusless error, including `AccountClientOperationInvalidatedError` thrown by the existing API owner.

- Enforce the chosen priority at the serialized submission boundary among eligible due work, with due discovery that cannot hide a simultaneous higher-priority category solely because of batch ordering. Keep existing batch limits and one atomic budget. Tests must exercise interleaved claims/reservations, not only two items in one sorted array.
- After submission is possibly irreversible, preserve terminal unknown/recovery semantics. Source or settings edits must not make uncertain work eligible for automatic resend. Do not weaken leases or rely on collapse IDs for exactly-once delivery.
- Fence the complete native tap operation by current account/epoch across session resolution, observation, resolver response, and navigation. Existing `useAppApi` already rejects stale responses: preserve that protection instead of converting its invalidation exception into legacy fallback.
- Clear pending intent on direct account switch as well as logout. A signed-out intent may resume only through owned resolution. Legacy compatibility cannot authorize a source ID for another account merely because the server is offline; use an owned resolver or safe parent navigation when ownership cannot be established.
- Make replay suppression survive listener recreation/HMR for a given account/session. Current plain Sets are recreated by plugin reload. Separate toast suppression from observation retries so a receipt network failure cannot produce another toast on replay.
- Ensure observed open ordering is durable before a landing review/action attempts attribution, without allowing an optional analytics outage to block navigation.

Required regressions: lower-priority claim while higher-priority row is pending; batch-edge collision; worker loss after reservation; A -> B switch during session/resolver/legacy failure; signed-out owner vs different-user login; repeated receipt after observation failure and listener recreation.

## 7. Make measurement answer the promised retention questions

Evidence: `captureNotificationAttributedAction` uses one dedupe key per occurrence, independent of action kind. A notification opens Review, records `review_view`, then the subsequent journal/habit capture is discarded by dedup. The documented primary report filters that event to capture/log kinds and consequently misses the intended flow. Organic review/history consumption followed by capture has no general successful-action event to build the parent report; the supplied D7/D30 formula only uses 24-hour notification-attributed actions. Opt-outs have no corresponding transition event. Eligibility analytics is awaited per candidate despite the parent requiring asynchronous bounded transitions.

- Separate deduplication of each meaningful action class from occurrence open dedup, with a documented bounded counting policy. An attributed review view must not consume the later capture/log signal. Preserve latest-owned-open and 24-hour expiration semantics, including equal-time ordering.
- Supply privacy-safe successful capture/log measurement adequate for organic history/review -> subsequent capture and D7/D30 cohorts, using the existing analytics pathway. Keep it distinct from notification association and from foreground-only activity.
- Add opt-out/category transition measurement needed by the guardrails. Do not derive user intent from delivery failure or permission unknown.
- Use closed reason/source-kind enums; current `reason`/`source_kind` accept any regex-shaped string, which does not enforce the parent's reason enum contract. Never persist request/error text as a diagnostic/analytics property.
- Batch/queue bounded analytics transitions so optional analytics writes do not serially dominate per-candidate processing. Keep operational evidence authoritative when analytics is disabled.
- Update formulas to match events actually produced, with numerator/denominator, cohort anchor, qualifying actions, observation windows and receipt-coverage limits.

Required regressions: open -> review view -> journal/habit action, organic history/review -> action, expired/replaced open attribution, opt-out transition, analytics disabled/failing, private regex-shaped strings rejected.

## Completion and handoff

Runtime prerequisite observed during review: the w5 log contains Home request failures on September 13 at 11:42 with `no such table: retention_source_exposures`. Confirm the target database's migration state and follow the documented deployment order before runtime qualification. This review did not apply migrations or mutate the database; do not hide missing schema with silent empty-data fallbacks.

Implement in the order above, adjusting local sequencing for dependencies. First add the smallest failing regression for each confirmed issue, then correct the authoritative owner and affected callers. Keep code idiomatic and cohesive; factor pure required identity/eligibility contracts and small orchestration helpers where they remove duplicated semantics. Avoid an unrelated repository rewrite.

- [x] All seven correction groups and their required behaviors are implemented; parent acceptance is reassessed end-to-end.
- [x] Focused tests exercise real transitions/callers and pass. Static source checks supplement, not replace, behavioral coverage.
- [x] Schema/data corrections use additive migrations with reset parity, ownership/export/deletion/cleanup updates where needed, and exact deployment order documented.
- [x] Deterministic UI review confirms usable save/conflict/navigation/settings/offer states on web/mobile using the existing design owners. No browser formatting iteration.
- [x] Completion report distinguishes actual local evidence from physical-device/provider/staging release checks. Record limitations honestly; do not repeat the first report's all-complete claim based only on its existing 22 tests.
- [x] Inspect the slot log and make the required atomic commit. Do not run landing operations until requested.

## Worker completion report

Implemented 2026-09-13 in slot `w5`.

- Corrected recurring occurrence identity, durable grouped-habit member consumption, legacy Weekly Review routing, source-derived destinations, exact retry/revalidation, unsolicited-source cooldown, category priority at discovery and serialized submission, and per-unit failure isolation in the existing scheduler/outbox pipeline.
- Reworked Weekly Review facts around completed cadence periods and bounded source reads. The review now carries Story precision, prioritizes journal/Story/achievement selection before final chronology ordering, validates frozen and selected sources against current owned data, preserves empty-reflection revisions, and rejects unsupported ancient materialization while retaining saved reflections.
- Hardened reflection editing with owner/week/revision fencing, typing-safe delayed saves, explicit conflict recovery, and guards for same-route week changes, route leave, back/forward, and unload. Native receipt/tap state now survives listener recreation and is fenced through observation, resolution, account changes, and navigation; grouped habit dates and safe legacy fallback are preserved.
- Added meaningful mutation outcomes for canonical Journal, Habits, Story, and media commits. Operational retention activity is persisted as an idempotent durable intent, processed immediately when possible and by the minute worker with leases/backoff, monotonic state updates, lifecycle filtering, account deletion ownership, and reset-schema parity.
- Added additive migration `0037_notification_retention_corrections.sql` after `0036_notifications_weekly_review_retention.sql`. It creates the activity-intent queue/index/lifecycle guards and repairs unsubmitted legacy Weekly Review routing without replaying consumed work. The runbook records exact deployment order and diagnostics; `STRUCTURE.md` maps the new persistence boundary.
- Focused verification: `pnpm -s test:notification-retention` passed 39 tests with 0 failures, including recurrence, month/multiweek carry-in facts, historical configuration/end/archive boundaries, lifetime achievements, stale sources, reflection revisions, revalidation races, malformed-account isolation, a 51-row priority batch edge, durable activity replay, migration execution, resolver ownership, analytics, and deterministic Vue/native contracts. `git diff --check` passed.
- Deterministic UI review used the project design documents and SFC parse/script/template compilation. No browser/Playwright formatting inspection was used. Per scope, build, lint, typecheck, broad/integration/E2E suites, landing gate, sync, and PR creation were not run.
- Still external and unqualified: applying migrations in staging/production, physical Android/iOS and APNs/FCM receipt/tap behavior, iOS signing, Cloudflare trigger/concurrency qualification, production feature-gate activation, and PostHog report configuration. FCM acceptance remains distinct from observed receipt/delivery.
