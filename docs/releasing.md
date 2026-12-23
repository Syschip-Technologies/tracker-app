# All My Days Releases

Policy: [Lean Production Release Standard](./release-standard.md).
Scope: web/backend by default; Android/iOS qualification when releasing a binary.
"Release this" authorizes the agent to complete this sequence. Implementing this
workflow alone does not authorize a current production deployment.

First-launch work is tracked in [T0035](../tickets/T0035__launch-readiness-and-production-release.md)
(production environment) and [T0047](../tickets/T0047__first-production-release-gate.md)
(release checks and this gate's hardening). Pending
ticket requirements are not evidence that the tooling or live settings satisfy them.

## Commands and Gate Ownership

| Stage | Command / owner |
| --- | --- |
| Feature PR to dev | `pnpm -s gate --dev` plus the ticket's focused tests |
| Build-sensitive feature | The preview Cloudflare build is the web build check (confirm the commit's result); add the affected native build |
| Static production configuration | `pnpm release:config` |
| Live secret names and served identity | `pnpm release:config --live <production\|preview>` |
| Full automatic release checks | `pnpm release:check` |
| Pending qualification record | `pnpm release:prepare` (optionally `android`, `ios`, or `android,ios`) |
| Evidence matches candidate/base | `pnpm release:verify` |
| Correctly configured builds | `pnpm build:production` / `pnpm build:preview` |
| Signed-out archive before deployment | `pnpm release:source-check` |
| Signed-out running offer after deployment | `pnpm release:smoke-source` |
| Manual deployment owner | `pnpm deploy:prod` / `pnpm deploy:staging` |
| GitHub PR gate | `Release readiness` and `Release secrets` |

The release check runs strict lint/typecheck, a production-configured build,
`test:security-privacy`, `test:media-upload`, `test:cloudflare-resources`, `test:source-offer`, and the
production dependency audit. Security/privacy already runs account-data, billing,
Life Setup and notification tests; do not run those a second time. GitHub runs
Gitleaks on the release commits. Changed behavior still needs the focused tests
identified in review, including tests not included in these critical suites.

## One-Time Setup

1. Install/authenticate GitHub CLI: `gh auth login --hostname github.com --git-protocol ssh`.
2. Land these workflow files on dev and open a release PR so GitHub sees the check
   names. Configure main's protection using `release/main-protection.json`:
   `gh api --method PUT repos/rohitsathish/tracker-app/branches/main/protection --input release/main-protection.json`.
   This requires repository administration permission and a GitHub plan supporting
   branch protection for this repository (the current plan returns 403; deferred
   to K24 in `tickets/README.md`). Confirm the returned required checks,
   strict/up-to-date setting and enforced administrator policy; do not assume a
   local JSON file protects the remote branch. Keep merge commits enabled for
   release PRs; do not squash/rebase them, because source ancestry is verified.
3. Keep **one** production deployment owner. Preserve existing Cloudflare Workers
   Builds if configured: production branch `main`, preview branch `dev`, build
   commands `pnpm build:production` / `pnpm build:preview`, deploy commands
   `pnpm exec wrangler deploy --config wrangler.jsonc` / `wrangler.staging.jsonc`.
   Use frozen pnpm installs and no competing GitHub deploy workflow. If Git-connected
   deploys are disabled, deploy manually after merging; never both for one release.
4. Configure provider settings/secrets using
   [production-security-operations.md](./production-security-operations.md).
   Server credentials belong in Worker secrets; release builds never load local `.env`
   (empty dotenv, reviewed Wrangler vars, an environment allowlist, the committed
   revision). Public inputs not in Wrangler vars (`isBuildSuppliedInput` in
   `scripts/lib/release.mjs`) are accepted only when `RELEASE_BUILD_ENVIRONMENT`
   equals the build target; set it per Workers Builds environment.
   Set the approved `NUXT_PUBLIC_SOURCE_OFFER_REPOSITORY` in the production
   Workers build variables and the GitHub Actions repository variables. The
   readiness workflow compiles privately. The production Workers build checks
   the public archive against its checkout and its injected `WORKERS_CI_COMMIT_SHA`
   before compiling. Keep that check in the build command before Wrangler runs.
5. Bring up production once (T0035 A2/A4); see Production Bring-up below.
6. Before first public launch, finish the full security/privacy audit, a full-history
   secret scan, preview journeys/capacity check, provider controls, and recovery
   rehearsal below. Store the baseline evidence privately and reference it in reviews.

## Agent Sequence

1. Fetch origin and inspect the dev/main delta. Work in a clean release checkout
   based on a frozen `origin/dev` revision; use `release/<date-or-version>` as the
   PR branch into main. Do not switch, stash or overwrite another agent's checkout.
   If main is not an ancestor, merge it into the release branch, resolve conflicts
   and qualify that combined candidate. Do not merge directly into dev.
2. Review the candidate and fix blockers on that branch. Run a Codex Security diff
   scan relative to current main; for the first public release use the full standard
   workflow through `~/.agents/skills/codex-security/SKILL.md`. Deep scans are optional
   for a concrete need. Review immutable existing migrations and every new migration.
3. Install frozen dependencies and run `pnpm release:check`. Independent, isolated
   checks may run in parallel, but Nuxt generators/builds sharing `.nuxt` must not.
   No skip flags, broad audit ignores, or passing a failed test by deleting it.
4. Freeze the candidate: ask the owner to hold `dev` pushes (Workers Builds redeploys
   preview on every push), then deploy the final code commit to preview
   (`pnpm deploy:staging` from the release checkout, or let the frozen `dev`
   build finish). Run `pnpm release:prepare`, then `pnpm release:attest-preview`: it
   records the active preview version and fails unless the commit preview reports
   serving has this candidate's source tree.
5. Qualify the table below on that preview. Preview values intentionally differ from
   production's rollout flags; test production-off behavior too. Then run
   `pnpm release:attest-preview` again: a changed preview version blocks the release
   until the candidate is requalified. Any code fix restarts from step 4.
6. Fill `release/qualification.json` with real reviewer/evidence/conclusions, remove
   only resolved blockers, and record the previous production version or an explicit
   first-deploy recovery reference. Add native target reviews only when distributing
   those binaries. Commit this record without code changes; `dev` pushes may resume.
7. Run `pnpm release:verify`, push the release branch, and open a PR to main with
   `gh pr create --base main --head <release-branch> --title <title> --body-file <file>`.
   Summarize scope, migrations, reviewed risks, evidence and rollback. Wait for
   `gh pr checks <number> --watch`. The required CI checks rerun in a clean runner;
   that independent validation is intentional. Other checks need not be repeated.
8. If code/configuration or main changes, update the candidate and regenerate the
   record after impacted requalification. Every tracked file except the record itself
   contributes to the source fingerprint. Evidence also binds the production base
   and expires after seven days. A review record is an agent attestation, not proof
   that a scanner or live test actually ran; reviewers must inspect its references.
9. Confirm migrations, backup and deployment sequence, then merge with
   `gh pr merge <number> --merge --match-head-commit <verified-PR-head>`.
   Do not use `--admin`. Keep native/backend backward compatibility during rollout.
10. Verify the cleared public archive for the exact merged commit per
   [Source and release instructions](source-release.md). The configured
   Cloudflare build fails until that archive is available. For manual deployment,
   use `pnpm deploy:prod` from clean main with full Git history. Confirm the
   deployed SHA/Worker ID, run `pnpm release:smoke-source` and the production
   smoke, observe 10-15 minutes including several cron executions, and record results.
   Smoke: `curl -s -o /dev/null -w '%{http_code}' https://<host>/api/dev/whoami` gives 403
   (WAF) or 404 on every production hostname; no other deployment binds production D1, R2 or KV (T0055).
   Stop rollout and use the reviewed recovery plan for new errors/data failures.

## Minimum Qualification

| Review | Evidence required |
| --- | --- |
| Security | `pnpm release:check` (security umbrella, media and Cloudflare suites, dependency audit); a Codex Security diff review against `main` (the full standard workflow for the first public release); telemetry canaries only when capture changed |
| Operations | `pnpm release:config` and `pnpm release:config --live` for both environments; a migration plan with a backup bookmark, schema applied before the Worker; rollback version |
| Preview | On the attested preview: sign in and reopen; journal and habit write and reload; My Story; media upload, read and delete; second-account isolation; export and deletion where enabled; sign out; the changed failure path; production-off behavior |
| Performance | k6 rerun only when queries, limits or jobs changed; otherwise reference the baseline below |
| Android/iOS, billing | Only when their scope changed: signed candidate on a real device per T0046's checklist; billing per T0034 |

First capacity baseline: synthetic preview accounts with multi-year journal/habit
history and representative media metadata; 2 minutes of ordinary authenticated
API traffic at 10 requests/second, then a 30-second burst at 25 requests/second.
Use a mature load tool such as k6 with a fixed arrival rate and bounded workers;
keep credentials outside repo/CLI arguments. Mix core reads and modest writes
across accounts so one IP/account limiter does not masquerade as capacity. No
bulk exports, destructive requests, paid AI calls or production traffic. Require
achieved offered load with zero unexpected 5xx/timeouts/rate-limit responses,
p95 ordinary API latency below 1 second from the recorded test region, and no
Worker CPU/resource-limit failures or runaway D1/R2 work. Stop on violations and
diagnose the boundary. Record fixture size, mix, region, rate and Cloudflare
metrics. This small check is one-time until a relevant change or traffic increase;
it is not a claim that 1,000 DAU or global latency has been proved by a short test.

For web, check login/Home on a representative mobile viewport and desktop, including
one populated history; no blocking console/runtime errors or obvious long tasks,
runaway requests, overflow or large asset regression. Record a lab baseline for LCP
and layout shifts; investigate clear regressions without installing another vendor.

## Production Bring-up

Once, before the first release; record outcomes in T0035, never values.
`release:config --live production` covers steps 2 and 4; the rest are manual.

1. **Supabase** (new Free project): Site URL `https://allmydays.co`; preview's redirect allowlist with
   the production origin (`/confirm`, `/update-password`, `allmydays://auth/callback`), each flow
   verified before trimming; minimum password length 8 (as `app/pages/login.vue`); no CAPTCHA or
   leaked-password check (K26); email rate limit (K17); dashboard
   MFA; auth email per [email-operations.md](./email-operations.md) with SPF/DKIM/DMARC passing.
2. **Identity:** `SUPABASE_URL` in `wrangler.jsonc` vars, the publishable key as the
   `SUPABASE_KEY` build variable, plus production's Sentry DSN, FCM and RevenueCat vars.
3. **Providers:** the new `<ref>.supabase.co/auth/v1/callback` on the Google OAuth client and Apple
   Services ID ([mobile-capacitor.md](./mobile-capacitor.md)); Google brand verification; the ref in
   the `SUPABASE_PROJECT_REFS` GitHub secret.
4. **Resources and secrets:** fresh D1 (location per T0035 A2), R2 and KV, then
   `pnpm db:migrate production --apply --confirm-production`; every secret `--live` lists, newly
   generated, with the service-role key from the same project. Keep old resources until launch is verified.
5. **Checks:** a preview access token gets 401 from a production API; keep-alive and the D1 and auth
   backups enabled ([backup-recovery.md](./backup-recovery.md)); Workers Paid; Workers Builds per One-Time Setup step 3; Sentry alerts reach an operator.

## Production Configuration and Recovery

`wrangler.jsonc` is authoritative for non-secret production identity/rollout flags.
Quota enforcement is on even while purchase acquisition is off. Export, deletion,
reminders, analytics and Life Setup remain off until their existing owner runbooks
are qualified. Disabled acquisition can be an intentional free launch; disabled
account export/deletion requires resolution before public launch and especially
native store submission. Do not claim readiness by hiding a required product flow.
Production still needs its actual Sentry configuration/alerts and provider secrets;
these cannot be certified from the repository.

### Database migrations

Remote D1 migrations are tracked in NuxtHub's `_hub_migrations` ledger, keyed by
filename **without** `.sql`. `wrangler d1 migrations apply` keys by filename *with*
`.sql`, so it would treat every applied migration as pending and replay history:
never run it (or a reset) against preview or production. Use the explicit runner:

- `pnpm db:migrate <preview|production>`: read-only status, pending plan, and
  ledger entries with no file in this checkout.
- `pnpm db:migrate <env> --apply`: records a Time Travel bookmark, then applies
  pending migrations in filename order. Each migration and its ledger row run in
  one file, and the runner stops at the first failure. Production also requires
  `--confirm-production`.
- `--mark <name>` records a migration already executed by hand. Use it only after
  verifying the migration's effects in the database.

Ledger names are permanent: never reuse a recorded name. Preview's only orphan
entry is `0027_story_record_revisions` (historical name of `0033`). Two files share
each of the numbers `0045` and `0046`; order is by full filename. The runner reads each
environment's database from its Wrangler `DB` binding. Rehearse production plans on a
preview-identical copy and apply schema before the Worker that needs it.

Local `pnpm dev` slots read/write the shared preview database. Do not run
migrations from slot branches against preview; migrate preview only from dev.

Follow [notification-retention-runbook.md](./notification-retention-runbook.md) for
`0043`/`0044`, including drain/backup/destructive-change requirements, and
[account-data-operations.md](./account-data-operations.md) for storage obligations.

Record a D1 Time Travel bookmark before migration. Recovery targets, the off-platform
D1/auth backups, deletion replay and the restore sequence are in
[backup-recovery.md](./backup-recovery.md); service recovery within one hour.
Never treat Time Travel as an R2/auth/billing backup. Keep the old Worker version;
use `wrangler rollback <version> --config wrangler.jsonc` only if schema and
in-flight data remain compatible. Otherwise execute the reviewed roll-forward or
coordinated restore. Inspect production errors/CPU/D1/R2/job progress again next day
for the first or a substantial release.
