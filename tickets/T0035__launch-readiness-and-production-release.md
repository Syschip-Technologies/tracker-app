# T0035 - Production environment bring-up (first-launch checklist A1–A4)

Type: api+operations; UI fixes only for demonstrated launch blockers.
Created: 2026-10-05 · Rescoped: 2026-10-12 (after T0038 and the T0031 merge; Astra-reviewed)
Policy: [release-standard.md](../docs/release-standard.md) · Sequence owner: [releasing.md](../docs/releasing.md)

## Status

_As of 2026-10-21._
- **In-repo work done:** `release:config --live`, bring-up checklist, account-move preflight and importer.
- **Importer dry run:** 16-photo account into local D1 verified (rows, hashes, resume, rerun refusal); `--auth` and a remote target not yet exercised.
- **Production Supabase (`xirvkotpervjhfjfeyze`, us-east-2, Postgres 17), 2026-10-17:** auth settings, Google and Apple, security notices, keep-alive and `auth_backup` role done. No CAPTCHA or leaked-password check (K26).
- **Bring-up step 4 (2026-10-21):** production D1, R2 and KV (enam); non-billing switches on; D1 export/deletion gates stay 0 until after the release deploy; 13 secrets, Sentry, callbacks and build commands done.
- **Remaining:** billing (T0034: RevenueCat/Razorpay production, their secrets and switches); release; then D1 gates, email hook on, rate limit, backups and the auth backup data check, the move (`--auth` first).
- **Move faststart (owner, 2026-10-28):** the move writes tail-index videos faststart, proven by ffmpeg (needs ffmpeg/ffprobe; `--keep-video-layout` skips). Apply 0060 to preview and production first.
- **Decided (owner, 2026-10-22):** only the owner's preview account moves, and preview stays as its backup; the move drops retired custom reminders (`--drop-custom-reminders`). Billing tests use a separate account. The owner buys production Pro with a real payment after the move, as the live payment test (T0034).

## Decisions (owner)

- 2026-10-12: A1 all platforms, all plans and all features on at launch (T0033 voice dictation excluded, 2026-10-14). Production's current D1/R2/KV data is disposable; the owner's account moves once (A2).
- 2026-10-12: a new production Supabase project (option B); fall back to promoting the existing project only if the auth-move rehearsal cannot preserve the Google identity. A shared project is rejected: `admin.deleteUser` acts on whichever project an environment points at.
- 2026-10-14: stay on Supabase **Free** (keep-alive on both projects, T0037 auth backup, Google brand verification instead of a custom domain; upgrade triggers in K9). The external beta on production is the first production release, so this ticket and T0047 complete before testers are invited ([T0045](T0045__production-beta-and-public-release.md)).
- 2026-10-16: `main` branch protection deferred to K24. An explicit release instruction is still required; none is implied.

## Objective

Stand up the production environment once (A1–A4) so the first production release (T0047) has a correct target.
Starting this ticket authorizes preparation, focused fixes and synthetic checks on
preview. It never authorizes a merge to `main`, a production deploy, a production
migration, destructive operations, new paid services or real transactions.

## Reused evidence (do not redo)

| Area | Evidence | Still open |
| --- | --- | --- |
| Code security | T0032 audit; T0038 three-dimension review: authZ/IDOR, injection, SSRF, webhooks, uploads/QR, CORS/origin, rate limits, bounded inputs, error leakage | Run the full workflow once (A5), seeded with these findings |
| Data integrity | T0038: atomic writes, media-ledger unlink and orphan reconciliation, draft expiry, field-scoped upserts | Live journey check (B2) |
| Performance code | T0038: Home/search query bounds, Smart Placement, write-path indexes (`0051`) | Measured baseline (A7) |
| Release tooling | `scripts/lib/release.mjs`: public-input allowlist, `RELEASE_BUILD_ENVIRONMENT`, binding/placement/CPU/log/cron checks, 7-day evidence; `release.yml` CI | Live config checks (A4) |
| Schema | Preview ledger reconciled through `0051`; the only orphan is historical `0027` | Production plan (A2) |
| Observability | Server Sentry via the Cloudflare Nitro plugin, errors only, allowlist scrub | Canary check (A6) |

Owned elsewhere and consumed here as launch dependencies (blocking only within the chosen scope):
- T0037: backup and restore rehearsal, RPO/RTO.
- T0053: Razorpay web billing and the RevenueCat bridge (replaced T0041, Cashfree, deleted 2026-12-01). T0034: billing qualification, deletion with subscription cancellation.
- T0039 (done): native signing, Mac build host, internal TestFlight. T0046: store setup and signed-build qualification.
- T0040: legal, privacy and support copy.

## Part A - First-launch checklist (once)

- **A1 Scope.**
  - Decided: all platforms, free and paid plans, and every feature on, so every optional feature must be qualified, not hidden.
  - Export and account deletion are required at launch.
  - Anything off must be truthfully unavailable in UI and copy. Production-off switches are not permission to enable features.
