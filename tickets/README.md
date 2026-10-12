# Tickets

Each change is driven by one ticket file (`tickets/T0001__slug.md`); it is the worker's scope contract.

- Create tickets with `./agent plan <ui|api|ui+api> "Title"` (writes from `TEMPLATE.md` and launches the planner).
- Keep scope narrow: work outside it gets `BLOCKED:` and a new ticket.
- Every active ticket starts with a **Status** block (≤200 words: outcome so far, verified evidence, remaining risks, decisions needed from the human). Update it whenever the ticket's state changes; it is what the human reads. Put investigation detail below it or in linked evidence, never in the status.
- Completed tickets move to `archive/` (history only; numbering still counts them).

## Keep in mind

Deferred work and latent risks that are not yet a ticket. Each row needs a concrete trigger and an owner. When the trigger fires, replace the row with a link to a new ticket; delete the row once resolved. Release blockers go straight into an active ticket instead. Lasting recovery precautions belong in their runbook, not here.

| ID | Revisit when | Risk if ignored | Next action | Owner | Source |
| --- | --- | --- | --- | --- | --- |
| K1 | Before drafting legal pages or choosing the web payment provider | Policies and payment terms published from unconfirmed facts or an unsupported provider | Human decides the pending items in [T0037](T0037__legal-launch-pending-decisions.md), then the ticket is worked | Human (product owner) | `docs/legal-launch.md` |
| K2 | Before the first production launch | Launch on a database holding 2025 test data, or a wrong migration plan | Owner decides: migrate production (at `0006`, 42 pending) forward or recreate it empty; rehearse on a preview-identical copy; then `pnpm db:migrate production` | Human (product owner) | `docs/releasing.md` |
| K3 | When T0031 reminder work is merged or superseded | Preview runs reminder triggers/limits (`0049_retire_custom_reminders`, `0050_single_checkin_schedule`) that dev source lacks; name reuse would collide | Merge or supersede deliberately; never reuse those migration names | Planner | `docs/releasing.md` |
| K4 | Before enabling account deletion anywhere | One uncertain media upload (2026-09-21) is deliberately preserved for exact-key recovery; deleting blindly breaks the producer guarantee | Reconcile it with the exact-key procedure in `docs/account-data-operations.md` | Planner | `docs/account-data-operations.md` |
| K5 | When PostHog/Sentry integrations are completed | Historical vendor copies are erased only by the manual handoff procedure | Automate provider erasure from `analytics_erasure_handoffs`, or keep the manual procedure staffed | Planner | `docs/production-security-operations.md` |
| K6 | Before store submission | Store builds lack icons, final splash, signing, TestFlight/Play setup; the native bundle still carries broad web code | Track in the store-release ticket; reduce native bundle size deliberately | Human + planner | `docs/mobile-capacitor.md` |
| K7 | Next UI pass, or when `lint` design-value warnings grow | ~100 remaining `local/no-arbitrary-design-values` warnings: 15px mobile secondary titles (12) and 13px text (9) have no token; HabitSummaryCard tile radii (`0.25/0.35rem`, a deliberate 2-step scale); auth splash branding | Add tokens for the 15px/13px roles if they recur, convert, and leave branding/geometry with disable comments | Planner | 2026-10-12 UI standardization pass |
| K8 | Owner decides on the 2026-10-12 backend review proposals | Detach/delete partial failure orphans media bytes and quota (link delete and orphan marking are separate steps; the sweep ignores rows whose `media` still exists); abandoned story event-media drafts never expire; Home reads full habit history per load; shared FTS index cost grows with all users; server Sentry may not report on `cloudflare-module` | Approved items become a ticket: atomic unlink + SQL pin check + reconciliation sweep, draft TTL sweep, Smart Placement, Home windowed reads, FTS migration (trigger column list, duplicate/missing indexes), Sentry preview smoke | Human (product owner) + planner | 2026-10-12 backend review |
