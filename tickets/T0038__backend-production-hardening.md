# Ticket T0038 — Backend production hardening (2026-10-12 review follow-up)

Type: api
Created: 2026-10-12 11:40

## Status

_As of 2026-10-12._ Approved by the owner and implemented directly on `dev`. All A–H items are done except F, which needs an owner decision.
- **Outcome so far:**
  - A: atomic unlink via `unlinkAndMarkOrphanMedia`, with the pin check in SQL, plus a daily reconciliation.
  - B: drafts expire after 24h.
  - C: Smart Placement, enforced by the release check.
  - D: Home reuses its phase list and runs its past-day queries in parallel.
  - E: migration `0051_write_path_indexes`.
  - H:
    - Write-side calendar-date validation.
    - Idempotent habit create.
    - Phone-session deletes limited to that session's uploads.
    - Bounded search excerpt.
    - Content revision reused from auth.
    - Habit delete removes its reminder schedules.
    - Day saves overwrite only the patched fields and habit links.
- **Evidence:** account-data 47 (new ledger test), media-upload 8, security 20, reminders 47, billing 61, habit-status 12, life-setup 75, cloudflare-resources 8, release 6; server `tsc` at the baseline. Migration trigger checked on a scratch DB (idempotent, FTS integrity ok).
- **Not done by decision:**
  - Windowed Home habit history: streaks walk back with no limit; the safe fix is a persisted streak.
  - Frozen-snapshot fast path: sources are already month/day-bounded.
  - Fonts: measured at 6 KB of a 69 KB gz entry CSS.
  - Retiring legacy QR token formats: all are HMAC-signed by us and expire in 15 minutes, so there is no security gain.
  - Per-user FTS: deferred until measured; queries are bounded and rate-limited.
- **Decisions needed:** F. Server Sentry never starts on Workers (`sentry.server.config` is not imported by the `cloudflare-module` entry). Options: adopt `@sentry/cloudflare` via its Nitro plugin, or rely on Cloudflare logs.

## User Summary

- Make media removal and story deletes leave no orphaned storage or quota behind, and repair any that already exist.
- Expire media held by abandoned new-memory drafts.
- Cut Home and journal write latency and database work; make server errors visible in production.
- Close the remaining smaller review items so the backend is production-ready, apart from the work still in slots and in other tickets.

## Worker Instructions

### Acceptance criteria

- [ ] **A. Media unlink is atomic.**
  - Day detach and story phase/event delete remove the link and schedule the orphan cleanup in one D1 batch.
  - The export-pin check is enforced in SQL inside that batch; a pinned original never blocks the detach.
  - A bounded reconciliation sweep schedules media that has no references, no active pin and no in-flight reservation.
- [ ] **B. Abandoned drafts expire.** New-memory drafts older than the TTL are dropped by the hourly job, and their unreferenced media is scheduled for deletion.
- [ ] **C. Smart Placement** is on in both Wrangler configs, and the release consistency check still passes.
- [ ] **D. Home reads less.**
  - Habit history reads are window-bounded.
  - Resurfacing sources are not loaded when a frozen snapshot already answers the request.
  - Duplicate `listPhases` calls are gone, and independent past-day reads run in parallel.
- [ ] **E. Migration:**
  - The FTS update trigger fires only on `summary`/`journal_entry` changes.
  - The duplicate `idx_habit_entries_habit_date` is dropped.
  - `day_media(user_id, media_id)` is indexed.
  - Schema and migration stay consistent.
- [ ] **F. Server error reporting** on `cloudflare-module` is verified or fixed. A preview smoke check is listed as pending if no deploy is authorized.
- [ ] **G. Fonts:** rarely used font families are no longer global. The entry CSS shrinks without visible font changes on the main surfaces.
- [ ] **H. Remaining review items:**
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
