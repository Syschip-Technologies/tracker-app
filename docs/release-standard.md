# Lean Production Release Standard

This is the reusable policy. Each project supplies its commands, environments,
critical journeys, capacity target and recovery procedure. The All My Days
implementation is [releasing.md](./releasing.md).

## Meaning of Ready

A release is ready when its candidate has passed the checks below, known launch
blockers are resolved, and deployment/recovery are operable. This is evidence of
a reasonable production baseline, not a guarantee of no vulnerabilities or outages.
Production observation is part of releasing, not a substitute for qualification.

The minimum standard protects five things: account isolation, private data,
the ability to complete core tasks, bounded resource use, and recoverability.
Do not add tools, services, broad refactors, or tests that do not reduce a concrete
risk. Use existing domain tests and managed infrastructure before new machinery.

## Two Gates

**Development landing:** review the change, run static checks and focused tests,
resolve relevant failures, then merge through the development PR workflow. Build
when dependencies, build configuration, or native integration
change. Do not repeat tests already passed on unchanged code or require a complete
security scan, browser audit, or device matrix for every feature PR.

**Production release:** qualify the complete candidate relative to current
production. Require clean committed inputs, a frozen dependency install, strict
static checks, a production build, the critical regression suites, a production
dependency audit, and secret scanning. No development bypass flags. Independently
record the security, deployed smoke, operations and performance conclusions.
Bind evidence to the candidate source/configuration and production base; changing
the candidate invalidates that qualification. Do not merge a newer moving dev tip.

## Security and Privacy

Before first public release, perform one focused full threat model/repository
audit. Use OWASP ASVS's relevant controls as a reference, not a compliance project.
Subsequent releases get a delta review, expanded only when trust boundaries change.
Codex Security's standard and diff workflows support this; deep scans are optional
for ambiguous/high-risk areas and are not a routine release requirement.

Review authentication/session transitions; server-derived ownership and two-account
read/write/delete isolation; private media and capability expiry; destructive
account operations; billing/entitlement authority; input/rendering/redirect safety;
expensive endpoint limits; secrets and dependency reachability; and telemetry
privacy. Include web/native differences where supported. Map each changed boundary
to an existing behavioral test or a small new regression test. Static pattern
matches alone do not prove authorization correctness.

Block release for exploitable critical/high findings, any cross-account access,
private content or credential disclosure, plausible unrecoverable data loss, broken
auth/account deletion, billing authority bypass, or unbounded unauthenticated cost.
A lower numerical severity does not make a trust/data-loss defect acceptable.
Triage scanner output with evidence; never suppress a directory, severity class, or
test merely to make the gate green. Lower-risk follow-ups need an owner and reason.

Scan the full Git history for secrets once before public launch and scan release
changes afterward. A leaked credential requires rotation even after code removal.
Audit production dependencies on every release. Fix high/critical advisories;
any false-positive exception must name the exact advisory and affected version,
prove non-reachability, name a reviewer and expiry, and remain visible in review.
Do not invent a general waiver mechanism until a real exception requires one.

## Critical Behavior

Use a few synthetic accounts and one representative populated history. Against
the deployed candidate, verify sign-in/session recovery, the core create-edit-read
journey, a second account's isolation, a real upload/read/delete, and sign-out.
Exercise export/deletion and paid acquisition when those features are released.
Always include a failure path: denied permission, invalid/foreign ID, interrupted
upload, or dependency failure as appropriate to the delta. Existing isolated tests
cover retries/races; repeat them live only when platform behavior is the risk.

Use browser automation for repeatable web interactions. Verify a packaged native
binary when publishing that binary or changing a native/backend contract. A live
development server on a phone does not qualify a store package. Backend releases
must remain compatible with supported installed app versions.

## Performance and Capacity

First establish a small representative dataset, expected traffic and measurable
latency/error budgets. Inspect pagination, query plans/indexes, streaming, bounded
uploads/jobs, timeout/retry behavior and quotas. These matter more than a Lighthouse
score or speculative modularization.

Before first public launch, run one short bounded capacity check on isolated
preview, including realistic account history and ordinary authenticated traffic.
Record achieved throughput, p95 latency, errors, CPU and storage/query work, not
only requested load. Stop if errors or resource use exceed the agreed budget.
This is a smoke check of the launch target, not a stress/soak or maximum-capacity
claim. Reuse its evidence after reviewing low-risk deltas. Repeat only after
meaningful changes to queries, media, jobs, caching, runtime limits or traffic.

Check the main page for obvious request/bundle/render regressions once at baseline
and after frontend performance changes. Add ongoing field metrics only if useful
and consistent with privacy policy. Avoid blanket performance refactors.

## Production Operations

Keep preview and production resources and credentials separate. Verify actual
provider settings as well as repository configuration: HTTPS/auth callbacks,
private storage, rate limits/quotas, least-privilege operator access, content-free
error collection, usable alerts, and feature switches. An unchecked dashboard
setting is unknown, not passed. Release only enabled, qualified features.

Migrations require an explicit compatibility and rollback decision. Prefer
expand/contract; never edit an applied migration. Before a destructive change,
save a recoverable backup, drain writers/jobs when required and prove the restore
procedure in preview. A database backup alone does not recover deleted objects,
auth identities or external billing state. Define their recovery limits honestly.

Keep the previous deploy ID and an executable rollback/roll-forward procedure.
Rehearse recovery once before launch, then after changes to storage or deployment.
Restore production data only with a deliberate plan that preserves valid writes,
deletion intents and external side effects. Code rollback must not blindly revert
schema or replay non-idempotent writes.

## Release Execution

An explicit "release this" authorizes the agent to prepare/fix the candidate,
qualify it, open and merge its PR after required checks, deploy through the single
configured deployment owner, and observe production. Stop for unresolved product
choices, unavailable credentials, or destructive operations not covered by the
reviewed migration/recovery plan. Never bypass required checks with admin privileges.

After deployment, verify revision/configuration and synthetic core operations,
watch errors and scheduled work, and recover promptly on regression. Check the
following day's metrics once for a first/large release. Record released revision,
environment/deploy ID, evidence, migration outcome, rollback target, observation
and deferred issues. Security findings and private artifacts stay in restricted
storage; repository/PR summaries contain only sanitized conclusions and references.
