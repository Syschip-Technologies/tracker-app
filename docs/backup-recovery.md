# Backup and recovery

Purpose: what each data store can lose, how it is recovered, and the restore sequence. Owners: `scripts/d1-backup.mjs`, `scripts/d1-backup.sh`, `scripts/supabase-auth-backup.sh`, `scripts/lib/backup-upload.sh`, `server/utils/accountDeletionLedger.ts`, `.github/workflows/d1-backup.yml`, `.github/workflows/supabase-auth-backup.yml`. Read before enabling backups, restoring anything, or adding a store that holds user data.

## Targets (owner decisions, 2026-10-17)

Off-platform copies only matter if Cloudflare or Supabase itself is lost, which is rare, so their cadence is set to keep GitHub Actions well inside the free plan (about 10% of 2,000 minutes a month).

- **D1:** minutes via Time Travel inside its 30-day window (in place). Off-platform copy daily: RPO 24 h, 48 h if one run is missed. **Service RTO ≤ 1 h** for database incidents; losing the Supabase project takes longer, because installed apps carry its URL and need a new build.
- **Supabase Auth:** twice daily: RPO 12 h, 24 h if one run is missed. Free plan, so no managed backups.
- **Retention:** every copy is gone within 30 days, as the privacy policy states. Object Lock (governance) holds each file for 26 days; the lifecycle rule hides it at 26 days and deletes it a day after hiding. B2 applies each stage once a day, so deletion lands by about day 28-29. Each copy is immutable for 26 days.
- **Location and keys:** one Backblaze B2 bucket (outside Cloudflare), prefixes `d1/` and `supabase-auth/`, written by a key that can read and write but not delete. Everything, manifests included, is encrypted to one `age` public key. The private key lives offline in two separate places, never in CI.
- **Deleted accounts:** the KV ledger survives a D1 restore and is copied into each D1 backup; replay also removes each ledger identity from Supabase Auth, so an Auth restore cannot revive one. Accepted residual gap (owner, 2026-10-17): if Cloudflare is lost entirely, deletions accepted after the last backup are not in the ledger copy. Step 4's comparison finds those whose Supabase identity was already deleted, not those lost before the deletion job reached Auth.
- **Media:** no recovery for deleted photos during the beta (accepted gap). A D1 restore can bring back media rows whose objects were deleted afterwards; they show as unavailable.

## Store inventory

| Store | Authority for | If lost | Recovery | Covers | Erasure |
| --- | --- | --- | --- | --- | --- |
| D1 `DB` | All app data, lifecycle, billing projection, jobs | Everything users wrote | Time Travel (in place, 30 d) or the logical backup into a new database | App/operator bug, bad migration, provider loss | Deletion ledger replay; backups expire after 30 d |
| KV `KV` | Account-deletion ledger (`account-deletion:<userId>`) only | Restores could revive deleted accounts | Copied, with values, into every D1 backup (`deletion-ledger.json`) | Restore safety | Entries expire 35 d after deletion completes |
| KV `CACHE` | Nothing (Nuxt icon cache) | Nothing | Disposable; rebuilt on demand | — | — |
| R2 `BLOB` | Photos, exports, upload scratch | Photos | None for deleted objects (accepted for beta); untouched objects survive any D1 restore | Provider durability only | Deletion job removes exact keys and prefixes |
| Supabase Auth | User UUIDs, emails, password hashes, OAuth identities | Every sign-in, and every D1/R2 key depends on these UUIDs | `supabase-auth/` dump into a fresh project | Project loss, operator error | Backups expire after 30 d; deletion replay re-deletes identities |
| RevenueCat | Store/web purchase truth | Entitlement history | Provider-held; scheduled reconciliation rebuilds D1 entitlements | D1 restore | RevenueCat customer deletion (deletion job) |
| Cashfree | Web mandates and payments | Web billing records | Provider-held; `billing_web_*` rows resync | D1 restore | Retained financial records |
| FCM tokens | Push delivery (rows in D1) | Push until next app open | Re-registered by the app | — | Disabled at deletion |
| Sentry, PostHog | Diagnostics, product analytics | Telemetry only | Not backed up | — | Analytics erasure handoff |
| Worker secrets and vars | Configuration | Service | Names in `scripts/lib/release.mjs` (`requiredWorkerSecrets`); values held by the owner's password manager | — | — |

## Enabling the scheduled backups

