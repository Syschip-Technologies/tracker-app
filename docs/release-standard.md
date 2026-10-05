# Lean Production Readiness Standard

Reusable agent blueprint for any project. Supply project-specific owners, commands
and budgets in one runbook; do not copy this into competing checklists. All My Days'
adapter is [releasing.md](./releasing.md). This document defines policy, not evidence
that any project has passed it.

## Outcome and Boundaries

Ready means critical journeys work, authority and privacy boundaries hold, accepted
data survives relevant failures, resource use is bounded, and deployment/recovery
are operable. Evidence supports a reasonable baseline, not a guarantee of security,
availability or unlimited capacity. Post-deployment observation remains necessary.

Use existing tests, infrastructure and owners. Do not make blanket refactoring,
100% coverage, perfect benchmark scores, enterprise compliance, new monitoring
vendors, stress/soak tests or production failure injection default requirements.
Every added check must answer a concrete release-risk question.

## 1. Establish the Project Contract

Before testing, record a compact inventory with source/runbook references:

- Release scope: users, enabled features, platforms, supported client/API versions,
  critical journeys, sensitive data and unacceptable outcomes.
- Architecture: entry points, authentication/authorization boundaries, data stores,
  caches, background workers, third parties and deployment owners.
- Operating envelope: representative data sizes, expected peak workload, latency
  and error budgets, resource/cost ceilings, recovery-time and data-loss objectives.
  Distinguish hypotheses, measured results and contractual promises.
- Environment contract: build inputs, runtime configuration, bindings, secrets,
  feature gates, provider settings, migrations and their authoritative owners.
- Existing evidence: tests, prior audits, deployed observations and known risks.
  Reuse only when the relevant assumptions, implementation and environment still hold.

Build a risk matrix, not an exhaustive endpoint-by-device Cartesian product:

| Invariant / consequence | Surface and scenario | Verification | Evidence / applicability |
| --- | --- | --- | --- |
| One user cannot read another's data | Forged identifier at ownership boundary | Two-account behavioral test plus handler/repository trace | Result, source revision, environment |
| Accepted work is not lost or duplicated | Retry after ambiguous external success | Existing domain/job test with controlled fault | Result and provider assumptions |
| Ordinary use meets latency budget | Representative populated account | Query review plus small deployed measurement | Dataset, load, region, p95/errors |

For each applicable high-risk boundary choose the cheapest reliable proof. Mark
non-applicable items with reasons. Missing access/evidence is unknown, not passed.
Map all sensitive resource families; sampling is acceptable only where they truly
share the same enforced boundary, not merely similarly named endpoints.

## 2. Choose the Mode

| Mode | Required depth |
| --- | --- |
| Development landing | Review delta; existing static checks and focused regressions. Build for build/config/dependency/native changes. No launch audit for each feature. |
| Before first public launch | Full scoped architecture/threat review; critical journeys; production configuration; representative performance measurement; recovery rehearsal. This establishes the reusable baseline. |
| Every production release | Compare frozen candidate with actual production and current main; automated release gates, security delta, compact deployed smoke, configuration/migration review and impact-selected checks. |
| Major boundary change / incident / increased traffic | Requalify affected baseline areas. Expand to full review only when blast radius or stale evidence warrants it. |

Always run the project's automatic release gate once on the candidate; independent
required CI validation is intentional. Do not separately rerun child suites already
included. Full-launch evidence supplements, rather than replaces, the release gate.

## 3. What to Verify

### Security and privacy

Before launch, trace attacker-controlled input through trust boundaries to sensitive
operations. Review authentication/session lifecycle, server-derived ownership,
tenant isolation, privileged access, validation, injection/rendering/redirects,
cookie CSRF and native/token/CORS differences, private media/capabilities, uploads,
destructive operations, entitlement authority and abuse/cost controls.

Inspect content reaching logs, errors, analytics, traces, support tools and third
parties. Validate representative final payloads with synthetic canaries; masking
configuration alone is not proof. Check consent, retention, export/deletion and
enabled provider data-use terms against actual product promises.

