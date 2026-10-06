# Account data operations

## Rollout

1. Apply migrations `0030_account_data_lifecycle.sql`, `0031_export_reliability.sql`, then `0032_storage_producers.sql` before enabling either feature. Migration 0032 closes both D1 feature gates. Deploy all archive, multipart and phone-upload entry points with producer tracking before reopening them; pause upload admission and drain the old deployment during this transition. Reconcile pre-existing incomplete multipart uploads using the provider's multipart listing before enabling deletion: completed-object listings cannot discover them. The second migration adds durable generation/entry planning. An active pre-0031 attempt is reset by the worker only after its exact multipart/archive/scratch identities are cleaned; an existing READY archive remains downloadable until its original expiry.
2. Complete the existing bounded media-accounting backfill for every legacy account and confirm `media_accounting_state='ready'`, including every optional display derivative. An account with unknown or missing original-byte metadata deliberately fails export with `media_unavailable`; do not enable exports while legacy reconciliation is incomplete.
3. Confirm the Worker has private `BLOB` R2 and scheduled triggers, and qualify bounded range plus streamed multipart operations in both deployed Workers and the configured local remote-R2 path. Lifecycle rules are safety nets: delete `account-export-scratch/` after 8 days from object creation, delete `account-exports/` after 15 days from object creation, and abort incomplete multipart uploads after at least 8 days. The app remains responsible for immediate failed/deleted cleanup and seven-day READY authorization; never shorten these rules below a live generation/READY window.
4. Set runtime secrets `SUPABASE_SERVICE_ROLE_KEY`, an operator bearer `ACCOUNT_DATA_OPERATIONS_SECRET` of at least 32 characters, a separate `ACCOUNT_DELETION_HMAC_SECRET` of at least 32 characters for session/proof binding, and a separate `MEDIA_UPLOAD_SESSION_SECRET` of at least 32 characters for signed phone-upload capabilities. Missing or weak signing configuration fails closed; do not reuse public or client-side secrets.
5. Set the nested Nuxt runtime switch `NUXT_ACCOUNT_DATA_EXPORT_REQUESTS_ENABLED=true`, then set `account_runtime_state.export_requests_enabled=1` after staging qualification. Enable deletion separately with `NUXT_ACCOUNT_DATA_DELETION_ACCEPTANCE_ENABLED=true` and `account_runtime_state.deletion_acceptance_enabled=1` only after the destructive qualification below. Both switches default off, and each operation requires both its code switch and D1 gate.
6. Keep account creation/auth available: a verified user without an `account_lifecycle` row is initialized lazily as active. Do not pre-populate lifecycle rows from unverified JWT claims.

For the T0032 telemetry boundary, apply `0038_security_privacy_analytics.sql` after `0037_notification_retention_corrections.sql` and before deploying code that reads consent or measurement state. This data-preserving migration creates account-owned consent, activation measurement and restricted provider-erasure handoff state, rebuilds the existing analytics outbox to add occurrence time and terminal suppression/discard states, and installs lifecycle fences. The global analytics kill switch remains off until the provider configuration and consent checks in [`production-security-operations.md`](./production-security-operations.md) are qualified.

Account deletion uses a typed email OTP. Configure the Supabase email template used by `signInWithOtp` to show `{{ .Token }}` rather than only `{{ .ConfirmationURL }}`, and keep `shouldCreateUser: false`. Qualify delivery and code entry in staging before enabling deletion acceptance.

Feature switches stop accepting new work only. Scheduled processing and authenticated status/download handling continue so disabling a switch cannot strand accepted jobs.

### Canonical export v8 deployment (staging applied; production pending)

The current deployed preview contract is [v8](account-export-v8.md), adding the saved photo-preview choice. Staging applied 0047 then 0048 on 2026-10-06 under a drained HTTP/export/scheduled-producer pause, followed by matching Worker `c0cb08e0-ec82-42f1-974c-c46a71b800f6`. Verified affected-table SQL backups and Time Travel bookmarks were captured before migration. Saved-domain counts, existing consent/schedule/activity records and all three READY archives were preserved with only the documented migration transformations. SQLite integrity, foreign keys and surviving guards/indexes passed. Original export/reminder gates and both crons were restored; deletion remains Off. Authenticated export status returned 200 in the Android live app. No new v8 archive was created in this minimal rollout check; both generation paths were previously qualified by the focused account-data tests. Photo delivery is separately default-off and requires native qualification. Production remains untouched. See the notification runbook for subsequent Worker/device evidence; private operational artifacts are outside Git at `/tmp/w5-t36-rollout.jvib7G/`.

