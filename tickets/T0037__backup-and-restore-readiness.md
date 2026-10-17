# Ticket T0037 — Backup and restore readiness (preview first)

Renumbered on 2026-10-12 from T0036 to preserve T0036 for the earlier notification/photo-preview work. Later root tickets advance by one.

Status: Open — ready for implementation.
Type: api+operations
Created: 2026-10-08
Related: T0035 (launch qualification consumes this evidence), T0030 (account-data lifecycle), `docs/account-data-operations.md`, `docs/releasing.md`.


## Status

_As of 2026-10-17._
- **Outcome so far:** code complete; owner setup and the rehearsal remain.
  - **D1 backup:** `scripts/d1-backup.mjs` exports table by table, as `wrangler d1 export` refuses `days_fts`. Every export is proven by a local restore. Scheduled by `.github/workflows/d1-backup.yml` (dormant).
  - **Deletion ledger:** recorded in KV before any irreversible step, expires 35 days after completion. Replay: `POST /api/internal/account-data/deletions/replay`.
  - **Docs:** `docs/backup-recovery.md`; the auth backup now uses the shared `BACKUP_*` settings.
- **Decided (owner, 2026-10-17):** D1 RPO 24 h, service RTO 1 h, auth RPO 6 h; 30-day retention; one off-platform bucket with one offline age key; ledger in KV; no media recovery for the beta (K25); Supabase Free.
- **Verified evidence (2026-10-17):**
  - **Preview export:** 59 tables, 2,441 rows, ledger head `0056`, restored locally with schema parity (345 objects), FTS integrity, no FK violations and matching counts. Export deleted.
  - **Classification:** KV empty everywhere; CACHE holds only `nuxt:icon` entries (58 production, 325 preview); no app code reads either, so both are disposable.
  - **Tests:** ledger gate, expiry and replay are covered in account-data tests.
