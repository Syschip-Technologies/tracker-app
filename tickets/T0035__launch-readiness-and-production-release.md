# T0035 - First-launch qualification and repeatable production releases

Status: Open - preparation and qualification required; no release authorized by this ticket alone.
Type: api+operations; narrowly scoped UI fixes only for demonstrated launch blockers.
Created: 2026-10-05
Policy: [Lean Production Readiness Standard](../docs/release-standard.md).
Execution owner: [All My Days releases](../docs/releasing.md).


## Status

_As of 2026-10-11._
- **Outcome so far:** Section 1 (first-launch baseline) and Section 2 (repeatable release) are defined, and groundwork exists on dev: release env contract tightened (`bb70b2fd1`: refuse unconfirmed or stray public build inputs, explicit `_hub_migrations` runner `scripts/db-migrate.mjs`, `docs/releasing.md` update, `tests/release.test.mjs` change), plus `2d2f9b09c` and `b161f126c` (readiness framework and release standard). Production (main) has no recent release; its last commit is January 2026.
- **Verified evidence:** Those dev commits. 0 of 9 acceptance boxes are checked, and no live qualification evidence is recorded in the ticket.
- **Remaining:** All of Section 1 (live settings and secret presence, D1 migration order and restore rehearsal, security and privacy review, performance baseline, export/deletion qualification), and the baseline for T0034 and T0037 (backup/restore) dependencies.
- **Decisions needed from the human:** Confirm launch scope (channels, free versus paid). Give GitHub/Cloudflare permissions and domain/SMTP/auth settings. Give an explicit release instruction when ready; none is implied.

## Objective

Establish an evidence-backed first-public-launch baseline for All My Days, close
concrete security/privacy/reliability/configuration blockers, and make each later
dev-to-main release repeatable with a small change-focused gate. Ensure code,
schema, build inputs, runtime vars, secrets and provider settings reach production
in the correct order without leaking credentials or inheriting preview identity.

This ticket has two execution sections. Complete Section 1 once before public
launch; Section 2 is the repeatable release procedure, including the first release.
Starting this ticket authorizes preparation, focused fixes and safe synthetic
qualification in an explicitly identified non-production target. It does not
authorize public launch, main merge, production migration, destructive operations,
new paid services or real customer transactions. Use an explicit release instruction
for execution of Section 2's production steps. Report partial/blocked states honestly.

## Scope and Resolved Decisions

- Preserve the existing Nuxt/NuxtHub, Supabase auth, D1/R2/KV, Capacitor, Sentry,
  PostHog and release tooling. No parallel CI pipeline, configuration service,
  security platform, test harness or broad architecture/style refactor.
- Web/backend qualification is standard. Qualify native binaries only for the
  platform being distributed or a changed native/backend compatibility contract;
  do not make every backend release wait for both stores. Retain installed-client
  compatibility and record unsupported versions explicitly.
- Existing production-off switches are not permission to enable features. Export
  and account deletion are first-public-launch requirements; do not hide them to
  claim readiness. Purchases may remain off for a free launch, but changing the
  intended launch offer requires owner agreement. Other optional features must be
  qualified or explicitly off with truthful UI/marketing.
- T0034 owns payment activation and deletion/cancellation/paid-access recovery.
  Consume its evidence and coordinate blockers; do not implement a competing billing
  or deletion flow here. T0030/T0032/T0031 evidence can be reused after verifying
  current code/configuration. Weekly Review is retired; do not restore it.
- Keep runtime secrets in provider secret stores, build-only credentials in the
  build system, reviewed public/non-secret settings under source ownership where
  practical. Promote intent, never copy preview `.env` or secret values wholesale.
- Deep security scans require a separate explicit request. Standard full/diff review
  is sufficient unless a specific uncertainty remains. No routine soak/stress tests,
  production load, exhaustive browser matrix, AI-provider load or broad integration
  suite. Existing end-process build/static gates remain owned by `docs/releasing.md`;
  do not duplicate their instructions or bypass them in this ticket.

## Current Findings and Owners

Inspection on 2026-10-05 is a repository snapshot, not proof of live provider state.
Reconcile later changes without undoing them.