### Canonical export v7 prerequisite (staging applied; production pending)

The [v7](account-export-v7.md) prerequisite changes reminder semantics. Apply `0047_habit_reminder_due_filter.sql` once after 0046 under the same pause. It preserves legacy due-only behavior by mapping hidden weekdays to all days, advances changed schedule revisions, and resets only preparing exports through exact-identity cleanup. READY archives retain their bytes. Do not replay 0047 after users configure new filters; the coordinated rollout now deploys v8 after 0048.

### Historical canonical export v6 deployment

The historical contract is [v6](account-export-v6.md), adding the saved habit reminder mode. Apply `0046_habit_reminder_modes.sql` only to a target missing its effects, after `0045` under a coordinated pause of HTTP/export and scheduled producers. This migration preserves schedules and READY archive bytes; only preparing jobs enter exact-identity reset/cleanup. Staging already has these effects; do not replay it.

Staging applied 0045/0046 on 2026-10-05 with the matching v6 Worker `a7188b41-d625-4bb4-b57b-a1692f87d9bb`, under an HTTP/cron/admission pause. There were no unfinished exports; all five existing job records, including three READY archives, were unchanged. Affected-table SQL backups and a Time Travel bookmark were captured; schema/integrity and saved-domain preservation checks passed. Original export/reminder gates, both crons, bindings, variables, observability and CPU limit were restored. Production remains unapplied. Restricted evidence: `/tmp/w5-reminder-release.Jjnprb/`; see the notification runbook for the full receipt. Do not replay 0046 against staging.

The new Worker's minute scheduled execution completed `ok` with no exceptions or error logs after trigger propagation. The hourly registration was restored without waiting for its next hourly invocation. Existing READY archives remain historical packages; no disposable new export was created during this minimal migration verification.

### Historical canonical export v5 deployment

The historical archive contract is [v5](account-export-v5.md). Apply `0043_remove_weekly_review.sql` only where its retired tables still exist, then `0044_account_export_v5_reset.sql`, under a coordinated pause of HTTP and scheduled producers. Staging already has `0041`/`0042`; do not replay `0042`. Capture a D1 backup/Time Travel bookmark and deployment identity first. `0044` changes only preparing export jobs to the existing snapshot reset protocol, retaining exact multipart/archive identities for cleanup. Queued jobs use the new generator; ready historical archives keep their existing bytes, authorization and expiry. Never edit/repackage a completed archive or discard unresolved producer records to make a migration pass.

Deploy the matching v5 application before restoring the original minute/hourly crons and export admission. Confirm schema guards/indexes, retained domain counts and ready archive rows; then qualify streamed/resumable JSON, ZIP contents/counts and authenticated API behavior. No retired plan data is deleted by this export change; legacy plan persistence/API retirement is separate. Production remains subject to its release qualification and explicit migration authorization.

Deployment target guard: inspect both the Worker name and every resource binding in a Wrangler dry run. In the installed Nitro version, a preview build can still generate `.output/server/wrangler.json` from the root production configuration. Do not deploy that generated configuration to preview. Materialize an explicit staging-only configuration with the checked-in staging resources and absolute build entry/assets paths, outside Wrangler's generated-config redirect, and verify `tracker-app-preview` D1/R2 bindings before upload. Preserve live variables/secrets and the existing CPU budget.

Staging verification (2026-10-01): both migrations applied under maintenance, with a verified affected-table backup and Time Travel bookmark. Preview version `0524fe73-d4b3-4887-9aa4-a113ef609d36` serves v5. Both original crons, the export gate, 30-second CPU budget and all deployed binding names/types were restored/preserved. Minute and hourly scheduled executions completed `ok` with no exceptions or task failures. A disposable export reached READY through cron; its R2 ZIP passed integrity and strict v5 JSON validation, portable-setting checks and count/content equality. The two existing READY archive rows were unchanged. Production was untouched.

