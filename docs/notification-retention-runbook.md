# Notification and retention runbook

Purpose: deploy and operate reminders/retention safely. Owners: `server/utils/reminderScheduler.ts`, `server/utils/scheduledWork.ts`, `server/utils/fcm.ts`, reminder and retention repositories. Event semantics: [lean-analytics.md](lean-analytics.md).

## Deployment order

1. Keep `NUXT_REMINDERS_ENABLED=false` for an initial release.
2. Migrations only through `pnpm db:migrate <preview|production>` ([releasing.md](releasing.md)); never `wrangler d1 execute --file` or `wrangler d1 migrations apply`. Earlier applied migrations are immutable. If a migration was ever run by hand, confirm its effects (`sqlite_master` / `PRAGMA table_info`) and record it with `--mark` instead of re-applying; never replay `0042` (its `ADD COLUMN` is not idempotent). Production's first-launch database plan is pending (tickets/README.md, Keep in mind).
3. `0043_remove_weekly_review` is destructive. Before it: back up saved reflection notes, capture a D1 Time Travel bookmark (the runner prints one), stop app writes and scheduled workers and let executions drain, and deploy matching code before resuming them. It deletes Weekly Review notes, schedules, queued occurrences, review exposures and derived activity-day records, rebuilds surviving tables and recreates the reminder guards and cleanup indexes. Its guard refuses removal if a Weekly Review was submitted in the last 48 hours; keep sends disabled and retry after that window. `0044` restarts in-progress exports as v5; completed archives stay downloadable until normal expiry. Rollback = restore the backup together with the previous application version.
4. Deploy and confirm the Worker config keeps both `* * * * *` and `0 * * * *` triggers.
5. Configure `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY`; set `NUXT_BILLING_ENVIRONMENT` for the environment, enable the billing projection, then set `NUXT_REMINDERS_ENABLED=true` (staging: controlled test accounts first). The minute cron is the only writer that reconciles these settings into `billing_runtime_state`; requests and local dev only read it. After the cron runs, confirm `quota_enforcement_enabled` and `reminder_dispatch_enabled` are as intended.
6. Production: after physical-device and data checks, under a deployment pause and explicit authorization. Sends stay off until both `NUXT_REMINDERS_ENABLED=true` and the runtime projection gate are enabled; either is a kill switch.
7. Reminder schema `0045`–`0050` (per-habit reminders, modes, due filter, cadence/photo previews, retired custom reminders, single check-in) applies only where its effects are missing (preview has them; verify `sqlite_master`/`PRAGMA table_info` first). `0046` and `0048` are not idempotent (added columns, `retention_activity_state` rebuild): pause HTTP/export admission and scheduled producers, drain, back up and bookmark, then deploy the matching Worker before resuming producers.

Analytics can stay disabled during notification qualification (`NUXT_PUBLIC_ANALYTICS_ENABLED`, `NUXT_PUBLIC_POSTHOG_KEY`, optional `NUXT_PUBLIC_POSTHOG_HOST`).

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
   Both binaries declare capability 1 by default since on-device qualification
   (Android 2026-10-06, iOS 2026-10-16); `REMINDER_MEDIA_VERSION=0` (iOS) or
   `-PreminderMediaQualified=false` (Android) builds a text-only binary. Android uses
   the installed FCM image renderer. OTA cannot grant either capability; the server
   flag `NUXT_REMINDERS_RICH_MEDIA_ENABLED` decides whether photos are sent.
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
