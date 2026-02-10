# Agent Commands (Worktree Slots + Gates)

This repo supports parallel work using git worktrees (“slots”) under `./_wt/` plus “gates” as definition-of-done checks.

## Read-first instructions (for any new slot session)

- `STRUCTURE.md` — project map (read once at the start of a new slot session).
- `AGENTS.md` — philosophy + rules (especially “CRITICAL LAST STEPS”).
- `_wt/_ops/codex-home/**/AGENTS.override.md` — auto-generated role/slot runtime (Planner + Workers).

## Usually run by you (human)

- `./scripts/agent init` — create/update slots `./_wt/w1..w5` + `_wt/_ops/...` (one-time per machine).
- `./scripts/agent plan ui "Title"` — launch the Planner for a UI ticket (reserves `T####`; ticket file is written only after you confirm, then the Planner runs `./scripts/agent start-worker`).
- `./scripts/agent plan api "Title"` — same, API-only ticket.
- `./scripts/agent plan ui+api "Title"` — same, mixed ticket.
- `./scripts/agent start-worker T0005` — open a new terminal titled `{slot}-{ticket}` and launch a Worker (auto-picks a clean free slot).
- `./scripts/agent start-worker T0005 w2` — same, but pick a slot explicitly.
- `./scripts/agent start w2 T0005` — start the Worker in the current terminal (useful if popup terminals don’t work).
- `./scripts/agent resume w2` — reopen the last Worker session in an existing slot.
- `./scripts/agent status` — show slot → current branch.
- `./scripts/agent sync w2` — merge latest base branch (usually `dev`) into the slot (run before PR / if the worker says it is behind).

## Usually run by the Worker (agent)

- `pnpm -s gate` — core definition-of-done gate (must exit `0`).
- `pnpm -s gate:ui T0005` — UI-only gate helpers (tests are off by default; generates artifacts under `_wt/_ops/artifacts/...`).
- `pnpm -s pw-auth` — opens a login browser; saves Playwright **test** auth to `_wt/_ops/auth/storageState.json`.
- `./agent-commit.sh "message"` — atomic commit helper (preferred over manual git commands).

## Gates explained (current behavior)

- `pnpm -s gate`
  - Runs: typecheck → build.
  - Typecheck: allowed to fail for now; set `GATE_REQUIRE_TYPECHECK=1` to make it required.
  - Build: required (gate exits non-zero if build fails).
  - Playwright smoke: off by default; set `GATE_RUN_E2E=1` to run (or `GATE_REQUIRE_E2E=1` to require).
- `pnpm -s gate:ui T0005`
  - Playwright tests: off by default; set `RUN_PW_TESTS=1` to run.
  - UI screenshot pack: off by default; set `UI_PACK=1` to generate.

### Lint status

- Lint exists (`pnpm -s lint`) but is **not** run by `gate` right now.
- To enforce lint in gate: add a `pnpm -s lint` step to `scripts/gate` (optionally behind `GATE_REQUIRE_LINT=1`).

### Who loops gates until green?

- Workers: must iterate until the required gate(s) for the ticket pass (per the Worker override + ticket acceptance criteria).
- Humans: typically run gates once to confirm before merging.

## Playwright integration (MCP vs tests)

- Playwright MCP: interactive UI verification (always headed `1536×768`, see `AGENTS.md`).
  - Auth persistence: uses a shared profile at `_wt/_ops/auth/pw-mcp-profile` (delete that folder to reset).
- Playwright tests: used by `gate:ui` when `RUN_PW_TESTS=1`.
  - Auth for tests: `pnpm -s pw-auth` writes `_wt/_ops/auth/storageState.json`, which tests load via `PW_STORAGE_STATE`.

## Tickets and templates

- Ticket template: `tickets/TEMPLATE.md`.
- Tickets live under: `tickets/T####__*.md`.

## Data helper (D1 dev backend)

- `node tools/sql_helper.mjs "select name from sqlite_master where type='table'" --json` — run SQL against the configured D1 dev backend.
