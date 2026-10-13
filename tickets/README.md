# Tickets

Each change is driven by one ticket file (`tickets/T0001__slug.md`); it is the worker's scope contract.

- Create tickets with `./agent plan <ui|api|ui+api> "Title"` (writes from `TEMPLATE.md` and launches the planner).
- Keep scope narrow: work outside it gets `BLOCKED:` and a new ticket.
- Every active ticket starts with a **Status** block (≤200 words: outcome so far, verified evidence, remaining risks, decisions needed from the human). Update it whenever the ticket's state changes; it is what the human reads. Put investigation detail below it or in linked evidence, never in the status.
- When a decision or design changes, update every section it supersedes, not only Status; a ticket must never contain contradictory instructions.
- **Done** means every acceptance criterion has evidence in the ticket's verification table. "Implemented; external verification pending" stays open, with the pending check and its owner named in Status.
- **Blocked work:** record `BLOCKED:` in Status with the affected criteria, owner and unblock condition, and keep working on independent authorized criteria.
- **Size:** about 1,000 words of worker instructions is a review trigger, not a limit. Split by independently reviewable outcome, different owners or readiness, or separate rollback boundaries; not by criterion count or shared files alone. A phased ticket names its current phase, and each phase must be landable on its own.
- Completed tickets move to `archive/` (history only; numbering still counts them).

## Keep in mind

Deferred work and latent risks that are not yet a ticket. Each row needs a concrete trigger and an owner. When the trigger fires, replace the row with a link to a new ticket; delete the row once resolved. Release blockers go straight into an active ticket instead. Lasting recovery precautions belong in their runbook, not here.

| ID | Revisit when | Risk if ignored | Next action | Owner | Source |
| --- | --- | --- | --- | --- | --- |
| K1 | Before drafting legal pages (web provider decided: Cashfree, T0041) | Policies and payment terms published from unconfirmed facts or an unsupported provider | Human decides the pending items in [T0040](T0040__legal-launch-pending-decisions.md), then the ticket is worked | Human (product owner) | `docs/legal-launch.md` |
| K2 | Before the first production launch | Launch on a database holding 2025 test data, or a wrong migration plan | Owner confirms production D1/R2/KV are disposable; then fresh production D1 per [T0035](T0035__launch-readiness-and-production-release.md) A2 (old target preserved) | Human (product owner) | `docs/releasing.md` |
| K4 | Before enabling account deletion anywhere | One uncertain media upload (2026-09-21) is deliberately preserved for exact-key recovery; deleting blindly breaks the producer guarantee | Reconcile it with the exact-key procedure in `docs/account-data-operations.md` | Planner | `docs/account-data-operations.md` |
| K5 | When PostHog/Sentry integrations are completed | Historical vendor copies are erased only by the manual handoff procedure | Automate provider erasure from `analytics_erasure_handoffs`, or keep the manual procedure staffed | Planner | `docs/production-security-operations.md` |
| K6 | Before store submission | Store builds lack icons, final splash, signing, TestFlight/Play setup; the native bundle still carries broad web code | Icons and splash come from T0043; signing and submission in the store-release ticket; reduce native bundle size deliberately | Human + planner | `docs/mobile-capacitor.md` |
| K7 | Next UI pass, or when `lint` design-value warnings grow | ~100 remaining `local/no-arbitrary-design-values` warnings: 15px mobile secondary titles (12) and 13px text (9) have no token; HabitSummaryCard tile radii (`0.25/0.35rem`, a deliberate 2-step scale); auth splash branding | Add tokens for the 15px/13px roles if they recur, convert, and leave branding/geometry with disable comments | Planner | 2026-10-12 UI standardization pass |
| K8 | Home or search latency grows | Home reads every active habit's full entry history; FTS prefix matches scan all users' rows before the user filter | Home: persist streaks. FTS: measure rows scanned/latency before partitioning | Planner | [T0038](archive/T0038__backend-production-hardening.md) |
| K9 | At public launch (before real users sign in) | Production Supabase on Free can pause after a week of low database activity (sign-in outage until a manual unpause, and deletion if left paused) and has no managed backups of the auth users every D1/R2 key depends on | Upgrade the production Supabase project to Pro and retire the weekly keep-alive once traffic is steady; confirm the official activity and backup terms first | Human (product owner) | [T0035](T0035__launch-readiness-and-production-release.md) A2 |
| K10 | Quarterly once web sales start; act when web revenue from any one foreign country or bloc passes ~$5k/year, or before marketing to it | EU and UK VAT apply from the first sale to their consumers (no threshold for non-resident sellers). Australia, Canada, NZ, Singapore and some US states apply after a threshold. Unpaid tax accrues per sale | Review web revenue by country. When triggered, either register (EU non-Union OSS, UK VAT) or route that region's new web checkouts to a merchant of record through T0041's provider seam. Existing Cashfree subscriptions there keep renewing, so their tax still needs handling | Human (product owner) + accountant | T0041 §12 |
