# Notification and retention runbook

## Deployment order

Current source sequence ends at `0050_single_checkin_schedule.sql`; **staging reminder effects through 0050 were verified on 2026-10-07**. Do not replay applied migrations. Production remains pending; inspect its actual effects before applying only missing migrations under explicit authorization. The following commands document the historical staging sequence, not work still pending there. Pause HTTP/export admission and all scheduled producers, drain executions and capture a backup/deployment identity before any new reminder migration:

Staging receipt (2026-10-07): applied the missing `0045_analytics_consent_deferrals.sql` using D1's atomic file import after a consent-table backup and Time Travel bookmark. The existing allowed decision was preserved with zero deferrals; lifecycle guards, foreign-key checks and database integrity passed, and `_hub_migrations` records the application. 0049/0050 were already recorded and their guards verified. The deployed older Worker's Pro limit projection remains five until the matching Worker rollout; the existing unique index already enforces one Check-in per account. Do not replay 0050 to fight runtime projection reconciliation.

`pnpm exec wrangler d1 execute tracker-app-preview --remote --config wrangler.staging.jsonc --file server/db/migrations/0047_habit_reminder_due_filter.sql`

`pnpm exec wrangler d1 execute tracker-app-preview --remote --config wrangler.staging.jsonc --file server/db/migrations/0048_notification_cadence_and_photo_preferences.sql`

Deploy the matching cadence Worker/export v8 generator before restoring original producers. 0047 preserves legacy daily due-only behavior; 0048 expands return stages, fences only legacy unsent return jobs and preserves existing baselines, consent, schedule times/opt-outs and submitted/unknown history. Legacy accounts cannot acquire retroactive day 0. Preparing archives enter exact-identity reset/cleanup; READY bytes remain unchanged. Verify CHECKs, lifecycle/active-habit guards, reset/migration parity, cleanup indexes and saved-domain/READY preservation. Never replay the one-time 0047 conversion. Production remains subject to explicit authorization and staging/device qualification.

## T0036 policy and rich-media release

New accounts have master consent Off, Daily check-in Off, memories at 09:00 On,
return reminders On and photo previews Off. Existing values and deleted schedules
are preserved. Return opportunities are elapsed account-local calendar days
0/1/3/5/7/14/30 at 20:30. Day 0 is once per account, anchored to the first
authenticated native foreground; require no saved action and two hours away.
Later real visits/actions reset days 1–30. Missed/blocked stages are consumed,
never caught up. Enabled check-in suppresses returns without resetting the cycle.

Settings no longer exposes master delivery, return-reminder or custom-reminder
controls on either platform. Their backend contracts and existing stored values
remain intact, including existing custom schedules. Mobile permission setup is
shown first only while permission is needed (or a user-initiated setup failed),
and is refreshed on resume. Explicit Enable registers the device before enabling
account delivery; granted permission alone never silently rewrites consent.

Habit/custom/check-in schedules retain chosen times and are exempt from automatic
caps/spacing. Resurfacing and returns share one account-local-day and rolling-24h
allowance; resurfacing wins. Automatic sends yield to activity in the last ten
minutes and eligible explicit reminders within ±60 minutes. Memories retain
unseen/confidence/exclusion, three-per-seven-local-days and source-cooldown rules.
Return reminders are always private text to Today; memory taps retain exact source
identity. Photo downloads do not count as memory views.

Rich media remains disabled by default. Text push does not require media config:

1. Configure private `REMINDER_MEDIA_SIGNING_SECRET` (at least 32 random characters)
   and the target's HTTPS `NUXT_PUBLIC_WEB_ORIGIN`. Never log capability URLs or
   include signing keys/tokens in public config, analytics, rollout evidence or PRs.
   Before enabling media, verify edge/access-log collection excludes full preview
   request URLs (including Cloudflare invocation metadata); disable full-URL
   invocation logging if the target cannot redact this route. App telemetry
   already replaces it with `/api/notifications/preview/[capability]`.
2. iOS embeds `NotificationService.appex` without adding another Firebase provider.
   Set project-wide `REMINDER_PREVIEW_ORIGIN` to that exact backend origin for both
   app and extension; sign both targets with the same team/provisioning setup.
   `REMINDER_MEDIA_VERSION=0` is the safe default. Android uses the installed FCM
   image renderer; `-PreminderMediaQualified=true` opts a qualified binary into
   capability 1. Its normal default is 0. OTA cannot grant either capability.