| Boundary | Authoritative owners / existing evidence |
| --- | --- |
| Release | `scripts/release.mjs`, `scripts/lib/release.mjs`, `.github/workflows/release.yml`, `release/main-protection.json`, `tests/release.test.mjs` |
| Config/build | `nuxt.config.ts`, `wrangler.jsonc`, `wrangler.staging.jsonc`, `capacitor.config.ts`, `package.json`, `docs/mobile-capacitor.md` |
| Auth/API/abuse | `server/utils/auth.ts`, `mutationOrigin.ts`, `burstRateLimit.ts`, `server/middleware/02.public-mutation-origin.ts`, `app/composables/useAppApi.ts`, `useAuthBootstrap.ts`, `useAuthFlow.ts` |
| Journal/habits/Story/preferences | `server/api/day/`, `habits/`, `story/`, `preferences/`; corresponding `server/db/repositories/` and `lib/domain/` owners; `STRUCTURE.md` indexes client owners |
| Media/QR | `server/api/media/`, `server/utils/blobMedia.ts`, `privateMediaResponse.ts`, `mediaUploadSession.ts`, `mediaCleanup.ts`, `server/db/repositories/media.ts`, `usage.ts` |
| Account lifecycle | `server/utils/accountExportJobs.ts`, `accountDeletionJobs.ts`, `accountDeletionSecurity.ts`, `accountStorageProducers.ts`; `docs/account-data-operations.md`, `docs/account-data-ownership.json` |
| Billing/AI/reminders | `server/utils/billingConfig.ts`, `entitlements.ts`, `revenueCat.ts`, `storyExtraction.ts`, `reminderScheduler.ts`, `fcm.ts`; T0034 and `docs/notification-retention-runbook.md` |
| Cron/storage/schema | `server/plugins/scheduled-work.ts`, `server/utils/scheduledWork.ts`, `server/db/client.ts`, `schema.ts`, `migrations/`; `docs/cloudflare-resource-strategy.md` |
| Privacy/observability | `lib/observability/sentry-scrub.ts`, `server/api/bridge/envelope.post.ts`, `server/error.ts`, `lib/domain/analytics.ts`, `analyticsTransport.ts`; `docs/archive/production-security-review.md`, `production-security-operations.md`, `lean-analytics.md` |

Important starting gaps to resolve, not assume away:

- `checkConfigs()` verifies checked-in bindings/flags, not live resources, secrets or
  dashboard drift. Preview uses `keep_vars: true`; production does not. Deployment
  must not silently erase dashboard-owned non-secret values or preserve obsolete ones.
- `buildEnvironment()` excludes local dotenv and enforces target identity, but
  currently accepts all ambient `NUXT_PUBLIC_*` plus selected Supabase/Sentry inputs.
  A stale shell value can therefore select an unintended provider project. The
  GitHub workflow does not explicitly provision the environment-specific public
  provider inputs. A passing generic build is not production configuration proof.
- Nuxt module/build inputs, serialized defaults, Worker runtime bindings and direct
  `process.env` readers coexist. Trace the effective value through each consumer;
  a Worker secret does not automatically satisfy a build-time/module requirement.
- Qualification fingerprints tracked source except the evidence file; external
  secret/configuration changes are not automatically covered. Evidence is currently
  limited to security/preview/operations/performance reviews, source/base, Worker
  references and seven-day freshness. Extend only where needed, not as a new system.
- The runbook reports preview schema effects through `0044` without a reliable
  migration ledger. Treat this as historical evidence to recheck. Local slot servers
  also use remote preview D1; a local URL is not an isolated database.
- Main protection, deployment ownership, production plan/bindings, provider access
  and feature availability must be verified remotely. No assumption that local
  workflow files or prior operator reports mean those controls are active.

## Section 1 - First Public Launch: Full Review and Preparation

### 1.1 Establish scope, evidence and safe fixtures

Create `docs/launch-readiness.md` as a concise sanitized baseline record, not another
policy document. Record source/base, intended release platforms/features, current
production identity (or no-public-release state), critical journeys and trust map.
Use the policy's risk/evidence matrix; map every sensitive resource family to its
authorization owner and verification. Inventory public, authenticated, native,
webhook, capability and operator entry points, including cron/background execution.

