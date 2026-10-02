# Notification, Weekly Review, and retention runbook

## Deployment order

1. Keep `NUXT_REMINDERS_ENABLED=false`. Confirm the checked-out migration history already includes `0030_account_data_lifecycle.sql` through `0035_story_detail_prompt_dismissal.sql`.
2. Apply `server/db/migrations/0036_notifications_weekly_review_retention.sql`, followed by `0037_notification_retention_corrections.sql`, to staging (`tracker-app-preview`) before deploying code that reads the new columns and durable activity-intent queue:

   `pnpm exec wrangler d1 execute tracker-app-preview --remote --config wrangler.staging.jsonc --file server/db/migrations/0036_notifications_weekly_review_retention.sql`

   `pnpm exec wrangler d1 execute tracker-app-preview --remote --config wrangler.staging.jsonc --file server/db/migrations/0037_notification_retention_corrections.sql`
3. Deploy staging and confirm `wrangler.staging.jsonc` retains both `* * * * *` and `0 * * * *` scheduled triggers.
4. Configure staging secrets `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, and `FCM_PRIVATE_KEY`; set `NUXT_BILLING_ENVIRONMENT=staging`, enable the existing billing projection, then deliberately set `NUXT_REMINDERS_ENABLED=true` only for controlled test accounts. The minute cron is the sole production owner that reconciles these deployment settings into `billing_runtime_state`; request and local-development paths only read that shared state. Confirm the projection has the intended `quota_enforcement_enabled` and `reminder_dispatch_enabled` values for the same environment after the cron runs.
5. After physical-device and data checks, apply both migrations to production in the same order with `pnpm exec wrangler d1 execute tracker-app --remote --config wrangler.jsonc --file server/db/migrations/0036_notifications_weekly_review_retention.sql` and then the equivalent `0037_notification_retention_corrections.sql` command, then deploy. Production sends remain off until `NUXT_REMINDERS_ENABLED=true` and the runtime projection gate are both deliberately enabled. Either is a kill switch.

Existing analytics configuration is `NUXT_PUBLIC_ANALYTICS_ENABLED`, `NUXT_PUBLIC_POSTHOG_KEY`, and optional `NUXT_PUBLIC_POSTHOG_HOST`. Analytics may stay disabled during notification qualification.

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