The disposable archive was then cleaned by cron and its absence verified with R2 HEAD before removing its exact synthetic job/account/journal/preference rows. All original saved-domain counts and READY archive rows were rechecked after cleanup. Restricted backup, bookmark and deployment evidence for this run is in `/tmp/w5-export-release.SIOQ26/` (outside Git); it contains private operational data and must not be published.

Focused verification: 46 account-data, 47 notification/retention, 18 security-core and 8 scheduled-resource tests passed (119 total), plus the preview build and HTTP checks (login 200, unauthenticated export 401, removed review API 404). Review guidance kept the existing streaming/reset owners and avoided destructive plan retirement; deployment guidance required maintenance, verified backups and old-archive preservation. No landing gate, PR, browser or native release qualification was performed.

An obsolete export-part producer was reconciled only after exact R2 HEAD and multipart listings established object/upload absence, deleting only that producer ID/owner record. One pre-existing uncertain **media** upload from 2026-09-21 remains deliberately preserved for separate exact-key recovery; it is unrelated to export migration and is not grounds to delete saved media or enable account deletion.

### Export availability and rollback

Workers Paid was confirmed active on 2026-10-01. The existing export/status/retry/download interface is enabled by default for local/preview builds and explicitly enabled in `wrangler.staging.jsonc`. Production still requires explicit qualification and enablement; its Wrangler switches remain off. No worker-budget increase or database migration is needed for this restoration: the bounded processor and 30,000 ms CPU configuration are already implemented.

`NUXT_PUBLIC_ACCOUNT_EXPORT_UI_ENABLED=false` remains a reversible presentation kill switch on web and mobile. It shows **Export is coming soon**, without fetching status, polling or submitting exports. Account deletion remains separate and its copy does not direct users to an unavailable export. This switch is not an authorization boundary; existing backend gates and authenticated APIs retain their semantics, and accepted exports/cleanup continue.

For each deployed environment:

1. Enable **Workers Paid**, independently of R2 billing. Deploy current code and the checked-in 30,000 ms CPU limit; verify the deployed settings and minute cron instead of assuming a local config applies to the live Worker. No database migration is required for these processing optimizations.
2. Configure the existing `ACCOUNT_DATA_OPERATIONS_SECRET` operator secret if absent. Inspect the active job with the restricted diagnostic, including `progressAt` and `leaseExpiresAt`. Let live leases expire normally; continue from committed parts rather than deleting/recreating jobs. Old exports that have expired or failed need the existing retry path.
3. Qualify one representative original-media export: reach READY, validate ZIP integrity and original bytes, and confirm the cron no longer reports `exceededCpu`. Reconcile any unresolved producer obligations from the previously terminated workers using the recovery procedure below; never clear them just by age. Preserve lifecycle fences and unrelated-account data.
4. Keep `NUXT_ACCOUNT_DATA_EXPORT_REQUESTS_ENABLED=true` and D1 `account_runtime_state.export_requests_enabled=1` in the target environment. Set `NUXT_PUBLIC_ACCOUNT_EXPORT_UI_ENABLED=true` in its Wrangler vars and build environment and redeploy the current application, not just its settings. Set the same public flag when rebuilding bundled Capacitor apps. A flag change does not update an already shipped native bundle. The interface resumes normal status, retry and authenticated downloads without code removal or redesign. Remove any old explicit `false` build override; Wrangler vars do not configure the build process.

The 2026-10-01 read-only preview audit found the D1 export gate open, both cron triggers registered, and two READY exports with none pending. The live Worker still had export request admission disabled; the current processor optimizations could not be confirmed in its downloaded code. Deploy the updated branch through the normal slot/PR workflow before enabling live admission rather than opening an unverified deployment's gate. This source restoration does not itself deploy preview or qualify production.

Deploy guard-aware API and worker code everywhere before enabling deletion acceptance. Older workers must not remain able to commit uploads, imports, extraction results, reminders, billing projections, or other user-scoped writes after `account_lifecycle` becomes `deleting`.

## D1 Time Travel and restore safety

Cloudflare D1 Time Travel is always on, but its documented restore window depends on the deployed plan: 30 days for a paid Worker plan and 7 days on the free plan. Record the actual preview and production plan/window in the release evidence; do not assume one from source configuration. Time Travel restores D1 in place. It does not restore R2 objects, Supabase identities/sessions, or provider records.

Immediately before each migration, record a pre-migration bookmark in restricted release evidence. Use the database and config for the target environment; these commands are examples and must be run by the release owner, not this ticket:

