# T0031 - Notifications, Weekly Review, and Resurfacing Retention

Status: Implementation reviewed and corrected; focused checks passed; external release qualification pending
Owner: One worker, implemented in the ordered stages below
Baseline: Root repository inspected 2026-09-12; extends the existing T0029 reminder foundation and T0030 account-data lifecycle.

Scope update (2026-09-30; staging deployment completed 2026-10-01): Weekly Review is excluded from T0031. Its requirements and acceptance criteria below (and in Part 2) are superseded. Its UI, APIs, notification category/routing, persistence, export fields, and analytics have been removed. Staging migrations `0043_remove_weekly_review.sql` and `0044_account_export_v5_reset.sql` were applied after the already-present 0041/0042 effects under a coordinated deployment pause; do not replay 0042 or 0043. Canonical exports now use v5 with complete collection counts and portable display settings, without retired plans or operational acquisition/offer state. Saved data and both existing READY archives were preserved; the legacy recovery export remains a separate contract. The v5 preview deployment, restored minute/hour cron and a live disposable v5 archive were verified. Production was not migrated or deployed. The remaining notifications, resurfacing, and reactivation scope is unchanged.

## Review continuation

Scope update (2026-10-05, weekday due-filter follow-up): This supersedes the two mutually exclusive modes below. Weekdays always apply; **Only remind when due** is an unchecked-by-default checkbox adding Today’s due filter within selected days. All weekdays plus checked reproduces the previous daily due-only behavior. Both wizards and Notifications settings share the checkbox, compact icon-free Nuxt UI segmented time input, and centralized centered warning-colored web mobile-delivery notice. Redundant reminder subtitle and generic due-status line are removed. Times still follow the account time zone; goal completion/report, consent, lifecycle, batching and atomic delivery safeguards remain intact. One-time migration `0047_habit_reminder_due_filter.sql` preserves existing due-only behavior by expanding their hidden weekdays to all days and advancing changed revisions; it leaves selected-day schedules and READY archives unchanged and resets only preparing exports for v7. Migration/deployment is pending; do not replay already-applied 0046.

Follow-up verification: notification-retention **74/74** and account-data **49/49** passed. Includes checkbox/time-model round-tripping (midnight, minute precision, cleared input), weekday-constrained recurrence across time-zone changes, due-filter/off-day dispatch suppression, preserved draft/conflict/retry semantics, the complete migration chain through 0047, paused/archived/deleting-account conversion and restored guard parity, historical READY exports, strict streamed/resumable v7 generation, and deterministic SFC/design checks. No build/lint/typecheck, browser/device checks, live migration/deployment, sync, landing gate or PR was performed in this follow-up.

Mobile goal-scope correction (2026-10-05): The history scope choice now belongs in step 3 (Goal), only for edits changing tracking/goal/cadence with existing entries. Reminder, identity, dates and blank-day-policy edits do not expose it. Reverting the configuration clears a history choice; save defaults to future unless the choice applies. Review shows the applicable scope. Notification-retention **74/74** passed, including binary/measured configuration changes, reverts, no-history cases, unchanged-goal save fencing, reminder-only retries and deterministic step placement/SFC checks. No migration, deployment, browser, build or landing operation was needed or performed for this correction.

Reminder loading follow-up (2026-10-05): Both wizards now hydrate immediately from the shared account-owned, fully loaded schedule/settings cache, including confirmed absence. Initial loads and explicit conflict reloads still await authoritative data; ordinary refreshes are quiet. Untouched drafts accept fresh data, edited drafts retain their fields/revision and surface remote conflicts for explicit reload. Failed refreshes retain cached controls; late responses cannot undo saves, consent changes, deletion or account/editor resets. A settings-only fetch or partial mutation never falsely establishes an empty complete cache. Existing concurrent UI edits were preserved. Focused notification-retention checks cover these states and deterministic SFC/loading contracts; no schema, migration, deployment or landing change is needed.

Loading verification: notification-retention **77/77** passed, including cold/warm/confirmed-empty caches, draft-preserving refresh/conflict/reload, cached refresh failure, saves during refresh, account/close invalidation, late reads after edit/delete/consent writes, settings-only cache completeness and deterministic SFC checks. The inspected slot-log tail had no new relevant errors. No browser/device, build/lint/typecheck, migration, deployment, sync, gate or PR was run for this loading change.

Scope update (2026-10-05): Habit reminders have two editable modes in both wizards and Notifications settings. **On selected days** is the default; it reminds while the current minimum goal is unmet, including partial count/measurement progress. Once-per-day checks skip any explicit report today (including zero). Limit/avoidance goals prompt for today's log, not doing more; being under the cap or reporting earlier in the period does not finish today. **Only when due** checks daily using Today’s due status plus these completion/report safeguards, without filtering by the retained weekday selection. Weekly/monthly totals have a concise period-end hint. Mode switching preserves weekdays; summaries show the effective mode. Both use the account-selected time zone, accept any local time, and retain activity/lifecycle/consent, batching, atomic budget/spacing, staleness and uncertain-send fences. Automatic categories keep quiet hours; check-in policy is unchanged. The user explicitly chose to migrate existing schedules to On selected days, retaining times/weekdays/consent/enabled/paused state. This supersedes the older urgency-only eligibility and habit quiet-hour wording. Migration `0046_habit_reminder_modes.sql` follows pending `0045`; it adds mode constraints and lifecycle guards, and resets only unfinished exports for canonical v6, preserving READY archives. No live migration/deployment is included in this implementation pass.

Focused verification: notification-retention **72/72**, billing/schema **59/59**, account-data **49/49** passed. Coverage includes minimum/limit/avoidance goals, all measured categories, weekly/monthly and interval boundaries, explicit zero/partial/complete reports, active ranges, daily recurrence independent of hidden weekdays, mode/time-zone/revision round-tripping, lost-create recovery, migration preservation and lifecycle guards, strict streamed/resumable v6 exports, and deterministic Vue SFC/design contracts. No build/lint/typecheck, browser/Playwright, live migration, sync, landing gate or PR was run. Physical-device/provider qualification remains a release step.

Staging rollout (2026-10-05): user-authorized 0045/0046 migrations were applied and verified on `tracker-app-preview` under a coordinated HTTP/cron/admission pause with affected-table backups and a Time Travel bookmark. Mode constraints, final trigger definitions, lifecycle/quota/active-habit fences, cleanup indexes and database integrity passed; schedule fields, consent, saved counts and all five export jobs (three READY archives) were preserved. The matching application/export v6 build passed and deployed as `a7188b41-d625-4bb4-b57b-a1692f87d9bb`; both crons and original gates/bindings/variables/logging/CPU budget were restored. Login 200 and unauthenticated reminder/export APIs 401 passed. No browser, broad test rerun, production change, sync, landing gate or PR was performed. Physical-device qualification remains separate. See the runbook for restricted rollout evidence and do not replay 0046 on staging.