3. Qualify synthetic accounts on signed iOS/Android binaries: background/terminated
   image notification; correct cold-start/signed-out tap; text fallback on image
   failure; preview Off; consent revocation and account switch. For controlled
   staging qualification only, use capability 1 binaries and temporarily enable
   `NUXT_REMINDERS_RICH_MEDIA_ENABLED=true` under explicit release authorization.
4. Record device/build/evidence before enabling rich media for users. Rollback is
   `NUXT_REMINDERS_RICH_MEDIA_ENABLED=false`; no schema reversal is needed for
   text-only fallback. Do not deploy the previous Worker against the new cadence
   schema without a coordinated backup/application restore.

The preview endpoint accepts only HMAC-signed expiring capabilities and serves
one bounded existing JPEG/PNG thumbnail (≤1 MB), never originals. Every fetch and
long read rechecks account/master/category/photo consent, device ownership and
exact live source attachment. TTL is at most one hour and no later than occurrence
expiry plus 15 minutes. Revocation blocks subsequent reads, but already downloaded
lock-screen photos cannot be recalled. Shared caches and redirects are forbidden.

Qualification status: focused automated verification is recorded in T0036.
Preview migration/deployment and connected Android runtime testing were authorized
and performed on 2026-10-06. Signed iOS qualification remains pending: this Linux
workspace has no Xcode or attached iOS device. Keep general rich-media rollout Off;
temporary staging enablement is only for controlled device qualification.

## Earlier reminder rollout prerequisites and receipts

### Memories schedule backfill — 2026-10-06

Removed the web/mobile “Add Memories” action. First reminder initialization now
includes enabled Memories at 09:00 account-local time, including legacy accounts,
without changing legacy consent or onboarding eligibility. Existing-account reads
do not recreate deleted schedules.

Applied the operator-only `backfillMissingMemoriesSchedules` once to preview:
13 active accounts received missing Memories schedules; zero remain missing.
Verified daily recurrence, account timezones, future due times, no new duplicates,
and byte-equivalent existing settings/schedules (including disabled Memories).
Three previously uninitialized legacy accounts also received their expected
disabled check-ins; delivery/photo/return consent remained Off and defaults version
remained 0. Notification tests passed 92/92 and the settings component compiled.
No schema migration or production write was performed. Do not invoke this backfill
on reads or scheduled jobs: later user deletions must remain respected. Its default
batch limit is 100; any separately authorized rollout must verify remaining counts
and process further batches only as needed.

### T0036 preview migration receipt — 2026-10-06

Applied 0047 then 0048 to `tracker-app-preview` under a temporary HTTP 503 Worker,
removed crons, closed export/deletion/reminder admission gates and stopped the
verified w5 development writer. No export/reminder/deletion/activity/storage
execution held an active lease. Captured Time Travel bookmarks before each file;
affected-table SQL backups were loaded into SQLite and their row counts checked.
Migration verification passed: saved-domain counts unchanged, all three READY
archives unchanged, existing consent/schedules/activity/device records preserved
with the intended transformations, and foreign keys, integrity, guards/indexes
and expanded cadence CHECK/index intact.

Deployed matching cadence/export v8 Worker
`c0cb08e0-ec82-42f1-974c-c46a71b800f6`, restored both original crons and D1 gates,
and preserved live variables, secret/resource/rate-limit bindings, observability
and 30,000 ms CPU limit. Exports and dispatch are On; deletion remains Off exactly
as before. The minute cron completed `ok` with zero exceptions/error logs, and
migrated policy projections advanced normally. Login returned 200; unauthenticated
reminder/export reads returned 401; invalid photo capability returned 404.
Authenticated reminder/export/preferences/Home reads returned 200 in the Android
live app. No new export was created. Production remains untouched.

Controlled Android photo qualification exposed a runtime-binding defect: the
preview helper used build-time configuration and missed live Cloudflare flag/
secret/origin bindings. Its configuration now reads the deployed bindings, with
live Off/invalid values taking precedence over compiled defaults. A focused
regression test covers both enablement and fail-closed overrides. Accidentally
removed T0036 coverage was restored with user approval; all 91 notification/
retention tests pass. Private operational artifacts are outside Git at
`/tmp/w5-t36-rollout.jvib7G/`; never publish its data, tokens or capability URLs.