Use two disposable accounts plus a populated synthetic account. Record exact target
Worker, D1/R2 identities and fixture ownership before any writes. Coordinate shared
preview use and automatic deploys; never run destructive resets or restores against
the shared preview DB. Load fixtures must be distinguishable and removable without
touching other accounts. No real journals/media, paid calls, customer deletion or
production snapshots as fixtures. Record unavailable prerequisites as blockers and
continue independent preparation rather than manufacturing a pass.

### 1.2 Complete the environment contract and promotion checks

Add `release/environment-contract.json`, a small data-only inventory consumed by
the existing release helper, and document its operation in `docs/releasing.md`.
Record each required input's exact name, consumer, public/secret classification,
phase (build, runtime, native or provider), target environment, authoritative store,
conditional feature requirement and verification method. Include intentional
preview/production/platform differences and expected non-secret project/origin
identity. No secret values, tokens, hashes or private URLs in source/evidence.

Derive the inventory from current consumers, not just `.env` or example files.
Cover at least these groups, preserving canonical names and removing ambiguous
aliases only with explicit compatible handling:

| Group | Names/boundaries to reconcile |
| --- | --- |
| Identity/auth | `NUXT_PUBLIC_APP_ENV`, `NUXT_PUBLIC_APP_TARGET`, `NUXT_PUBLIC_WEB_ORIGIN`, `NUXT_PUBLIC_MOBILE_API_ORIGIN`, `NUXT_PUBLIC_PHONE_UPLOAD_BASE_URL`; `SUPABASE_URL`, `SUPABASE_KEY`/`SUPABASE_ANON_KEY`, server-only `SUPABASE_SERVICE_ROLE_KEY`; actual auth project, email and redirect configuration |
| Media/account data | `MEDIA_UPLOAD_SESSION_SECRET`, `ACCOUNT_DATA_OPERATIONS_SECRET`, `ACCOUNT_DELETION_HMAC_SECRET`; export/deletion/UI switches and the separate D1 admission gates; private archive/media access and storage producer obligations |
| Billing | `NUXT_BILLING_*`, public RevenueCat SDK keys, `REVENUECAT_*`, `BILLING_OPERATIONS_SECRET`, product/returning-product IDs and rollout time; environment/project, signed webhook and actual provider catalog per T0034 |
| Optional processing | `NUXT_REMINDERS_ENABLED`, `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY`; `NUXT_STORY_LIFE_SETUP_*` including server-only Gemini key and data-use attestation |
| Telemetry/build | Public Sentry DSN and release identity; build-only `SENTRY_AUTH_TOKEN`/org/project/source-map controls; PostHog public key/host, consent and closed allowlists; logs/traces/privacy settings |
| Infrastructure/native | D1, R2, KV/CACHE, six rate-limit bindings, crons, paid CPU budget; Cloudflare deploy/build credentials; native backend identity, signing, OAuth links, Firebase/APNs and native public provider configuration |

Extend `scripts/lib/release.mjs` / `scripts/release.mjs` narrowly:

1. Validate inventory/config coherence and conditional requirements; refuse missing
   mandatory, placeholder, preview-in-production or conflicting identity inputs.
   Disabled optional features do not require unused credentials, but their routes
   and UI must remain safely unavailable. Cleanup of previously accepted work must
   not lose credentials merely because admission is now disabled.
2. Replace unconstrained public-env inheritance with explicitly inventoried inputs.
   Public phase classification follows actual consumers, not naming alone: some
   server-named switches also affect bundled UI. Production build inputs must come
   from its declared build environment, not the developer shell. Do not inject
   runtime service-role/operator/provider secrets into builds to make them pass.
3. Verify target resources and deployed secret **names/presence** using scoped
   provider metadata where available, followed by safe functionality checks. Never
   dump environments/secret values. Document manual provider checks when APIs are
   unavailable; do not build a generalized secret-copy/sync command.
4. Preserve a lean separation between credential-free CI checks with explicit
   synthetic inputs, if needed, and the actual production-configured artifact.
   A fixture build must be labeled and cannot satisfy production-artifact evidence.
   Inspect emitted public config and source-map exposure without logging sensitive
   bytes. Bind actual build inputs/identity and artifact to release evidence.
5. Record a sanitized desired/actual config delta, secret version/rotation reference
   where available (otherwise timestamped operator verification), provider checks
   and D1 gate state in operations evidence. Immediately before release, compare
   again; external drift invalidates the affected review even if Git is unchanged.

