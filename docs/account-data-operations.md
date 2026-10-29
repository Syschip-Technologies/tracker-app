# Account data operations

Purpose: enable, operate and recover account export and deletion. Owners: `server/utils/accountExportJobs.ts`, `accountDeletionJobs.ts`, `accountDeletionSecurity.ts`, `accountStorageProducers.ts`, `accountArchiveStorage.ts`. Contracts: [account-export-v9.md](account-export-v9.md) (current; v5–v8 underneath), [account-data-ownership.md](account-data-ownership.md). Read before enabling either feature in an environment, migrating account-data tables, restoring D1, or handling a stuck job.

## Enabling in an environment

1. **Migrations** through `pnpm db:migrate` only ([releasing.md](releasing.md)), under a coordinated pause of HTTP and scheduled producers, with a Time Travel bookmark. Order matters: `0030`→`0031`→`0032` before enabling either feature (`0032` closes both D1 gates; pause upload admission and drain the old deployment); `0037` before `0038` (consent/measurement state) before code that reads it; `0043` only where its retired tables exist, then `0044` (resets preparing exports to the snapshot protocol; READY archives keep bytes, authorization and expiry). Never edit or repackage a completed archive, or discard unresolved producer records, to make a migration pass.
2. **Legacy media:** complete the bounded media-accounting backfill for every account (`media_accounting_state='ready'`, including display derivatives). Unknown original-byte metadata deliberately fails export with `media_unavailable`. Reconcile pre-existing incomplete multipart uploads with the provider's multipart listing before enabling deletion; object listings cannot find them.
3. **Worker:** Workers Paid, the checked-in 30,000 ms CPU limit, private `BLOB` R2 and both crons, verified on the deployed Worker, not assumed from local config. Qualify bounded range and streamed multipart operations in deployed Workers and the local remote-R2 path.
4. **R2 lifecycle rules** (safety nets only): delete `account-export-scratch/` after 8 days, `account-exports/` after 15 days, abort incomplete multipart uploads after ≥8 days. The app owns immediate cleanup and the seven-day READY authorization; never shorten rules below a live generation/READY window.
5. **Secrets** (each ≥32 characters, distinct, never public): `SUPABASE_SERVICE_ROLE_KEY`, operator bearer `ACCOUNT_DATA_OPERATIONS_SECRET`, `ACCOUNT_DELETION_HMAC_SECRET` (session/proof binding), `MEDIA_UPLOAD_SESSION_SECRET` (phone-upload capabilities). Missing or weak signing configuration fails closed.
6. **Switches:** each operation needs its code switch and its D1 gate; both default off. Export: `NUXT_ACCOUNT_DATA_EXPORT_REQUESTS_ENABLED=true` + `account_runtime_state.export_requests_enabled=1`. Deletion: `NUXT_ACCOUNT_DATA_DELETION_ACCEPTANCE_ENABLED=true` + `deletion_acceptance_enabled=1`, only after the destructive qualification below and after guard-aware API/worker code is deployed everywhere (old workers must not commit user-scoped writes once a lifecycle is `deleting`). Switches stop new work only; scheduled processing and authenticated status/download continue.
7. **UI:** `NUXT_PUBLIC_ACCOUNT_EXPORT_UI_ENABLED` is a presentation kill switch (shows "Export is coming soon", no status fetch or submit), not an authorization boundary. It is a build-time value: set it in the Wrangler vars and the build environment and redeploy the app; rebuild native bundles to change shipped apps. Remove any old explicit `false` build override.
8. **Deletion OTP:** the Supabase `signInWithOtp` email template must show `{{ .Token }}`; keep `shouldCreateUser: false`. Qualify delivery and code entry on staging first.
9. **Lifecycle rows:** a verified user without `account_lifecycle` is initialized lazily as active; never pre-populate rows from unverified JWT claims.

**Deployment target guard:** inspect the Worker name and every binding in a Wrangler dry run. The installed Nitro can generate `.output/server/wrangler.json` from the production config during a preview build; never deploy that to preview. Use an explicit staging config with the checked-in staging resources and absolute entry/assets paths, verify `tracker-app-preview` D1/R2 bindings before upload, and preserve live vars, secrets and the CPU budget.

## Qualification (disposable, non-personal accounts)

- Export: Unicode/Markdown content, archived habits and media; unzip with an independent reader and compare counts, relationships and original hashes; verify range/resume download and expiry; the cron no longer reports `exceededCpu`.
- Deletion: save an export, delete the account; a second session, an old phone-upload URL and an old export request all fail; unrelated-account data remains; diagnostics reach verified completion after one injected provider/storage retry.
- Before production: the public privacy policy matches actual provider and backup retention. Deletion does not cancel store subscriptions; the UI sends users to the subscription manager.

