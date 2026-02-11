# Agent Commands (Worktree Slots + Gates)

This repo supports parallel work using git worktrees (“slots”) under `./_wt/` plus “gates” as definition-of-done checks.

## Read-first instructions (for any new slot session)

- `STRUCTURE.md` — project map (read once at the start of a new slot session).
- `AGENTS.md` — philosophy + rules (especially “CRITICAL LAST STEPS”).
- `_wt/_ops/codex-home/**/AGENTS.override.md` — auto-generated role/slot runtime (Planner + Workers).
- Ticket template: `tickets/TEMPLATE.md`.
- Tickets live under: `tickets/T####__*.md`.
- `node tools/sql_helper.mjs "select name from sqlite_master where type='table'" --json` — run SQL against the configured D1 dev backend.

## Usually run by you (human)

- `./scripts/agent init` — create/update slots `./_wt/w1..w5` + `_wt/_ops/...` (one-time per machine); also patches per-slot Codex config (Playwright MCP + `web_search="cached"`).

- `./scripts/agent plan ui "Title"` — launch the Planner for a UI ticket (reserves `T####`; ticket file is written only after you confirm, then the Planner runs `./scripts/agent start-worker`).
    - `./scripts/agent plan api "Title"` — same, API-only ticket.
    - `./scripts/agent plan ui+api "Title"` — same, mixed ticket.

- `./scripts/agent start-worker T0005` — open a new terminal titled `{slot}-{ticket}` and launch a Worker (auto-picks a clean free slot).
    - `./scripts/agent start-worker T0005 w2` — same, but pick a slot explicitly.
    - `./scripts/agent start w2 T0005` — start the Worker in the current terminal (useful if popup terminals don’t work).

- `./scripts/agent dev w2` — start the slot’s dev server in a new terminal on its port (`w2` → `:3102`) and append logs to `_wt/_ops/dev_logs/w2.log`.
  - It sources repo-root `.env` / `.env.local` first so Cloudflare dev credentials work even though worktrees don’t contain untracked `.env` files.

- `./scripts/agent resume w2` — reopen the last Worker session in an existing slot.
- `./scripts/agent status` — show slot → current branch.
- `./scripts/agent sync w2` — merge latest base branch (usually `dev`) into the slot (run before opening the PR / if the worker says it is behind).
- `./scripts/agent pr w2` — push the slot branch to origin and open a GitHub PR compare URL in your browser.

## Usually run by the Worker (agent)

- `pnpm -s gate` — core definition-of-done gate (must exit `0`).
- `pnpm -s gate:ui T0005` — same as `gate` by default.
- `pnpm -s gate:ui T0005 --ui-check --base-url http://127.0.0.1:31XX` — optional fast UI quick-check (off by default; requires explicit `--base-url`; uses shared Playwright profile).

## Default landing flow (PR-only)

- When the user says the ticket is ready to land:
  - `./scripts/agent sync w2`
  - Start slot dev server (keep it running for user review): `./scripts/agent dev w2`
  - `pnpm -s gate` (and optional `pnpm -s gate:ui T0005 --ui-check --base-url http://127.0.0.1:31XX`)
  - `./scripts/agent pr w2`
  - User reviews/merges the PR
- `./agent-commit.sh "message"` — atomic commit helper (preferred over manual git commands).

## Gates explained (current behavior)

- `pnpm -s gate`
  - Runs: typecheck → build.
  - Typecheck: **required by default**. To temporarily allow typecheck failures (still runs build), use: `pnpm -s gate --allow-typecheck-fail` (alias: `--skip-typecheck`).
  - Build: required (gate exits non-zero if build fails).

- `pnpm -s gate:ui T0005`
  - Runs: the same checks as `gate`.
  - Optional: `--ui-check` runs a fast Playwright-based UI check (reuses the shared profile so it is authenticated by default).
  - `--ui-check` requires an explicit `--base-url <url>` (no implicit fallback). Example:
    - `pnpm -s gate:ui T0005 --ui-check --base-url http://127.0.0.1:3102`

### Lint status

- Lint exists (`pnpm -s lint`) but is **not** run by `gate` right now.
- To enforce lint in gate: add a `pnpm -s lint` step to `scripts/gate` (ideally behind a CLI flag like `--lint`).

## Playwright integration

- Playwright MCP: interactive UI verification (always headed `1536×768`, see `AGENTS.md`).
  - Auth persistence: uses a shared profile at `_wt/_ops/auth/pw-mcp-profile` (delete that folder to reset).
  - If Chromium is missing: install once for all slots:
    - `./scripts/agent pw-install chromium`
- `pnpm -s gate:ui T0005 --ui-check --base-url http://127.0.0.1:31XX`: optional automated UI quick-check (headless by default; add `--headed` to watch it).
  - Uses the same shared profile dir, so auth persists across runs.
