# Account data operations

## Rollout

1. Apply migrations `0030_account_data_lifecycle.sql` and then `0031_export_reliability.sql` before enabling either feature. The second migration adds durable generation/entry planning. An active pre-0031 attempt is reset by the worker only after its exact multipart/archive/scratch identities are cleaned; an existing READY archive remains downloadable until its original expiry.
2. Complete the existing bounded media-accounting backfill for every legacy account and confirm `media_accounting_state='ready'`, including every optional display derivative. An account with unknown or missing original-byte metadata deliberately fails export with `media_unavailable`; do not enable exports while legacy reconciliation is incomplete.
3. Confirm the Worker has private `BLOB` R2 and scheduled triggers, and qualify bounded range plus streamed multipart operations in both deployed Workers and the configured local remote-R2 path. Lifecycle rules are safety nets: delete `account-export-scratch/` after 8 days from object creation, delete `account-exports/` after 15 days from object creation, and abort incomplete multipart uploads after at least 8 days. The app remains responsible for immediate failed/deleted cleanup and seven-day READY authorization; never shorten these rules below a live generation/READY window.
4. Set runtime secrets `SUPABASE_SERVICE_ROLE_KEY`, an operator bearer `ACCOUNT_DATA_OPERATIONS_SECRET` of at least 32 characters, a separate `ACCOUNT_DELETION_HMAC_SECRET` of at least 32 characters for session/proof binding, and a separate `MEDIA_UPLOAD_SESSION_SECRET` of at least 32 characters for signed phone-upload capabilities. Missing or weak signing configuration fails closed; do not reuse public or client-side secrets.
5. Set the nested Nuxt runtime switch `NUXT_ACCOUNT_DATA_EXPORT_REQUESTS_ENABLED=true`, then set `account_runtime_state.export_requests_enabled=1` after staging qualification. Enable deletion separately with `NUXT_ACCOUNT_DATA_DELETION_ACCEPTANCE_ENABLED=true` and `account_runtime_state.deletion_acceptance_enabled=1` only after the destructive qualification below. Both switches default off, and each operation requires both its code switch and D1 gate.
6. Keep account creation/auth available: a verified user without an `account_lifecycle` row is initialized lazily as active. Do not pre-populate lifecycle rows from unverified JWT claims.

Account deletion uses a typed email OTP. Configure the Supabase email template used by `signInWithOtp` to show `{{ .Token }}` rather than only `{{ .ConfirmationURL }}`, and keep `shouldCreateUser: false`. Qualify delivery and code entry in staging before enabling deletion acceptance.

Feature switches stop accepting new work only. Scheduled processing and authenticated status/download handling continue so disabling a switch cannot strand accepted jobs.

Deploy guard-aware API and worker code everywhere before enabling deletion acceptance. Older workers must not remain able to commit uploads, imports, extraction results, reminders, billing projections, or other user-scoped writes after `account_lifecycle` becomes `deleting`.

## Backup restore safety

Before restoring D1 from a backup, preserve the current `account_lifecycle` deleting rows and their `account_deletion_jobs` records in restricted operational storage. Restore while account traffic and producers are disabled, reapply those accepted intents before serving requests, and resume their processors. Never change a deleting lifecycle back to active to make a restore succeed. Reconcile archive expiry against current time and remove restored READY archives whose seven-day authorization window has passed; restoring D1 must not make an expired export downloadable. Existing provider deletion and R2 cleanup checkpoints remain retryable after reapplication. This procedure is an operational requirement; this ticket does not add a backup platform.

## Restricted diagnostics and recovery

Use `Authorization: Bearer <ACCOUNT_DATA_OPERATIONS_SECRET>` with exact UUIDs only:

- `POST /api/internal/account-data/process` with `{"kind":"export"}`, `{"kind":"deletion"}`, or `{"kind":"both"}` runs one bounded processor tick for staging qualification. Repeat only after inspecting the returned opaque operation ID/state; the normal cron remains authoritative.
- `GET /api/internal/account-data/exports/<export-id>` returns safe phase, progress, checkpoint counts, attempts and timing without user IDs, filenames, paths, or content.
- `POST /api/internal/account-data/exports/<export-id>/retry` creates a clean generation only for a failed export; it never reuses staged bytes from the failed attempt.
- `GET /api/internal/account-data/deletions/<operation-id>` returns phase, attempts, sanitized error code and timing.
- `POST /api/internal/account-data/deletions/<operation-id>/retry` retries only a `needs_attention` operation. It never accepts a user ID or storage prefix.
- `POST /api/internal/account-data/deletions/<operation-id>/resolve` with `{"action":"preserve-shared-provider-identity"}` is only for a reviewed RevenueCat alias shared with another active app account. It preserves that provider identity, marks the provider task resolved, and resumes final verification.

Investigate `auth_cleanup_failed`, `storage_cleanup_failed`, `billing_cleanup_failed`, `completion_verification_failed` or `cleanup_failed` at the responsible provider first. A billing alias conflict requires confirming the identity is genuinely owned by another active account before using the explicit preserve resolution. Never reactivate the D1 lifecycle to work around cleanup. Export failures shown to users are similarly sanitized; inspect internal D1 checkpoints and R2 state without logging archive content or object payloads.

Archive assembly reads keyset pages from durable generation, entry, staged-fragment and media-pin records. Staged paths include the producing lease, while committed rows retain that exact immutable source. Durable multipart part records are the resume checkpoint; a restarted worker does not depend on process memory or splice generations. `progress_at` advances only with committed capture/checksum/plan/part progress. A generation fails after 24 hours without progress or at its absolute seven-day scratch deadline. The implementation rejects more than 100,000 staged artifacts or ZIP entries and any archive that cannot fit within R2's 10,000-part, 5-GiB-part and 5-TiB-object limits with `archive_platform_limit`; operators must not bypass those bounds manually.

## Human release qualification

Use disposable, non-personal accounts only. Verify a representative export with Unicode/Markdown content, archived habits and media; unzip it with an independent reader and compare counts/relationships/original hashes. Verify range/resume download and expiry. Then save an export and delete a disposable account: a second session, old phone-upload URL and old export request must all fail, unrelated-account data must remain, and diagnostics must reach verified completion after one injected provider/storage retry.

Before production enablement, confirm the public privacy policy matches actual Supabase, Cloudflare, RevenueCat, Apple/Google/Paddle and backup retention. Account deletion does not cancel a store subscription; the UI directs the user to the relevant subscription manager. Historical PostHog/Sentry erasure automation remains deferred while those integrations are partial; no new request bodies, tokens, journal text or private paths are sent to them by this feature.