The new version's live minute cron completed `ok` with zero exceptions/error logs. The hourly cron is restored/registered; its next hourly invocation was not awaited. Migration/deployment work is finished for preview, without rerunning the already-passed focused suites.

Scope update (2026-10-04): Per-habit reminders are now included in web/mobile creation and editing, in Schedule with an editable Review summary. Off by default, one reminder time per habit, suggested 20:30 and all weekdays; account timezone and existing quiet hours/actionability rules apply. Every owned active habit is eligible on Free or Pro, including retained habits after downgrade; there is no separate reminder quota. Custom schedules remain Pro-only. Existing downgrade-paused habits stay disabled until explicitly re-enabled. Explicit Allow notifications is separate from saving and explains its account-wide effect; denial does not prevent saving. Save the habit before the reminder; preserve drafts/revisions and the successful habit ID for reminder-only retries, reconcile lost reminder-create responses, and require explicit conflict reloads. Support one coalesced push for 200 simultaneous habits with bounded D1 queries/parameters. Migration `0045_habit_reminders_all_plans.sql` is additive and pending deployment; see the runbook. This supersedes the older paid-only/twenty-reminder rules below and in Part 2. Weekly Review remains excluded.

Review of implementation `dbdf52718` identified required correctness and coverage corrections. Prior completion claims are superseded until [Part 2 — Notification retention corrections](T0031_part2__notification-retention-corrections.md) is complete. Keep the original scope and resolved decisions; follow Part 2 for the remaining work and regression checks.

## Objective

Deliver a restrained, deterministic retention system in which users capture daily life, rediscover meaningful history, and review their week. Implement a useful Weekly Review on web and mobile; improve daily/habit reminders and high-confidence resurfacing delivery; add two explicitly opted-in inactivity reminders; unify preferences and privacy-safe measurement through the existing notification infrastructure.

Success is useful return visits and continued capture, not more pushes. Nothing in this ticket may restrict access to existing personal history or make exporting/deleting it harder.

## Scope and Non-scope

In scope:
- Shared notification policy, category preferences, scheduling, eligibility, suppression, validated destinations, and lean outcome instrumentation.
- Deterministic Weekly Review facts, chronology, relevant historical content, optional saved reflection, and web/mobile presentation.
- Focused changes to existing resurfacing candidate access so Home, review, and notifications share source semantics and exclusions.
- Additive persistence/migrations, account ownership/export/deletion implications, and a concise operational runbook.

Out of scope:
- AI summaries/extraction, inferred emotions/importance, yearly-review product, new billing tiers, upsell campaigns, email, browser Web Push, notification inbox, badges, rich-media lock-screen notifications, and exact alarms.
- Replacing the accepted Home/Story/resurfacing designs or rewriting the existing ranking algorithm.
- Phase-ended resurfacing. Preserve phase-start anniversaries only; do not recreate the removed Milestones feature. Existing internal `habit-milestone` identifiers may remain for compatibility; user-facing copy says habit achievements.
- Local scheduling of these recurring categories. Retain unrelated native local-notification capabilities but do not schedule a second copy locally.
- Build, lint, typecheck, broad gate, integration/E2E/provider tests, and browser/Playwright visual checks. Those are handled later. Use the focused checks specified below.

## Resolved Product and Architecture Decisions

1. **One server pipeline.** Extend Cloudflare scheduled work -> D1 schedules/outbox -> FCM -> installed Android/iOS app. Keep the existing Firebase Messaging plugin and native capability boundary. No new queue vendor, service, or notification SDK.
2. **Web parity in value, not transport.** Web has Weekly Review, in-app resurfacing, and account preferences. Push remains native-only at launch, as already promised by T0029. Web must say an installed app is needed to receive reminders; never request browser permission.
3. **Preserve commercial boundaries (updated 2026-10-04).** Per-habit reminders, one daily check-in and optional automatic memories are Free and Pro. Custom schedules remain Pro. Reactivation is optional on both tiers and consumes the same delivery budget, not a paid schedule allowance. Do not add provider-specific access checks. On downgrade, pause paid account/custom schedules without deleting them or auto-resuming them later; retained habit reminders remain eligible. Weekly Review is retired.
4. **Do not silently subscribe anyone.** Preserve existing opt-ins and disabled states. New categories default off. Permission grants alone never enable categories or delivery. Examples/demo data never qualify as activity or notification content.
5. **Weekly window:** Sunday 00:00 through the following Sunday 00:00, end-exclusive, in the account schedule timezone: a completed Sunday-Saturday week. Make it available Sunday morning; default Pro notification suggestion is Sunday 20:30. This gives a complete, deterministic week before an evening notification, rather than reporting a still-open Sunday as final. Explicitly display its date range. This review window does not change journal dates or habit cadence/week definitions.
6. **Same review for different notification days.** A customized weekly reminder opens the latest completed review, not a new rolling window. Deduplicate by account + review week, regardless of schedule count, revisions, timezone edits, and notification time changes.
7. **Quiet, bounded delivery (updated 2026-10-05).** User-configured habit/custom reminders may use any local time in the account's selected time zone. Preserve 22:00-08:00 quiet hours for daily check-ins, automatic memories and reactivation, including retries. Preserve maximum three nontransactional submissions per account/local day and at least 60 minutes between submissions for every category. Preserve one selected recently active eligible device, not a broadcast to every device. Delivery is best effort, never medication/alarm-grade.
8. **Private by default and for this entire pass.** All external notification titles are `All My Days`. Bodies are category-level copy; no user text, names, thumbnails, counts revealing private behavior, or private labels. Structured payloads contain only routing metadata and opaque identifiers needed by the app. No public share links.
9. **Separate facts, policy, and transport.** Framework-independent review/eligibility rules belong in `lib/domain/`; repositories load and persist account-owned data; orchestration evaluates due work; FCM only delivers approved payloads. Components render normalized facts and do not rank or authorize candidates.

## Verified Owners and Contracts to Preserve

