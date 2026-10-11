# Notification and retention runbook

Purpose: deploy and operate reminders/retention safely. Owners: `server/utils/reminderScheduler.ts`, `server/utils/scheduledWork.ts`, `server/utils/fcm.ts`, reminder and retention repositories. Event semantics: [lean-analytics.md](lean-analytics.md).

## Deployment order

1. Keep `NUXT_REMINDERS_ENABLED=false` for an initial release.
2. Migrations only through `pnpm db:migrate <preview|production>` ([releasing.md](releasing.md)); never `wrangler d1 execute --file` or `wrangler d1 migrations apply`. Earlier applied migrations are immutable. If a migration was ever run by hand, confirm its effects (`sqlite_master` / `PRAGMA table_info`) and record it with `--mark` instead of re-applying; never replay `0042` (its `ADD COLUMN` is not idempotent). Production's first-launch database plan is pending (tickets/README.md, Keep in mind).
3. `0043_remove_weekly_review` is destructive. Before it: back up saved reflection notes, capture a D1 Time Travel bookmark (the runner prints one), stop app writes and scheduled workers and let executions drain, and deploy matching code before resuming them. It deletes Weekly Review notes, schedules, queued occurrences, review exposures and derived activity-day records, rebuilds surviving tables and recreates the reminder guards and cleanup indexes. Its guard refuses removal if a Weekly Review was submitted in the last 48 hours; keep sends disabled and retry after that window. `0044` restarts in-progress exports as v5; completed archives stay downloadable until normal expiry. Rollback = restore the backup together with the previous application version.
4. Deploy and confirm the Worker config keeps both `* * * * *` and `0 * * * *` triggers.
5. Configure `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY`; set `NUXT_BILLING_ENVIRONMENT` for the environment, enable the billing projection, then set `NUXT_REMINDERS_ENABLED=true` (staging: controlled test accounts first). The minute cron is the only writer that reconciles these settings into `billing_runtime_state`; requests and local dev only read it. After the cron runs, confirm `quota_enforcement_enabled` and `reminder_dispatch_enabled` are as intended.
6. Production: after physical-device and data checks, under a deployment pause and explicit authorization. Sends stay off until both `NUXT_REMINDERS_ENABLED=true` and the runtime projection gate are enabled; either is a kill switch.

Analytics can stay disabled during notification qualification (`NUXT_PUBLIC_ANALYTICS_ENABLED`, `NUXT_PUBLIC_POSTHOG_KEY`, optional `NUXT_PUBLIC_POSTHOG_HOST`).

## Safe diagnostics

Read-only, against the intended environment: `node scripts/sql_helper.mjs "<SQL>" --json`. Opaque IDs only; never select `payload`, tokens, notes or content.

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

## Limits to remember

- Provider acceptance, observed receipt and open are separate signals. iOS/APNs signing and background behavior need physical-device checks; unit tests do not establish them.
- Consent, lifecycle, schedule revision and token ownership are rechecked just before submission. A deletion or opt-out racing after that point can still leave one accepted notification; it cannot be recalled and is not retried.