The user stopped the qualification loop for a status reset. Ordinary matching
Worker `d2ab2bcf-8f0e-45a2-ab12-f88f4be9b3c1` replaced the temporary diagnostic
wrapper. Rich media and the account's photo preference are Off again; the
synthetic occurrence/schedule and local diagnostic endpoint were removed. Android
authenticated APIs and background/terminated text delivery passed, but signed
photo requests still returned 404 despite passing coarse signature, consent,
device and lifecycle prerequisites. At that point photo delivery remained
unqualified; the Android follow-up below resolves the download failure.

### Android photo follow-up — 2026-10-06

The Cloudflare bundle had replaced Node `createHmac` and `timingSafeEqual` with
unsupported stubs. Preview signing/verification now uses Web Crypto HMAC SHA-256
with the same token format; 91/91 notification tests include independent Node-token
compatibility. The matching Worker build passed and code version
`ab08a944-6823-47d2-b1eb-54f7caec75bb` was deployed to preview.

Signed GET succeeded on both preview hosts, serving exactly 37,861 JPEG bytes
with `private, no-store`; tampering and live photo opt-out returned 404. Test GET,
not HEAD: this Nitro endpoint registers only GET. The user confirmed the photo
appeared in the controlled Android notification on the installed capability-1
binary. Prior phone fallback evidence and current automated fallback tests were
reused. This does not qualify signed iOS delivery or all cold-start/account-switch
cases. Restore the account's original photo preference, remove exact synthetic
records and return the general rich-media flag Off after qualification. Those
cleanup steps were performed; existing crons and application gates were retained.
Production remains untouched, and general release qualification remains pending.

Habit reminders: Off remains the wizard default, with 20:30/all weekdays suggested. Selected weekdays always constrain delivery. **Only remind when due** adds Today’s due filter; it never expands selected days. Completion/report, time-zone, stale and ambiguous-send safeguards remain; T0036 removes automatic caps/spacing from explicit schedules. These are best-effort mobile pushes, not alarm-grade reminders.

0047 follow-up qualification: notification-retention 74/74 and account-data 49/49 passed, including the complete migration chain, preserved legacy daily behavior/paused states, archived/deleting-account conversion, restored guards/indexes, READY archive preservation, and strict streamed/resumable v7 exports. This is local qualification, not a live rollout receipt.

1. Keep `NUXT_REMINDERS_ENABLED=false` for an initial release. Confirm the target's actual schema and migration history before running only missing files in order. Staging has effects through `0048_notification_cadence_and_photo_preferences.sql`. Earlier applied migrations are immutable.
2. A fresh database must apply the complete checked-in sequence through `0048`. Staging already has effects through `0048`. Do **not** replay `0042`, `0046` or `0048`: their additive statements are not idempotent. Do not replay the one-time 0047 conversion. Staging has no `d1_migrations` ledger; confirm effects and rollout receipts, not an empty migration list. For a target with only `0041`/`0042` effects and retired review tables still present, establish the deployment pause below and run:

   `pnpm exec wrangler d1 execute tracker-app-preview --remote --config wrangler.staging.jsonc --file server/db/migrations/0043_remove_weekly_review.sql`

   `pnpm exec wrangler d1 execute tracker-app-preview --remote --config wrangler.staging.jsonc --file server/db/migrations/0044_account_export_v5_reset.sql`

   Before `0043`, back up saved reflection notes and capture a fresh D1 Time Travel bookmark. The migration deletes Weekly Review notes, schedules, queued occurrences, review exposures and derived activity-day records. It rebuilds surviving tables and recreates all reminder guards plus `idx_reminder_outbox_expiry`, `idx_reminder_outbox_lease`, `idx_reminder_outbox_cleanup` and `idx_retention_source_exposures_cleanup`. Stop app writes and scheduled workers and let active executions drain before migrating; deploy matching code before resuming them. Its early guard refuses removal if a Weekly Review was submitted in the last 48 hours, preserving the remaining categories' daily budget and spacing. Keep sends disabled until that window passes and retry if needed. `0044` restarts in-progress exports through the existing cleanup protocol as v5; completed historical archives remain downloadable until their normal expiry. Rollback requires restoring the backup together with the previous application version.