| Concern | Existing owners and concrete implications |
| --- | --- |
| Reminder contracts/time | `lib/domain/reminders.ts`: schedule/payload schemas, `@internationalized/date`, quiet hours, budget constants. Preserve IANA-zone arithmetic and DST `compatible` disambiguation. |
| Reminder CRUD/access | `server/db/repositories/reminders.ts`, `server/api/reminders/settings.*`, `server/api/reminders/schedules/`, `app/composables/useReminders.ts`. Existing optimistic schedule revisions, quota errors, consent, and downgrade state remain authoritative. |
| Scheduling/delivery | `server/utils/reminderScheduler.ts`, `server/db/repositories/reminderDelivery.ts`, `server/utils/fcm.ts`. Preserve atomic enqueue/advance, leases, submission reservation, invalid-token fallback, bounded retries, and terminal ambiguous outcomes. |
| Scheduled runtime | `server/plugins/story-ingestion-cleanup.ts`, `nuxt.config.ts`, `server/utils/billingConfig.ts`, `wrangler.jsonc`, `wrangler.staging.jsonc`. Existing minute work and hourly cleanup remain; preview cannot send production pushes. |
| Schema/ownership | `server/db/schema.ts`, `server/db/client.ts`, `server/db/migrations/`, reset/schema definitions used by existing tests. D1 constraints and quota/account-lifecycle triggers are part of correctness, not implementation trivia. |
| Native registration | `app/composables/useNativeCapabilities.ts`, `app/utils/nativeFirebaseMessaging.ts`, `app/plugins/capacitor-native.client.ts`, `server/api/native/push-token.*`, `server/db/repositories/pushDeviceTokens.ts`. Current dependency is `@capacitor-firebase/messaging` 8.5.1. Preserve genuine FCM tokens on both platforms, ownership-generation guards, logout revocation, listeners/cleanup, deferred startup. |
| Settings | `app/components/reminders/RemindersSettingsCard.vue`, `app/components/app/OptionsModal.vue`, `app/pages/app/settings/index.vue`, `app/pages/app/settings/[section].vue`. Mobile currently separates Notifications permission from Reminders schedules; unify the experience without losing links. |
| Resurfacing | `lib/domain/home.ts`, `server/db/repositories/home.ts`, `server/api/home/resurfacing/`. Preserve `resurfacingKey`, source identity, date precision, frozen daily selection, carry-forward behavior, daily dismissals, permanent exclusions, and seen markers. |
| Resurfacing UI | `app/components/home/HomeResurfacingCard.vue`, `app/components/mobile/today/MobileTodayResurfacing.vue`, `app/composables/useMeaningfulVisibility.ts`. Keep media immersive and reuse existing source accents and navigation. |
| Journal | `server/db/repositories/appData.ts`, `lib/domain/journal.ts`, `lib/domain/appData.ts`, `app/composables/useDiaryData.ts`, `app/pages/app/journal.vue`. Preserve summary/journal/media distinctions and actual semantic non-empty text detection. |
| Habits | `server/db/repositories/habits.ts`, `lib/domain/habitProgress.ts`, `habitConfigHistory.ts`, `homeHabits.ts`, `app/pages/app/habits.vue`. All goal directions, cadence, historical configurations, explicit zero, missing entries, and archived history remain meaningful. |
| Story/media | `server/db/repositories/story.ts`, `media.ts`, `lib/domain/storyDates.ts`, `app/pages/app/story.vue`. Preserve original event/phase titles/descriptions, exact versus approximate dates, account-scoped private media access. |
| Analytics | `lib/domain/analytics.ts`, `app/composables/useAnalytics.ts`, `server/utils/analytics.ts`. Extend the existing typed PostHog pathway and enabled switch; do not install another analytics SDK. |
| Account lifecycle | `lib/domain/accountExport.ts`, `server/db/repositories/accountLifecycle.ts`, `server/utils/accountExportJobs.ts`, `accountDeletionJobs.ts`, `docs/account-data-ownership.json`, `docs/account-data-ownership.md`. New user notes/preferences are exportable; operational records are purgeable; deleting accounts cannot receive pushes or acquire new records. |

Verified gaps to fix rather than preserve:
- Check-in defaults/migration currently point to Journal, not Home; eligibility only checks journal/status/media.
- `weekly_reflection` currently defaults to Story and falls through to unconditional eligibility: there is no Weekly Review model.
- Resurfacing evaluation calls the full `fetchHomePayload()` and accepts essentially any unseen real selected card. That loader also bootstraps first-load preferences and loads full dashboard/history inputs.
- Habit reminder routing currently labels its source `habit-milestone`, even though a reminder is not an achievement.
- Native foreground handling always adds a toast and does not deduplicate receipt events or avoid already-open destinations.
- Outbox status `delivered` means FCM accepted the request, not proven device delivery. Do not derive a delivery metric from that name.
- Device token `lastSeenAt` is registration freshness, not authoritative human inactivity.

## 1. Shared Preferences, Permission, and Daily Actions

### Canonical settings

Use `reminderAccountSettings` and `reminderSchedules`; do not create a parallel preference tree in `userPreferences`.

- One Notifications settings entry on each platform: account delivery master toggle, installed-device permission/status where applicable, then Daily check-in, Habit reminders, Memories and anniversaries, Weekly Review, and Occasional reminders (reactivation).
- Existing custom Pro schedules remain editable in an advanced section; do not remove user configuration.
- Preserve five Pro account schedules. Habit reminders have no independent quota: one per owned active habit on either plan. Reactivation is a system category outside those allocation counts, not a user-creatable custom kind that bypasses quotas.
- The category's effective state combines master consent, its own enabled state, entitlement, device availability, and runtime gate. Clearly distinguish `Off`, `Permission needed`, `Paused on Free`, and `Unavailable in this build`; never display a successful enable when permission/registration failed.
- Keep one canonical write path with validation and revision/conflict handling. Disabling suppresses unsubmitted queued occurrences. Enabling or re-enabling only schedules future occurrences, not missed backlog.
- Redirect the old mobile Reminders route to the unified settings section while retaining incoming links. Web stays in OptionsModal rather than entering mobile-only routes.

### Contextual permission offer

- On installed mobile only, after the first successfully saved real journal entry, habit log, or Story item, offer one dismissible in-app `Set a daily check-in` action, after the save UI settles. Creating an unlogged habit alone may expose its explicit reminder action but must not interrupt creation with an OS dialog.
- Persist that this contextual offer was shown/dismissed per account. Do not repeat it on other devices, every save, new login, or a failed save. Settings always remains available. A conditional DB update can establish a single winner when two devices first qualify.
- Offer opens the notification settings/compact configuration with 20:30 suggested, not the OS dialog immediately. Only explicit Enable requests native permission. Permission rejection preserves a recoverable draft/configuration and leaves effective delivery off.
- Existing users with real history are not all prompted on deployment. Qualify through a new successful action, not a migration scan. Demo, example, snapshot import, and background cleanup do not trigger the offer.

### Daily check-in

- Destination is always Today (`/app`), including migrated check-in schedules, payloads not yet submitted, UI defaults, server validation, and old native payload handling. Custom reminders deliberately pointing to Journal are unchanged.
- Default new time is 20:30; preserve existing chosen times.
- At due time, suppress if the user already has today's meaningful journal capture (summary, semantic journal text, valid status selection, or attached media) **and** no currently actionable habit remains according to shared Today rules. A journal save alone must not suppress a reminder while due habits need logging.
- If there are no active habits, today's meaningful journal capture is sufficient. An explicit failed/zero habit report counts as a report, not automatically success; respect normal actionable/resolved semantics rather than treating all zeros as missing.
- If Today is in foreground/recently used within ten minutes, suppress that occurrence. Do not queue an extra catch-up prompt afterward.
- Body: `A moment to check in with your day.`