Keep checked-in vars authoritative for reviewed non-secrets. Before changing
`keep_vars` or applying production config, enumerate existing key **names** and
classify retained, migrated and removed settings so no working setting vanishes.
Do not unify environment identities or blindly turn preview-enabled features on.
Document add/update/remove/rotation order, client rebuild requirements and recovery;
rotating signing secrets can invalidate pending deletion proofs/upload sessions.
Use safe overlap where supported; do not revoke credentials required by the previous
Worker or in-flight jobs until the compatibility window has closed.

### 1.3 Security/privacy and robustness qualification

Read `~/.agents/skills/codex-security/SKILL.md` and use its standard audit workflow.
Start with existing T0032 findings and current ownership inventories. Confirm fixes
and coverage rather than re-running every sub-workflow. Full-history secret scanning
is one-time; handle discoveries through rotation and restricted reporting.

Trace and verify the high-risk cases below using existing tests first. Add only
focused regressions for uncovered invariants or confirmed fixes:

- Account A cannot read/write/delete B's journal, habits/logs, Story items/media,
  preferences, exports or account. Include direct IDs, media/QR capabilities,
  stale sessions, account switch, auth return and denied public/cookie mutations.
- Upload size/type/content/quota enforcement, private read/expiry, interrupted and
  duplicate completion, deletion races, exact-object cleanup and orphan recovery
  preserve ownership and storage accounting. Do not test by making R2 public.
- Export/deletion lifecycle preserves accepted jobs across retries, deploys and
  provider failures; cannot operate on another user or admit writes after deletion
  fencing. Use T0030/T0034 evidence for billing-aware deletion, not a Free-only pass.
- Server entitlements, webhook authentication/replay handling, AI/request budgets,
  cron claims/retries and retention deduplication remain bounded and authoritative.
  Optional provider outages do not break ordinary journaling or history reads.
- Private text, names, media/capability URLs, auth tokens, AI content and synthetic
  canaries do not reach Sentry/PostHog/Cloudflare routine logs. Exercise consent
  denied/revoked and error paths; inspect final transport/provider evidence.
- Verify durable writes and useful recovery after reload, lost responses, offline
  interruption, background/reopen and stale data. Date/timezone changes and
  accessibility/keyboard/focus need coverage where a critical journey depends on them.

Against the exact deployed candidate, keep one compact journey set: sign in and
reopen; journal write/reload; habit log/reload; My Story create/view; media
upload/read/delete; second-account isolation; export/download and disposable-account
deletion when qualified; sign out. Include one relevant failure path. Real provider
purchase/restore/reminder tests belong to their existing owner qualification and are
referenced, not duplicated. Optional features off must also behave truthfully.

For UI corrections preserve `DESIGN.md` and the owning components' `Invariants:` comments and
canonical owners in `STRUCTURE.md`. This is not a visual redesign; no new mockup is
required. Check web/mobile semantic parity without removing intentional native options.

### 1.4 Small performance and recovery baseline

Follow the existing `docs/releasing.md` capacity target: 2 minutes at 10 ordinary
authenticated requests/second, then a 30-second 25 requests/second burst. Use a mature
tool such as k6, bounded workers, a short initial fixture smoke and realistic
multi-year synthetic history. No bulk exports, destructive requests, paid AI or real
user traffic. Coordinate preview isolation; refuse to run if the target cannot be
identified safely. Keep auth credentials out of arguments, artifacts and source.

Record fixture sizes, request mix, region, achieved rate/dropped iterations, p95,
errors and CPU/D1/R2 work. Pass requires achieved offered load, p95 ordinary API
latency below 1 second, zero unexpected 5xx/timeouts/rate-limit responses, and no
resource-limit failures or runaway work. Diagnose legitimate limiter responses;
do not disable controls. Check abuse rejection separately at minimal request count.
Keep the fixture/config reusable only to repeat this measurement after relevant
changes. Do not claim maximum capacity or a DAU guarantee.

Inspect populated Home/Story/journal query/payload bounds and cron/media job budgets.
Record a small desktop/mobile web responsiveness baseline, including cold route
load, layout shifts and obvious long tasks/runaway requests. Fix demonstrated
blockers; do not add analytics capture or refactor the whole frontend for scores.

