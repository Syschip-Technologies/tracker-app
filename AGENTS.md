# All My Days

## Project

All My Days is a digital archive for memories, journal and habit-tracking. Its an app for web, Android, and iOS. +

Stack: Nuxt 4 + Nuxt UI + Nuxthub + SQLite/Drizzle (deployed D1 for local work too). One codebase with separate web/mobile layouts or components where their UX genuinely differs. Web uses SSR where appropriate; mobile uses Capacitor.

Optimize for production simplicity, reliability, performance, and excellent UX. Prefer the simplest solution that fully satisfies the requirement and its necessary implications.

## Working rules

* Understand only as much of the repository as needed to solve the task correctly. Use `rg` + targeted reads for local work; `codebase-memory-mcp` for unfamiliar/cross-file flows; Serena for symbol/reference analysis after targets are known. Verify consequential conclusions against source.
* Use Nuxt/Nuxt UI MCP or Context7/web only when current framework/library behavior is unclear or version-sensitive. Use at most 2-3 relevant skills when they materially improve a non-trivial judgment; otherwise use expert engineering judgment.
* Use Playwright CLI when UI checks, interaction, screenshots or browser errors are needed. 
    - launch via `./scripts/agent pw-open <root|wN>`.
    - and use the short wrappers for control: `./scripts/agent pw <target> snapshot`
* Do not start `pnpm dev`, lint, typecheck, broad verification, or browser/Playwright verification unless the user explicitly requests it. Diagnostic commands needed to understand an active problem are fine.
* Do not `git add` or perform ritual final status/diff checks. Finish every turn on completion with:
  `./agent-commit.sh "<concise descriptive summary>"`
* Never merge directly to `dev`. When explicitly asked to land work, follow the slot/PR workflow and required landing gates.

For D1 inspection:
`node tools/sql_helper.mjs "<SQL>" --json`

For explicitly requested UI verification:
`./scripts/agent pw-open <root|wN>` and `./scripts/agent pw <target> snapshot`

## Backend reliability

Whenever backend behavior is introduced or extended — including APIs, DB state, uploads, auth, caching, synchronization, retries, concurrency, migrations, or failure recovery — trace the affected flow end-to-end before implementing.

Explicitly consider what is relevant among:

* data/state invariants and authoritative ownership;
* callers, API/schema contracts, validation and authorization;
* atomicity, concurrency, races and ordering;
* partial failure, retries, duplicates/idempotency, rollback and cleanup;
* resource lifecycle and realistic performance/query/memory/IO concerns.

Fix the underlying system behavior, not merely the observed symptom. Prefer enforcing invariants at the strongest appropriate layer. Before finishing substantial backend work, challenge whether the chosen design itself covers the necessary cases.

## Execution efficiency

* Minimize model turns without reducing correctness. In Code Mode, batch independent read-only searches/inspections whose inputs are already known; keep dependent or adaptive work sequential.
* Filter potentially large tool output at source. Return relevant matches/errors/counts or targeted slices; save full raw output to a file when useful instead of flooding context.
* Do not repeatedly poll background processes; use long waits and do other useful independent work where possible.
* Avoid redundant discovery, repeated skill/doc reads, speculative architecture exploration, elaborate planning for straightforward work, and unrelated refactoring.

## Engineering

* Write concise, cohesive code with clear ownership and responsibilities. Reuse existing patterns/libraries when they fit; do not add abstraction for hypothetical future needs.
* For non-obvious consequential architecture/product choices, discuss with the user. Make routine implementation decisions independently.
* Keep changes scoped to the requested behavior while covering its necessary edge cases and production implications.

## Nuxt

- When changing page data, SSR render paths, routing, shared state, or plugins, follow these Nuxt rules. Only consult `LLM/nuxt-best-practices.md` if the right pattern is unclear.
- Initial route/page data: use `useFetch` / `useAsyncData`. Use `$fetch` for user-triggered actions, mutations, and client-only refreshes.
- Internal navigation: use `NuxtLink` or Nuxt UI `to="..."` props. Use `navigateTo()` only for imperative navigation, redirects, or middleware.
- Hydration safety: do not put `window`, `document`, `localStorage`, `navigator`, random values, current-time values, or layout measurement directly in SSR render paths.
- Browser-only setup: put DOM-dependent listeners, timers, and third-party setup in `onMounted` with cleanup in `onBeforeUnmount` when needed.
- Shared state: use `useState` / composables / stores, not module-scope `ref()` singletons.
- Plugins and page guards: prefer composables/utilities over app plugins; keep `definePageMeta` static/pure and use route middleware or `validate` for route-level checks.

## Styling

- Design tokens live in `app/assets/css/main.css` `@theme` block only: fonts, colors, radii, spacing values. REUSE existing design tokens from `app/assets/css/main.css` wherever possible. Create new tokens there when a needed value does not already exist.
- Prefer Tailwind utility classes where they are sufficient and clear.
- Global component tweaks go in `app.config.ts` under the `ui` key (buttons, cards, tab switch, alerts).
- For one-off component adjustments, set the `ui` prop directly or extend a slot class rather than adding new CSS.
- Layouts/components should expose props for state (e.g., save indicator, active tab) and rely on Nuxt UI + tokens for appearance.
- Keep `main.css` for tokens and shell/layout utilities: sticky header container, grid scaffolding, reusable utility classes. Add CSS there only when Nuxt UI props and inline Tailwind classes are not viable.

## Agent delegation policy

The root agent owns requirements, architecture, consequential decisions, and final review, done in a token-efficent manner. Delegate substantial, sufficiently specified implementation to spawned workers.

For delegation:
- Spawn with fresh context (`fork_turns="none"`). You are allowed to split work amongst multiple workers in an async fashion, while ensuring they are scoped correctly to take advantage of agent context while preventing overlap.
- Give a concise, self-contained work package:
  1. objective and required outcome;
  2. relevant files/symbols or starting points;
  3. required invariants, constraints, interfaces, and patterns to preserve;
  4. important edge cases / acceptance criteria (but no testing);
  5. explicit non-goals or boundaries where useful.
- Point workers to source rather than reproducing large code/context. Let them investigate implementation details within the bounded scope.
- Tell the worker not to guess on architecture/contracts: if repo evidence conflicts with the package or a consequential decision is missing, return the blocker.
- The worker owns implementation and in-scope bug fixing until complete or genuinely blocked.
- Do not poll or ingest intermediate worker history. Continue useful non-overlapping root work while it runs.
- Worker output should contain only: files changed, material decisions/deviations, and unresolved risks.

After completion:
- Review the actual worktree diff, not merely the worker report. Inspect the complete changed diff first, then open surrounding source/callers only where needed to assess correctness.
- For backend/shared-state changes, if required, check the relevant invariants/contracts and failure paths when they lie outside the diff.
- Make minor corrections directly; send substantial bounded corrections back to the same worker so it can reuse its implementation context.