### Habit reminders

- Require an explicitly enabled per-habit schedule on either plan. Do not infer times from titles or automatically create reminders for unscheduled habits.
- Evaluate the habit's actual active date range/cadence and current period using historical configuration-aware domain helpers. Deleted/archived/not-due/resolved periods suppress delivery.
- Never urge an at-most habit toward its maximum. A missing report is not evidence of failure; only offer logging where existing period rules consider a report/action outstanding. Test binary/count/measure and at-least/at-most separately.
- Combine simultaneous eligible habit schedules into one neutral notification; one target opens its logging flow, several open the relevant date's Habits view. Re-evaluate the grouped members before sending; if only one remains, route to that one.
- Body: `A reminder you set is ready.` No habit name or custom label.

## 2. Weekly Review: Facts and Persistence

### Contract and ownership

Introduce a cohesive domain/repository pair (recommended `lib/domain/weeklyReview.ts`, `server/db/repositories/weeklyReviews.ts`) plus authenticated `/api/reviews/weekly` read and reflection mutation APIs. Add `/app/review` as a shared web/mobile route with a validated Sunday `weekStart=YYYY-MM-DD` query; default to the latest completed window. Explicit invalid/future windows return a safe validation response, not an unbounded query.

Normalized response contains: version, week start/end-exclusive, timezone used, computed-at instant, eligibility/reason, fact counts, up to ten chronology items, up to one historical resurfacing card, and optional user reflection with revision. Use discriminated source references, not UI-specific HTML or duplicate stored copies of journal/Story content.

- Persist user reflection and a small review identity/metadata record keyed by account + week start. Record timezone on first materialization; travel must not rename existing review identities or produce a second notification for the same week.
- Compute facts from current authorized source data. A cache is optional; if used, invalidate through the existing account content revision and never retain deleted source content or stale media URLs. No background job generates permanent copies of private text/media.
- Historical weeks may be opened and their content facts computed before activity instrumentation existed; mark notification eligibility unknown/ineligible when reliable action-day facts are unavailable. Do not backfill consent, activity, or notifications from speculative timestamps. The review date navigation is bounded by the earliest real account content, not a pre-generated archive of empty weeks.
- Materialize on review access or eligible due notification, not for every account every minute. Query bounded date ranges and account IDs, aggregate before loading excerpts, and cap preview selection. Do not call full `fetchHomePayload()` to assemble a review.
- Separate lightweight notification-eligibility facts from richer user-requested review content. The scheduler does not need full-size media, all habit logs, or full journal documents.

### Fact definitions

- **Journaled:** distinct journal dates in the window with a non-empty summary or semantic journal text. Whitespace/empty editor markup, mood-only selections, media-only days, and generated examples do not count as journaled.
- **Habit progress:** completed eligible habit periods whose actual period end falls inside the review window, using the habit's own cadence boundaries and applicable configuration versions. Count each period once, not once per report/day. Exclude goal-less/undefined eligibility from the denominator; never label unreported at-most periods successes by default. Show `X of Y periods completed`; hide the rate when Y is zero. Do not fabricate a universal daily completion rate for weekly/irregular habits.
- **Media added:** distinct successfully attached original user media items with attachment creation instants in the review interval, across Journal and Story. Count a video once; exclude derived posters/thumbnails, reservations, drafts, pending/deleted objects, and duplicate links to the same original. A backdated upload is activity now but belongs to its historical journal/story date in that feature.
- **Story added:** separately count real events and phases created in the interval; label them as added, not as having occurred this week. Original event/start dates remain visible. An ongoing phase is not seven new activities.
- **Achievements:** reuse existing trustworthy completed habit achievement/streak facts; no new threshold ladder, streak coercion, or speculative performance change claims. Absence of a reliably computable fact means omit it.
- **Active days for notification eligibility:** distinct local dates with a real capture/log action in the window: nonempty journal record create/update, explicit habit report create/update, original media attachment, or Story create/update. Editing an old entry can qualify as activity without inflating `Journaled`. Do not count mere record allocation, preferences, examples, imports, scheduler work, failed/aborted writes, or the optional review note itself.
- Notification threshold: at least **two distinct active days**. This is intentionally conservative and configurable in one policy owner. Review remains viewable below the threshold without an empty push or judgmental copy. If existing timestamps cannot distinguish import/background activity, use the minimal successful-action recording contract described in section 5; do not guess.

### Content selection and reflection

- Chronology prefers real journal dates with content/media in the review window, then newly added Story items, then reliable habit achievements; order by date with a stable source-kind/ID tiebreaker. Deduplicate source identities, group the same journal day's summary/media into one item, initially select at most two per date, and use remaining capacity chronologically. Label historical Story additions honestly.
- Optional historical block uses the shared candidate rules for exact anniversaries or `week-year` matches to this review window, respecting source precision/exclusions and recent cross-surface exposure. No mandatory historical block and no generated filler.
- End with `What mattered most this week?` and two optional choices: select one source item from this review, or write a plain-text note (maximum 1,000 characters). Support either or both, edit/save/clear, and make skipping effortless.
- Persist selection as owned type/ID, not a private content copy. Validate it belongs to the permitted review candidates; deleted selected content becomes `Item no longer available` while retaining the user's note and ability to clear/change selection. Do not silently redirect to a different item.
- Reflection saves are idempotent account+week upserts with optimistic revisions; conflict returns current revision and preserves unsaved input. No automatic append into the daily journal, no AI, no billing gate.

### Weekly notification

- Keep internal `weekly_reflection` compatibility; display `Weekly Review` and route to `/app/review` with the exact stored week.
- Default Sunday 20:30 for new Pro schedules; preserve chosen weekday/time. Latest completed Sunday-Saturday window is the target for any chosen day.
- Require threshold, active consent/Pro schedule, available device, and no previous view of that review. Re-evaluate immediately before submission.
- Body: `Your week in All My Days is ready.` A review takes precedence over a generic check-in at the same due time. Consume the check-in occurrence as superseded, not delayed into another push; the review page includes a quiet link to Today.

## 3. Resurfacing: Shared Selection, Stricter Push

