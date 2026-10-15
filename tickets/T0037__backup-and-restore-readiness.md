# Ticket T0037 — Backup and restore readiness (preview first)

Renumbered on 2026-10-12 from T0036 to preserve T0036 for the earlier notification/photo-preview work. Later root tickets advance by one.

Status: Open — ready for implementation.
Type: api+operations
Created: 2026-10-08
Related: T0035 (launch qualification consumes this evidence), T0030 (account-data lifecycle), `docs/account-data-operations.md`, `docs/releasing.md`.


## Status

_As of 2026-10-14._
- **Timing:** required before the production beta ([T0045](T0045__production-beta-and-public-release.md) stage 2). Supabase stays on Free, so the auth backup criterion below replaces relying on managed backups.
- **Outcome so far:** Auth backup prepared 2026-10-15 (dormant, untested against a database): `scripts/supabase-auth-backup.sh` (one consistent `pg_dump` of the three auth tables with password hashes, row-count manifest, `age` encryption to an offline key, S3-compatible upload verified by size, optional heartbeat) and `.github/workflows/supabase-auth-backup.yml` (every 3 hours so one missed run meets the 6-hour RPO; staleness detected outside GitHub by the heartbeat monitor). Role SQL: `scripts/supabase/auth-backup-role.sql`. The D1, ledger and media work is not started.
- **To enable (owner):** choose the off-platform bucket (e.g. Backblaze B2) with a lifecycle retention rule and a write-only key; `age-keygen` offline and keep the private key off-platform; create the role; set secrets `SUPABASE_AUTH_BACKUP_DB_URL`, `AUTH_BACKUP_S3_ACCESS_KEY_ID`, `AUTH_BACKUP_S3_SECRET_ACCESS_KEY`, `AUTH_BACKUP_HEARTBEAT_URL` (e.g. healthchecks.io, 3-hour period) and variables `AUTH_BACKUP_AGE_RECIPIENT`, `AUTH_BACKUP_S3_ENDPOINT`, `AUTH_BACKUP_S3_BUCKET`, `SUPABASE_PG_MAJOR`, then `SUPABASE_AUTH_BACKUP=enabled`. Rehearse against preview first.
- **Verified evidence:** The ticket commit only. 0 of 9 acceptance boxes are checked. No slot carries this work.
- **Remaining:** Everything: the store inventory, KV/CACHE classification, D1 export proven with FTS5 and the migrations ledger, the scheduled encrypted backup with a stale alert, a deletion-intent ledger that survives restores, the media protection decision, billing and auth recovery docs, and a timed preview rehearsal. It feeds T0035.
- **Decisions needed from the human:** The five owner decisions: RPO/RTO targets, retention and legal basis, media recovery choice (copy, delayed deletion, or accepted gap), backup location and key custody (must be off-platform), and Supabase backup tier. Assign a slot.

## User Summary

- Every store that holds user data has a documented authority, recovery mechanism, target (RPO/RTO) and owner, including what cannot be recovered.
- D1 gets an off-platform logical backup that is proven restorable, monitored and erasure-compatible.
- Restores can never resurrect a deleted account: accepted deletion intents survive any restore and are replayed before traffic resumes.
- Media (R2) deletion gains a recovery story (independent copy and/or delayed physical deletion), or the gap gets explicit owner sign-off.
- A timed restore rehearsal is completed on **preview** against disposable targets; production execution is a later, separate pass.

## Worker Instructions

### Owner decisions (resolve or record before implementation)

1. RPO/RTO targets. Proposed: D1 RPO ≤ 24 h from off-platform backup (minutes via Time Travel inside 30 days); service RTO ≤ 1 h (matches `docs/releasing.md`).
2. Backup retention and its legal basis per store (proposed 30 days; counsel to confirm against deletion obligations).
3. Media recovery choice: an independent copy (primary), delayed physical deletion (supplemental), both, or signed acceptance of no media recovery.
4. Backup storage location and key custody (a separate Cloudflare account or another provider; a second bucket in the same account is *not* off-platform).
5. Supabase plan and backup tier (daily backups / PITR), plus acceptance of RevenueCat reconciliation as the billing recovery path.

### Acceptance criteria

