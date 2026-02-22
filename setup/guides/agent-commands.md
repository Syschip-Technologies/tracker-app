# Agent Commands (Slots + Gates)

## Read first (once per slot session)
- `STRUCTURE.md` (project map)
- `AGENTS.md` (rules + end process)
- Tickets: `tickets/T####__*.md` (template: `tickets/TEMPLATE.md`)

## Typical flow (human)
1. `./scripts/agent init`
2. `./scripts/agent plan ui|api|ui+api "Title"` (Planner writes ticket only after you explicitly confirm)
3. `./scripts/agent start-worker T#### [wN]` (or `./scripts/agent start wN T####` if popups fail)
4. When ready to land: tell the worker to run the Worker override end process (sync → runtime → gates → PR)

## Commands (human)
- `./scripts/agent init` (create/update `_wt/w1..w5`, patch per-slot Codex config)
- `./scripts/agent plan ui|api|ui+api "Title"`
- `./scripts/agent start-worker T#### [wN]`
- `./scripts/agent start wN T####`
- `./scripts/agent resume wN`
- `./scripts/agent dev wN` (starts slot dev server on `:310X`, logs to `_wt/_ops/dev_logs/wN.log`, sources repo `.env/.env.local`)
- `./scripts/agent sync wN`
- `./scripts/agent pr wN`
- `./scripts/agent status`

## Commands (worker / DoD)
- `pnpm -s gate` (typecheck + build; required)
  - If you must allow typecheck failures temporarily: `pnpm -s gate --allow-typecheck-fail`
- `pnpm -s gate:ui T####` (same as `gate`)
- Optional UI quick-check (off by default):
  - `pnpm -s gate:ui T#### --ui-check --base-url http://127.0.0.1:31XX` (explicit `--base-url` required)

## Notes
- Landing is PR-only. Never merge to `dev` directly.
- Lint exists (`pnpm -s lint`) but is not part of `gate` right now.