## D1 Time Travel and restore

Time Travel restores D1 in place (30 days on Workers Paid, 7 on free; record the actual plan per environment in release evidence). It does not restore R2 objects, Supabase identities or provider records. The off-platform logical backup and the full restore sequence are in [backup-recovery.md](backup-recovery.md). `pnpm db:migrate --apply` prints a restore bookmark. Restore only in an incident-approved window:

```sh
pnpm exec wrangler d1 time-travel info <db> --config <wrangler config> --timestamp '<RFC3339>' --json
pnpm exec wrangler d1 time-travel restore <db> --config <wrangler config> --bookmark '<BOOKMARK>'
```

1. Disable account traffic, scheduled processors, webhook consumers and every D1/R2 producer. Preserve unresolved `account_storage_producers`, `analytics_erasure_handoffs` and accepted export IDs/expiry in restricted storage. Accepted deletions are already in the KV ledger, written at acceptance.
2. Confirm database, bookmark and approval. Restore, then reapply every migration after the restored point (through `pnpm db:migrate`) before starting code.
3. Replay deletions before serving traffic: `POST /api/internal/account-data/deletions/replay` (counts only; `failed` must be 0). Reapply unresolved storage/provider checkpoints. Never change `deleting` back to active.
4. Reconcile D1 with R2 and providers: drop restored READY authorizations that are expired or whose archive is absent; a restored row never recreates a deleted object, identity or provider profile.
5. Verify lifecycle fences, ownership, export expiry, producer obligations and unrelated-account integrity with disposable identities; resume workers, check their status, then reopen traffic.

## Restricted diagnostics

`Authorization: Bearer <ACCOUNT_DATA_OPERATIONS_SECRET>`, exact UUIDs only:

- `POST /api/internal/account-data/process` `{"kind":"export"|"deletion"|"both"}`: one bounded processor tick (staging qualification; the cron stays authoritative).
- `GET …/exports/<id>`: phase, progress, checkpoint counts, attempts, timing (no user IDs, paths or content). `POST …/exports/<id>/retry`: clean new generation for a failed export only.
- `POST …/deletions/replay`: re-admit every deletion in the KV ledger after a D1 or Auth restore and delete each identity from Supabase Auth (idempotent; counts only).
- `GET …/deletions/<id>`: phase, attempts, sanitized error, timing. The post-deletion login screen shows this operation ID as the user's support reference. `POST …/deletions/<id>/retry`: `needs_attention` only. `POST …/deletions/<id>/resolve` `{"action":"preserve-shared-provider-identity"}`: only for a reviewed RevenueCat alias genuinely owned by another active account.

Investigate `ledger_record_failed` (KV unavailable; the job waits before any irreversible step), `auth_cleanup_failed`, `storage_cleanup_failed`, `billing_cleanup_failed`, `completion_verification_failed` or `cleanup_failed` at the responsible provider first. Never reactivate a lifecycle to work around cleanup. For a stuck export, let live leases expire and continue from committed parts; never delete and recreate jobs.

Bounds operators must not bypass: a generation fails after 24 h without progress or at its seven-day scratch deadline; more than 100,000 staged artifacts/ZIP entries, or anything beyond R2's 10,000-part / 5 GiB-part / 5 TiB-object limits, fails with `archive_platform_limit`.

## Unresolved storage producers (recovery)

Every archive/phone/media write is recorded in `account_storage_producers` before calling storage; completion removes it, and multipart keeps its upload ID until complete/abort. A timeout does not prove the provider stopped, so pending/uncertain rows survive data erasure and block final deletion (`needs_attention`, `storage_cleanup_failed`; the deletion diagnostic lists up to 25). The 20-minute late sweep is a backstop, not authority to discard rows.

- Late success settled the row: use the deletion retry endpoint (cleanup aborts retained multipart IDs, removes late objects, verifies absence).
- Worker terminated or a create/complete response was lost: inspect the exact row in restricted D1; stop and drain anything that could still run that operation; use the provider's exact-key multipart listing plus object HEAD/listing to abort matching uploads and delete resulting objects (a known upload ID alone is not enough for a lost create); re-check absence after producers are confirmed stopped; then delete that one row by `id` **and** `user_id` and retry the deletion.
- Never clear rows by age, remove a user's whole ledger, treat an empty object listing as multipart absence, or reactivate the account. If termination or absence cannot be established, keep the obligation and escalate. Bucket lifecycle is a fallback, not proof of erasure.