- **A1b Workers Builds hygiene (found 2026-12-01).**
  - On 2026-12-01, a non-`dev` branch build uploaded a version to `tracker-app-preview` with `npx wrangler versions upload` and no `--config`, so it carried `wrangler.jsonc`'s production bindings. A dashboard secret edit then deployed it. Preview served on production's D1, R2 and KV from 10:51 to 11:03 UTC.
  - The rollback and a retried `dev` build restored preview (live version `b8f8f99b`). Production D1 has no user data and showed no changes; all 12 billing-policy writes from the cron failed.
  - Before production bring-up:
    - turn off non-`main` branch builds on `tracker-app` (or use isolated Worker Previews): an explicit `--config wrangler.jsonc` still carries production bindings, and version preview URLs would serve them;
    - reconcile the live `tracker-app` (2026-11-23 version `b299b5ed`: legacy D1 `2607bf3f…`, R2 `tracker-app`, no crons, `workers.dev` and version preview URLs on) with `wrangler.jsonc`;
    - make the secret workflow: `versions secret put`, check the candidate's code identity and bindings, then deploy that ID. Never edit secrets in the dashboard. Confirm the live triggers and version-URL settings before closing A1b.
- **A2 Production identity and database.**
  - Sequence:
    - Early, once Supabase tooling is connected: create and configure the production Supabase project (auth settings, SMTP, Google OAuth; A4 checklist), add the keep-alive, and rehearse the auth move with a disposable user. T0039's store builds and A4 need this project.
    - At launch, last: the owner account move below.
  - Keep-alive: a one-row read-only table that anonymous users can only SELECT, queried daily by a scheduled job (`.github/workflows/supabase-keep-alive.yml`) with the public key, so no secret leaves the provider. Supabase counts database activity only, and this app's auth verification is mostly local. Run it for the preview project too, so a paused preview never blocks development; a failed run must alert. Keep it while on Free.
  - Full-history secret scan 2026-10-21 (gitleaks 8.28.0, all refs, 3,975 commits): 4 matches, all false positives (ticket prose, the public PostHog key, a test fixture in two commits); rerun before public launch if history changes.
  - Done 2026-10-21: production `pg_cron` job `purge-auth-audit-log` (daily 04:17 UTC, 90 days); Privacy Policy says "up to 90 days". Auth audit-log retention (T0040, 2026-10-16): Supabase keeps `auth.audit_log_entries` (IP-bearing sign-in events) indefinitely and account deletion does not remove them, so the Privacy Policy can only say "for a limited period" until a limit exists. In the production project, enable `pg_cron` and schedule `delete from auth.audit_log_entries where created_at < now() - interval '90 days'` daily, then confirm the row count drops and change the Privacy Policy's retention line to "up to 90 days". Owner approval needed (provider change).
  - Google consent branding (free): in the Google Auth Platform console set Branding (app name "All My Days", logo, homepage `https://allmydays.co`, privacy and terms URLs from T0040) and submit brand verification; it takes a few business days and needs the domain verified in Google Search Console. The callback host stays `<prod-ref>.supabase.co`; only a paid custom domain changes that (K9).
  - Disposability is confirmed. Create a fresh production D1 (keep the old one untouched until launch is verified) and update `wrangler.jsonc`.
  - Rehearse the full migration chain on a preview-identical copy, then apply it with `pnpm db:migrate production --apply --confirm-production`. The runner builds the new ledger; never copy old ledger rows. Empty and replace production R2/KV only after the old targets are preserved or confirmed unneeded.
  - **Owner account move (once, not an ongoing sync).** Design reviewed by Astra 2026-10-16; implemented in `scripts/account-move.mjs` (plan without `--apply`; `--to local` dry run; `--to production --auth`, then content).
    - **Preflight first:** `node scripts/account-move-preflight.mjs <uuid>` (read-only, counts only) lists blockers (uploads in flight, unknown media sizes, missing stored roles, over Pro limits) and the decisions that apply.
    - **Auth first:** `auth.admin.createUser` in the production project with the same `id`, the email, `email_confirm` and the source `password_hash` (supported by the installed auth-js 2.117.3). Google links by verified email; Apple needs a relink. Password, Google, refresh and recovery must all return the original UUID before any data copy. Opening the app creates default reminder rows, so exercise auth directly and inventory bootstrap rows before import.
    - **Pro before content:** quota triggers read the production billing projection, so the owner needs production Pro first (sandbox approval alone is not Pro; no fabricated projection).
    - **Order:** active `account_lifecycle` row; preferences, consent, reminder settings; each habit inserted active with empty archive periods, then its config versions, entries and reminder, then its archive fields restored (archived habits one at a time); days, then day_habits; story phases, then events; R2 objects copied and SHA-256 verified, then `media`, `media_storage_objects` (stored roles only), then attachments; resurfacing suppressions, history and seen. `days_fts`, story versions and caches rebuild themselves.
    - **Never copied:** retired custom reminders (0049 rejects them), billing, provider, push-token, export, Apple-credential and storage-producer rows.
    - **Idempotent and live-safe:** a frozen manifest with row and object hashes; insert only missing rows (`INSERT … SELECT … WHERE NOT EXISTS`), fail on any mismatch or another user's collision (`ON CONFLICT DO NOTHING` is not enough: guards fire first); small `/query` batches, never `d1 execute --file`, which locks the whole database. Whole-database Time Travel is no owner-only rollback once testers write. Quiesce owner writes; verify rows, attachments, bytes and object hashes, not just counts.
  - Retire K2 when done.

