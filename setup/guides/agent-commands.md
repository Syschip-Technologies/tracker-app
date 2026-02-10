# Agent Commands (Worktree Slots + Gates)

This repo supports parallel work using git worktrees (“slots”) under `./_wt/` plus a single definition-of-done gate.

## Core flow

- `./scripts/agent init` — create/update slots `./_wt/w1..w5` and shared ops dirs `./_wt/_ops/...`.
- `./scripts/agent plan ui "Title"` — open the Planner (reserves `T####`; ticket is written only after you confirm).
- `./scripts/agent start-worker T0005 [w1..w5]` — open a new terminal titled `{slot}-{ticket}` and launch the Worker for that ticket.
- `pnpm -s gate` — definition-of-done gate (must exit `0`; build must pass; typecheck may be “allowed to fail” temporarily).

## Slot management

- `./scripts/agent status` — show slot → current branch.
- `./scripts/agent resume w1` — reopen the last Worker session in the same slot.
- `./scripts/agent sync w1` — merge latest `dev` into the slot (run before opening a PR).
- `./scripts/agent start w1 T0005` — run the Worker in the current terminal (no new window).

## UI verification helpers

- Playwright MCP (interactive): always headed `1536×768` (see `AGENTS.md`).
- `pnpm -s gate:ui T0005` — UI helpers (Playwright tests are off by default).
- `RUN_PW_TESTS=1 pnpm -s gate:ui T0005` — run Playwright tests (only when explicitly requested).
- `UI_PACK=1 pnpm -s gate:ui T0005` — generate a screenshot pack (uses `tools/ui-pack.mjs`).

## Auth helpers

- `pnpm -s pw-auth` — save Playwright test `storageState` to `_wt/_ops/auth/storageState.json`.
- If Playwright MCP starts logged-out, use the cookie fallback described in `AGENTS.md` (`_wt/_ops/auth/mcp-cookies.json` + `tools/playwright_mcp_auth.js`).

## Data helpers

- `node tools/sql_helper.mjs "select name from sqlite_master where type='table'" --json` — run SQL against the configured D1 dev backend.