- Reuse the existing Home candidate builders, selection identity, source dates/precision, and semantic card payload. Extract only the needed reusable boundary from `home.ts`; no broad decomposition of the repository.
- Expose explicit selection/read behavior: Home may establish its existing frozen daily selection; notification evaluation may read/establish that same selection but must not initialize onboarding preferences or mark it viewed. Weekly history queries must not freeze seven artificial Home days, advance Home history, or mark unseen candidates viewed.
- In-app ranking/carry-forward stays unchanged. Push is a stricter filter of real shared candidates, not a separate Free/Pro algorithm.
- Push-eligible sources: exact full-year journal/media anniversaries with actual content; exact full-year event/phase-start anniversaries with day precision and no approximate flag; and an existing significant habit achievement reached in the preceding two local days and not previously exposed/notified for that achievement occurrence.
- No push for arbitrary recent journal days, temporary week/month/quarter test lookbacks, half-year fallback, `week-year` fallback, approximate dates, phase endings, examples, or empty items. These can retain their accepted in-app behavior where already supported.
- Preserve the existing leap-day anniversary mapping rather than inventing contradictory dates; exactness follows the shared rule, covered by a fixture.
- Maximum one memories push/local day and three in a rolling seven-local-day window, additionally subject to the overall budget. Body: `A memory from your journey is ready.`
- Journal/media navigates to the source day and correct tab; Story navigates to the saved event/phase; achievement opens its habit/history context. Do not route every resurfacing kind to Story.
- Use a canonical source identity to avoid sending the same source under a different lookback key within seven days. An achievement identity includes its achieved threshold/period so it does not permanently suppress the entire habit.
- Reuse meaningful-visibility observation for exposure; fetch/render preparation alone is not a view. A genuinely viewed review historical card can suppress its subsequent push, and vice versa for repeat surfacing selection. A sent-but-unopened notification must not mark an item seen or make it vanish from Home: this is a continuation, not redundant exposure.
- Exact notification taps may open the intended item despite cooldown. Cooldown prevents unsolicited repetition, not user-directed access. Permanent source exclusions apply across Home, review history, memories push, and reactivation candidate selection; ordinary chronology/source access remains available.
- Cross-surface exposure filters apply before selecting a new optional history item. Do not replace an already frozen Home card mid-day just because it appeared in a review; preserve the current day's stable card and apply suppression to future unsolicited selection/push.
- Daily dismissal suppresses that day's unsolicited repeat exposure; hiding one item must not disable the entire notification category.

## 4. Reactivation Without Chasing

- Explicit `Occasional reminders` toggle, off by default, separate from daily schedules and memories. Show concise copy explaining at most two reminders after a break. Requires master opt-in, a registered device, and at least one real saved capture/log; example-only accounts never qualify.
- One inactivity cycle starts from the latest authenticated foreground session or real successful user action. Eligible windows are the third and seventh local dates after that activity, at the account's daily check-in time or 20:30 if none. Each stage has one logical occurrence; after the second, stop until the user returns.
- Maintain indexed `nextDueUtc` and a generation/revision for the cycle. A return invalidates pending old-cycle work before creating future eligibility. Do not use token refresh, auth refresh, HTTP polling, cron, analytics transport, or a tab left in background as user activity.
- At day three or later, suppress generic daily check-ins and automatic memories until return; opted-in reactivation replaces those generic prompts rather than being layered on top. Explicit habit/custom schedules remain governed by their own consent. Weekly review sends still require fresh real activity and the shared budget. Explain the quiet-after-a-break behavior in settings.
- Select a currently available unread review first, otherwise a high-confidence unviewed memory only if the Memories category is enabled, otherwise Today. Bodies: `Your recent week is here to revisit.`, `A memory is here when you want to revisit it.`, or `Pick up your day whenever you are ready.` Never imply content exists when it does not.
- Exclusion/seen/cooldown/ownership checks still apply. If another category already supplies the selected review/memory, suppress reactivation instead of double-notifying. Do not retroactively send day three at day seven or replay stages after deployment/downtime.
- Existing accounts acquire an inactivity baseline only from actual post-release foreground activity/consented setup; no campaign triggered by backfilling old timestamps.

## 5. Scheduling, State, and Failure Contracts

### Minimal new durable state

- Account retention activity state: last foreground/action timestamps, cycle generation, next due stage/time, and contextual-offer state; account scoped, updated monotonically using server time. Background dispatch never writes activity.
- Small day-level activity facts (unique account + local date + permitted action category) where needed to distinguish real commits from imports/background writes and support weekly eligibility. Record after successful canonical mutations; failed analytics cannot prevent these operational facts. No raw content, arbitrary property bags, or per-keystroke events.
- Weekly identity/reflection/view metadata and minimal source exposure/cooldown records, preferably extending existing seen/history ownership where semantics fit.
- Extend the existing outbox for review/reactivation routing and logical occurrence keys. Recurrence without a user schedule must have validated account category/cycle refs, not invented schedule IDs or weakened validation for all payloads.

### Correctness requirements

- Use additive migrations and update CHECK constraints, Drizzle/reset parity, schedule kind guards, allowance/downgrade SQL, and account deletion/export registries wherever schema changes require it. Never edit an already-applied migration to introduce new behavior.
- All reads/mutations resolve authenticated owner server-side via existing cookie/bearer/demo boundaries. No client-supplied user ID, date range, source ID, entitlement, or notification ID can bypass ownership. Demo remains read-only/no sends. Reject writes for accounts in deletion.
- Foreground activity reporting is authenticated, rate-limited/coalesced (on launch/resume or visible navigation, at most once per five minutes), and nonblocking. Record only while the app is visibly active, including web. A late response from account A cannot alter account B's client state or pending destination.
- Keep one explicit account schedule timezone. On initial configuration suggest detected zone; on travel offer `Use <zone>` and require confirmation, as the current model does. Do not let a second device silently move every schedule. DST changes within that zone adjust automatically. Already-submitted work cannot be recalled; invalidate only unsubmitted obsolete occurrences.
- Calendar-day/week arithmetic uses `@internationalized/date`, not `24 * 60 * 60 * 1000`. Enforce logical occurrence uniqueness independently of schedule revision/UTC instant so changing time/zone does not resend a consumed day/week/stage. Distinct intentionally configured Pro schedules may still each occur once, subject to budgets.
- Preserve atomic D1 enqueue/schedule advancement and serialized account submission budget. Apply all new categories to the same strongest DB-level reservation boundary, not only a preflight count. Use a consistent clock parameter in deterministic rules and tests.
- Preserve existing batch limits (100 due schedules, 50 outbox items), bounded due-state scans and provider timeouts/backoff. New activity/review queries need account/date indexes. One malformed account/source must yield a safe diagnostic and advance/suppress its work rather than block unrelated accounts indefinitely.
- Maximum lateness remains 15 minutes for all pushes in this pass. Expire stale occurrences, align Android TTL and APNs expiration with remaining lifetime, never dispatch catch-up bursts, and never claim exact delivery time.
- Preserve the submission boundary: definite provider rejection may follow bounded safe retry rules; timeout/worker death after a possibly accepted submission is `unknown`, terminal for automated resending. Collapse IDs alone are not an exactly-once guarantee. Keep conservative budget reservation for uncertain outcomes.
- Priority for simultaneously due work: explicit habit/custom, eligible Weekly Review, daily check-in, memories, reactivation. Coalesce simultaneous habits. Lower-priority collisions are suppressed/consumed for that occurrence, not endlessly deferred. Enforce ordering during enqueue and dispatch/reservation, not in one array only.
- Opt-out, downgrade, deletion, source edits/deletion, schedule/cycle revision changes, token reassignment, and current account lifecycle must be checked again before submission. After irreversible submission, document the small unavoidable delivery race; never pretend it can be recalled.
- Keep provider success separate from verified device receipt. Existing `delivered` storage may be retained as a compatibility name but expose it as `accepted` in new metrics/contracts.
- Do not add an unauthenticated dispatch/debug endpoint or commit provider secrets. Keep reminder feature/environment kill switches and existing hourly cleanup intact. An unavailable billing/provider dependency must not break in-app review or account erasure.

