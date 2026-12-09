# Docs index

Read a doc only when its trigger applies. Code, tests and `Invariants:` comments in owning files are the authority for behavior; docs hold only what they cannot.

## For humans (`H_` docs, 120 words or fewer)

| Doc | Read when |
| --- | --- |
| [H_guarantees.md](H_guarantees.md) | Before changing data handling, providers, analytics, export or deletion, billing, limits, emails, or the legal and pricing pages |
| [H_release.md](H_release.md) | A production release is planned |
| [H_legal.md](H_legal.md) | Owner legal duties, counsel review, store privacy forms |
| [H_operations.md](H_operations.md) | Running the live app: support mailbox, alerts, secrets, backups |

## Orientation and design

| Doc | Read when |
| --- | --- |
| [STRUCTURE.md](STRUCTURE.md) | Starting an unfamiliar session or cross-feature task |
| [DESIGN.md](DESIGN.md) | Any frontend work (pattern owners, fitting, styling ownership) |

## Product and marketing

| Doc | Read when |
| --- | --- |
| [landing-strategy.md](landing-strategy.md) | Changing landing copy, section order, CTAs or visuals, or store-listing copy that should match it |
| [lean-analytics.md](lean-analytics.md) | Adding or changing analytics events, or building reports |
| [voice.md](voice.md) | Writing or editing comparison pages, guides or other long-form public copy |

## Operations (runbooks)

| Doc | Read when |
| --- | --- |
| [releasing.md](releasing.md) | Landing to main, deploying, or migrating preview/production databases |
| [production-security-operations.md](production-security-operations.md) | Provider settings, secrets, enabling a gated feature, analytics erasure, incidents |
| [account-data-operations.md](account-data-operations.md) | Enabling, operating or recovering export/deletion; D1 restore |
| [backup-recovery.md](backup-recovery.md) | Enabling backups, restoring D1/Auth, or adding a store that holds user data |
| [notification-retention-runbook.md](notification-retention-runbook.md) | Deploying or operating reminders and retention |
| [mobile-capacitor.md](mobile-capacitor.md) | Native environment, Firebase/push setup, iOS/Android builds |
| [payglocal-uat.md](payglocal-uat.md) | Integrating or testing PayGlocal (keys, request envelope, endpoints, payloads, UAT test sequence) |
| [web-billing-operations.md](web-billing-operations.md) | Enabling, operating or recovering Razorpay web subscriptions and the RevenueCat bridge |
| [email-operations.md](email-operations.md) | Enabling, rotating or debugging transactional email (auth hook, outbox) |
| [observability.md](observability.md) | Configuring Sentry, source maps or alerts |
| [story-life-setup.md](story-life-setup.md) | Enabling, configuring or evaluating Story Life Setup (Gemini) |

## Contracts and decisions

| Doc | Read when |
| --- | --- |
| [account-data-ownership.md](account-data-ownership.md) | Adding a user-scoped table or storage producer (update the test-enforced `account-data-ownership.json` beside it) |
| [account-export-v9.md](account-export-v9.md) (with its base [v5](account-export-v5.md), [v6](account-export-v6.md), [v7](account-export-v7.md), [v8](account-export-v8.md)) | Changing the user export archive format |
| [billing-storage-policy.md](billing-storage-policy.md) | Changing plan storage or quota limits, or acting on a storage-watch email |
| [cloudflare-resource-strategy.md](cloudflare-resource-strategy.md) | Changing crons, CPU limits, bindings, batch sizes or media limits |
| [legal-launch.md](legal-launch.md) | Legal pages, consent wording, data inventory or store privacy forms |
| [release-standard.md](release-standard.md) | Changing the release qualification policy itself |
| [launch-marketing.md](launch-marketing.md) | Preparing or running launch marketing, choosing a channel, or spending on acquisition |
| [launch-marketing-channels.md](launch-marketing-channels.md) | Running a launch channel (creators, workbook bundle, paid creator test, videos, warm network, listicles), pitching a partner, or deciding whether to build a referral, report, code or demo tool |

## Historical and compatibility

| Doc | Read when |
| --- | --- |
| [v1](archive/account-export-v1.md), [v2](archive/account-export-v2.md), [v3](archive/account-export-v3.md), [v4](archive/account-export-v4.md) (`archive/account-export-*.md`) | Reading or importing exports made before v5 |
| [payment-provider-research.md](payment-provider-research.md) | Revisiting the payment-provider choice (Merchant of Record vs. an Indian gateway plus RevenueCat); dated evaluation that chose Cashfree, since replaced by Razorpay (T0053); current operation is in web-billing-operations.md |
| [archive/production-security-review.md](archive/production-security-review.md) | Revisiting the September 2026 security review's scope or open findings (dated evidence, not current state) |

## Writing rules

- **Write a doc only for what code, tests and tooling cannot hold:** operating sequences, provider and dashboard settings, contracts spanning several owners, and decisions with their reasons. Feature behavior goes in the owner's `Invariants:` comment.
- **Never write** history, dated run reports, findings already fixed, inventories that restate code, or pending work. Evidence belongs in the ticket. Deferred work goes in its ticket or the Keep in mind table in `tickets/README.md`.
- **Each doc starts with** one line giving its purpose, owners (the code files that are authoritative) and when to read it. Add it here in the right group with a trigger.
- **Update the doc in the same commit** as the behavior change. When a doc and the code disagree, the code wins: fix the doc.
- **Human docs** (`H_*.md`) hold only what a person must do or keep true, in 120 words or fewer (the check warns above). Detail stays in the agent docs they link to.
- **Size:** a runbook should stay readable in one pass (aim ≤ 1,500 words; the check warns above 2,000). Split or trim instead of appending. `scripts/check-docs.mjs` (run by the gate) warns about unindexed docs, broken local links, missing owner paths and oversize docs.
- **Agent tooling** (`./agent`) is the shared kit in `~/projects/agent-kit`; this repo's settings and hooks are in `scripts/agent.d/`.