- [ ] **Inventory:** `docs/backup-recovery.md` lists each store (D1, R2 `BLOB`, KV, CACHE, Supabase auth, RevenueCat, FCM tokens, Sentry/PostHog, Worker secrets/config) with authority, loss impact, rebuildability, mechanism, RPO/RTO, retention, erasure handling and owner. Secrets are listed by name only.
- [ ] **KV/CACHE classified from evidence:** inspect generated Nitro/NuxtHub usage and deployed key metadata (names and counts only). Declare each namespace disposable or add it to backup scope.
- [ ] **Export proven before scheduling:** a repository script produces a D1 logical backup that restores into an empty database with schema parity, including the `days_fts` FTS5 table (`0008`/`0009`), triggers, indexes and the `_hub_migrations` ledger. `wrangler d1 export` has historically rejected virtual tables, so verify it. If it fails, export base tables and rebuild FTS on import. Each artifact records code revision, ledger head, timestamp, row counts and checksums.
- [ ] **Scheduled, monitored backup:** a dedicated CI workflow (not application cron), with pinned Wrangler and least-privilege credentials, runs the script on a cadence that meets the RPO even with one missed run. It uploads encrypted with keys you can recover, verifies the upload, applies retention, and alerts independently when the newest backup is stale.
- [ ] **Deletion intents survive restores:** accepted account-deletion intents are written to independently durable storage outside the restorable D1, at acceptance time. A failed ledger write must not silently accept a deletion. Entries are kept until every snapshot containing that account has expired, using identifiers that support replay. The restore runbook replays them (plus unresolved storage/provider checkpoints) before traffic resumes, so a deleting or deleted lifecycle never returns to active.
- [ ] **Media decision implemented or signed off:** either (a) an independent copy that keeps historical bytes without mirroring deletions, with defined erasure treatment for every copy and a recovery horizon consistent with D1, and/or (b) delayed physical deletion in `server/utils/mediaCleanup.ts` and `server/utils/reservedMultipartUpload.ts` (`removeOwnedMediaBlob` deletes immediately today) that never extends account-deletion timelines; or (c) a recorded owner acceptance of the gap (`docs/account-data-operations.md` already names it a launch risk).
- [ ] **Supabase auth backup (Free plan has no managed backups; decided 2026-10-14):** a scheduled CI job dumps the production project's `auth.users`, `auth.identities` and `auth.mfa_factors` through the session pooler with least-privilege access, encrypts the dump and keeps it in the private backup location with the same retention, every 6 hours (the auth RPO) and with a stale alert. The rehearsal restores it into a disposable project and proves password, Google and Apple users keep their UUIDs and sign in. Every D1 and R2 key depends on those UUIDs.
- [ ] **Billing/auth recovery documented:** rebuild entitlements from RevenueCat via the existing `server/api/internal/billing` reconcile path, and document Supabase restore per the confirmed plan. Rehearse the billing reconcile in sandbox.
- [ ] **Timed rehearsal on preview (disposable targets only):**
  - (1) Restore the logical backup into a *new* D1 database and point a disposable preview Worker version at it.
  - (2) Run an in-place Time Travel drill on a disposable copy, never the shared preview DB, because local dev slots write to it.
  - Verify representative rows, readable media references, deleted-account suppression (replayed intents), expired-export de-authorization, pending job resumption and unrelated-account integrity.
  - Measure RTO through safe reopening and record the evidence privately; reference it from T0035.
- [ ] **Runbooks:** `docs/account-data-operations.md` restore checklist and `docs/releasing.md` recovery section reference the new script, ledger replay and measured timings. `STRUCTURE.md` names the backup script/workflow owner.

### Development Plan

1. Inventory and KV/CACHE classification; record owner decisions.
2. Spike the export/import script against a scratch D1 (FTS, triggers, ledger). Choose the mechanism from the evidence.
3. Durable deletion-intent ledger: write it at acceptance, with failure semantics, plus a replay command used by the runbook.
4. CI backup workflow with encryption, retention and stale alert.
5. Media protection per the owner's decision.
6. Rehearsal on preview using disposable databases and Worker versions; update runbooks with the measured RTO.

### Critical Notes

- Distinguish scenarios: application/operator deletion bug, account compromise, provider outage. Each store's mechanism must say which it covers.
- Tombstones are kept 30 days after deletion completes (`TOMBSTONE_RETENTION_MS`, `retireCompletedDeletionTombstones` in `server/utils/accountDeletionJobs.ts`). That covers Time Travel's 30-day window, but off-platform backups with longer or equal retention need the independent ledger.
- Never run migrations or restores against the shared preview D1 from a slot. Use `scripts/db-migrate.mjs` (NuxtHub `_hub_migrations` ledger), never `wrangler d1 migrations apply`.
- Preview's ledger contains `0049`/`0050` from unmerged `agent/T0031`; a restored database must keep ledger and schema consistent with the deployed code.
- Out of scope: automatic failover, active-active replication, generic backup platforms, self-service undelete, PostHog/Sentry erasure automation, and production execution (a separate pass after preview sign-off).

### Commands and Recursive Development

- Default gate: `pnpm -s gate`. Add focused account-data tests for ledger write/replay semantics (`pnpm -s test:account-data`).
- Remote D1 status: `pnpm db:migrate preview` (read-only).

### Landing process (PR-only)

- When the user says the ticket is ready to land: `./agent sync <slot>`, run `pnpm -s gate`, `./agent sync <slot>` again, then `./agent pr <slot>`. Report a concise summary and the PR link.
