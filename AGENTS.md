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

- Playwright MCP (UI verification):
  - Always launch **headed** (`headless: false`) at **1536×768**.
  - Prefer keeping one browser session open while iterating, and use the Playwright MCP loop for UI changes.
  - Auth persistence: Playwright MCP uses per-slot profiles at `_ops/auth/pw-mcp-profile/w1..w5` (seed profile at `_ops/auth/pw-mcp-profile/root`).
  - Auth sync helper: `./scripts/agent pw-auth` (finds planner/root authenticated profile and syncs it to all slot profiles).
  - Browser install: if the Worker says Chromium is missing, install once (shared for all slots):
    - `./scripts/agent pw-install chromium`

- To run SQL commands against D1 db dev deployment, (for checks, debugging etc) use commands in this format -
  node tools/sql_helper.mjs "select name from sqlite_master where type='table'" --json

- For parallel agent work, use **worktree slots** and **gates**:
  - `./scripts/agent init` (one-time): creates `_slots/w1..w5`
  - `./scripts/agent start w2 T0123` then `pnpm -s gate` (optional UI quick-check: `pnpm -s gate T0123 --ui-check --base-url http://127.0.0.1:31XX`)
  - Resume later: `./scripts/agent resume w2`

## Working method

- DO NOT run pnpm dev yourself to run the local server, its already running with hmr. Only instruct me when the dev server needs to be restarted.
- DO NOT correct linting errors or even check for them. Will be handled separately.
- DO NOT git add files or check git status at the end of the turn, our ./agent-commit.sh handles atomic commits.
- You may notice changes to working files that you have not made. THAT IS FINE, DO NOT REVERT. There are other agents working in parallel. For the atomic commits, just include a short note on the other changes observed.
- STRICTLY use the built in File edit tool to make changes.
- Its extremely important to build a working, robust and efficient approach on the first attempt.
- Ensure that you lookup only the limited set of files/info to accurately carry out the task.

### CRITICAL LAST STEPS

0. During verification, run checks in parallel where feasible: keep dev server/log tail active, run Playwright MCP console/UI checks, and run `pnpm -s gate` concurrently (don’t block UI checks on full build completion).

1. Check dev_logs.log (which is the written output of pnpm dev) at the end of every turn. If you see new errors/warning or unexpected output - patiently iterate it on it by 1. Making a plan using to-do list to identifying the root cause of the problem 2. fixing it based on the principles outlined below 3. Checking dev_logs.log again to check if it has been resolved. 
   Keep iterating on the errors observed in dev_logs.log until all errors are resolved, while being patient to understand the root cause of the problem and building a better understanding with each subsequent error. Keep attempting to resolve unless all viable approaches have been attempted, or out-of-codebase/user changes are needed.
2. After completing edits, as a last step, create an atomic commit:
   ./agent-commit.sh "<concise descriptive summary that covers changes made>"
   Example:
   ./agent-commit.sh "fix breadcrumbs not resetting on Home"
3. Never merge to `dev` directly. When the user asks to land the ticket: sync the slot, rerun gates until green, and open a PR.
   - Follow the Worker override “End process” exactly (it includes slot dev server + log review + gates + PR).

-----

## Principles and Approach

- Propose and implement the most suitable approach - the one that optimally balances low code complexity and simplicity with meeting user requirements and goals optimally in production (even unstated ones). If the choice is non-obvious, discuss with the user before making a choice.
- Build up a thorough and clear understanding of the repo before making any changes. Read files extensively whenever needed.
- Always write precise, concise, efficient code that effectively fulfills requirements.
- Use libraries/imports where useful over extensive custom code.
- Modularize code into manageable parts with separation of responsibilities. One clear purpose for each function.
- Use a simple logging approach. Only log critical errors, a few important checkpoints and progress updates for long running loops (both sync and async) using tqdm.
- Keep in mind project functionality in both local and cloud (deployed environments). Allow easy switching where possible.
- If any long-running terminal commands need to be executed, don't do them yourself pass them onto me. 

-----

### Styling

- Design tokens live in `app/assets/css/main.css` `@theme` block only: fonts, colors, radii, spacing values.
- Global component tweaks go in `app.config.ts` under the `ui` key (buttons, cards, tab switch, alerts).
- For one-off component adjustments, set the `ui` prop directly or extend a slot class rather than adding new CSS.
- Layouts/components should expose props for state (e.g., save indicator, active tab) and rely on Nuxt UI + tokens for appearance.
- Keep `main.css` for shell/layout utilities: sticky header container, grid scaffolding, reusable utility classes. Use strictly only when nuxt ui props, in-line component class are not viable.