```sh
pnpm exec wrangler d1 time-travel info tracker-app-preview --config wrangler.staging.jsonc --timestamp '<RFC3339-before-migration>' --json
pnpm exec wrangler d1 time-travel info tracker-app --config wrangler.jsonc --timestamp '<RFC3339-before-migration>' --json
```

Restore only during an incident-approved maintenance window, using the reviewed bookmark returned by `info`:

```sh
pnpm exec wrangler d1 time-travel restore tracker-app-preview --config wrangler.staging.jsonc --bookmark '<BOOKMARK>'
pnpm exec wrangler d1 time-travel restore tracker-app --config wrangler.jsonc --bookmark '<BOOKMARK>'
```

Restore checklist:

1. Disable account traffic, scheduled processors, webhook consumers and every D1/R2 producer. Preserve current `account_lifecycle` deleting rows, `account_deletion_jobs`, unresolved `account_storage_producers`, `analytics_erasure_handoffs`, and accepted export IDs/expiry in restricted operational storage.
2. Confirm the exact database, bookmark/timestamp and incident approval. Restore D1, then reapply all migrations after the restored point before starting application code that expects them.
3. Reapply accepted deletion intents and unresolved storage/provider checkpoints before serving traffic. Never change a deleting lifecycle back to active. Resume deletion and restricted provider-erasure follow-up from the preserved state.
4. Reconcile D1 against R2 and providers. Remove restored READY export authorization whose seven-day window has expired or whose archive is absent; never make an expired archive downloadable. A restored ledger row does not recreate a deleted R2 object, Supabase identity or provider profile.
5. Verify lifecycle fences, ownership checks, export expiry, producer obligations and unrelated-account integrity with disposable identities. Resume workers first, inspect their bounded status, then reopen user traffic.

R2 replication and provider durability protect infrastructure availability; they do not undo an application deletion. This repository has no independently restorable media-object backup. That gap is an explicit launch risk requiring owner signoff or a separate bounded-backup task with an erasure-compatible retention policy. Do not represent D1 Time Travel, R2 lifecycle rules, or multipart listings as a media backup.

## Restricted diagnostics and recovery

Use `Authorization: Bearer <ACCOUNT_DATA_OPERATIONS_SECRET>` with exact UUIDs only:

- `POST /api/internal/account-data/process` with `{"kind":"export"}`, `{"kind":"deletion"}`, or `{"kind":"both"}` runs one bounded processor tick for staging qualification. Repeat only after inspecting the returned opaque operation ID/state; the normal cron remains authoritative.
- `GET /api/internal/account-data/exports/<export-id>` returns safe phase, progress, checkpoint counts, attempts and timing without user IDs, filenames, paths, or content.
- `POST /api/internal/account-data/exports/<export-id>/retry` creates a clean generation only for a failed export; it never reuses staged bytes from the failed attempt.
- `GET /api/internal/account-data/deletions/<operation-id>` returns phase, attempts, sanitized error code and timing.
- `POST /api/internal/account-data/deletions/<operation-id>/retry` retries only a `needs_attention` operation. It never accepts a user ID or storage prefix.
- `POST /api/internal/account-data/deletions/<operation-id>/resolve` with `{"action":"preserve-shared-provider-identity"}` is only for a reviewed RevenueCat alias shared with another active app account. It preserves that provider identity, marks the provider task resolved, and resumes final verification.

Investigate `auth_cleanup_failed`, `storage_cleanup_failed`, `billing_cleanup_failed`, `completion_verification_failed` or `cleanup_failed` at the responsible provider first. A billing alias conflict requires confirming the identity is genuinely owned by another active account before using the explicit preserve resolution. Never reactivate the D1 lifecycle to work around cleanup. Export failures shown to users are similarly sanitized; inspect internal D1 checkpoints and R2 state without logging archive content or object payloads.

Scheduled failures log `[scheduled-work] task_failed` with a fixed task and closed `reason` category. Export errors escaping normal job recovery also identify `stage=claim` or `stage=failure_checkpoint`; a failed recovery checkpoint includes `workStage` (`process`/`release`) and `workReason` for the original failure. These fields never include SQL, provider messages, paths, content or account IDs. A claim failure may leave the job's attempt counter unchanged; if persisting recovery fails, the lease remains authoritative until it expires and a later cron resumes the committed checkpoints. Do not reset a healthy job because a single cron logged an error.