Inspect actual D1 schema and migration ledger before proposing missing migrations;
never blindly apply history or reset shared preview. Preserve applied migrations and
follow existing `0043`/`0044` drain/reset instructions only where actually applicable.
Rehearse backup/restore on a separate target with synthetic data, including object
references, then rehearse compatible Worker recovery. Use the existing one-hour
service-recovery target; record measured time and provider retention/granularity.
State R2, auth, billing and deletion-intent recovery limits; do not claim D1 Time
Travel recovers them. No destructive production rehearsal.

### 1.5 Prepare the real launch boundary

Verify actual main protection/required check names, GitHub authentication, one
Cloudflare deploy owner, paid limits, domain/TLS, SMTP/auth callbacks, scoped
operator access/MFA, error alerts, support contact and truthful privacy/export/
deletion promises. Use provider dashboards only where APIs cannot establish state.
Do not bypass protection or create a competing deploy workflow. Document external
blockers with exact environment/setting and responsible human, without secrets.

For each native platform in launch scope, consume or obtain qualification of the
signed/bundled candidate against the intended HTTPS backend, with no live-server
URL. Check cold start, auth return, permissions denied/granted, capture/upload,
offline recovery and account-data access on a real device. Record version/signing/
backend and relevant store privacy/deletion metadata. iOS is not passed without
an actual iOS package/device check; web/Android can have separate release scope.

Section 1 is complete only when the baseline record identifies passed coverage,
valid reused evidence, recovery/performance measurements and resolved blockers.
Provider dependencies may leave the ticket blocked for launch while preparation
is complete. Never equate documentation or flags with live qualification.

## Section 2 - Every Dev to Main Release

Update `docs/releasing.md` with this executable sequence; retain existing command
owners and remove contradictory/historical one-time instructions, not useful
feature runbooks. Do not merge/deploy merely to finish the ticket.

1. **Freeze and compare.** Fetch current dev/main and actual production revision.
   Use a dedicated clean release checkout and pinned dev SHA. Include hotfixes from
   main without overwriting workers. If deployed production differs from main,
   explain and include that delta; reconcile an out-of-band deploy before claiming
   main alone is the production base. Record release platforms and enabled scope.
2. **Impact-select checks.** Review security and behavior changes, dependency/config/
   schema delta and affected baseline assumptions. Use a Codex Security diff review.
   Run the existing release gate and minimal changed-boundary regressions. Reference
   passed child suites instead of rerunning them. Repeat performance/recovery/native
   qualification only when their assumptions changed; justify baseline reuse.
3. **Plan promotion.** Produce the environment-contract delta for additions, changes,
   removals and rotations across build, Worker, provider and native phases. Verify
   required secrets exist in the correct project and work safely; values are never
   copied into a PR. Identify schema/data migration order, running job compatibility,
   old-client behavior, backup point and rollback/forward-recovery target. No preview
   data or credentials are promoted. New settings require both environment dispositions.
4. **Qualify the pinned candidate.** Deploy to controlled preview, protect it from
   dev auto-replacement and verify the Worker SHA. Run the compact journey set and
   changed failure path. Check production-off behavior and the actual production
   build/configuration contract; do not promote preview artifacts with baked keys.
   Prepare/complete the existing `release/qualification.json` using real evidence.
   Keep detailed findings private. If its schema needs extensions, add only config/
   artifact identity needed to detect stale evidence; do not introduce a second gate.
5. **Stage safe prerequisites before merge.** Confirm production resources, secret/
   build inputs and backward-compatible schema are ready in the approved order.
   Keep new admission off until dependencies are qualified. A secret/var upload may
   change running behavior: identify provider deploy semantics before acting. If an
   incompatible migration requires a hold, do not permit automatic main deployment
   until the reviewed maintenance/forward-recovery sequence can run. Coordinate one
   deploy owner; do not alternate manual and auto-deploy unintentionally.
6. **Verify and merge only when authorized.** Recheck main/head and external config
   drift, evidence freshness and required CI checks. Open the release PR using `gh`,
   include evidence/configuration/migration/recovery summary and merge the verified
   head with the existing merge-commit policy, never `--admin`. Changed code, main,
   build inputs, provider settings or gates require affected requalification and an
   updated record; elapsed time alone does not establish freshness.