Use relevant OWASP ASVS requirements and Codex Security's standard/diff workflows
or equivalent source-backed review. Validate findings and counterevidence; scanner
matches and a clean scan are not behavioral proof. Scan all Git history for secrets
once before launch, then release changes; rotate leaked credentials even if removed.
Audit production dependencies each release and include build-chain exposure when
those dependencies can access secrets or modify deployed artifacts.

Deep multi-pass security scanning is optional for concrete high-risk uncertainty,
requires explicit authorization, and does not replace runtime qualification. Bound
scope, runs, concurrency and time; inspect completion/coverage. It consumes inference
tokens/quota and execution time; API-equivalent cost estimates are not subscription
bills, and run/time limits are not token or dollar caps. Keep sensitive reports local
or restricted, noting that inference may send reviewed source to the provider.

### Behavior and robustness

Choose a few release-critical journeys and representative empty/populated accounts.
Verify create/read/edit/delete as applicable, persistence after reload/reopen,
auth expiry/account switching and an explicit failure path. Expand according to risk:

- Boundary/large input, invalid or foreign IDs, deleted/stale records and permissions.
- Double submission, concurrent writers, retries after lost responses, partial
  commits and idempotency of external side effects.
- Offline/interruption/backgrounding, dependency timeout/rate limit/unavailability,
  bounded retry/backoff, visible pending/error states and recovery without data loss.
- Cache invalidation and account isolation, cancellation/cleanup, job leases and
  recovery, date/timezone/DST or accessibility/keyboard behavior where relevant.

Use domain/unit tests for deterministic logic and injected failures; narrow
API/persistence tests for actual ownership and transaction boundaries; a few deployed
journeys for wiring, cookies, provider behavior and UI. Mocks cannot certify live
configuration. Add permanent tests for fixes and durable invariants, not every audit
observation. Do not create a broad integration harness merely to complete this policy.

Web/mobile share semantics, not necessarily composition. Verify signed/bundled
native packages when releasing binaries or changing compatibility; live development
on a phone does not qualify a package. Backend changes must support installed
clients that cannot update atomically with the server.

### Performance and resource safety

At baseline, inspect query plans/indexes, pagination, payload/media bounds,
streaming, fan-out, cache correctness, scheduled work, timeouts and cleanup. Measure
key page responsiveness with representative history/device conditions; fix clear
bottlenecks, not arbitrary benchmark scores.

Run one small expected-load exercise before public launch on isolated non-production
resources. Define request mix, data volume, offered rate/concurrency, duration and
latency/error/resource thresholds before running. Start with a low-load smoke to
validate the fixture; then a short steady load and bounded burst. Record achieved
throughput, dropped work, p95, errors, region and relevant CPU/DB/storage metrics.
Stop on budget breaches; do not disable normal security controls to obtain a pass.

A few-user smoke establishes basic function, not capacity. A short expected-load
pass establishes only the tested operating envelope, not maximum scale or DAU.
Reuse the measurement for low-risk releases. Repeat affected checks after meaningful
query, media, job, cache, infrastructure or traffic changes; repeat frontend measures
after relevant rendering/asset changes. No routine stress, soak or paid-provider load.

### Configuration, deployment and recovery

**Promote code and configuration intent, not preview credentials or user data.**
Inventory each setting's consumer, build/runtime/native phase, public/server-only
classification, authoritative store, environment-specific identity, feature
prerequisite, validation and rotation/recovery implication.

- Compare desired configuration with the actual target, including dashboard-only
  settings. Resolve additions, changes and removals deliberately. Verify secret
  presence, environment/project identity and safe functionality without printing
  values; presence alone does not prove validity. Use version IDs, not secret hashes.
- Isolate production/preview resources, credentials and auth/provider callbacks.
  Allow intentional platform/feature differences and document them; do not force
  identical values. Missing mandatory inputs fail closed before release.
- Keep secrets out of source, client/native bundles, source maps, logs and evidence.
  Build-only upload/deploy tokens need not reach the runtime. Public SDK keys are
  identifiers, not server credentials. Never inherit arbitrary local dotenv values.
- A compiled public setting needs a new build; a runtime update cannot repair an
  already bundled client. Qualify the intended production configuration as well as
  preview wiring. Rebuild per target if needed, binding each artifact to the same
  source and its reviewed configuration; do not rename a preview artifact production.
