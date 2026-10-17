# Backup and recovery

Purpose: what each data store can lose, how it is recovered, and the restore sequence. Owners: `scripts/d1-backup.mjs`, `scripts/d1-backup.sh`, `scripts/supabase-auth-backup.sh`, `server/utils/accountDeletionLedger.ts`, `.github/workflows/d1-backup.yml`, `.github/workflows/supabase-auth-backup.yml`. Read before enabling backups, restoring anything, or adding a store that holds user data.

## Targets (owner decision, 2026-10-17)

- **D1:** RPO ≤ 24 h from the off-platform backup (every 12 h, so one missed run still meets it); minutes via Time Travel inside its 30-day window. **Service RTO ≤ 1 h.**
- **Supabase Auth:** RPO 6 h (every 3 h); Free plan, so no managed backups.
- **Retention:** 30 days for every backup copy, enforced by the bucket's lifecycle rule. The privacy policy must state it.
- **Location and keys:** one off-platform S3-compatible bucket (not Cloudflare), prefixes `d1/` and `supabase-auth/`, written by a write-only key. Everything is encrypted to one `age` public key; the private key stays offline with the owner and never in CI.
- **Media:** no recovery for deleted photos during the beta (accepted gap). A D1 restore can bring back media rows whose objects were deleted afterwards; they show as unavailable.

## Store inventory

| Store | Authority for | If lost | Recovery | Covers | Erasure |
| --- | --- | --- | --- | --- | --- |
| D1 `DB` | All app data, lifecycle, billing projection, jobs | Everything users wrote | Time Travel (in place, 30 d) or the logical backup into a new database | App/operator bug, bad migration, provider loss | Deletion ledger replay; backups expire after 30 d |
| KV `KV` | Account-deletion ledger (`account-deletion:<userId>`) only | Restores could revive deleted accounts | Copied into every D1 backup (`deletion-ledger.json`) | Restore safety | Entries expire 35 d after deletion completes |
| KV `CACHE` | Nothing (Nuxt icon cache) | Nothing | Disposable; rebuilt on demand | — | — |
| R2 `BLOB` | Photos, exports, upload scratch | Photos | None for deleted objects (accepted for beta); untouched objects survive any D1 restore | Provider durability only | Deletion job removes exact keys and prefixes |
| Supabase Auth | User UUIDs, emails, password hashes, OAuth identities | Every sign-in, and every D1/R2 key depends on these UUIDs | `supabase-auth/` dump into a fresh project | Project loss, operator error | Backups expire after 30 d; deletion replay re-deletes identities |
| RevenueCat | Store/web purchase truth | Entitlement history | Provider-held; scheduled reconciliation rebuilds D1 entitlements | D1 restore | RevenueCat customer deletion (deletion job) |
| Cashfree | Web mandates and payments | Web billing records | Provider-held; `billing_web_*` rows resync | D1 restore | Retained financial records |
| FCM tokens | Push delivery (rows in D1) | Push until next app open | Re-registered by the app | — | Disabled at deletion |
| Sentry, PostHog | Diagnostics, product analytics | Telemetry only | Not backed up | — | Analytics erasure handoff |
| Worker secrets and vars | Configuration | Service | Names in `scripts/lib/release.mjs` (`requiredWorkerSecrets`); values held by the owner's password manager | — | — |

## Enabling the scheduled backups

1. Bucket with a 30-day lifecycle rule and a write-only key; `age-keygen` offline.
2. Repository variables `BACKUP_AGE_RECIPIENT`, `BACKUP_S3_ENDPOINT`, `BACKUP_S3_BUCKET`, `CLOUDFLARE_ACCOUNT_ID`; secrets `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`.
3. D1: secret `D1_BACKUP_CLOUDFLARE_API_TOKEN` (account-scoped, D1 Edit and Workers KV Storage Read only), `D1_BACKUP_HEARTBEAT_URL` (a monitor with a 12 h period and grace), then variable `D1_BACKUP=enabled`.
4. Auth: role from `scripts/supabase/auth-backup-role.sql`, secrets `SUPABASE_AUTH_BACKUP_DB_URL` and `AUTH_BACKUP_HEARTBEAT_URL` (3 h period), variable `SUPABASE_PG_MAJOR`, then `SUPABASE_AUTH_BACKUP=enabled`.
5. Run each workflow once by hand and confirm the object, manifest and heartbeat.

A D1 backup run fails rather than uploading when the export cannot be restored locally with identical schema, FTS integrity, foreign keys and migration ledger head, or when the schema changed during the export.

## Restore sequence

Choose the narrowest tool: Time Travel for a recent in-place rollback ([account-data-operations.md](account-data-operations.md)), the logical backup when Time Travel cannot reach the point or the database is gone. Both end with the same replay.

1. **Stop traffic and producers:** keep the Worker serving a maintenance response or roll back to a version without routes; pause crons and webhook consumers.
2. **Restore D1 into a new database** (never over a live one): `age -d -i key.txt d1-<env>-<stamp>.tar.age | tar -x`, `node scripts/d1-backup.mjs verify <dir>`, `wrangler d1 create <new-name>`, then `node scripts/d1-backup.mjs restore <dir> --into <new-name> --config <wrangler config>`. Bring it to the deployed code's migration head with `pnpm db:migrate` if needed.
3. **Point a Worker version at it** (`DB` binding to the new database), not yet serving traffic.
4. **Replay deletions before reopening:** `POST /api/internal/account-data/deletions/replay` with the account-data operator bearer, on that version. Every account in the ledger becomes `deleting` again and its job reruns (auth, storage and provider cleanup are idempotent). `failed` must be 0. If KV itself was lost, first re-put the keys from the backup's `deletion-ledger.json`.
5. **Reconcile providers:** resume crons so scheduled billing reconciliation re-reads RevenueCat for due entitlements; watch `GET /api/internal/billing/diagnostics` (billing operator bearer) until reconciliation backlog and drift are clear, replaying failed webhooks with `webhook-replay`. Resolve unresolved storage producers per [account-data-operations.md](account-data-operations.md).
6. **Verify** representative rows, media references, a replayed deleted account staying deleted, export expiry and an unrelated account, then switch traffic. Record the measured RTO in the ticket.

**Auth restore** (only after losing the Supabase project): create a project, `age -d` the newest `supabase-auth/` dump, `pg_restore --data-only --no-owner` into it before any signup, point `SUPABASE_URL`/keys at it, then replay deletions so deleted identities are removed again.
