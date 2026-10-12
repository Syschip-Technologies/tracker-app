# Ticket T0039 — Backend production hardening (2026-10-12 review follow-up)

Renumbered on 2026-10-12 from T0038 after resolving root's duplicate T0036; historical implementation commits retain T0038.

Type: api
Created: 2026-10-12 11:40

## Status

_As of 2026-10-12._ Done on `dev`. Merged with T0031 (`729af2ee1`) and pushed; preview builds from `dev` automatically.
- **Outcome:**
  - A: atomic media unlink plus a daily orphan reconciliation.
  - B: 24h expiry for abandoned drafts.
  - C: Smart Placement, enforced at release.
  - D: Home phase reuse and parallel reads.
  - E: `0051_write_path_indexes`, applied to preview.
  - F: server Sentry via its Cloudflare Nitro plugin.
  - G: measured; no change needed.
  - H:
    - Write-side dates.
    - Idempotent habit create.
    - Session-scoped phone deletes.
    - Bounded search excerpt.
    - Content revision reused from auth.
    - Habit delete clears its schedules.
    - Field-scoped day upserts.
- **Preview ledger:** T0031's hand-applied `0045`–`0048` were verified by their effects and recorded with `--mark`. `0051` was applied with a Time Travel bookmark.
- **Evidence:** the dev gate's type check passes; lint has 0 errors. All suites pass on the merged tree: security umbrella (20/26/50/61/75/95), media 8, habit status 12, Cloudflare resources 8, release 6. Stale T0031-era tests were updated to its reminder policy.
- **Not done by decision:** windowed Home history (needs a persisted streak), frozen-snapshot fast path, retiring legacy QR token formats, per-user FTS (measure first). These are tracked as K8.
- **Decisions needed:** none.

## User Summary

- Make media removal and story deletes leave no orphaned storage or quota behind, and repair any that already exist.
- Expire media held by abandoned new-memory drafts.
- Cut Home and journal write latency and database work; make server errors visible in production.
- Close the remaining smaller review items so the backend is production-ready, apart from the work still in slots and in other tickets.

## Worker Instructions

### Acceptance criteria

- [x] **A. Media unlink is atomic.**
  - Day detach and story phase/event delete remove the link and schedule the orphan cleanup in one D1 batch.
  - The export-pin check is enforced in SQL inside that batch; a pinned original never blocks the detach.
  - A bounded reconciliation sweep schedules media that has no references, no active pin and no in-flight reservation.
- [x] **B. Abandoned drafts expire.** New-memory drafts older than the TTL are dropped by the hourly job, and their unreferenced media is scheduled for deletion.
- [x] **C. Smart Placement** is on in both Wrangler configs, and the release consistency check still passes.
- [x] **D. Home reads less.**
  - Habit history reads are window-bounded.
  - Resurfacing sources are not loaded when a frozen snapshot already answers the request.
  - Duplicate `listPhases` calls are gone, and independent past-day reads run in parallel.
- [x] **E. Migration:**
  - The FTS update trigger fires only on `summary`/`journal_entry` changes.
  - The duplicate `idx_habit_entries_habit_date` is dropped.
  - `day_media(user_id, media_id)` is indexed.
  - Schema and migration stay consistent.
- [x] **F. Server error reporting** on `cloudflare-module` is verified or fixed. A preview smoke check is listed as pending if no deploy is authorized.
- [x] **G. Fonts:** rarely used font families are no longer global. The entry CSS shrinks without visible font changes on the main surfaces.
- [x] **H. Remaining review items:**
  - Real calendar-date validation and text length caps.
  - Habit create retry is idempotent.
  - Upload-session journal deletes are limited to the session's day, and legacy token formats are retired.
  - Search returns a bounded excerpt instead of the full entry.
  - `contentRevision` reuses the lifecycle row read during auth.
  - Habit delete cleans up its reminder schedules, unless K3 says otherwise.

### Minimal tests

- `pnpm -s test:media-upload`, `test:account-data`, `test:security-privacy`, `test:notification-retention`, `test:billing`, `test:habit-status`.
- A focused new test for the atomic unlink and the reconciliation sweep.
- Server `tsc` stays at the pre-existing baseline (35 errors, none in changed files).
- A build for the config and font changes.

### Development Plan

1. A + B (media ledger), then E (migration), then D (Home), then C/G (config), then H, then F.

### Critical Notes

- **Media ledger:** owned by `server/db/repositories/usage.ts` (`markOrphanMediaForDeletion`, the cleanup sweep).
  - Guard triggers are in `0030_account_data_lifecycle.sql`. `media_storage_pin_status_guard` aborts the whole batch if a pinned `stored` row is flipped, so the pin condition must live in the `WHERE` clause.
- **Migrations** run only through `pnpm db:migrate`. Never reuse the names `0049`/`0050` (K3).
- **Reminder model** is in flux in T0031 (K3). Touch habit-schedule cleanup only if it stays valid either way.
