## User Summary

Run a quick worker smoke test for the agent workflow + Playwright MCP auth.

Make a trivial, low-risk one-line change to the repo root `README.md`:
- Append exactly one line at the end of the file: `<!-- T0008: worker smoke -->`

## Worker Instructions

### Scope (things to do)

- Update `README.md` by appending `<!-- T0008: worker smoke -->` as a new final line.

### Acceptance Criteria

- `README.md` contains `<!-- T0008: worker smoke -->` as the final line.
- `pnpm -s gate --skip-typecheck` exits `0`.
- Playwright MCP check: navigating to `http://127.0.0.1:3000/app` lands on `/app` (not `/login`).

### Step Plan

1. Read `STRUCTURE.md` once and follow `AGENTS.override.md`.
2. Append the one-line marker to `README.md` (no other changes).
3. Run `pnpm -s gate --skip-typecheck` and fix any failures until it exits `0`.
4. Use Playwright MCP (headed, 1536×768):
   - Navigate to `http://127.0.0.1:3000/app`
   - Confirm it is authenticated (URL path is `/app`, not `/login`)
5. Check `dev_logs.log` for new errors/warnings.
6. Commit via `./agent-commit.sh "T0008: worker smoke"` (no git add/status).

### Commands to run

- `pnpm -s gate --skip-typecheck`
- Playwright MCP:
  - `playwright_navigate` to `http://127.0.0.1:3000/app` (headed `1536×768`)
