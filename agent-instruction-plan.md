# Agent Workflow Setup (Slot + Gates) — Implementation Plan

This repo uses a **single integration checkout** (where you run `pnpm dev`) plus a **slot-based pool of git worktrees** for parallel agents. “Done” is defined by running gate scripts (and, for UI, generating Playwright artifacts).

## Phase 0 — Preconditions
**Goal:** Ensure the repo can be validated deterministically.

**DoD (testable):**
- From repo root: `pnpm -s typecheck` passes.
- From repo root: `pnpm -s build` passes.

## Phase 1 — Create worktree slots
**Goal:** Prevent multi-agent collisions by isolating each worker in a separate worktree.

**Commands:**
- `./scripts/agent init`

**DoD (testable):**
- Directories exist: `../_wt/w1`, `../_wt/w2`, `../_wt/w3`.
- Each directory is a valid git worktree checkout.

## Phase 2 — Install Playwright (WSL / Linux)
**Goal:** Enable the UI “inspect → snapshot → evaluate → iterate” loop.

**Commands:**
- `pnpm add -D @playwright/test`
- `pnpm exec playwright install --with-deps`

**DoD (testable):**
- `pnpm -s exec playwright --version` works.
- `pnpm -s exec playwright test --config playwright.config.mjs --list` works.

## Phase 3 — Seed auth for UI tests (storageState)
**Goal:** Make UI tests and UI screenshot packs able to hit authenticated routes without re-logging-in.

**Commands (interactive):**
- In a slot, export env and run `pnpm -s pw-auth`:
  - `./scripts/agent env --slot w1`
  - `pnpm -s pw-auth`

**DoD (testable):**
- File exists: `playwright/.auth/state.json`

## Phase 4 — Ticket format (Planner output)
**Goal:** Prevent “agent fights” by forcing narrow scope and explicit acceptance criteria.

**Template:**
- Create a new file under `tickets/` from `tickets/TEMPLATE.md`.

**DoD (testable):**
- Ticket includes: goal, in-scope files/areas, out-of-scope, acceptance criteria, and required commands (`pnpm -s gate` and (if UI) `pnpm -s gate:ui <ticket>`).

## Phase 5 — Worker execution loop (backend ticket)
**Goal:** Implement in isolation and converge on objective checks.

**Commands:**
- `./scripts/agent start T123 --slot w2`
- In that slot: `pnpm -s gate`
- Commit with: `./agent-commit.sh "<message>"` (per `AGENTS.md`)

**DoD (testable):**
- `pnpm -s gate` passes in the slot worktree.
- Commit exists on branch `agent/T123`.

## Phase 6 — Worker execution loop (UI ticket)
**Goal:** Force repeated UI validation and produce reviewable artifacts.

**Commands (repeat until satisfied):**
- `./scripts/agent start T456 --slot w3`
- In that slot: `pnpm -s gate:ui T456`
- Inspect artifacts: `artifacts/ui/T456/`
- Iterate: code changes → rerun `pnpm -s gate:ui T456`
- Finalize with: `pnpm -s gate`
- Commit with: `./agent-commit.sh "<message>"`

**DoD (testable):**
- `pnpm -s gate:ui T456` succeeds.
- Artifacts exist:
  - `artifacts/ui/T456/screens/` (screenshot pack)
  - `artifacts/ui/T456/report/` (Playwright HTML report)
  - `artifacts/ui/T456/traces/` (Playwright output directory)
- `pnpm -s gate` passes.

## Phase 7 — Human review + merge (always)
**Goal:** Human is the merge authority for both UI and non-UI changes.

**DoD (testable):**
- PR exists, CI (if configured) is green.
- Human reviews diff + (for UI) artifacts and merges to the base branch.

## Phase 8 (Optional) — CI gate enforcement
**Goal:** Make “definition of done” machine-enforced on every PR.

**DoD (testable):**
- GitHub Actions runs `pnpm -s gate` on pull requests and blocks merges on failure.

