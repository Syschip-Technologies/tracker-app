# T0035 - First-launch checklist and the pre-main release gate

Type: api+operations; UI fixes only for demonstrated launch blockers.
Created: 2026-10-05 · Rescoped: 2026-10-12 (after T0038 and the T0031 merge; Astra-reviewed)
Policy: [release-standard.md](../docs/release-standard.md) · Sequence owner: [releasing.md](../docs/releasing.md)

## Status

_As of 2026-10-12._
- **Outcome so far:** Rescoped. Part A is the one-time first-launch checklist; Part B is the gate preview must pass before any merge to `main`. Reusable groundwork already exists: the T0032 and T0038 code reviews (no open findings), the release tooling (allowlisted build inputs, binding/placement/CPU/log checks, evidence freshness), the `_hub_migrations` runner, a reconciled preview ledger, and green suites on dev `729af2ee1`.
- **Verified evidence:** none live yet. 0 of 6 boxes checked.
- **Remaining:** A1–A9 and B1–B3 below. Live provider state (secrets, Supabase, protection, alerts) has not been checked.
- **Decided 2026-10-12 (owner):**
  - A1: all platforms (web, iOS, Android), all plans (free and paid) and all features on at launch. Exception (2026-10-14): T0033 voice dictation is not in v1 and is not on dev. This is one of the last tickets: T0034, T0037, T0039, T0040, T0041 and T0042 all block launch.
  - A2: production's current D1/R2/KV data is disposable. The owner's single real account moves to production once at launch (see A2).
  - Access: `gh` (repo scope) works; Cloudflare and Supabase tooling will be provided.
- **Decisions needed from the human:**
  - Supabase split, Astra-reviewed: owner approved B on 2026-10-12, a new production project (the existing one stays dev/preview/slots). Fall back to C (promote the existing project, retire test users selectively) only if the auth-move rehearsal can't preserve the Google identity. A shared project is rejected because account deletion's `admin.deleteUser` acts on whichever project an environment points at.
  - Plan (revised 2026-10-14, owner): stay on **Free** through launch. Pausing is covered by the weekly keep-alive (both projects), backups by T0037's scheduled auth backup, and Google's consent screen by **brand verification** (app name and logo instead of the project ID) rather than a paid custom domain. Upgrade triggers are in KIM K9.
  - Sequencing (2026-10-14, [T0045](T0045__production-beta-and-public-release.md)): the external beta runs on production and **is the first production release**, so Part A (A1 scope) and the Part B gate complete before testers are invited. A8 analytics may stay off for the beta.
  - An explicit release instruction when ready; none is implied.

## Objective

Make the first public launch safe and repeatable. Part A is done once. Part B is the
gate every candidate passes on preview before it merges to `main`; `docs/releasing.md`
owns its steps, and this ticket closes that doc's gaps and runs the gate the first time.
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
  - Keep-alive: a one-row read-only table that anonymous users can only SELECT, queried weekly by a scheduled job with the public key, so no secret leaves the provider. Supabase counts database activity only, and this app's auth verification is mostly local. Run it for the preview project too, so a paused preview never blocks development; a failed run must alert. Keep it while on Free.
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
    - The domain and TLS; Workers Builds environment variables and `RELEASE_BUILD_ENVIRONMENT`; the Workers Paid plan; error alerts reaching an operator.
  - Record timestamped results in this ticket, never values.
- **A5 Security baseline.**
  - Run the `codex-security` standard workflow once (`~/.agents/skills/codex-security/SKILL.md`), seeded with the T0032 and T0038 findings and coverage. Spend fresh effort on code changed since those reviews and on gaps they name.
  - Run one full-history secret scan; rotate anything found.
- **A6 Telemetry privacy.**
  - On preview, push one synthetic canary through each capture path: a server error (Sentry Cloudflare plugin), the client Sentry bridge, and PostHog with consent allowed, denied and revoked.
  - Preview has analytics off and the only PostHog project is production's ("All My Days"; `docs/lean-analytics.md`). For the PostHog canary, point preview temporarily at a separate throwaway PostHog project, then turn preview analytics back off and delete that project. Preview traffic never goes to the production project.
  - Confirm the provider events carry no content, names, media/capability URLs or tokens, and that denied/revoked consent sends nothing.
