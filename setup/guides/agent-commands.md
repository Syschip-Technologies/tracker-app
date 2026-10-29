# Agent Commands (Slots + Gates)

## Read first (once per slot session)
- `STRUCTURE.md` (project map)
- `AGENTS.override.md` (rules + end process)
- Tickets: `tickets/T####__*.md` (template: `tickets/TEMPLATE.md`)

## Typical flow (human)
1. `./scripts/agent init`
2. `./scripts/agent plan ui|api|ui+api "Title"` (Planner writes ticket only after you explicitly confirm)
3. `./scripts/agent start-worker T#### [wN]` (or `./scripts/agent start wN T####` if popups fail)
4. When ready to land: tell the worker to run the Worker override end process (sync → verify loop with dev+gate+MCP → sync again → PR → summary)

## Commands (human)
- `./scripts/agent init` — set up/update slots + shared ops dirs
- `./scripts/agent plan ui|api|ui+api "Title"` — open Planner (writes ticket only after you confirm)
- `./scripts/agent start-worker T#### [wN]` — preferred: start Worker in a new terminal tab (auto-picks slot unless specified)
- `./scripts/agent start wN T####` — fallback: start Worker in the current terminal (same behavior, no popup)
- `./scripts/agent resume wN` — resume the last Worker session for that slot
- `./scripts/agent resume-planner` — resume the last Planner session (keeps the planning conversation)
- `./scripts/agent dev wN` — run slot dev server on `:310X` and append logs to `_ops/dev_logs/wN.log`
- `./scripts/agent pw-auth` — detect planner/root authenticated Playwright profile and sync it to all slot profiles
- `./scripts/agent sync wN` — merge latest base (`dev`) into the slot branch
- `./scripts/agent pr wN` — push slot branch and open a PR compare URL
- `./scripts/agent status` — show slot → current branch

## Commands (worker / DoD)
- `pnpm -s gate` — required gate: lint + typecheck + build
  - If you must allow typecheck failures temporarily: `pnpm -s gate --allow-typecheck-fail`
- Optional UI quick-check (off by default):
  - `pnpm -s gate T#### --ui-check --base-url http://127.0.0.1:31XX` — runs a short Playwright smoke (fast, critical clicks only) against the running dev server

## Notes
- Landing is PR-only. Never merge to `dev` directly.
- Beginner quickstart: `setup/guides/quality-basics.md`