- **Remaining:** owner setup ([backup-recovery.md](../docs/backup-recovery.md) "Enabling"); timed preview rehearsal (approved; needs preview's `ACCOUNT_DATA_OPERATIONS_SECRET`); auth restore into a disposable project; sandbox billing reconcile.

## User Summary

- Every store that holds user data has a documented authority, recovery mechanism, target (RPO/RTO) and owner, including what cannot be recovered.
- D1 gets an off-platform logical backup that is proven restorable, monitored and erasure-compatible.
- Restores can never resurrect a deleted account: accepted deletion intents survive any restore and are replayed before traffic resumes.
- Media (R2) deletion gains a recovery story (independent copy and/or delayed physical deletion), or the gap gets explicit owner sign-off.
- A timed restore rehearsal is completed on **preview** against disposable targets; production execution is a later, separate pass.

## Worker Instructions

### Owner decisions (decided 2026-10-17; see Status)

1. RPO/RTO targets. Proposed: D1 RPO ≤ 24 h from off-platform backup (minutes via Time Travel inside 30 days); service RTO ≤ 1 h (matches `docs/releasing.md`).
2. Backup retention and its legal basis per store (proposed 30 days; counsel to confirm against deletion obligations).
3. Media recovery choice: an independent copy (primary), delayed physical deletion (supplemental), both, or signed acceptance of no media recovery.
4. Backup storage location and key custody (a separate Cloudflare account or another provider; a second bucket in the same account is *not* off-platform).
5. Supabase plan and backup tier (daily backups / PITR), plus acceptance of RevenueCat reconciliation as the billing recovery path.

### Acceptance criteria

- [x] **Inventory:** `docs/backup-recovery.md` lists each store (D1, R2 `BLOB`, KV, CACHE, Supabase auth, RevenueCat, FCM tokens, Sentry/PostHog, Worker secrets/config) with authority, loss impact, rebuildability, mechanism, RPO/RTO, retention, erasure handling and owner. Secrets are listed by name only.
- [x] **KV/CACHE classified from evidence:** inspect generated Nitro/NuxtHub usage and deployed key metadata (names and counts only). Declare each namespace disposable or add it to backup scope.
- [x] **Export proven before scheduling:** a repository script produces a D1 logical backup that restores into an empty database with schema parity, including the `days_fts` FTS5 table (`0008`/`0009`), triggers, indexes and the `_hub_migrations` ledger. `wrangler d1 export` has historically rejected virtual tables, so verify it. If it fails, export base tables and rebuild FTS on import. Each artifact records code revision, ledger head, timestamp, row counts and checksums.
- [ ] **Scheduled, monitored backup:** a dedicated CI workflow (not application cron), with pinned Wrangler and least-privilege credentials, runs the script on a cadence that meets the RPO even with one missed run. It uploads encrypted with keys you can recover, verifies the upload, applies retention, and alerts independently when the newest backup is stale.
- [x] **Deletion intents survive restores:** accepted account-deletion intents are written to independently durable storage outside the restorable D1, at acceptance time. A failed ledger write must not silently accept a deletion. Entries are kept until every snapshot containing that account has expired, using identifiers that support replay. The restore runbook replays them (plus unresolved storage/provider checkpoints) before traffic resumes, so a deleting or deleted lifecycle never returns to active.
- [x] **Media decision implemented or signed off (c, beta only; K25):** either (a) an independent copy that keeps historical bytes without mirroring deletions, with defined erasure treatment for every copy and a recovery horizon consistent with D1, and/or (b) delayed physical deletion in `server/utils/mediaCleanup.ts` and `server/utils/reservedMultipartUpload.ts` (`removeOwnedMediaBlob` deletes immediately today) that never extends account-deletion timelines; or (c) a recorded owner acceptance of the gap (`docs/account-data-operations.md` already names it a launch risk).
- [ ] **Supabase auth backup (Free plan has no managed backups; decided 2026-10-14):** a scheduled CI job dumps the production project's `auth.users`, `auth.identities` and `auth.mfa_factors` through the session pooler with least-privilege access, encrypts the dump and keeps it in the private backup location with the same retention, every 6 hours (the auth RPO) and with a stale alert. The rehearsal restores it into a disposable project and proves password, Google and Apple users keep their UUIDs and sign in. Every D1 and R2 key depends on those UUIDs.
- [ ] **Billing/auth recovery documented:** rebuild entitlements from RevenueCat via the existing `server/api/internal/billing` reconcile path, and document Supabase restore per the confirmed plan. Rehearse the billing reconcile in sandbox.
- [ ] **Timed rehearsal on preview (disposable targets only):**
  - (1) Restore the logical backup into a *new* D1 database and point a disposable preview Worker version at it.
  - (2) Run an in-place Time Travel drill on a disposable copy, never the shared preview DB, because local dev slots write to it.
  - Verify representative rows, readable media references, deleted-account suppression (replayed intents), expired-export de-authorization, pending job resumption and unrelated-account integrity.
  - Measure RTO through safe reopening and record the evidence privately; reference it from T0035.
- [x] **Runbooks:** `docs/account-data-operations.md` restore checklist and `docs/releasing.md` recovery section reference the new script, ledger replay and measured timings. `STRUCTURE.md` names the backup script/workflow owner.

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
- A restored database must keep its migration ledger and schema consistent with the deployed code; `d1-backup.mjs` records the ledger head in every manifest.
- Out of scope: automatic failover, active-active replication, generic backup platforms, self-service undelete, PostHog/Sentry erasure automation, and production execution (a separate pass after preview sign-off).

### Commands and Recursive Development

- Default gate: `pnpm -s gate`. Add focused account-data tests for ledger write/replay semantics (`pnpm -s test:account-data`).
- Remote D1 status: `pnpm db:migrate preview` (read-only).

### Landing process (PR-only)

- When the user says the ticket is ready to land: `./agent sync <slot>`, run `pnpm -s gate`, `./agent sync <slot>` again, then `./agent pr <slot>`. Report a concise summary and the PR link.