- Establish one deploy owner. Stage safe prerequisites before a merge that triggers
  auto-deploy. Treat flag/secret/dashboard changes as releases of behavior even when
  there is no Git diff; repeat the affected checks and update evidence.
- Inspect actual migration state, not only files. Prefer expand/contract; never edit
  applied migrations. Order schema, compatible code, backfills and activation; define
  old-client/job behavior, failure recovery and any required drain/maintenance.
- Record a recoverable backup and previous deploy/configuration before risky changes.
  Rehearse recovery with synthetic data in an isolated target before launch, then
  when recovery assumptions change. Database restore is not object/auth/billing
  restore. State retention/granularity and deletion limits honestly.
- Restore only under an approved plan preserving valid writes, deletion intents and
  external side effects. Code rollback must not blindly revert schema or replay
  payments/jobs. For irreversible changes, have an executable forward-recovery plan.

Confirm HTTPS, domain/email/auth readiness, quotas/plans, least-privilege operator
access, privacy-safe error visibility, actionable alerts and a reachable operator.
Released promises, policies and support paths must match enabled behavior. Use
provider-native metrics before adding an observability system.

## 4. Execute and Decide

1. Freeze candidate source and production base in a clean dedicated checkout. Retain
   other agents' work. Identify enabled scope and refresh the risk/configuration delta.
2. Qualify using the selected mode. Fix blockers, retain evidence, and repeat only
   checks affected by fixes plus required final gates. Do not falsify attestations.
3. Record source/base, artifact IDs, relevant configuration/provider revisions,
   migration state, evidence dates/coverage, prior baseline references and recovery
   target. Changed inputs invalidate affected evidence; issue a new candidate record
   after review. Recheck drift immediately before merge/deployment.
4. Use the protected PR and configured deploy owner. Never bypass failing required
   checks or release a newer moving branch tip than the qualified candidate.
5. Hand off to post-deployment smoke/observation with explicit stop/recovery triggers.
   Verify deployed identity and background work as well as HTTP success. Schedule a
   next-day check for first/large releases without claiming it has already happened.

**Block:** credible high/critical exploitation, cross-account access, sensitive
content/credential exposure, data loss, broken core/auth/destructive flows,
entitlement bypass, unbounded abuse cost, unsafe configuration/migration, unmet launch
budgets, or unknown critical evidence. Numerical severity alone cannot waive these.

**Defer:** noncritical defects with bounded impact, mitigation, owner, due date or
revisit trigger. High/critical dependency findings require a fix or exact, reviewed,
time-limited proof of non-applicability; no blanket ignores. Release-readiness
conclusions should say what was not examined, not manufacture a percentage score.

**Authorization:** preparation is not permission to deploy, spend on external tests,
or modify real accounts. Follow the project's authority policy. For All My Days,
"release this" authorizes the verified PR/merge/deploy/observation sequence, never
skipping blockers. Stop for unavailable credentials, consequential unresolved choices
or destructive operations outside the reviewed recovery plan.

## Required Agent Output

Keep one concise, sanitized evidence record plus project runbook:

```text
Mode / enabled scope / candidate + base / target artifact + config identity
Risk or journey | check and evidence | passed / failed / unknown / N/A + reason
Baseline reused | why assumptions still hold
Blockers and deferred risks | owner / next action / expiry
Configuration + migration order | recovery target and limits
Decision: ready / blocked | remaining human or external actions
```

Use references to restricted reports, not copied credentials, private content or
exploit details. A completed checklist is an attestation, not evidence by itself.

## References

- [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/): concrete application security requirements; select relevant controls.
- [Google SRE: reliable launches](https://sre.google/sre-book/reliable-product-launches/): curated readiness checklists and launch coordination.
- [Google SRE: testing reliability](https://sre.google/sre-book/testing-reliability/): complementary test levels and realistic failure coverage.
- [k6 test types](https://grafana.com/docs/k6/latest/testing-guides/test-types/): distinguish smoke, expected-load and stress/soak evidence.
- [Codex Security](https://developers.openai.com/codex/security/) and [pricing](https://developers.openai.com/codex/pricing/): source-backed auditing and plan-dependent inference usage.