3. Deploy staging and confirm `wrangler.staging.jsonc` retains both `* * * * *` and `0 * * * *` scheduled triggers.
4. Configure staging secrets `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, and `FCM_PRIVATE_KEY`; set `NUXT_BILLING_ENVIRONMENT=staging`, enable the existing billing projection, then deliberately set `NUXT_REMINDERS_ENABLED=true` only for controlled test accounts. The minute cron is the sole production owner that reconciles these deployment settings into `billing_runtime_state`; request and local-development paths only read that shared state. Confirm the projection has the intended `quota_enforcement_enabled` and `reminder_dispatch_enabled` values for the same environment after the cron runs.
5. After physical-device and data checks, inspect production's schema and apply only missing migrations through `0048`, under the same pause and explicit authorization. Use `tracker-app` and `wrangler.jsonc`. Sends remain off until `NUXT_REMINDERS_ENABLED=true` and the runtime projection gate are deliberately enabled. Either is a kill switch; photo previews additionally require their separate rich-media flag/qualification.

Existing analytics configuration is `NUXT_PUBLIC_ANALYTICS_ENABLED`, `NUXT_PUBLIC_POSTHOG_KEY`, and optional `NUXT_PUBLIC_POSTHOG_HOST`. Analytics may stay disabled during notification qualification.

Staging migration (2026-10-01): `0043` and `0044` were applied under a maintenance deployment with cron triggers removed and export admission closed. An eight-table SQL backup and a D1 Time Travel bookmark were captured beforehand. The retired tables are gone; all four cleanup indexes and checked reminder guards survive, with no foreign-key violations. Saved-domain counts, surviving schedule rows and both READY historical export rows are unchanged. The v5 application was deployed as Worker version `0524fe73-d4b3-4887-9aa4-a113ef609d36`; both original cron triggers and export admission were restored. Production was not migrated or deployed.

Sync verification: isolated notification/retention (47), account-data (45), billing (57), scheduled-resource (8), and security-core (18) tests passed. The full historical migration chain through `0043` retains surviving records, reminder quota/lifecycle guards and the four cleanup indexes; it rejects recent review submissions and resets an in-progress archive export to the v4 snapshot cleanup protocol while preserving ready exports. These checks do not qualify live deployment or physical-device delivery.

## Per-habit wizard rollout — migration 0045 (staging applied; production pending)

Apply `0045_habit_reminders_all_plans.sql` only after the actual target has all effects through `0044`. Pause dispatch and every old application/cron instance that can reconcile billing/reminders, drain active requests, apply the migration, and deploy the matching application before resuming them. Old reconciliation still pauses habits on Free; do not run mixed versions. This additive migration replaces the reminder plan guards and adds owned-active-habit guards; it does not enable schedules, alter consent, rewrite history, restart exports, or delete data. The unique per-account/habit index, custom/account quotas, lifecycle fences and four cleanup indexes remain.

Staging command, when deployment is explicitly authorized:

`pnpm exec wrangler d1 execute tracker-app-preview --remote --config wrangler.staging.jsonc --file server/db/migrations/0045_habit_reminders_all_plans.sql`

For production, use `tracker-app`/`wrangler.jsonc` only after staging/device qualification and explicit authorization. Check trigger/index parity and unchanged schedule counts, enabled/paused flags, revisions and consent. Enable/re-enable one owned Free habit reminder and confirm that custom schedules still require Pro. The matching runtime projection updates compatibility habit limits to 3/200, but there is no independent reminder allocation quota: all retained owned active habits are eligible after downgrade. Previously paused habits are never auto-enabled.

Wizard reminders default Off with 20:30/all weekdays suggested; use the account timezone. Allow notifications is an explicit account-wide delivery action; OS denial leaves habit saving usable. Partial saves retain the habit ID/draft for retry and conflicts require explicit reload. Settings and wizards edit the same record, not historical habit configuration. Up to 200 same-minute habits coalesce once with fresh completion/archive/consent checks. Explicit reminders are exempt from T0036's automatic cap/spacing. Truncated report history is suppressed rather than guessed.

Habit and custom reminders accept any local time (00:00–23:59) in the account's selected time zone. Quiet hours (22:00–08:00) still apply to daily check-ins, automatic memories and reactivation, including pending retries. A missed or retrying habit occurrence cannot carry over into the next local day and prompt for the wrong day's log. The historical T0031 baseline used a shared three-per-day budget/60-minute spacing; T0036 replaces it with automatic-only limits and exempts explicit schedules. An explicit schedule remains best effort, not an alarm-grade guarantee.

Staging migration/deployment was performed on 2026-10-05 as recorded below; production remains untouched.

Habit wizards on web configure schedules without changing account delivery consent or requesting device permission. The shared centered warning-colored notice directs users to enable notifications in the iOS/Android app when account delivery is off; otherwise it explains where reminders arrive. Native enablement registers the device before opting the account into delivery, hides the action after success, and retains confirmation. Account-level delivery consent remains distinct from each device's OS permission; device permission is managed in native notification settings.

Focused qualification (2026-10-04): notification-retention 60/60, billing 59/59 and Cloudflare resources 8/8 passed, including migration-chain/reset parity through 0045, both real wizard save/edit paths and the 200-habit-plus-check-in request budget. Physical-device/provider and live staging migration qualification remain separate rollout requirements.

## Staging rollout — 2026-10-05

Applied `0045_habit_reminders_all_plans.sql` then `0046_habit_reminder_modes.sql` to `tracker-app-preview` (`00000000-0000-4000-8000-000000000020`) under a temporary HTTP 503 maintenance Worker, removed crons and closed D1 export/reminder gates. No export, reminder or deletion execution had an active lease. Captured a Time Travel bookmark and verified loadable SQL backups of the affected schedule/export/lifecycle tables; full D1 export is unsupported because this database contains FTS virtual tables.

Verified the mode default/non-null contract, final migration trigger definitions, lifecycle/quota/active-habit fences, all four cleanup indexes, foreign-key checks and SQLite integrity. Both existing schedules retained every prior field and gained `selected_days`; account consent/settings, all five export-job records (three READY, two expired), and saved-domain counts were unchanged. There were no unfinished exports to reset. No READY archive was rewritten or deleted.

Built and deployed the matching application/export v6 generator as Worker version `a7188b41-d625-4bb4-b57b-a1692f87d9bb`. Restored both original crons (`* * * * *`, `0 * * * *`), export/reminder gates and all original live variables, secret/resource bindings, observability settings and the 30,000 ms CPU limit. Account deletion remains disabled exactly as before. Login returned 200; unauthenticated reminder/export APIs returned 401. Restricted backup and rollout evidence is in `/tmp/w5-reminder-release.Jjnprb/`; never publish its SQL, snapshots or temporary signed export links. Production, native qualification, sync, landing gate and PR are outside this rollout.

Observed the new Worker's live minute cron complete `ok` with zero exceptions/error logs after Cloudflare trigger propagation. The hourly cron is registered/restored; an hourly execution was not awaited. Prior 72 reminder, 59 billing/schema and 49 account-data checks were not rerun; the only additional checks were the required deployment build, backup loading, live schema/data/runtime verification and HTTP smoke checks.

## Safe diagnostics

Run read-only statements with `node tools/sql_helper.mjs "<SQL>" --json` against the intentionally configured environment. Use opaque IDs only; do not select `payload`, tokens, notes, or content.

```sql
SELECT kind,status,count(*) AS total FROM reminder_delivery_outbox
WHERE created_at >= datetime('now','-1 day') GROUP BY kind,status;

SELECT diagnostic_code,count(*) AS total FROM reminder_delivery_outbox
WHERE updated_at >= datetime('now','-1 day') AND diagnostic_code IS NOT NULL
GROUP BY diagnostic_code;

SELECT count(*) AS due_reactivation FROM retention_activity_state
WHERE next_due_utc IS NOT NULL AND next_due_utc <= strftime('%Y-%m-%dT%H:%M:%fZ','now');

SELECT count(*) AS due_activity_intents FROM retention_activity_intents
WHERE next_attempt_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now')
  AND (lease_expires_at IS NULL OR lease_expires_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now'));

SELECT event_name,status,count(*) AS total FROM billing_analytics_outbox
WHERE event_name LIKE 'notification_%' GROUP BY event_name,status;
```

Provider acceptance, observed receipt, and open are separate. Validate iOS/APNs signing and Android/iOS background behavior on physical devices; those external checks are not established by unit tests.
Consent, lifecycle, schedule/cycle revision, and token ownership are rechecked immediately before submission. A deletion or opt-out racing after that irreversible boundary can still leave one already-accepted system notification; it cannot be recalled and is not retried.
