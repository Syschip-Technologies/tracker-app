# Life Tracker App

-----

## First-read project map

- Read `STRUCTURE.md` **once at the start of a new slot session** (or when you feel lost). Don’t reread every turn.

## Planner / branch scope

- Planner-style work should default to planning, strategy, and ticket files under `tickets/`.
- That planning focus does **not** prohibit work on the main dev/root checkout when the user explicitly asks for a direct code or docs change there.

## Overview

### Product

- {Tracker App} (placeholder name) is a beautiful, easy to use daily tracker and habit building app designed to be successful and popular as a web and mobile app.
- Build a fast, joyful daily : record mood, tick habits, and jot a one‑liner in under 20 seconds.
- Maximize canvas and focus, without sacrificing learnability or speed.

### Tech Stack

- Nuxt 4 + Nuxt UI for components + Nuxthub for backend (including SQLite + Drizzle ORM)
- 1 codebase, 2 views (web + mobile), 3 deployments (web + Android + iOS) - Separate layouts and components as needed, SSR for web and SPA or SSG for mobile with Capacitor for native apps

### CRITICAL METHODS

## Tools

You are expected to use these MCP tools liberally and as an when needed to get the relevant information for any changes or information.

- nuxt/nuxt_ui mcp for general nuxt and nuxt UI relevant documentation.
- deepcon mcp or context7 mcp to look up relevant documentation. Its a tool that allows you to look up docs, details and info for the project.
- serena MCP for semantic code search (symbols/references) to avoid missed renames and reduce unnecessary file reads.
- desktop_commander MCP for fast partial reads, directory listings, and safe file operations.

- Playwright CLI (UI verification):
  - Always launch **headed** at **1536×768** via `./scripts/agent pw-open <root|wN>`.
  - Each target keeps its own persistent profile. For parallel authenticated slot browsers, log in once per slot with `./scripts/agent pw-login <root|wN>`.
  - Prefer keeping one slot-named session open while iterating, and use the short wrappers for control:
    - `./scripts/agent pw <target> snapshot`
    - `./scripts/agent pw <target> console warning`
    - `./scripts/agent pw <target> screenshot --filename=<artifact>.png`

- To run SQL commands against D1 db dev deployment, (for checks, debugging etc) use commands in this format -
  node tools/sql_helper.mjs "select name from sqlite_master where type='table'" --json

- For parallel agent work, use **worktree slots** and **gates**:
  - `./scripts/agent init` (one-time): creates `_slots/w1..w5`
  - `./scripts/agent start w2 T0123` then `pnpm -s gate` (optional UI quick-check: `pnpm -s gate T0123 --ui-check --base-url http://127.0.0.1:31XX`)
  - Resume later: `./scripts/agent resume w2`


### CRITICAL LAST STEPS

1. During verification, run checks in parallel where feasible: keep the active dev log visible, run Playwright CLI console/UI checks, and run `pnpm -s gate` concurrently.
2. At the end of every turn, review the active dev log for new errors, warnings, or unexpected output. Repeatedly iterate on root cause and check until resolved, unless the remaining fix requires out-of-codebase or user action.
3. After completing edits, create an atomic commit:
   `./agent-commit.sh "<concise descriptive summary>"`
4. Never merge directly to `dev`. When the user asks to land a ticket, sync the current worktree, rerun gates until green, and open a PR. Follow any slot-specific override instructions exactly.

-----

## Principles and Working Method

- Propose and implement the most suitable approach - the one that optimally balances low code complexity and simplicity with meeting user requirements and goals optimally in production (even unstated ones). If the choice is non-obvious, discuss with the user before making a choice.
- Build up a thorough and clear understanding of the repo before making any changes. Read files extensively whenever needed.
- Always write precise, concise, efficient code that effectively fulfills requirements.
- Use libraries/imports where useful over extensive custom code.
- Modularize code into manageable parts with separation of responsibilities. One clear purpose for each function.
- Keep in mind project functionality in both local and cloud (deployed environments). Allow easy switching where possible.

- DO NOT run pnpm dev yourself to run the local server, its already running with hmr. Only instruct me when the dev server needs to be restarted.
- In the dev/root checkout, do not run `pnpm -s typecheck` unless the user explicitly asks for it.
- DO NOT correct linting errors or even check for them. Will be handled separately.
- DO NOT git add files or check git status at the end of the turn, our ./agent-commit.sh handles atomic commits.
- STRICTLY use the built in File edit tool to make changes.

### Nuxt usage

- When changing page data, SSR render paths, routing, shared state, or plugins, follow these Nuxt rules. Only consult `LLM/nuxt-best-practices.md` if the right pattern is unclear.
- Initial route/page data: use `useFetch` / `useAsyncData`. Use `$fetch` for user-triggered actions, mutations, and client-only refreshes.
- Internal navigation: use `NuxtLink` or Nuxt UI `to="..."` props. Use `navigateTo()` only for imperative navigation, redirects, or middleware.
- Hydration safety: do not put `window`, `document`, `localStorage`, `navigator`, random values, current-time values, or layout measurement directly in SSR render paths.
- Browser-only setup: put DOM-dependent listeners, timers, and third-party setup in `onMounted` with cleanup in `onBeforeUnmount` when needed.
- Shared state: use `useState` / composables / stores, not module-scope `ref()` singletons.
- Plugins and page guards: prefer composables/utilities over app plugins; keep `definePageMeta` static/pure and use route middleware or `validate` for route-level checks.

-----

### Styling

- Design tokens live in `app/assets/css/main.css` `@theme` block only: fonts, colors, radii, spacing values. REUSE existing design tokens from `app/assets/css/main.css` wherever possible. Create new tokens there when a needed value does not already exist.
- Prefer Tailwind utility classes where they are sufficient and clear.
- Global component tweaks go in `app.config.ts` under the `ui` key (buttons, cards, tab switch, alerts).
- For one-off component adjustments, set the `ui` prop directly or extend a slot class rather than adding new CSS.
- Layouts/components should expose props for state (e.g., save indicator, active tab) and rely on Nuxt UI + tokens for appearance.
- Keep `main.css` for tokens and shell/layout utilities: sticky header container, grid scaffolding, reusable utility classes. Add CSS there only when Nuxt UI props and inline Tailwind classes are not viable.

## Agent delegation policy

The root agent is responsible for understanding requirements, architecture,
planning, and final review.

For substantial implementation work that is sufficiently specified:
- Delegate implementation to a Terra High subagent.
- Spawn the worker with fresh context (`fork_turns="none"`).
- Give it a self-contained work package: objective, relevant paths,
  constraints, implementation plan, and acceptance criteria.
- The worker owns implementation, testing, debugging, and correction until
  complete or genuinely blocked.
- Do not poll workers or request progress updates.
- Do not ingest intermediate worker reasoning or command history.
- The worker should return only a concise completion report: files changed,
  tests run/results, important decisions, and unresolved risks.
- After completion, independently inspect the resulting diff before reporting a task as complete.
- Minor corrections may be made directly. Substantial corrections should be
  delegated back to Terra as another bounded work package.

Do not delegate trivial tasks where delegation overhead exceeds the work.
Do not delegate architectural decisions or ambiguous requirements merely to
save tokens.
