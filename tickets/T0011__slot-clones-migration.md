## User Summary

Migrate the agent workflow from git worktrees to isolated per-slot git clones (`_slots/w1..w5`) so Worker agents can run the full end process autonomously (sync → dev → gate → commit → PR) without sandbox failures from writing to shared `.git/worktrees/*`.

This migration must be robust, simple to operate day-to-day, and verified end-to-end before removing any legacy worktree artifacts.

## Worker Instructions

### Scope (do)

- Implement “clone per slot” workflow:
  - Slots live at `/_slots/w1..w5` (inside repo root).
  - Each slot is a standalone git clone with its own `.git/`.
  - Each slot has its own `node_modules/`.
  - Slots share the pnpm store/cache (use repo root `.pnpm-store/`).
- Update automation scripts to target clones instead of worktrees:
  - `./scripts/agent init`
  - `./scripts/agent start-worker`
  - `./scripts/agent start`
  - `./scripts/agent dev`
  - `./scripts/agent resume`
  - `./scripts/agent sync`
  - `./scripts/agent pr`
  - `./scripts/agent status`
  - `./agent-commit.sh` (slot name detection)
- Add appropriate ignore rules so nested clones do not pollute root commands:
  - Root git should ignore `_slots/**` entirely.
  - Root lint/build tooling should not accidentally traverse `_slots/**`.
- Keep legacy worktree setup intact during migration. Remove redundant files only after validation + user confirmation.

### Scope (do not)

- Do not change product behavior/UI.
- Do not do large refactors unrelated to slot migration.
- Do not remove legacy worktree artifacts or worktree-specific codepaths until the new flow is verified.

### Key requirements / definitions

**Slot sync semantics (must match user intent):**
- At ticket start: ensure slot is exactly `origin/dev` (clean base), then create/reset the ticket branch.
- At end process start: if `origin/dev` moved, reconcile the ticket branch with `origin/dev` (rebase or merge), resolve conflicts, then continue to gates/PR.

**Concrete behavior for `./scripts/agent sync wN` (single command used in both moments):**
- If the slot is currently on base branch (e.g. `dev`) OR a known “slot base” branch:
  - Do `git fetch origin` then `git reset --hard origin/dev` (and optionally `git clean -fd`).
- If the slot is on a ticket branch (e.g. `agent/T0123`):
  - Do `git fetch origin`, then integrate upstream changes using `rebase` by default (or `merge` if configured), stop on conflicts with clear instructions.

### Pre-flight checklist (run once before changing scripts)

1) Confirm `origin/dev` is the single source of truth (so hard reset is safe):
   - In repo root, verify local `dev` has no pending changes and is not ahead of `origin/dev`.
   - If local `dev` is ahead: create a commit and push to `origin/dev` before proceeding.
2) Confirm no active tickets are mid-flight (user stated pending tickets cleared).

### Implementation plan (execute in order)

1) Introduce new slot + ops directory conventions
   - Add `SLOT_BASE="$REPO_ROOT/_slots"` (default) to `./scripts/agent`.
   - Keep an `OPS_DIR` that is not tied to legacy worktree paths (recommend: `OPS_DIR="$REPO_ROOT/_ops"`).
   - Ensure Playwright MCP shared profile continues to work (keep profile under ops, e.g. `_ops/auth/pw-mcp-profile`).

2) Implement clone-based `./scripts/agent init`
   - Create `_slots/` and `_ops/` scaffolding.
   - For each slot `w1..w5`:
     - If missing: create a clone at `_slots/wN`.
       - Prefer a fast local clone referencing the main repo objects (e.g. `git clone --reference-if-able ...`) while preserving `origin` remote to the real upstream.
     - Configure shared pnpm store:
       - Ensure `pnpm` in the slot uses the repo-root store: `../../.pnpm-store`.
       - Use a repo-checked-in approach where possible (portable), or per-slot `.npmrc` if needed.
     - Install deps in each slot (`pnpm install`) so the slot is immediately runnable.