### Native destination and receipt behavior

- Resolve notification taps by an owned outbox occurrence through an authenticated resolver, with schema-validated legacy fallback for old installed builds. The resolver returns a permitted app route/typed target, not arbitrary URLs. A stale payload for another account must not open a matching record ID in the current account.
- Support cold launch and signed-out launch using existing deferred auth navigation. Retain intended route only for the authenticated owner; clear pending notification state on logout/account switch. Revalidate current content on arrival.
- Version new notification routing capabilities in device registration. Send new review/reactivation destinations only to devices advertising support; older devices retain supported existing categories. Missing capability means legacy, not latest. Keep legacy payload parsing for previously delivered notifications, and do not force a native upgrade or break auth to introduce these routes.
- Deleted/unavailable source: open its parent surface with a short `This item is no longer available` message. No repeated dialog, crash, or login loop. Review links remain valid even when some source items have disappeared.
- Foreground receipt never interrupts editing, opens a modal automatically, or triggers a second local/system notification. Suppress toast when already at the destination; otherwise one quiet actionable toast per occurrence. Deduplicate listener replays on resume/HMR and clean up handles.

## 6. UI Composition and Design References

Read `DESIGN.md`, `DESIGN_WEB.md`, and `DESIGN_MOBILE.md`. Accepted source components named there outrank old mockups. Relevant media references: `design/mockups/web-resurfacing.html`, `web-resurfacing.md`, `mobile-resurfacing.html`, `mobile-resurfacing.md`. There is no accepted Weekly Review mockup: use the following composition rather than inventing a dashboard or guided tour.

- Home/Today: a compact `Weekly Review` row below the existing capture/resurfacing content, with date range and a clear open action; do not replace or reorder the existing journal/habit/resurfacing cards. Show when the latest week meets the threshold or has a saved reflection. A quiet review-history link remains in settings/navigation for users with sparse weeks; no empty promotional card.
- Review is a route, not a fifth mobile tab or a nested modal. Header: Back, `Weekly Review`, full date range, previous/next completed week controls. Mobile uses the accepted secondary header and one scroll owner; web uses the authenticated shell/content width. Return to the launching surface without losing its state.
- Body order: at most three compact headline facts (`Journaled`, `Habit periods`, `Media added`); chronological selected content; optional one historical memory; optional reflection. Story additions/achievements belong in chronology, not another wall of KPI cards. Hide unavailable/irrelevant metrics, not relevant explicit zeros.
- Reuse actual entry titles, descriptions, dates and media primitives. Media-led items stay immersive with aspect-aware sizing; text-only items stay compact. No new secondary poetic titles, invented importance labels, autoplay requirement, or duplicate content in multiple review sections.
- Put supplementary fact definitions in concise accessible help where needed, not dense onboarding paragraphs. Empty week: `No entries for this week yet.` with ordinary navigation/Today access, no failure/score language.
- Reflection has explicit Save and pending/error feedback. Preserve text on network error, provide retry, and guard navigation with unsaved changes using existing platform conventions. Do not auto-save private notes into analytics or a new offline store.
- Preserve theme/neutral-palette tokens, source accents, fonts, borders, spacings, button variants, loading skeleton geometry, visible focus, full accessible labels, wrapping, and mobile touch/safe-area/keyboard behavior. No hover-only mobile controls or variable text in fixed-height boxes.
- SSR reads use `useAsyncData`/`useFetch` and account-isolated caches; user mutations use the existing API boundary. Browser zone/visibility detection runs client-side after mount. Do not flash empty review, permission granted, or incorrect selected settings on first paint.

## 7. Privacy, Analytics, and Data Lifecycle

- Extend typed analytics events with category-level eligibility/suppression, queued/accepted/failed/unknown, observed receipt, opened, review viewed/reflection saved, and meaningful action after open. Reuse existing source-view/click events where possible rather than double-counting them.
- Operational state is authoritative regardless of analytics enabled status. Optional analytics failure must not prevent user saves, notification dispatch, or review rendering. Prefer exporting bounded transition events asynchronously; never wait on analytics per candidate.
- Allowed properties: category, platform, reason enum, source kind, plan where available, review activity/count bands, timing/delay, and opaque occurrence correlation. Prohibit content strings, habit/event names, media/URLs, custom labels, journal dates, notes, tokens, email, and arbitrary request/error objects. Apply an explicit allowlist, not the current generic scalar sanitizer alone.
- Record `received` only when a real native receipt callback is observed and `opened` only on actual action. Background receipt coverage is incomplete; expose unknowns, do not manufacture `delivered` from FCM acceptance. No BigQuery/export SDK expansion in this pass.
- Attribution: validated last opened occurrence for the same account, expiring after 24 hours. Count only a subsequent successful journal save, explicit habit log, Story/media commit, review view, or reflection save; classify action kind. A later open replaces the attribution context. Never claim causality from this association.
- Primary evaluation: weekly retained users performing a real capture/log action after consuming history/review. Supporting D7/D30 return/action cohorts and notification open-to-action ratios; guardrails are sends per user, opt-outs, suppressed sends, and failure/unknown rates. Supply event/formula documentation so the human can configure existing PostHog reports; no new analytics dashboard.
- Export reflection note/selection/date range/timezone and new user preferences through the existing account export contract. Operational activity, exposures, outbox records, and derived caches are not extra journal content and are deleted with the account. Register every new account-owned table and lifecycle trigger; prevent late jobs recreating deleted users' rows.
- Retain operational day-level activity for 90 days and notification diagnostics for 90 days; retain only minimal longer-lived occurrence tombstones needed for non-repetition, without private payloads. Exposure cooldown data can expire after its useful window, preserving existing seen semantics. Retain user reflections until user/account deletion. Cleanup is bounded hourly work; never purge pending/submitting records or weaken dedup by deleting its only key prematurely.

## Ordered Execution

