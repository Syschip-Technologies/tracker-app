# Notification and retention runbook

## Deployment order

1. Keep `NUXT_REMINDERS_ENABLED=false`. Confirm the target's applied migration history before running only the missing files in order. Migration numbers `0038`–`0040` belong to separate security/Story changes; do not substitute or replay them.
2. The T0031 migration sequence is `0036`, `0037`, then `0041_remove_weekly_review.sql`. Staging was previously qualified as having `0036` and `0037`; verify that is still true and apply only missing migrations:

   `pnpm exec wrangler d1 execute tracker-app-preview --remote --config wrangler.staging.jsonc --file server/db/migrations/0036_notifications_weekly_review_retention.sql`

   `pnpm exec wrangler d1 execute tracker-app-preview --remote --config wrangler.staging.jsonc --file server/db/migrations/0037_notification_retention_corrections.sql`

   `pnpm exec wrangler d1 execute tracker-app-preview --remote --config wrangler.staging.jsonc --file server/db/migrations/0041_remove_weekly_review.sql`

   Before `0041`, back up any saved reflection notes that need retaining. The migration deletes Weekly Review notes, schedules, queued occurrences, exposures and derived activity-day records. Stop app writes and scheduled workers and let active executions drain before migrating; deploy the new code before resuming them. Its early guard refuses removal if a Weekly Review was submitted in the last 48 hours, preserving the remaining categories' daily budget and spacing. Keep sends disabled until that window passes and retry if needed. In-progress exports restart through the existing cleanup protocol as v3; completed v2 archives remain downloadable until their normal expiry. Rollback requires restoring the backup together with the previous application version.
3. Deploy staging and confirm `wrangler.staging.jsonc` retains both `* * * * *` and `0 * * * *` scheduled triggers.
4. Configure staging secrets `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, and `FCM_PRIVATE_KEY`; set `NUXT_BILLING_ENVIRONMENT=staging`, enable the existing billing projection, then deliberately set `NUXT_REMINDERS_ENABLED=true` only for controlled test accounts. The database runtime projection must also have `reminder_dispatch_enabled=1` for the same environment.
5. After physical-device and data checks, apply `0036`, `0037`, and `0041` to production in order, then deploy. The first two migration filenames are historical and immutable; `0041` removes their Weekly Review persistence and schedule values. Production sends remain off until `NUXT_REMINDERS_ENABLED=true` and the runtime projection gate are both deliberately enabled. Either is a kill switch.

Existing analytics configuration is `NUXT_PUBLIC_ANALYTICS_ENABLED`, `NUXT_PUBLIC_POSTHOG_KEY`, and optional `NUXT_PUBLIC_POSTHOG_HOST`. Analytics may stay disabled during notification qualification.

Staging preflight (2026-09-30): `0041` has **not** been applied. Deployed version `10191427-8b0c-40d1-8753-e77b59743765` still references the retired tables, review API, and reflection export section; its reminder switch is enabled. D1 had two review records, one queued/preparing export, and no recent review submissions or pending/processing notification occurrences. Coordinate the application deployment and drain producers before applying the migration. Preflight D1 Time Travel bookmark: `00001e2f-00000086-000050f6-a6ad393007ae7b2667d5d794ae2fc6a0` (capture a fresh bookmark immediately before the actual migration).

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