3) Update `./scripts/agent start-worker` and `start`
   - Replace all worktree paths with clone paths (`$SLOT_BASE/$slot`).
   - In `start`:
     - Run `sync` in “hard-reset mode” to ensure slot is a clean `origin/dev`.
     - Check out/reset ticket branch `agent/$TID` from `origin/dev`.
     - Ensure `AGENTS.override.md` and `STRUCTURE.md` exist in the slot (clones will already include them; keep the safeguard).
   - Keep ports stable (existing `slot_port()` mapping).

4) Update `./scripts/agent dev`, `resume`, `status`, `pr`
   - Ensure all commands operate within the slot clone.
   - `pr` should push from the slot clone and print compare URL as today.

5) Update `./scripts/agent sync` (dual-mode behavior)
   - Implement the “base branch hard reset” vs “ticket branch rebase/merge” behavior described above.
   - Default to `rebase` for ticket branches; allow `merge` via env (e.g. `AGENT_SYNC_STRATEGY=merge`).
   - On conflicts, print exact commands to resolve + rerun gates.

6) Update `./agent-commit.sh` slot detection
   - Detect slot name from path `_slots/wN`.
   - Ensure commit lockfile remains repo-scoped and does not interact with any nested clone.

7) Prevent tooling from scanning nested clones
   - Add `_slots/` to root `.gitignore`.
   - Ensure ESLint/TypeScript/Gate scripts don’t traverse `_slots/**` when run at repo root.
     - Preferred: keep gates run inside a slot clone.
     - Also add explicit ignores/overrides if root `pnpm lint` is used.

8) Validation (must complete before cleanup)
   - Run a full “happy path” in a fresh slot clone:
     1. `./scripts/agent init`
     2. `./scripts/agent start w1 T0008` (use existing smoke ticket) or create a tiny temporary branch for validation.
     3. In `_slots/w1`: `pnpm -s gate`
     4. Start dev server: `./scripts/agent dev w1`, confirm URL responds, and logs are written (new ops path).
     5. Run `./scripts/agent sync w1` on the ticket branch after advancing `origin/dev` (simulate by fetching; if upstream unchanged, at least verify it no-ops cleanly).
     6. Verify `./agent-commit.sh "test commit"` runs inside `_slots/w1` without sandbox EACCES.
     7. Verify `./scripts/agent pr w1` produces a compare URL (do not merge).
   - If any step fails, fix script/system issues and re-run the validation.

9) Cleanup (deferred; do NOT do in this ticket unless user explicitly confirms after validation)
   - After validation + user approval, remove legacy worktree flow and any redundant files/notes.

### Acceptance criteria

- [ ] `./scripts/agent init` creates/ensures `_slots/w1..w5` clones and `_ops/` artifacts directory.
- [ ] `./scripts/agent start wN T####` uses clone slots and places the slot on `agent/T####` based on clean `origin/dev`.
- [ ] `./scripts/agent sync wN` supports both:
  - base branch hard reset to `origin/dev`, and
  - ticket branch rebase/merge onto `origin/dev` with clear conflict instructions.
- [ ] `./scripts/agent dev wN` runs the slot app and writes logs to ops path.
- [ ] `pnpm -s gate` passes when run inside a slot clone.
- [ ] `./agent-commit.sh` works inside a slot clone without `.git/worktrees/*` sandbox failures.
- [ ] `./scripts/agent pr wN` pushes the slot branch and prints a compare URL.
- [ ] Root repo tooling is not polluted by nested clones (`_slots/**` ignored).
- [ ] Legacy worktree artifacts are untouched until explicit post-validation cleanup.

### Commands to run

- Provision: `./scripts/agent init`
- Start slot: `./scripts/agent start w1 T0008`
- Gate (inside slot): `pnpm -s gate`
- Dev: `./scripts/agent dev w1`
- Sync (end-process): `./scripts/agent sync w1`
- Commit (inside slot): `./agent-commit.sh "..."` (only on ticket branch)
- PR: `./scripts/agent pr w1`
