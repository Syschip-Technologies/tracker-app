# T0035 - Production environment bring-up (first-launch checklist A1–A4)

Type: api+operations; UI fixes only for demonstrated launch blockers.
Created: 2026-10-05 · Rescoped: 2026-10-12 (after T0038 and the T0031 merge; Astra-reviewed)
Policy: [release-standard.md](../docs/release-standard.md) · Sequence owner: [releasing.md](../docs/releasing.md)

## Status

_As of 2026-10-14._
- **Split 2026-10-14:** this ticket is now stage 2 of [T0045](T0045__production-beta-and-public-release.md), production bring-up (A1–A4). A5–A9 and the Part B gate moved to [T0047](T0047__first-production-release-gate.md).
- **Outcome so far:** Rescoped. Reusable groundwork already exists: the T0032 and T0038 code reviews (no open findings), the release tooling (allowlisted build inputs, binding/placement/CPU/log checks, evidence freshness), the `_hub_migrations` runner, a reconciled preview ledger, and green suites on dev `729af2ee1`.
- **Verified evidence:** none live yet. 0 of 2 boxes checked.
- **Keep-alive prepared 2026-10-15:** `scripts/supabase/keep-alive.sql` (one anon-readable row), `scripts/supabase-keep-alive.mjs` and `.github/workflows/supabase-keep-alive.yml` (twice daily; Supabase wants a few requests a day, so weekly was too sparse). Enable per project: run the SQL, then add a `<url> <publishable key>` line to the repository variable `SUPABASE_KEEP_ALIVE_TARGETS`.
- **Live read 2026-10-16 (read-only):** the production Worker has 1 secret (the NuxtHub deploy token) against preview's 15. Its last deploy was 2026-01-23, so `allmydays.co` serves a January build without the T0040 pages. Branch protection for `main` returns 403: the repository's GitHub plan cannot enforce it (deferred to K20 by the owner). Production `wrangler.jsonc` lacks preview's Sentry DSN, FCM and RevenueCat vars. Preview has no `SUPABASE_SERVICE_ROLE_KEY` or `ACCOUNT_DATA_*`/`ACCOUNT_DELETION_HMAC_SECRET` Worker secrets, so A4's required-secret map must first establish where those come from. Workers Builds mapping and Supabase not yet checked (no tooling this session).
- **Remaining:** A1–A4 below.
- **Decided 2026-10-12 (owner):**
  - A1: all platforms (web, iOS, Android), all plans (free and paid) and all features on at launch. Exception (2026-10-14): T0033 voice dictation is not in v1 and is not on dev. This is one of the last tickets: T0034, T0037, T0039, T0040, T0041 and T0042 all block launch.
  - A2: production's current D1/R2/KV data is disposable. The owner's single real account moves to production once at launch (see A2).
  - Access: `gh` (repo scope) works; Cloudflare and Supabase tooling will be provided.
- **Decisions needed from the human:**
  - Supabase split, Astra-reviewed: owner approved B on 2026-10-12, a new production project (the existing one stays dev/preview/slots). Fall back to C (promote the existing project, retire test users selectively) only if the auth-move rehearsal can't preserve the Google identity. A shared project is rejected because account deletion's `admin.deleteUser` acts on whichever project an environment points at.
  - Plan (revised 2026-10-14, owner): stay on **Free** through launch. Pausing is covered by the twice-daily keep-alive (both projects), backups by T0037's scheduled auth backup, and Google's consent screen by **brand verification** (app name and logo instead of the project ID) rather than a paid custom domain. Upgrade triggers are in KIM K9.
  - Sequencing (2026-10-14, [T0045](T0045__production-beta-and-public-release.md)): the external beta runs on production and **is the first production release**, so this ticket and T0047 complete before testers are invited.
  - An explicit release instruction when ready; none is implied.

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
- T0041: Cashfree web billing and the RevenueCat bridge. T0034: billing qualification, deletion with subscription cancellation.
- T0039: native signing, store setup, device qualification.
- T0040: legal, privacy and support copy.

## Part A - First-launch checklist (once)

- **A1 Scope.**
  - Decided: all platforms, free and paid plans, and every feature on, so every optional feature must be qualified, not hidden.
  - Export and account deletion are required at launch.
  - Anything off must be truthfully unavailable in UI and copy. Production-off switches are not permission to enable features.
- **A2 Production identity and database.**
  - Sequence:
    - Early, once Supabase tooling is connected: create and configure the production Supabase project (auth settings, SMTP, Google OAuth; A4 checklist), add the keep-alive, and rehearse the auth move with a disposable user. T0039's store builds and A4 need this project.
    - At launch, last: the owner account move below.
  - Keep-alive: a one-row read-only table that anonymous users can only SELECT, queried twice daily by a scheduled job with the public key, so no secret leaves the provider. Supabase counts database activity only, and this app's auth verification is mostly local. Run it for the preview project too, so a paused preview never blocks development; a failed run must alert. Keep it while on Free.
  - Google consent branding (free): in the Google Auth Platform console set Branding (app name "All My Days", logo, homepage `https://allmydays.co`, privacy and terms URLs from T0040) and submit brand verification; it takes a few business days and needs the domain verified in Google Search Console. The callback host stays `<prod-ref>.supabase.co`; only a paid custom domain changes that (K9).
  - Disposability is confirmed. Create a fresh production D1 (keep the old one untouched until launch is verified) and update `wrangler.jsonc`.
  - Rehearse the full migration chain on a preview-identical copy, then apply it with `pnpm db:migrate production --apply --confirm-production`. The runner builds the new ledger; never copy old ledger rows. Empty and replace production R2/KV only after the old targets are preserved or confirmed unneeded.
  - **Owner account move (once, at launch, not an ongoing sync).**
    - Write a one-off, reviewed, idempotent script that copies one user ID's rows from preview D1 into the fresh production D1. It uses the `docs/account-data-ownership.json` inventory, parents before children, and excludes operational/ledger tables that production must rebuild.
    - It also copies that user's R2 objects (`users/<id>/` keys) together with their `media_storage_objects` rows, and verifies counts and object hashes.
    - Auth first (option B): create the owner in the production project with `auth.admin.createUser` using the explicit `id` and `password_hash`. Relink Google if its identity can't be carried over.
    - Before any data copy, both password and Google login must return the original UUID, with a verified email, working refresh/recovery and no duplicate identity. Quiesce owner writes during the copy.
    - Exclude environment-scoped billing rows (RevenueCat `app_user_id` is generated per environment); production rebuilds billing identity.
    - Dry-run it against a scratch D1 first. Afterwards the owner uses production; preview keeps a separate test account.
  - Retire K2 when done.

- **A3 Deploy ownership.**
  - Confirm in Cloudflare that Workers Builds maps `main` to production and `dev` to preview, and what it runs for other branches.
  - Confirm it is the only production deployer and record that in `docs/releasing.md` One-Time Setup. Correct the doc if the dashboard differs.
  - Verify main protection and its required checks with `gh api` (apply `release/main-protection.json` if missing; this needs admin).
- **A4 Live configuration.**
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

- [ ] A1 scope and the A2 database decision are recorded by the owner. Production D1 is fresh, migrated by the runner and reconciled with R2/KV/Supabase, with the old target preserved.
- [ ] A3/A4: deploy ownership, main protection, live secret names, public artifact identity and the dashboard checklist are verified with timestamps and no values. Repository checks are never presented as live proof.
