# Docs index

Read a doc only when its trigger applies. Code, [STRUCTURE.md](STRUCTURE.md) (orientation), [DESIGN.md](DESIGN.md) (UI standard) and `Invariants:` comments cover everything else.

| Doc | Read when |
| --- | --- |
| [releasing.md](releasing.md) | Landing to main, deploying, or migrating preview/production databases |
| [release-standard.md](release-standard.md) | Defining or changing the release qualification policy itself |
| [production-security-operations.md](production-security-operations.md) | Configuring provider security settings, secrets, or handling an incident |
| [account-data-operations.md](account-data-operations.md) | Enabling, operating or recovering export/deletion; D1 restore safety |
| [account-data-ownership.md](account-data-ownership.md) | Adding a user-scoped table or storage producer (update the test-enforced JSON beside it) |
| [account-export-v5.md](account-export-v5.md) | Changing the user export archive format |
| [billing-storage-policy.md](billing-storage-policy.md) | Changing plan storage quotas or what counts toward them |
| [cloudflare-resource-strategy.md](cloudflare-resource-strategy.md) | Changing Worker CPU limits, crons, bindings or capacity alerts |
| [lean-analytics.md](lean-analytics.md) | Adding or changing product analytics events |
| [notification-retention-analytics.md](notification-retention-analytics.md) | Changing notification/retention analytics |
| [notification-retention-runbook.md](notification-retention-runbook.md) | Deploying or operating reminders and retention |
| [legal-launch.md](legal-launch.md) | Legal pages, consent, data inventory or store privacy forms |
| [observability.md](observability.md) | Configuring Sentry, source maps or alerts |
| [story-life-setup.md](story-life-setup.md) | Enabling, configuring or evaluating Story Life Setup (Gemini extraction) |
| [mobile-capacitor.md](mobile-capacitor.md) | Native (Capacitor) environment, Firebase setup, iOS/Android builds |

`archive/` holds superseded specs and dated reviews (export formats v1–v4, the September 2026 security review). Read them only for historical compatibility questions. Do not add new docs for feature behavior; put it in the owner's `Invariants:` comment. Agent tooling (`./agent`) is the shared kit in `~/projects/agent-kit` (see its README and `docs/agent-cli-routing.md`); this repo's settings and Capacitor hooks are in `scripts/agent.d/`.