1. **B2** (US East, matching D1 `enam`): a private bucket with Object Lock on (governance mode, 26-day default retention) and a lifecycle rule hiding files 26 days after upload and deleting them 1 day after hiding. Application key limited to that bucket with `listFiles`, `readFiles` and `writeFiles` only (`HeadObject` needs read; no delete, bypass or key capabilities). `age-keygen` offline; store the private key in two places.
2. Repository variables `BACKUP_AGE_RECIPIENT`, `BACKUP_S3_ENDPOINT` (`https://s3.<region>.backblazeb2.com`), `BACKUP_S3_REGION` (e.g. `us-east-005`; requests are signed for it), `BACKUP_S3_BUCKET`, `CLOUDFLARE_ACCOUNT_ID`; secrets `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`.
3. D1: secret `D1_BACKUP_CLOUDFLARE_API_TOKEN` (account-scoped, D1 Edit and Workers KV Storage Read only), `D1_BACKUP_HEARTBEAT_URL` (monitor: 1 day period, 4 h grace), then variable `D1_BACKUP=enabled`.
4. Auth: role from `scripts/supabase/auth-backup-role.sql`, secrets `SUPABASE_AUTH_BACKUP_DB_URL` and `AUTH_BACKUP_HEARTBEAT_URL` (monitor: 12 h period, 4 h grace), variable `SUPABASE_PG_MAJOR`, then `SUPABASE_AUTH_BACKUP=enabled`.
5. Scheduled workflows run only from `main`, so they start with the first release that contains them. Run each once by hand, confirm the object and heartbeat, decrypt it with the offline key, and after a week compare billed minutes (Settings → Billing) with the estimate above.

A run fails rather than reporting success when the bucket's MD5 of the upload differs from the local file, and a D1 run also fails when the export cannot be restored locally with identical schema, FTS integrity, foreign keys and migration ledger head, or when the schema changed during the export.

## Restore sequence

Choose the narrowest tool: Time Travel for a recent in-place rollback ([account-data-operations.md](account-data-operations.md)), the logical backup when Time Travel cannot reach the point or the database is gone. Both end with the same replay.

1. **Stop traffic and producers:** keep the Worker serving a maintenance response or roll back to a version without routes; pause crons and webhook consumers.
2. **Restore D1 into a new database** (never over a live one). The backup key can hide files, so if the newest copy is missing or wrong, list versions (`aws s3api list-object-versions`) and download the right one by version ID. Then `age -d -i key.txt d1-<env>-<stamp>.tar.gz.age | tar -xz`, `node scripts/d1-backup.mjs verify <dir>`, `wrangler d1 create <new-name>`, then `node scripts/d1-backup.mjs restore <dir> --into <new-name> --config <wrangler config>`. Bring it to the deployed code's migration head with `pnpm db:migrate` if needed.
3. **Point a Worker version at it** (`DB` binding to the new database), not yet serving traffic.
4. **Replay deletions before reopening:** if KV itself was lost, first `node scripts/d1-backup.mjs restore-ledger <dir> --namespace-id <KV id> --config <wrangler config>`. Then `POST /api/internal/account-data/deletions/replay` with the account-data operator bearer, on that version. Every account in the ledger becomes `deleting` again and its job reruns (storage and provider cleanup are idempotent), and its Supabase identity is deleted directly (`identitiesRemoved`). `failed` must be 0. **After losing Cloudflare entirely** (Supabase intact), also list restored account IDs that no longer exist in Supabase Auth: a deletion job usually removes the identity within minutes, but not always (Auth cleanup can fail and be retried later). Review the list (a wrong Supabase project makes every account look missing), put a ledger entry for each with `wrangler kv key put account-deletion:<id> '{"userId":"<id>","operationId":"<new uuid>","acceptedAt":"<now>"}' --namespace-id <KV id> --remote --config <wrangler config>`, and replay again. Never run this check after an auth restore: accounts created after that auth backup are genuinely missing there.
5. **Reconcile providers:** resume crons so scheduled billing reconciliation re-reads RevenueCat for due entitlements; watch `GET /api/internal/billing/diagnostics` (billing operator bearer) until reconciliation backlog and drift are clear, replaying failed webhooks with `webhook-replay`. Resolve unresolved storage producers per [account-data-operations.md](account-data-operations.md).
6. **Verify** representative rows, media references, a replayed deleted account staying deleted, export expiry and an unrelated account, then switch traffic. Record the measured RTO in the ticket.

**Auth restore** (only after losing the Supabase project): create a project, `age -d -i key.txt auth-<stamp>.tar.age | tar -x` the newest `supabase-auth/` copy, check `sha256sum auth.dump` against `manifest.json`, `pg_restore --data-only --no-owner --exit-on-error --single-transaction` its `auth.dump` into it before any signup (the project's Auth schema version must match the dump's), reconfigure its providers, callbacks and email hook, point `SUPABASE_URL`/keys at it and ship app builds carrying the new URL, then replay deletions so deleted identities are removed again.
