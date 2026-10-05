# Notification and retention runbook

## Deployment order

Current sequence: apply only missing migrations through `0047_habit_reminder_due_filter.sql`, after `0046_habit_reminder_modes.sql` and `0045_habit_reminders_all_plans.sql`. Staging has effects through 0046; **0047 is pending**. Earlier staging history below is not authorization to replay applied files. For 0047, pause HTTP/export admission and all scheduled producers, drain executions and capture a backup/deployment identity before running:

`pnpm exec wrangler d1 execute tracker-app-preview --remote --config wrangler.staging.jsonc --file server/db/migrations/0047_habit_reminder_due_filter.sql`

Deploy the matching application/export v7 generator before restoring the original producers. Legacy `when_due` schedules expand to all weekdays, preserving their previous daily behavior; only changed drafts advance revision to fence stale unsubmitted work. Times, consent, disabled/paused state, next-due instants and submitted/unknown outbox records remain unchanged. Selected-day schedules are untouched. Verify the mode CHECK, active-habit/lifecycle/revision guards, four cleanup indexes, preparing-export exact-identity reset and unchanged READY archives. Do not replay 0047 after users configure weekday due filters. Staging applied 0045/0046 on 2026-10-05 as recorded below. Production still requires explicit authorization and staging/device qualification.

Habit reminders: Off remains the new-wizard default, with 20:30/all weekdays suggested. Selected weekdays always constrain delivery. With **Only remind when due** unchecked, reminders prompt while minimum goals remain unmet; partial count/measurement progress does not suppress them. Once-per-day checks skip any explicit report today, including zero. Limit/avoidance goals prompt for logging today, not doing more. Checking the box additionally requires Today’s due status; weekly/monthly totals may qualify only near the period end, and an unselected due day sends nothing. All days plus the checkbox matches the previous daily due-only behavior. Editors retain weekdays when toggling the filter and show both in summaries. Time zone, grouping/budget/spacing/stale/uncertain-send safeguards and daily check-in policy are unchanged. These are best-effort mobile pushes, not alarm-grade reminders.

0047 follow-up qualification: notification-retention 74/74 and account-data 49/49 passed, including the complete migration chain, preserved legacy daily behavior/paused states, archived/deleting-account conversion, restored guards/indexes, READY archive preservation, and strict streamed/resumable v7 exports. This is local qualification, not a live rollout receipt.

1. Keep `NUXT_REMINDERS_ENABLED=false` for an initial release. Confirm the target's actual schema and migration history before running only missing files in order. Staging has effects through `0046_habit_reminder_modes.sql`. Earlier applied migrations are immutable.
2. A fresh database must apply the complete checked-in sequence through `0047`. Staging already has effects through `0046`. Do **not** replay `0042` or `0046`: their `ALTER TABLE ... ADD COLUMN` statements are not idempotent. Do not replay the one-time 0047 data conversion. Staging has no `d1_migrations` ledger; confirm effects and the rollout receipt rather than treating an empty migration list as proof that files are unapplied. For a target with only `0041`/`0042` effects and retired review tables still present, establish the deployment pause below and run:

   `pnpm exec wrangler d1 execute tracker-app-preview --remote --config wrangler.staging.jsonc --file server/db/migrations/0043_remove_weekly_review.sql`

   `pnpm exec wrangler d1 execute tracker-app-preview --remote --config wrangler.staging.jsonc --file server/db/migrations/0044_account_export_v5_reset.sql`

   Before `0043`, back up saved reflection notes and capture a fresh D1 Time Travel bookmark. The migration deletes Weekly Review notes, schedules, queued occurrences, review exposures and derived activity-day records. It rebuilds surviving tables and recreates all reminder guards plus `idx_reminder_outbox_expiry`, `idx_reminder_outbox_lease`, `idx_reminder_outbox_cleanup` and `idx_retention_source_exposures_cleanup`. Stop app writes and scheduled workers and let active executions drain before migrating; deploy matching code before resuming them. Its early guard refuses removal if a Weekly Review was submitted in the last 48 hours, preserving the remaining categories' daily budget and spacing. Keep sends disabled until that window passes and retry if needed. `0044` restarts in-progress exports through the existing cleanup protocol as v5; completed historical archives remain downloadable until their normal expiry. Rollback requires restoring the backup together with the previous application version.
