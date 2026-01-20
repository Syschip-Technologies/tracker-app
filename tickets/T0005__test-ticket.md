## User Summary

Make a trivial, low-risk one-line change to the project `README.md` to exercise the agent workflow (T0005).

## Worker Instructions

### Scope (Do)

- Update the repo-root `README.md` with exactly **one** added line: `<!-- T0005: test ticket -->` (append at end of file).
- Keep the change docs-only (no app/code changes).

### Acceptance Criteria

- `README.md` contains the new line `<!-- T0005: test ticket -->`.
- `git diff` shows exactly a one-line change to `README.md` and nothing else.

### Step Plan

1. Open repo-root `README.md` and confirm it does not already contain `T0005`.
2. Append the single line `<!-- T0005: test ticket -->` to the end of the file.
3. Re-check the diff to confirm it is exactly one line.

### Commands to Run

- `rg -n "T0005" README.md`
- `git diff -- README.md`
- `pnpm -s gate T0005` (optional; docs-only change)

### Playwright MCP Verification Checklist (UI)

Note: This ticket is README-only; UI verification is optional and should be skipped unless you want a quick sanity check.

- Navigate to `/login` and confirm the page renders without errors.
- If a “demo” or “start” button is present, click it and confirm you land on an `/app/*` route (otherwise skip).