1. Trace the listed owners and confirm current baseline; read local design directives. Record any intervening incompatible contract change in the ticket before proceeding, not a speculative rewrite.
2. Define typed policy/weekly facts, category refs, routes and exact eligibility functions. Add the additive migration and ownership/export/deletion treatment, including safe legacy check-in destination migration and preservation of consent.
3. Implement bounded review repository/API and reflection persistence; factor the minimal resurfacing access boundary and expose no new UI-derived selection logic.
4. Extend activity recording and reminder scheduler: check-in/habit corrections, weekly eligibility, reactivation cycles, source cooldowns, atomic budgets, safe failure recovery and privacy-safe copy.
5. Connect validated native routing/receipts, account-scoped reset behavior, consolidated settings/contextual opt-in, review route and Home/Today entry on both platforms.
6. Add the focused verification below, analytics allowlists and operational runbook. Review affected contracts against all acceptance criteria; do not substitute scaffolding, TODOs, mock success, or a test-only implementation for working production paths.

## Minimal Verification

Use small pure-domain tests and stubbed boundary tests in the existing TypeScript/node test style. Existing `tests/billing.test.ts`, `tests/home-cache.test.ts`, and `tests/account-data.test.ts` are references for contracts, not instructions to run their full suites. Add a focused unit runner only if the existing harness cannot run the selected cases without its integration suite.

Required fixtures/assertions:
1. Calendar/week boundaries: Sunday-Saturday, year rollover, leap-day anniversary, DST spring/fall, explicit timezone change, same-week/stage dedup after revision/time changes. Never calculate a day as fixed milliseconds.
2. Review facts/eligibility: empty editor markup, mood-only, media-only, real zero report, duplicate media links/video derivatives, backdated additions, imports/examples, two distinct active days, incomplete weekly period and historical habit configuration. Reflection ownership, size, stale revision, deleted selection.
3. Eligibility/collision: journal done + habit pending, all resolved, at-most and explicit zero, archived/deleted habit, weekly threshold/viewed suppression, paid schedule paused on Free, simultaneous weekly/check-in and multiple habits, exact versus low-confidence resurfacing and seven-day source cooldown.
4. Reactivation: one day-three/day-seven occurrence, return resets cycle, no late catch-up, category/master disabled, no historical content, no active-day baseline, background/token activity does not reset, concurrent activity revision invalidates a pending stage.
5. Boundary tests with fake clock/repository/sender: opt-out/deletion/revision/token owner checked before send; retryable rejection versus unknown outcome; expired TTL; privacy-safe payload and analytics allowlist; receipt replay; cold-auth/deleted-target resolver and account switch. Assert callers use the existing atomic submission owner for every category; do not replace DB guarantees with a mock counter.

Manually inspect changed migration statements against existing CHECKs, unique keys, lifecycle triggers and reset definitions; document the deployment order. Do not claim live migration/concurrency/provider qualification from unit tests. Do not run build/lint/typecheck, integration tests, or Playwright/browser formatting checks in this pass. Check UI deterministically against the named design owners and explicit layout rules.

## Acceptance Criteria

- [x] Weekly Review works on web and mobile for Free/Pro with accurate completed-week facts, bounded real chronology, optional shared history, editable reflection and safe previous-week navigation.
- [x] Daily check-in opens Today and accounts for pending habits; explicit habit reminders respect every supported cadence/direction and open actual logging.
- [x] Weekly push requires meaningful activity, an unviewed review and Pro scheduling; no empty review or example causes a notification.
- [x] Memories push is strictly high-confidence, source-aware, deduplicated and consistent with exclusions; existing in-app resurfacing presentation/ranking remains intact.
- [x] Two-stage reactivation is explicitly opted-in, stops after day seven, avoids daily chasing, and resets only on real user activity.
- [x] All categories obey one atomic account budget, consent, environment gates, timezone and stale-message policy; quiet hours apply to app-initiated categories, not explicit habit/custom schedules. Provider ambiguity cannot blindly resend.
- [x] Unified settings distinguish account intent from device permission, preserve existing schedules and paid limits, and never prompt on first launch or pretend web receives push.
- [x] Native tap/receipt behavior works through validated ownership-aware routes, auth continuation, deleted-source fallback, replay suppression and account reset.
- [x] Private content is absent from push/analytics/logging; FCM acceptance is not labeled verified delivery. Attribution measures meaningful actions without blocking the product.
- [x] New persistence participates in migrations, export/deletion/lifecycle fencing and bounded cleanup; reflection survives downgrade and optional analytics/provider outages.
- [x] Focused tests and deterministic UI/contract review are recorded with actual results; external release checks remain explicitly unqualified until a human performs them.

## Human: External Setup and Minimal Release Checks

No new paid provider is required. Reuse existing Firebase/FCM, APNs, Cloudflare cron, and optional PostHog setup. The worker must write a short runbook with exact existing environment names, migration commands/order, feature switches, and safe diagnostic queries; never include secrets or enable production sends during implementation.

1. Apply additive migrations in staging before enabling new behavior; retain old consent state. Confirm minute/hourly Cloudflare triggers and environment-specific reminder gates/FCM credentials. Exercise only staging test accounts initially, then enable production deliberately with a kill switch available.
2. On one physical Android and one qualified iOS build: enable a near-future reminder, background/close the app, receive/tap into Today, one habit and one Weekly Review. Then deny/disable permission, switch accounts, and open a notification whose source was deleted. Confirm generic lock-screen copy and no duplicate foreground notification.
3. Use a staging fixture/controlled clock through the existing nonpublic test facilities to inspect a populated and sparse review, Sunday/DST calculation, and the two inactivity stages without waiting a week. Do not create a public production clock override/dispatch route.
4. Compare one week's displayed facts to the user's real entries, save a reflection on one platform and read it on the other, verify account export includes it, and confirm Free retains review/reflection access after downgrade.
5. Configure existing analytics reports from the supplied event definitions; inspect one sample payload for privacy. Provider acceptance alone is not delivery qualification.

iOS signing/APNs credentials and appropriate Apple developer access remain external prerequisites. Continue implementing iOS code and shared functionality if these are unavailable; mark only native release qualification blocked, not the whole feature complete or halted.

## Reference Notes

Retention/behavior-design guidance applied: make the reward actual personal history, lower the friction of returning to the relevant action, ask for a small optional reflection after value, and favor fewer relevant prompts over anxiety/streak pressure. These are design hypotheses; validate retention and opt-out cohorts, not generic benchmark claims.