- **A7 Performance baseline.**
  - Run the one-time k6 baseline defined in `releasing.md` Minimum Qualification on preview with synthetic multi-year accounts. Record the achieved rate, p95, errors and CPU/D1 work.
  - Take one desktop and mobile cold-load snapshot (route load, layout shift, long tasks).
  - Fix demonstrated blockers only.
- **A8 Product analytics on.** After A6 passes and the privacy policy's analytics wording is final (T0040), set `NUXT_PUBLIC_ANALYTICS_ENABLED` to `"true"` in `wrangler.jsonc` in the launch PR. The production PostHog key and project settings are already in place; collection still needs each user's consent.
- **A9 Launch dependencies.** For the A1 scope, record the evidence or the blocking status of T0037 (always required), T0040 (always required), T0041 and T0034 (paid only) and T0039 (native only).

## Part B - Pre-main gate (every release)

`docs/releasing.md` (Agent Sequence and Minimum Qualification) is the executable gate. This ticket makes it complete:

- **B1 A stable candidate.** Workers Builds redeploys preview on every `dev` push, so `releasing.md` must:
  - Freeze the candidate SHA and hold `dev` pushes during qualification.
  - Verify that preview's active version was built from that SHA before and after the checks; requalify if it changed.
  - Use a version-specific preview URL instead if one is available.
  - Have `release:verify` require that the recorded preview version is attested as built from the candidate SHA, so a non-empty ID alone no longer passes.
- **B2 Gate contents.** Make the Minimum Qualification table say this, and no more:
  - `pnpm release:check` (the security umbrella, media and Cloudflare suites, plus the dependency audit).
  - A Codex Security diff review against `main`.
  - `release:config --live` for both environments.
  - A migration plan and backup bookmark, with schema applied before the Worker.
  - On the pinned preview, the compact journey set: sign in and reopen; journal and habit write and reload; My Story; media upload, read and delete; second-account isolation; export and deletion where enabled; sign out; plus the changed failure path and production-off behaviour.
  - A k6 rerun only when queries, limits or jobs change.
  - Native, billing and telemetry checks only when their scope changed.
- **B3 First run.** Execute the gate on the first launch candidate and record it in `release/qualification.json` and here. The merge and production release follow only on an explicit instruction (releasing.md steps 6–9).

## Minimal verification

- Release-helper changes: extend `tests/release.test.mjs`. Cover wrong or missing identity, unexpected public inputs, required secret names per enabled feature, a preview version not tied to the SHA, and secret-free output.
- Everything else reuses the suites `release:check` already runs. Live checks are evidence, not new test suites.

## Acceptance Criteria

- [ ] A1 scope and the A2 database decision are recorded by the owner. Production D1 is fresh, migrated by the runner and reconciled with R2/KV/Supabase, with the old target preserved.
- [ ] A3/A4: deploy ownership, main protection, live secret names, public artifact identity and the dashboard checklist are verified with timestamps and no values. Repository checks are never presented as live proof.
- [ ] A5–A7: the full security workflow, secret scan, telemetry canaries and k6/cold-load baseline have recorded results, with no launch-blocking finding open.
- [ ] A8: production analytics is enabled in the launch PR only after the A6 PostHog canary passes and T0040's analytics wording is final.
- [ ] A9: the dependencies for the chosen scope (T0037, T0040, and T0041/T0034/T0039 when in scope) are passed or explicitly block launch.
- [ ] B1/B2: `docs/releasing.md` defines a pinned-candidate gate that another agent can run with no inferred owner, secret copying or ordering; `release:verify` rejects an unattested preview version; release tests pass.
- [ ] B3: the first candidate's gate is recorded. No merge to `main` or production deploy happens without an explicit release instruction.