3. Deploy staging and confirm `wrangler.staging.jsonc` retains both `* * * * *` and `0 * * * *` scheduled triggers.
4. Configure staging secrets `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, and `FCM_PRIVATE_KEY`; set `NUXT_BILLING_ENVIRONMENT=staging`, enable the existing billing projection, then deliberately set `NUXT_REMINDERS_ENABLED=true` only for controlled test accounts. The minute cron is the sole production owner that reconciles these deployment settings into `billing_runtime_state`; request and local-development paths only read that shared state. Confirm the projection has the intended `quota_enforcement_enabled` and `reminder_dispatch_enabled` values for the same environment after the cron runs.
5. After physical-device and data checks, inspect production's actual schema and apply its missing migrations in order through `0047`, under the same deployment pause and explicit authorization. Use `tracker-app` and `wrangler.jsonc` for production commands. Production sends remain off until `NUXT_REMINDERS_ENABLED=true` and the runtime projection gate are both deliberately enabled. Either is a kill switch.

Existing analytics configuration is `NUXT_PUBLIC_ANALYTICS_ENABLED`, `NUXT_PUBLIC_POSTHOG_KEY`, and optional `NUXT_PUBLIC_POSTHOG_HOST`. Analytics may stay disabled during notification qualification.

Staging migration (2026-10-01): `0043` and `0044` were applied under a maintenance deployment with cron triggers removed and export admission closed. An eight-table SQL backup and a D1 Time Travel bookmark were captured beforehand. The retired tables are gone; all four cleanup indexes and checked reminder guards survive, with no foreign-key violations. Saved-domain counts, surviving schedule rows and both READY historical export rows are unchanged. The v5 application was deployed as Worker version `0524fe73-d4b3-4887-9aa4-a113ef609d36`; both original cron triggers and export admission were restored. Production was not migrated or deployed.

Sync verification: isolated notification/retention (47), account-data (45), billing (57), scheduled-resource (8), and security-core (18) tests passed. The full historical migration chain through `0043` retains surviving records, reminder quota/lifecycle guards and the four cleanup indexes; it rejects recent review submissions and resets an in-progress archive export to the v4 snapshot cleanup protocol while preserving ready exports. These checks do not qualify live deployment or physical-device delivery.

## Per-habit wizard rollout — migration 0045 (staging applied; production pending)

Apply `0045_habit_reminders_all_plans.sql` only after the actual target has all effects through `0044`. Pause dispatch and every old application/cron instance that can reconcile billing/reminders, drain active requests, apply the migration, and deploy the matching application before resuming them. Old reconciliation still pauses habits on Free; do not run mixed versions. This additive migration replaces the reminder plan guards and adds owned-active-habit guards; it does not enable schedules, alter consent, rewrite history, restart exports, or delete data. The unique per-account/habit index, custom/account quotas, lifecycle fences and four cleanup indexes remain.

Staging command, when deployment is explicitly authorized:

`pnpm exec wrangler d1 execute tracker-app-preview --remote --config wrangler.staging.jsonc --file server/db/migrations/0045_habit_reminders_all_plans.sql`

For production, use `tracker-app`/`wrangler.jsonc` only after staging/device qualification and explicit authorization. Check trigger/index parity and unchanged schedule counts, enabled/paused flags, revisions and consent. Enable/re-enable one owned Free habit reminder and confirm that custom schedules still require Pro. The matching runtime projection updates compatibility habit limits to 3/200, but there is no independent reminder allocation quota: all retained owned active habits are eligible after downgrade. Previously paused habits are never auto-enabled.

Wizard reminders default Off with 20:30/all weekdays suggested; use the account timezone. Allow notifications is an explicit, account-wide delivery action; OS denial leaves the habit save usable. A reminder save failure keeps the successful habit ID and draft for retry. Reminder-create timeouts reconcile the unique allocation before retry or disabling it. Conflict reload is explicit. Notification settings and wizards edit the same record, not habit configuration history. Up to 200 same-minute habits coalesce once, with fresh pre-provider completion/archive/consent checks and the unchanged shared daily budget. Excessive report history is suppressed rather than guessed from a truncated query.

Habit and custom reminders accept any local time (00:00–23:59) in the account's selected time zone. Quiet hours (22:00–08:00) still apply to daily check-ins, automatic memories and reactivation, including pending retries. A missed or retrying habit occurrence cannot carry over into the next local day and prompt for the wrong day's log. All categories retain the shared three-per-local-day budget and 60-minute spacing; an explicit schedule is not an alarm-grade guarantee. This policy update requires matching client/server deployment, not a database migration.

Staging migration/deployment was performed on 2026-10-05 as recorded below; production remains untouched.

Habit wizards on web configure schedules without changing account delivery consent or requesting device permission. The shared centered warning-colored notice directs users to enable notifications in the iOS/Android app when account delivery is off; otherwise it explains where reminders arrive. Native enablement registers the device before opting the account into delivery, hides the action after success, and retains confirmation. Account-level delivery consent remains distinct from each device's OS permission; device permission is managed in native notification settings.

Focused qualification (2026-10-04): notification-retention 60/60, billing 59/59 and Cloudflare resources 8/8 passed, including migration-chain/reset parity through 0045, both real wizard save/edit paths and the 200-habit-plus-check-in request budget. Physical-device/provider and live staging migration qualification remain separate rollout requirements.

## Staging rollout — 2026-10-05

Applied `0045_habit_reminders_all_plans.sql` then `0046_habit_reminder_modes.sql` to `tracker-app-preview` (`fcb876f4-5ea6-4a7b-a2c1-37ad39db32a0`) under a temporary HTTP 503 maintenance Worker, removed crons and closed D1 export/reminder gates. No export, reminder or deletion execution had an active lease. Captured a Time Travel bookmark and verified loadable SQL backups of the affected schedule/export/lifecycle tables; full D1 export is unsupported because this database contains FTS virtual tables.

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
