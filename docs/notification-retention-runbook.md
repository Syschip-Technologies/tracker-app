# Notification and retention runbook

## Deployment order

1. Keep `NUXT_REMINDERS_ENABLED=false`. Confirm the target's actual schema and migration history before running only missing files in order. The current history ends with `0041_habit_archive_periods.sql`, `0042_scheduled_work_indexes.sql`, then `0043_remove_weekly_review.sql`. Earlier applied migrations are immutable.
2. A fresh database must apply the complete checked-in sequence through `0043`. Staging already has the `0041` archive-period column and triggers, and the `0042` unattached-media column, tracking triggers and maintenance indexes. Do **not** replay `0042`: its `ALTER TABLE ... ADD COLUMN unattached_expires_at` is not idempotent. Staging has no `d1_migrations` ledger; confirm these effects with `sqlite_master`/`PRAGMA table_info`, rather than treating an empty migration list as proof that files are unapplied. Once the deployment pause below is established, staging only needs:

   `pnpm exec wrangler d1 execute tracker-app-preview --remote --config wrangler.staging.jsonc --file server/db/migrations/0043_remove_weekly_review.sql`

   Before `0043`, back up saved reflection notes and capture a fresh D1 Time Travel bookmark. The migration deletes Weekly Review notes, schedules, queued occurrences, review exposures and derived activity-day records. It rebuilds the surviving tables and recreates all reminder guards plus `idx_reminder_outbox_expiry`, `idx_reminder_outbox_lease`, `idx_reminder_outbox_cleanup` and `idx_retention_source_exposures_cleanup`. Stop app writes and scheduled workers and let active executions drain before migrating; deploy the removal code before resuming them. Its early guard refuses removal if a Weekly Review was submitted in the last 48 hours, preserving the remaining categories' daily budget and spacing. Keep sends disabled until that window passes and retry if needed. In-progress exports restart through the existing cleanup protocol as v4; completed v2/v3 archives remain downloadable until their normal expiry. Rollback requires restoring the backup together with the previous application version.
3. Deploy staging and confirm `wrangler.staging.jsonc` retains both `* * * * *` and `0 * * * *` scheduled triggers.
4. Configure staging secrets `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, and `FCM_PRIVATE_KEY`; set `NUXT_BILLING_ENVIRONMENT=staging`, enable the existing billing projection, then deliberately set `NUXT_REMINDERS_ENABLED=true` only for controlled test accounts. The minute cron is the sole production owner that reconciles these deployment settings into `billing_runtime_state`; request and local-development paths only read that shared state. Confirm the projection has the intended `quota_enforcement_enabled` and `reminder_dispatch_enabled` values for the same environment after the cron runs.
5. After physical-device and data checks, inspect production's actual schema and apply its missing migrations in order through `0043`, under the same deployment pause. Use `tracker-app` and `wrangler.jsonc` for production commands. Production sends remain off until `NUXT_REMINDERS_ENABLED=true` and the runtime projection gate are both deliberately enabled. Either is a kill switch.

Existing analytics configuration is `NUXT_PUBLIC_ANALYTICS_ENABLED`, `NUXT_PUBLIC_POSTHOG_KEY`, and optional `NUXT_PUBLIC_POSTHOG_HOST`. Analytics may stay disabled during notification qualification.

Staging preflight (2026-10-01): `0043` has **not** been applied. The retired tables and the four surviving cleanup indexes are present. `habits.archive_periods_json` and `media_storage_objects.unattached_expires_at` confirm the later migration effects. D1 has two ready exports; the latest attempt, initially preparing in archive phase, is now expired in cleanup phase, not successfully completed. No saved reflections or recent Weekly Review submissions remain. Its reminder dispatch projection remains enabled. Coordinate the application deployment and drain producers, including export cleanup, before applying the migration; waiting for an export alone does not establish a safe deployment pause.

Sync verification: isolated notification/retention (47), account-data (45), billing (57), scheduled-resource (8), and security-core (18) tests passed. The full historical migration chain through `0043` retains surviving records, reminder quota/lifecycle guards and the four cleanup indexes; it rejects recent review submissions and resets an in-progress archive export to the v4 snapshot cleanup protocol while preserving ready exports. These checks do not qualify live deployment or physical-device delivery.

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
