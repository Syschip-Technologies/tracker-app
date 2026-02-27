# Quality checks — beginner essentials (lint + typecheck + gate)

This repo uses **two** kinds of “quality checks”:

- **Lint** (`pnpm -s lint`) — fast, correctness-first checks (unused vars, obvious mistakes).
- **Typecheck** (`pnpm -s typecheck`) — TypeScript/Nuxt checks that catch real runtime bugs early.

## The one command to remember

- `pnpm -s gate`

This runs, in order:

1) `pnpm -s lint`
2) `pnpm -s typecheck`
3) `pnpm -s build`

If `gate` is green, you’re usually safe to ship.

## Escape hatches (use sparingly)

- `pnpm -s gate --skip-lint` — still runs lint, but won’t fail the gate if lint fails.
- `pnpm -s gate --skip-typecheck` — still runs typecheck, but won’t fail the gate if typecheck fails.

## When to run what

- During normal work: run `pnpm -s gate` before you consider a ticket “done”.
- If you want a quick signal while iterating:
  - Run `pnpm -s lint` for fast feedback.
  - Run `pnpm -s typecheck` when you touched types/contracts.

## Why gate exists (portability)

`gate` is the project’s **single entrypoint** for “must pass” checks. It’s designed so:

- Humans, CI, and agents all run the same command.
- You can copy the same `eslint.config.mjs`, `scripts/lint`, `scripts/gate`, and `tsconfig.json` to new projects.

See also:
- `setup/guides/quality-gates.md` (how/why + what to copy)
