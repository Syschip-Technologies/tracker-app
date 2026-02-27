## User Summary

Make the codebase “lint clean” so `pnpm lint` passes. Use this cleanup to reduce friction for ongoing feature work (remove obvious dead code, simplify a few hotspots, and improve consistency), but avoid risky/large refactors that could change behavior.

## Worker Instructions

### Scope

- Fix all ESLint errors so `pnpm -s lint` exits cleanly.
- Prefer code fixes over config suppression.
- Allow **targeted** ESLint config changes only when:
  - The rule is clearly not aligned with the project’s style/needs, or
  - The lint failure is coming from generated/build/worktree artifacts that should not be linted.
- Opportunistic low-effort/high-value improvements are allowed **only** when they are:
  - Obviously safe (no behavior change), and
  - Small and localized to files you’re already editing for lint.

### Out of scope (explicit)

- Do not do wide “style-only” rewrites (mass formatting, renaming, reorganizing directories) unless required by lint.
- Do not change runtime behavior, data contracts, or API semantics as part of this ticket.
- Do not add new tooling (Prettier, new linters) unless absolutely necessary (should not be necessary).

### Acceptance criteria

- [ ] `pnpm -s lint` passes with exit code 0.
- [ ] No new TypeScript build errors were introduced (run gate at the end).
- [ ] Changes are scoped and reviewable: avoid giant unrelated diffs; refactors only if directly helpful.
- [ ] If any ESLint rules were changed/disabled, include a short “why” note in the ticket’s PR description (or commit message), and keep changes minimal.

### Step plan (do in this order)

1) Establish a clean lint baseline and categorize errors
   - Run `pnpm -s lint` to see the full error list.
   - Bucket errors into:
     - Auto-fixable (formatting/import order/etc.)
     - Mechanical (unused vars/imports, missing awaits, etc.)
     - “Policy” (rules that don’t fit this repo)
     - False positives / generated paths being linted

2) Fix the biggest/highest-volume classes first
   - Start with auto-fixes:
     - `pnpm -s lint -- --fix`
   - Then handle remaining classes systematically:
     - Remove unused imports/vars.
     - Fix obvious typing issues (replace `any` with narrow types only where trivial).
     - Adjust async usage / promise handling only when lint demands it, and keep behavior unchanged.

3) Prevent linting the wrong things (only if needed)
   - If lint errors come from generated/build/worktree content, add minimal ignores/overrides via `eslint.config.mjs`.
   - Candidate paths to ignore **only if they’re currently being linted**:
     - `.output/**`, `dist/**`, `.nuxt/**`
     - `_slots/**` (slot checkouts)
     - `LLM/**` (docs)
   - Keep the ignore list as small as possible; prefer default Nuxt ignores if available.

4) Low-effort/high-value cleanup while you’re in the file anyway (optional)
   - Extract tiny helpers to remove repeated inline logic **only** when it reduces lint noise and is extremely safe.
   - Replace duplicate snippets with shared utilities if it reduces repeated lint fixes (e.g. identical type guards).
   - Avoid moving files around (creates merge conflict churn).

5) Final verification
   - Re-run `pnpm -s lint` (must be clean).
   - Run `pnpm -s gate` to ensure build/typecheck still pass.

### Commands to run

- Lint: `pnpm -s lint`
- Auto-fix: `pnpm -s lint -- --fix`
- Gate: `pnpm -s gate`

### Notes / guidance

- `eslint.config.mjs` currently just wraps Nuxt’s generated config (`.nuxt/eslint.config.mjs`). Add overrides sparingly.
- This repo has parallel worktrees/agents; avoid large purely-aesthetic rewrites to reduce merge conflicts.
