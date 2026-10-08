# All My Days Releases

Policy: [Lean Production Release Standard](./release-standard.md).
Scope: web/backend by default; Android/iOS qualification when releasing a binary.
"Release this" authorizes the agent to complete this sequence. Implementing this
workflow alone does not authorize a current production deployment.

First-launch qualification and remaining environment-promotion hardening are tracked
in [T0035](../tickets/T0035__launch-readiness-and-production-release.md). Its two
sections distinguish baseline preparation from each authorized release. Pending
ticket requirements are not evidence that the tooling or live settings satisfy them.

## Commands and Gate Ownership

| Stage | Command / owner |
| --- | --- |
| Feature PR to dev | `pnpm -s gate --dev` plus the ticket's focused tests |
| Build-sensitive feature | Add `pnpm -s gate` or the affected native build |
| Static production configuration | `pnpm release:config` |
| Full automatic release checks | `pnpm release:check` |
| Pending qualification record | `pnpm release:prepare` (optionally `android`, `ios`, or `android,ios`) |
| Evidence matches candidate/base | `pnpm release:verify` |
| Correctly configured builds | `pnpm build:production` / `pnpm build:preview` |
| Manual deployment owner | `pnpm deploy:prod` / `pnpm deploy:staging` |
| GitHub PR gate | `Release readiness` and `Release secrets` |

The release check runs strict lint/typecheck, a production-configured build,
`test:security-privacy`, `test:media-upload`, `test:cloudflare-resources`, and the
production dependency audit. Security/privacy already runs account-data, billing,
Life Setup and notification tests; do not run those a second time. GitHub runs
Gitleaks on the release commits. Changed behavior still needs the focused tests
identified in review, including tests not included in these critical suites.

## One-Time Setup

1. Install/authenticate GitHub CLI: `gh auth login --hostname github.com --git-protocol ssh`.
   Use the existing SSH Git transport. No GitHub agent plugin is required.
2. Land these workflow files on dev and open a release PR so GitHub sees the check
   names. Configure main's protection using `release/main-protection.json`:
   `gh api --method PUT repos/rohitsathish/tracker-app/branches/main/protection --input release/main-protection.json`.
   This requires repository administration permission and a GitHub plan supporting
   branch protection for this repository. Confirm the returned required checks,
   strict/up-to-date setting and enforced administrator policy; do not assume a
   local JSON file protects the remote branch. Keep merge commits enabled for
   release PRs; do not squash/rebase them, because source ancestry is verified.
3. Keep **one** production deployment owner. Preserve existing Cloudflare Workers
   Builds if configured: production branch `main`, preview branch `dev`, build
   commands `pnpm build:production` / `pnpm build:preview`, deploy commands
   `pnpm exec wrangler deploy --config wrangler.jsonc` / `wrangler.staging.jsonc`.
   Use frozen pnpm installs. Do not add a competing GitHub deploy workflow.
   If Git-connected deploys are disabled, the agent uses the manual deploy commands
   after merging. Never run both for the same release.
4. Configure provider settings/secrets using
   [production-security-operations.md](./production-security-operations.md).
   Public build-time settings must be present in the correct build environment;
   server credentials belong in Worker secrets. Do not load local `.env` for a
   release build. The wrappers use an empty dotenv file, reviewed Wrangler vars,
   an environment allowlist and the committed revision for release identification.
   Public inputs not owned by Wrangler vars (Supabase URL/key, Sentry DSN, PostHog,
   RevenueCat public keys, analytics maps; see `buildSuppliedInputs` in
   `scripts/lib/release.mjs`) are accepted only when `RELEASE_BUILD_ENVIRONMENT`
   equals the build target (`production` or `preview`); set it per Workers Builds
   environment. Any other `NUXT_PUBLIC_*` in the build environment blocks the build.
5. Before first public launch, finish the full security/privacy audit, a full-history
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
4. Deploy this candidate to preview and qualify the table below. Pause automatic
   preview replacement if dev is moving; confirm the deployed version remains the
   tested one. Preview values intentionally differ from production's rollout flags.
   Test production-off behavior too; a successful preview with more features enabled
   does not certify their production availability.
