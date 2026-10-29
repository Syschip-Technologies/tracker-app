# Ticket T0012 — Maintenance: quality gate cleanup + modularization

Type: ui+api
Created: 2026-02-27 19:42

## User Summary

- The project has been neglecting lint + typecheck quality.
- `dev` has accumulated redundant code/files that should be cleaned up.
- Take the opportunity to do **high-ROI**, **low-risk** modularization/cleanup and any other critical fixes needed.

## Worker Instructions

### Acceptance criteria

- [ ] `pnpm -s gate` passes **without** `--skip-lint` and **without** `--skip-typecheck`.
- [ ] No lint errors in app/server/lib code that the worker touched (avoid config suppression unless truly necessary).
- [ ] No new build/typecheck regressions: `pnpm -s build` and `pnpm -s typecheck` are green as part of `gate`.
- [ ] UI smoke (Playwright MCP, headed 1536×768): navigate `/login` → `/app` and open key views (`Journal`, `Habits`, `Milestones`) and confirm no new console errors introduced by this change set.
- [ ] Leave the repo in a cleaner, more modular state (see plan), while keeping diffs reviewable and behavior stable.

### Development Plan

1) Establish baselines (capture failures + hotspots)
   - Run `pnpm -s gate` and bucket failures into:
     - lint (unused vars/imports, incorrect patterns)
     - typecheck
     - build
   - Prefer code fixes over config suppression.

2) Fix lint (correctness-first, low-churn)
   - Fix unused vars/imports; use `_` prefix for intentional unused.
   - Remove dead code paths and unused helpers when safe.
   - If lint touches generated/worktree artifacts, prefer ignoring those paths (but avoid expanding ignores unless necessary).

3) Fix typecheck + build
   - Fix TypeScript errors in a “production-grade” way (prefer real typing over `any`; allow `any` only at true boundaries).
   - Ensure `nuxt build` is green after changes.

4) Cleanup + modularize (high ROI only)
   - Remove redundant files/utilities and obvious duplication encountered while fixing lint/type errors.
   - Do **targeted**, safe refactors only:
     - small extractions (helpers/composables/utils) when it reduces repetition and complexity
     - align naming and module boundaries where it’s clearly beneficial
   - Avoid large rewrites, folder reshuffles, or style-only diffs that cause merge conflicts.
   - Use semantic search (Serena) for renames/moves to avoid missed references.

5) Verify UI behavior (don’t skip)
   - Use Playwright MCP (headed 1536×768) against the slot’s dev URL:
     - `/login` loads
     - `/app` loads and sidebar renders
     - Switch to `Habits`, `Milestones`, `Journal`
     - Open Journal `Search` modal and close it
   - If console errors appear, fix them or clearly report what’s external (e.g. missing env/auth).

### Critical Notes

- Keep changes **reviewable**. If a refactor is “nice to have” but increases risk, defer it and instead:
  - write a short “Follow-up tickets” section in your final report.
- Quality gates are intended to be portable/minimal. Don’t add new tooling unless absolutely required.
- Worktree/slot setup exists; avoid writing into generated dirs or caches that can break sandboxed slots.

### Commands and Recursive Development

- Default gate (must pass): `pnpm -s gate`
- Optional automated UI check (only if helpful and base URL is available):
  - `pnpm -s gate T0012 --ui-check --base-url http://127.0.0.1:31XX`

### Landing process (PR-only)

- When the user says the ticket is ready to land:
  - `./scripts/agent sync <slot>`
  - Run/keep slot dev server running (for user review): `./scripts/agent dev <slot>` (do not close dev terminal)
  - Run `pnpm -s gate` and iterate until green
  - Use Playwright MCP + dev logs/console checks and iterate until resolved/accepted
  - `./scripts/agent sync <slot>` again, resolve conflicts if any, then `./scripts/agent pr <slot>`
  - Report concise summary + important updates + PR link, and ask user to review/merge

