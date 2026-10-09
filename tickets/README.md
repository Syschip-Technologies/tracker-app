# Tickets

Each change is driven by a single ticket file (`tickets/T123-*.md`). The ticket is the scope contract for the worker agent.

- Prefer creating tickets via `./scripts/agent plan <ui|api|ui+api> "Title..."` (writes `tickets/T0001__slug.md` and launches the Planner).
- If creating manually, start from `tickets/TEMPLATE.md`.
- Keep scope narrow: if you need changes outside scope, write `BLOCKED:` and open a new ticket.
- Completed tickets move to `tickets/archive/` (history only; numbering still counts them).
