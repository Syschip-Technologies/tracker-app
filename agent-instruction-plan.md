# Agent Workflow Setup (Slot Pool + Gates + Playwright)

This file is the **setup plan** for the “final architecture” described in `LLM/agent-setup-instructions.md` (see the last ~500 lines for the converged flow and expected `./scripts/agent` behavior).

The target model is:
- One **integration checkout** (your normal repo) running `pnpm dev`.
- A fixed pool of **worker slots** as git worktrees under `../_wt/w1..w5`.
- A single definition-of-done gate (`./scripts/gate`) for all tickets.
- For UI tickets:
  - A **Playwright MCP** loop is mandatory (agent navigates/clicks/verifies interactivity, iterates until spec is met).
  - A **thin Playwright test** loop is available but **off by default**; run it only when the ticket (or you) explicitly asks for it.
  - Human review is **interactive** (you run the branch locally and click around). No screenshot review is required for the human merge step.

Each phase below has a **testable definition of done (DoD)** that either the agent or you can validate before moving to the next phase.

## Phase 0 — Verify what’s already implemented ✅

**Already implemented in this repo:**
- Gate scripts: `scripts/gate`, `scripts/gate-ui`
- Slot tooling (partial): `scripts/agent`
- Auth seeding helper: `scripts/pw-auth` + `tools/pw-auth.mjs`
- UI screenshot helper: `tools/ui-pack.mjs`
- Playwright scaffolding: `playwright.config.mjs`, `tests/e2e/smoke.spec.js`
- Ticket scaffolding: `tickets/TEMPLATE.md`, `tickets/README.md`
- `package.json` scripts: `gate`, `gate:ui`, `pw-auth`, `ui-pack`

**DoD (testable, agent or you):**
- `bash -n scripts/gate scripts/gate-ui scripts/agent scripts/pw-auth`
- `node --check tools/ui-pack.mjs` and `node --check tools/pw-auth.mjs`
- `pnpm -s build` passes in the integration checkout (typecheck is intentionally deferred to a future tech-debt ticket)

## Phase 1 — Upgrade `./scripts/agent` to match the converged architecture ⏳

The converged architecture in `LLM/agent-setup-instructions.md` expects `./scripts/agent` to manage:
- `init` (create slots + shared ops dirs)
- `plan <ui|api> "Title..."` (create ticket + launch Planner)
- `start <w1..w5> <T####>` (checkout branch + launch Worker in that slot)
- `resume <w1..w5>` (reopen Worker in same slot context)
- `sync <w1..w5>` (merge latest `origin/dev` into slot branch; required before PR)
- `status` (show each slot’s branch)

**DoD (testable, agent):**
- `./scripts/agent --help` lists: `init`, `plan`, `start`, `resume`, `sync`, `status`

## Phase 2 — Create the fixed slot pool (w1..w5) ⏳

**Command (you):**
- `./scripts/agent init`

**DoD (testable, you):**
- Directories exist: `../_wt/w1`, `../_wt/w2`, `../_wt/w3`, `../_wt/w4`, `../_wt/w5`
- `git -C ../_wt/w1 status` works (same for all slots)

## Phase 3 — Create the shared ops dirs (artifacts + auth state) ⏳

The converged architecture uses a shared ops directory (outside the repo) so runtime state doesn’t pollute PRs:
- `../_wt/_ops/artifacts/<slot>/...`
- `../_wt/_ops/auth/storageState.json`

**DoD (testable, you):**
- `../_wt/_ops/artifacts/` exists
- `../_wt/_ops/auth/` exists

**Agent confirmation (already true in your current workspace):**
- `/home/myuser/projects/_wt/_ops/{auth,artifacts,codex-home}` exist

## Phase 4 — Install Playwright in WSL/Linux ⏳

**Commands (you):**
- `pnpm add -D @playwright/test`
- `pnpm exec playwright install --with-deps`

**DoD (testable, you):**
- `pnpm -s exec playwright --version` works
- `pnpm -s exec playwright test --config playwright.config.mjs --list` works

**Performance notes (agent-enforced):**
- Smoke suite stays tiny (keep `tests/e2e/` to a few fast checks).
- Video is disabled; traces are off by default (enable with `PW_TRACE=1`).

## Phase 5 — Seed auth using storageState ⏳

Target location in the converged architecture:
- `../_wt/_ops/auth/storageState.json`

**Option A (preferred, if headed browser works):**
- In any slot, set `BASE_URL` and run: `pnpm -s pw-auth`

**Option B (if headed login is painful in WSL):**
- Use Playwright MCP “extension mode” / existing-session approach to save storageState into `../_wt/_ops/auth/storageState.json`.

**DoD (testable, you):**
- File exists: `../_wt/_ops/auth/storageState.json`

## Phase 6 — Ticket format + Planner contract ✅

**Already implemented:** `tickets/TEMPLATE.md` and `tickets/README.md`.

**DoD (testable, you):**
- A new ticket copied from `tickets/TEMPLATE.md` includes: scope/out-of-scope, acceptance criteria, and required commands.

## Phase 7 — Worker loop (non-UI ticket) ⏳

**Target flow:**
- `./scripts/agent start <slot> <ticket-id>` (creates branch `agent/<ticket-id>`)
- Worker implements and iterates until `./scripts/gate` passes
- Worker commits via `./agent-commit.sh "<msg>"`
- Worker opens PR (human merges)

**DoD (testable, agent in slot):**
- `pnpm -s gate` passes in the slot

## Phase 8 — Worker loop (UI ticket) ⏳

**Target loop (repeat until satisfied):**
- Worker changes UI
- If requested by ticket (or you): run `RUN_PW_TESTS=1 ./scripts/gate-ui <ticket-id>` (thin Playwright tests, fast feedback; iterate until green)
- Run a Playwright MCP session to verify interactivity and spec requirements; iterate until satisfied
- Run `./scripts/gate`
- Commit, open PR (human merges)

**DoD (testable, you):**
- If Playwright tests were requested: `RUN_PW_TESTS=1 ./scripts/gate-ui <ticket-id>` succeeds
- A Playwright MCP run was performed by the agent for the UI flow (navigation/clicks/verification)

## Phase 9 — “Sync-before-PR” rule ⏳

**Rule:** Before opening PR, worker runs `./scripts/agent sync <slot>` and resolves conflicts, then reruns gates.

**DoD (testable, you):**
- `./scripts/agent sync <slot>` merges latest `origin/dev` (or surfaces conflicts with instructions)

## Phase 10 — CI gate enforcement (optional) ⏳

**Goal:** CI runs the same definition-of-done gate.

**DoD (testable, you):**
- A PR triggers CI that runs `pnpm -s gate` and fails the check if the gate fails