7. **Handoff to deployment/observation.** Use the single owner, record actual SHA,
   artifact/configuration and Worker ID. Follow the existing post-deployment smoke
   and 10-15-minute observation, including cron progress; stop/recover on exposure,
   data errors, broken core flows or resource breaches. Record rollout and follow-up
   ownership, with next-day observation for first/substantial releases. Do not build
   another monitoring system or pretend a scheduled check has already passed.

Treat configuration-only or feature-flag activation as a scoped release even without
a source diff. Rollback includes relevant configuration and schema compatibility,
not just selecting an old Worker. Feature-off stops new work, not accepted cleanup,
payment reconciliation or deletion obligations. Bring emergency main fixes back to
dev through the normal PR workflow after recovery; never merge directly to dev.

## Minimal Critical Verification

- For release-helper changes, extend `tests/release.test.mjs` and run
  `node --test tests/release.test.mjs`. Cover wrong/missing environment identity,
  unexpected ambient public vars, conditional inputs, build/runtime separation,
  secret-free reporting and evidence invalidation. Use synthetic configuration;
  no live secrets or provider mocks presented as deployment proof.
- Reuse existing `test:security-privacy`, `test:media-upload` and
  `test:cloudflare-resources` through the release owner. The security suite already
  includes billing/account-data/Life Setup/notifications; do not rerun all separately.
  Add targeted behavioral tests only for actual gaps/fixes identified above.
- Perform Section 1's bounded baseline checks once; Section 2's compact smoke and
  changed-risk checks per release. This scoped live qualification is intentional,
  not authorization for an additional general integration test suite.
- For this ticket's ordinary dev landing, keep focused tooling/fix verification
  separate from actual production qualification. Build/lint/typecheck are handled
  by the established end process, not a duplicated ticket checklist.

## Acceptance Criteria

- [ ] `docs/release-standard.md` remains the reusable policy; `docs/releasing.md`
  is the single project sequence. Baseline and each release distinguish evidence,
  unknowns, deferrals and blockers, bound to source/environment/artifacts.
- [ ] Section 1 covers all sensitive resource families and critical journeys with
  credible evidence; no launch-blocking exposure, data-loss, core-flow, operational
  or unbounded-cost issue remains. Deferred issues have owners/revisit conditions.
- [ ] The environment contract lists effective build/runtime/native/provider inputs,
  feature prerequisites and intentional differences. Missing/incorrect production
  identity fails safely; no inherited preview identity or exposed server credential.
- [ ] Live settings/secret presence, safe function, add/change/remove/rotation order,
  D1 gates, public artifact values and dashboard drift are verified and recorded
  without values. Repository-only checks cannot falsely certify live readiness.
- [ ] D1 migration state/order and compatible recovery are established; restore
  rehearsal and bounded performance baseline have measurements, not just plans.
- [ ] Export/deletion and intended launch features have owner-qualified evidence.
  T0034 dependencies are resolved or explicitly block launch; purchases/native
  platforms outside the approved launch scope are not falsely marked qualified.
- [ ] Section 2 can be followed by another agent with no inferred deployment owner,
  secret-copy operation, schema ordering or release authorization. Actual required
  remote controls are verified or explicitly reported unavailable.
- [ ] Changed release helpers have minimal passing regression tests. Existing
  source/base/freshness checks and required CI protection are not weakened.
- [ ] No production merge/deploy, real-account operation or deep scan occurs merely
  because this preparation ticket is started. Report preparation, qualification and
  actual release completion separately.

## Human / Out-of-Repo Work

Supply access through approved secret/provider stores, never chat or tickets.
Confirm intended launch channels/free-versus-paid scope; supply GitHub/Cloudflare
permissions, domain/SMTP/auth configuration, billing/store credentials and any
provider policy decisions unavailable to the agent. Existing runbooks list settings;
the worker returns only the precise remaining actions, not a generic setup dump.

Minimal human acceptance: one fresh-account capture/reopen/My Story journey and
one disposable export/deletion journey on each released UX; one packaged-device
auth/permission/offline check per released native platform. Use T0034's purchase/
restore/deletion checks only for released paid channels. Review privacy/support
copy and confirm alerts reach an operator. Explicitly request release when ready;
credential availability or approving this document is not that instruction.