- **A3 Deploy ownership.**
  - Confirm in Cloudflare that Workers Builds maps `main` to production and `dev` to preview, and what it runs for other branches.
  - Confirm it is the only production deployer and record that in `docs/releasing.md` One-Time Setup. Correct the doc if the dashboard differs.
  - Verify main protection and its required checks with `gh api` (apply `release/main-protection.json` if missing; this needs admin).
- **A4 Live configuration.**
  - Done 2026-10-16 (in-repo): `release:config --live <env>`, owned identity vars, and the Production Bring-up checklist in `releasing.md`; record live results here. Original requirements:
  - Extend `release:config` narrowly with a `--live <env>` mode. It compares Worker secret **names** (`wrangler secret list`) against the required set for that environment and its enabled features, kept in `scripts/lib/release.mjs`.
  - It also checks the emitted public config of a built artifact (`.output`) for the expected Supabase project, origin, app environment and Sentry DSN, without printing values.
  - It also confirms the runtime and admin clients target the same Supabase project as the artifact (the service-role key belongs to `SUPABASE_URL`), and that a token from the other environment is rejected. `00.cloudflare-env.ts` only fills missing values, so a stale value would otherwise survive.
  - The credential-free `release:config` stays as is.
  - Dashboard-only settings go in a short One-Time Setup checklist in `releasing.md`:
    - Supabase Site URL and redirect allowlist, covering `/confirm`, `/update-password`, OAuth query variants and native deep links; verify the matching behaviour before tightening.
    - Auth email per T0042 (`docs/email-operations.md`): on the production Supabase project enable the Send Email Hook to the production origin, install `SUPABASE_SEND_EMAIL_AUTH_HOOK_SECRET`, set `NUXT_EMAIL_ENABLED` to `"true"`, enable the same security notices and email rate limit as preview, verify signup and reset email with SPF/DKIM/DMARC passing, and check the Email Service daily quota against launch volume. Also email confirmation; auth rate limits; password and bot protection; MFA for dashboard members; signing-key rotation policy. Local JWKS verification accepts revoked but unexpired tokens until expiry; record that limit.
    - Sign in with Apple (Apple Developer items are shared and already done in T0039): add `<prod-ref>.supabase.co` and its `/auth/v1/callback` to the Services ID `co.allmydays.app.auth`; enable the Apple provider with Client IDs `co.allmydays.app.auth,co.allmydays.app` and a secret from `scripts/apple-client-secret.mjs --print`; append the ref to the GitHub secret `SUPABASE_PROJECT_REFS`; production Worker secrets `APPLE_SIGN_IN_KEY_ID`, `APPLE_SIGN_IN_PRIVATE_KEY`, `APPLE_CREDENTIAL_ENCRYPTION_KEY` (a separate key from preview's); migration 0056.
    - Native media (2026-10-15): production Worker secret `MEDIA_ACCESS_SIGNING_SECRET` (≥32 random characters, separate from preview's); without it, photos and videos do not load in the iOS/Android apps.
    - The domain and TLS; Workers Builds environment variables and `RELEASE_BUILD_ENVIRONMENT`; the Workers Paid plan; error alerts reaching an operator.
  - Record timestamped results in this ticket, never values.
- **A5–A9 and Part B moved (2026-10-14)** to [T0047](T0047__first-production-release-gate.md), which runs them in stage 3 of [T0045](T0045__production-beta-and-public-release.md). This ticket is now the stage 2 production bring-up (A1–A4).

## Acceptance Criteria

- [x] A1 scope and the A2 database decision are recorded by the owner. Production D1 is fresh, migrated by the runner and reconciled with R2/KV/Supabase, with the old target preserved. Evidence 2026-10-21: decisions under Settled (2026-10-12/14); `allmydays-production` D1 migrated to head by `db:migrate` (62 recorded, 0 pending), new empty R2/KV, Supabase fresh; old `tracker-app` D1/R2/KV untouched.
- [ ] A3/A4: deploy ownership, main protection, live secret names, public artifact identity and the dashboard checklist are verified with timestamps and no values. Repository checks are never presented as live proof.