- Existing provider callbacks/token API: [Capawesome Firebase Messaging](https://capawesome.io/docs/plugins/firebase/cloud-messaging/). Preserve the installed compatible integration rather than copying a generic Capacitor Push Notifications tutorial.
- Provider reporting distinction: [Firebase message delivery](https://firebase.google.com/docs/cloud-messaging/understand-delivery). Acceptance, observed receipt and opened are distinct signals; background visibility differs by platform.

## Worker Completion Report

### Per-habit wizard follow-up — 2026-10-04

- Implemented the revised reminder scope in both creation/edit wizards with shared drafts, Schedule controls, editable Review summary, explicit account/native permission action and the existing account-timezone control. Reminder saves do not create habit configuration-history fields.
- Preserved successful habit IDs across reminder failures and unchanged retries; reconciled lost reminder-create responses; guarded stale owner/closed-editor results and draft revisions. Own account consent/timezone changes safely rebase only unchanged schedule revisions.
- Removed habit Pro/quota gates from CRUD, database admission, scheduler, capability reporting and both downgrade paths. Retained one-per-owned-habit uniqueness, archived/lifecycle fences, existing disabled states, custom quotas, shared atomic budgets and generic push copy.
- Complete same-minute groups of 200 are evaluated/coalesced without global-page splitting. Habit/check-in readers use bounded configuration/entry queries and fresh per-phase revalidation; all bound-parameter lists remain below D1's limit.
- Verification: notification-retention **60/60**, billing **59/59**, Cloudflare resource **8/8**. Includes real web/mobile creation/edit save scripts, failure/retry/conflict/account-change cases, migration-chain/reset parity through 0045, historical configuration tie rules, 200 reminders plus check-in under the request query budget, and completion/archive changes after reservation. Deterministic SFC/design checks passed; inspected slot-log tail had no new relevant errors/warnings.
- `0045_habit_reminders_all_plans.sql` is prepared, not applied live. Coordinated rollout instructions are in `docs/notification-retention-runbook.md`. No build, lint, typecheck, browser/Playwright, native-device checks, landing gate, sync, PR or deployment was performed in this phase.

### Final review report

Final review of Part 2 (`4b4a49981`) completed 2026-09-13 in slot `w5`. Remaining corrections were implemented directly; no further worker continuation is required for the reviewed implementation scope.

- Retained the atomic outbox submission boundary, additive migrations, durable activity-intent queue, bounded review readers, and shared web/mobile composition. No new provider, product policy, or architectural owner was introduced.
- Fixed inactivity-memory revalidation incorrectly applying the automatic-memory pause, account week-start handling in habit/check-in eligibility, and schedule edit/delete/expiry suppression overwriting uncertain submitted work. Activity intents run before minute scheduling; deletion races cannot requeue inactive-account intents.
- Revalidated carried-forward memories against current sources rather than reviving deleted cached text. Stored-media checks exclude unavailable attachments; report-cap overflow omits uncertain habit candidates; mixed historical configurations no longer fabricate achievements. Saved reflections remain reachable after source deletion. Stored-week notification revalidation uses the lightweight exact-week reader without loading report values or full review media.
- Fixed reflection typing loss during conflict recovery, overlapping saves, stale owner/week responses, and imprecise Story dates. Conflict recovery requires an explicit choice before saving; week controls pause during saves.
- Coalesced native taps through durable observation/resolution, fenced async session/results by account generation and deletion epoch, and mark replay completion only after successful work. Foreground reporting handles native background/resume and Today transitions without counting same-account auth refresh. Optional native-listener failure cannot interrupt mounting.
- Scoped action/preference analytics deduplication by account and completed the activity-intent/resurfacing-suppression ownership registry.
- Verification: `pnpm -s test:notification-retention` passed **49/49**, covering real client-script behavior for editing, delayed saves, repeated taps, account changes, foreground transitions and resume; SQLite migration chains and repository/scheduler transitions; and deterministic SFC/design contracts. `git diff --check` passed. The inspected final slot-log tail contained no new relevant errors or warnings.
- Read-only w5 schema inspection found none of `weekly_reviews`, `retention_source_exposures`, or `retention_activity_intents`. Apply migrations through `0036`, then `0037`, following `docs/notification-retention-runbook.md` before runtime qualification. No live migrations, provider activation, physical-device checks, browser inspection, broad build/lint/typecheck, landing gate, sync, or PR were performed. External release prerequisites and downstream retention improvement are not claimed complete.

### Part 1 worker report (historical)

Implemented 2026-09-13 in slot `w5`.

- Added the Weekly Review domain/repository/API and shared web/mobile route, bounded chronology/history selection, persisted optimistic-revision reflections, Home entry point, and timezone-stable review identities. Main owners: `lib/domain/weeklyReview.ts`, `server/db/repositories/weeklyReviews.ts`, `server/api/reviews/weekly/`, `app/pages/app/review.vue`, and `app/components/reviews/`.
- Extended the existing reminder pipeline with corrected Today/habit eligibility, strict resurfacing notification filtering and cooldowns, Pro Weekly Review scheduling, opt-in day-three/day-seven reactivation, category priority, privacy-safe payloads, native routing/observations, consolidated settings, and one-time native post-save permission offers. Existing atomic submission reservation remains the sole transport path.
- Added operational activity/exposure/attribution state, closed analytics allowlists, 90-day bounded cleanup, account export v2 reflection/preferences support, deletion ownership, and lifecycle fencing. `STRUCTURE.md` now maps the new architectural owners.
- Additive migration: `server/db/migrations/0036_notifications_weekly_review_retention.sql`, applied after `0035_story_detail_prompt_dismissal.sql` and before enabling reminder dispatch. Reset schema parity is in `lib/database/schemaDefinition.ts`. Migration CHECKs, unique keys, lifecycle triggers, and indexes were manually compared with the reset owner and exercised through the real `0000`-`0036` migration chain.
- Operations: `docs/notification-retention-runbook.md`; analytics/formulas: `docs/notification-retention-analytics.md`; export format: `docs/account-export-v2.md`.
- Focused verification: `pnpm -s test:notification-retention` — 22 tests passed, 0 failed. It includes pure policy, repository/scheduler boundaries, real migration-chain execution, API receipt replay/ownership checks, and deterministic Vue SFC parse/script/template compilation for the affected UI. `git diff --check` passed.
- No material product/architecture deviations. During verification, persisted review access across a westbound Sunday timezone change and retryable native receipt observation were hardened in their authoritative owners.
- Intentionally not run per ticket: build, lint, typecheck, broad/integration/E2E suites, browser/Playwright formatting checks, landing gate, sync, or PR creation. Physical Android/iOS behavior, APNs/iOS signing, FCM/provider delivery, Cloudflare staging migration/concurrency, staging feature gates, and PostHog report configuration remain external human release qualifications; FCM acceptance is not treated as verified delivery. No retention improvement claim is made without cohort data.

### End-process update — 2026-09-13

Staging migrations `0036_notifications_weekly_review_retention.sql` and `0037_notification_retention_corrections.sql` were applied in order to `tracker-app-preview`. A follow-up schema query confirmed the expected review/activity tables, delivery/activity indexes, and account-lifecycle triggers. Reminder/provider activation and physical-device qualification remain pending; production was not migrated.
