# Quality gates (lint + typecheck) — minimal & portable

Goal: keep quality checks **high-signal**, **low-churn**, and easy to reuse across projects.

## Need-to-know (beginners)

- Run `pnpm -s gate` before you consider a change “done”.
- `gate` runs: `lint` → `typecheck` → `build`.
- If `lint` fails: it’s usually a small, localized fix (unused vars, obvious mistakes).
- If `typecheck` fails: fix the types (don’t “paper over” with `any` unless it’s a real boundary).

If you’re new to this, start here:
- `setup/guides/quality-basics.md`

## Policy (recommended default)

- Lint is for **correctness and maintainability**, not formatting wars.
  - Fail on real issues (unused vars/imports, unreachable code, obvious mistakes).
  - Prefer warnings (or “off”) for subjective/style rules.
  - Allow `any` as an escape hatch at boundaries; prefer `unknown` + narrowing when easy.
- Typecheck is the “production-grade” safety net.
  - Keep TypeScript `strict` enabled.
  - Avoid high-friction flags (like `noUncheckedIndexedAccess`) by default unless the team explicitly opts in.
- Gate is the single command that CI/devs run:
  - `pnpm -s gate` = parallel `lint` + `typecheck` → `build`
  - `pnpm -s gate --serial` = sequential fallback for debugging or constrained environments
  - Escape hatches (use sparingly):
    - `pnpm -s gate --skip-lint`
    - `pnpm -s gate --skip-typecheck`

## What to copy into a new repo

- Scripts (small, repo-local wrappers)
- `scripts/lint` (ESLint v9 arg-safe wrapper)
- `scripts/gate` (runs cached lint and typecheck in parallel, then build; sets slot-safe cache env)

- ESLint config (flat)
- `eslint.config.mjs` (uses `@nuxt/eslint-config/flat` and local overrides)

- TypeScript overrides (Nuxt-friendly)
- `tsconfig.json` (sets `vueCompilerOptions.globalTypesPath` and overrides `noUncheckedIndexedAccess` to `false`)

- (Optional) Nuxt slot-safe caches
- In `nuxt.config.ts`, allow `NUXT_WORKSPACE_DIR` to override `workspaceDir` + `buildDir` so CI/slot clones never write into a symlinked `node_modules` cache.

- `package.json` scripts
- Add (or copy) the scripts shown in `setup/templates/package.scripts.md`

## Tweaks for other stacks

- Non-Nuxt Vue/TS projects: keep the same “correctness-first” approach; swap the base config but keep the local overrides and ignores.
- Libraries/modules: consider enabling `features.tooling` in `eslint.config.mjs`, but keep it opt-in to avoid friction for app teams.
