# All My Days

-----

## Overview

### Product

- All My Days is a beautiful, easy to use daily tracker and habit building app designed to be successful and popular as a web and mobile app.
- Build a fast, joyful daily : record mood, tick habits, and jot a one‑liner in under 20 seconds.
- Maximize canvas and focus, without sacrificing learnability or speed.

### Tech Stack

- Nuxt 4 + Nuxt UI for components + Nuxthub for backend (including SQLite + Drizzle ORM)
- 1 codebase, 2 views (web + mobile), 3 deployments (web + Android + iOS) - Separate layouts and components as needed, SSR for web and SPA or SSG for mobile with Capacitor for native apps

### CRITICAL METHODS

## Tools

You are expected to use these MCP tools liberally and as an when needed to get the relevant information for any changes or information.

- Use codebase-memory-mcp first for structural code discovery and impact analysis: `search_graph`, `search_code`, `trace_path`, `get_code_snippet`, `query_graph`, then `get_architecture`.
- Use Serena after a target file/symbol is known: symbol overview, references, and symbolic edits for shared code or refactors.
- Use desktop_commander for partial file reads, directory listings, local commands/processes, logs, generated files, and structured local-file analysis.
- Use `rg`/shell first for string literals, routes by filename, Vue template text, CSS classes, config/env values, error messages, docs, and non-code files; also use it when MCP results are insufficient.
- nuxt/nuxt_ui mcp for general nuxt and nuxt UI relevant documentation.
- Context7 mcp or web search to look up relevant documentation. Its a tool that allows you to look up docs, details and info for the project.

- Playwright CLI (UI verification):
  - ONLY trigger when the user requests UI checks.
  - Always launch via `./scripts/agent pw-open <root|wN>`.
  - Prefer keeping one slot-named session open while iterating, and use the short wrappers for control:
    - `./scripts/agent pw <target> snapshot`

- To run SQL commands against D1 db dev deployment, (for checks, debugging etc) use commands in this format -
  node tools/sql_helper.mjs "select name from sqlite_master where type='table'" --json


### CRITICAL LAST STEPS

1. After completing edits, create an atomic commit:
   `./agent-commit.sh "<concise descriptive summary>"`
   Avoid diff checks and final line refs unless truly necessary.
2. Never merge directly to `dev`. When the user asks to land a ticket, sync the current worktree, rerun gates until green, and open a PR. Follow any slot-specific override instructions exactly.

-----

## Principles

- Use relevant skills for important judgment calls, but keep selection focused: pick the 1-3 skills that best match the task rather than loading broad overlapping frameworks.
- DO NOT repeatedly reread skills if they're already in your context.
- Skill selection guide:
  - Landing pages, conversion, onboarding, pricing pages: `cro-methodology`, `storybrand-messaging`, `obviously-awesome`; add `frontend-skill` / `refactoring-ui` for visual execution.
  - Product discovery, feature priority, retention, habits, activation: `jobs-to-be-done`, `improve-retention`, `hooked-ux`; add `lean-analytics` when metrics are involved.
  - Messaging and content: `storybrand-messaging` for structure, `made-to-stick` for memorable wording.
  - UI/UX fundamentals and polish: `ux-heuristics`, `refactoring-ui`, `microinteractions`; add `ios-hig-design` for native iOS decisions.
  - Business, pricing, and monetization: `monetizing-innovation`, `saas-economics-efficiency-metrics`, `lean-startup`.
  - Architecture, backend design, and reliability: `clean-architecture`, `system-design`, `release-it`; add `ddia-systems` only for data consistency/storage tradeoffs.
  - Code quality and refactoring: `clean-code`, `pragmatic-programmer`, `refactoring-patterns`.
  - Web performance and browser behavior: `high-perf-browser`, plus `web-typography` when font loading or type hierarchy is central.
- Propose and implement the most suitable approach - the one that optimally balances low code complexity and simplicity with meeting user requirements and goals optimally in production (even unstated ones). If the choice is non-obvious, discuss with the user before making a choice.
- Build up a thorough and clear understanding of the repo before making any changes. Read files extensively whenever needed.
- Always write precise, concise, efficient code that effectively fulfills requirements.
- Use libraries/imports where useful over extensive custom code.
- Modularize code into manageable parts with separation of responsibilities. One clear purpose for each function.

## Working Method

- DO NOT run pnpm dev yourself to run the local server, its already running with hmr. Only instruct me when the dev server needs to be restarted.
- DO NOT run type or lint check unless the user explicitly asks for it.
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

## OMP agent orchestration

- The root owns requirements, architecture, integration, and final review. Optimize for speed and root-token efficiency without compromising correctness.
- Delegate early. Do only enough reconnaissance to identify a safe, well-scoped slice; do not fully analyze or plan the whole issue first.
- Workers own implementation, focused testing, debugging, and correction of their slice. Skip project-wide formatters, linters, and tests unless necessary.
- Use rolling asynchronous delegation: launch workers as soon as their scope is clear, then continue useful root work or identify the next slice. Do not wait to form batches.
- Give workers only the context they need: objective, relevant paths/context, constraints/interfaces and acceptance criteria. Let workers determine implementation details. 
- Review/integrate worker results as they arrive. Run final cross-cutting review and applicable project-level verification once in a token efficient manner.
- Keep ambiguous decisions and shared integration boundaries with the root. Avoid overlapping file ownership where practical.
- Do not poll or wait while useful root work remains. Reuse an existing worker via `hub` when follow-up belongs to its context.