Preview incident review (2026-10-05): the `06:16:37.479Z` invocation logged only `task=exports`, with its underlying exception discarded by the deployed scheduler. The same export later reached READY at `06:33:51.112Z` (104 entries, 539,255,977 bytes, zero recorded retries), and a live minute invocation completed `ok` with no exceptions. R2 HEAD confirmed the published ZIP exists and its size matches the job. The historical cause cannot be recovered from that log; do not label it a proven timeout, CPU-limit or archive defect. The added boundary diagnostics make a repeat attributable without changing lease, retry or archive semantics.

Archive assembly reads keyset pages from durable generation, entry, staged-fragment and media-pin records. Staged paths include the producing lease, while committed rows retain that exact immutable source. Durable multipart part records are the resume checkpoint; a restarted worker does not depend on process memory or splice generations. `progress_at` advances only with committed capture/checksum/plan/part progress. A generation fails after 24 hours without progress or at its absolute seven-day scratch deadline. The implementation rejects more than 100,000 staged artifacts or ZIP entries and any archive that cannot fit within R2's 10,000-part, 5-GiB-part and 5-TiB-object limits with `archive_platform_limit`; operators must not bypass those bounds manually.

The minute cron drains up to eight durable export slices, stopping admission of new work after 20 seconds and after a failed slice. Each slice is independently claimed and released in due order; failures retain normal backoff. Snapshot/plan steps and multipart parts check the shared deadline before starting new work. The budget does not cancel an in-flight storage operation or interrupt a durable checkpoint. A small account can traverse capture, checksums, planning, ZIP assembly and publication in one cron invocation instead of waiting one minute per phase. Large accounts remain resumable and bounded. Journal, story and media relationship queries are grouped per keyset page while preserving account scoping and ordering.

## Human release qualification

### Unresolved storage producers

Every archive/phone/media write is admitted atomically against the active account into `account_storage_producers` before invoking storage. Normal completion removes the obligation; multipart creation preserves its upload ID until complete/abort. A timeout does not prove the provider stopped. The underlying response may settle later; pending/uncertain rows survive product-data erasure and block final deletion. The existing 20-minute late sweep is an additional backstop, not authority to discard these rows. Expired or uncertain producers put deletion into `needs_attention` with `storage_cleanup_failed`. The restricted deletion diagnostic lists up to 25 producer IDs, operations, states and deadlines.

After a late successful response settles a row, use the existing deletion retry endpoint. Cleanup aborts retained multipart identities, removes late objects and verifies absence before completing. When a worker terminated or a create/complete response was permanently lost, an operator must reconcile the exact producer ID: inspect its row in restricted D1 access, stop/drain any process that could still execute that operation, and use the provider's exact-key multipart listing plus object HEAD/listing to abort all matching uploads and delete resulting objects. A known upload ID alone is insufficient for a lost create response. Check absence again after producers are confirmed stopped. Only then delete that one ledger row by both `id` and `user_id`, and retry the deletion job. Never clear rows by age, remove the whole user's ledger, treat an empty object listing as multipart absence, or reactivate the account. If producer termination or provider absence cannot be established, keep the obligation and escalate. Bucket lifecycle remains a fallback, not proof of account-erasure completion.

Checksum ticks perform at most eight bounded checksum steps, at most 32 MiB, and stop starting work after the 15-second snapshot budget. Each step checks lease ownership and the generation's absolute deadline; retries resume persisted checksum offsets.

Use disposable, non-personal accounts only. Verify a representative export with Unicode/Markdown content, archived habits and media; unzip it with an independent reader and compare counts/relationships/original hashes. Verify range/resume download and expiry. Then save an export and delete a disposable account: a second session, old phone-upload URL and old export request must all fail, unrelated-account data must remain, and diagnostics must reach verified completion after one injected provider/storage retry.

Before production enablement, confirm the public privacy policy matches actual Supabase, Cloudflare, RevenueCat, Apple/Google/Paddle and backup retention. Account deletion does not cancel a store subscription; the UI directs the user to the relevant subscription manager. Historical PostHog/Sentry erasure automation remains deferred while those integrations are partial; no new request bodies, tokens, journal text or private paths are sent to them by this feature.