5. On the final clean code commit run `pnpm release:prepare`. Fill
   `release/qualification.json` with real reviewer/evidence/conclusions and remove
   only resolved blockers. Record the preview Worker version and previous production
   version, or an explicit first-deploy recovery reference. Add native target reviews
   only when distributing those binaries. Commit this record without code changes.
6. Run `pnpm release:verify`, push the release branch, and open a PR to main with
   `gh pr create --base main --head <release-branch> --title <title> --body-file <file>`.
   Summarize scope, migrations, reviewed risks, evidence and rollback. Wait for
   `gh pr checks <number> --watch`. The required CI checks rerun in a clean runner;
   that independent validation is intentional. Other checks need not be repeated.
7. If code/configuration or main changes, update the candidate and regenerate the
   record after impacted requalification. Every tracked file except the record itself
   contributes to the source fingerprint. Evidence also binds the production base
   and expires after seven days. A review record is an agent attestation, not proof
   that a scanner or live test actually ran; reviewers must inspect its references.
8. Confirm migrations, backup and deployment sequence, then merge with
   `gh pr merge <number> --merge --match-head-commit <verified-PR-head>`.
   Do not use `--admin`. Keep native/backend backward compatibility during rollout.
9. Let the configured Cloudflare owner deploy, or use `pnpm deploy:prod` from clean
   main with full Git history. Confirm the deployed SHA/Worker ID, run the production
   smoke, observe 10-15 minutes including several cron executions, and record results.
   Stop rollout and use the reviewed recovery plan for new errors/data failures.

## Minimum Qualification

| Review | Evidence required |
| --- | --- |
| Security | Full baseline or release-delta review; two-account ownership/auth/QR/private-media coverage; no blocking findings; audit and secret scan results; telemetry synthetic canaries when capture changes |
| Preview | Exact Worker version/source; login, refresh/reopen, journal/habit write and reload, My Story, image upload/read/delete, second-account isolation, sign-out; changed error path; export/deletion/billing when enabled; supported native client compatibility |
| Operations | Actual prod/preview binding/secret separation, Workers Paid, auth callbacks, private R2, alerts and sanitized Sentry, feature availability, migration state/order, backup/recovery evidence and rollback version |
| Performance | Baseline measurement or referenced baseline plus a reason this delta does not affect it; query/job/media bounds and any relevant latency/bundle regression |
| Android/iOS | Only for a binary release: signed/bundled candidate on a real device, intended HTTPS backend, cold start/reopen, auth return, permissions, capture/upload, offline interruption/recovery and account deletion; correct signing/version/store configuration |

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

State on 2026-10-08: preview is reconciled through `0046` (`0043`, `0044` and
`0046` were executed directly, then marked after verification). Preview's ledger
also holds `0049_retire_custom_reminders`/`0050_single_checkin_schedule` from the
unmerged `agent/T0031` branch; their reminder trigger/limit changes are live in
preview but absent from dev source. Merge or supersede that work deliberately and
don't reuse those names. `0027_story_record_revisions` is a historical name for
`0033`. Production holds 2025 test data migrated only to `0006`. Before
first launch, the owner decides between migrating it forward (42 pending) and
recreating it empty. Either way, run the plan in a preview-identical rehearsal
first, and apply schema before deploying the Worker that needs it.

Local `pnpm dev` slots read/write the shared preview database. Do not run
migrations from slot branches against preview; migrate preview only from dev.

Follow [notification-retention-runbook.md](./notification-retention-runbook.md) for
`0043`/`0044`, including drain/backup/destructive-change requirements, and
[account-data-operations.md](./account-data-operations.md) for storage obligations.
Production has not been qualified by this setup task.

Record a D1 Time Travel bookmark before migration. First-launch recovery rehearsal
uses synthetic preview data and a separate restore target, verifies representative
rows and private object references, and measures time to restore service. Target
service recovery within one hour; accepted journal data should be recoverable to
the latest available pre-incident point. Document actual D1 retention/granularity
and R2/object-deletion recovery limits before claiming a data-loss objective.
Never treat Time Travel as an R2/auth/billing backup. Keep the old Worker version;
use `wrangler rollback <version> --config wrangler.jsonc` only if schema and
in-flight data remain compatible. Otherwise execute the reviewed roll-forward or
coordinated restore. Inspect production errors/CPU/D1/R2/job progress again next day
for the first or a substantial release.
