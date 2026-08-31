# All My Days

## Project

All My Days is a digital archive for memories, journal and habit-tracking. Its an app for web, Android, and iOS. +

Stack: Nuxt 4 + Nuxt UI + Nuxthub + SQLite/Drizzle (deployed D1 for local work too). One codebase with separate web/mobile layouts or components where their UX genuinely differs. Web uses SSR where appropriate; mobile uses Capacitor.

Optimize for production simplicity, reliability, performance, and excellent UX. Prefer the simplest solution that fully satisfies the requirement and its necessary implications.

## Working rules

* Use the narrowest reliable workflow; do not use multiple tools to rediscover the same fact.
  1. Start with the request, named files/errors and the nearest analogous code. Use `rg --files`, scoped `rg` matches and bounded file reads; use targeted `git log -S/-G`, `show` or `blame` for regressions. Filter large output at source.
  2. Use `codebase-memory-mcp` only for unfamiliar or cross-layer architecture, flow and impact; use Serena once likely symbols are known for precise bodies and references. Both are navigation aids—verify consequential conclusions in current source.
  3. Use `apply_patch` for normal edits and Serena for whole-symbol changes. Before editing, identify the authoritative owner and affected callers in proportion to risk; afterwards inspect only the changed hunks and impacted contracts. Use Desktop Commander only when its non-text file or persistent-process support is genuinely useful.
* For unclear or version-sensitive library behavior, inspect local versions/types first, then use Nuxt/Nuxt UI MCP or Context7; use web search only if those are insufficient. 
* Read relevant skills only when they significantly improve a non-trivial judgment or provide expert knowledge.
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

Use this ownership order; move down it only when the earlier option cannot express the design clearly:

1. **Existing system:** inspect the nearest analogous web/mobile component and reuse its semantic tokens, Nuxt UI primitive and interaction pattern. Do not create a parallel button, card, drawer or color system.
2. **Tokens:** fonts, semantic colors, theme/palette variants, radii and other true design-system values belong in the token section of `app/assets/css/main.css`: `@theme` for Tailwind theme values and `:root`/`.dark`/palette selectors for semantic CSS variables. Reuse tokens across themes; never fix theming with a one-theme hardcoded color. Dynamic status/accent colors should normally be passed as CSS variables and combined with semantic tokens.
3. **Nuxt UI:** use Nuxt UI primitives and their props first. Put only genuinely app-wide primitive defaults in `app/app.config.ts` under `ui`; use a component's `ui` prop/slot classes for a local adjustment. Use `AppButton` for its established semantic tones and `UButton` for ordinary actions. Use a raw button only for a specialized interaction that is not a standard app action; do not rebuild Nuxt UI styling by hand.
4. **Tailwind in the template:** this is the default for component layout, spacing, typography, responsive behavior and ordinary states. Token-backed arbitrary utilities are valid. Keep state in props/data attributes/classes and keep the primitive's variant and geometry stable across active/disabled/loading states unless the design explicitly requires otherwise.
5. **Component-owned CSS:** use `<style scoped>` for selectors Tailwind expresses poorly—pseudo-elements, keyframes, complex state/descendant selectors, calculated native geometry or coordinated transitions. A substantial block may move to a colocated `feature-name.css` loaded with `<style scoped src="...">`; splitting a file alone is not a reason to create feature CSS.
6. **Unscoped feature CSS:** use only when scoping cannot reach teleported Nuxt UI content, third-party DOM or an intentionally shared feature subtree. Keep it beside the owning component, prefix every selector with a unique feature root, and avoid generic selectors. Use `!important` only for a documented framework/third-party override with no viable prop or slot API.
7. **Global CSS:** keep `main.css` to tokens, resets/base behavior, native shell and safe-area/keyboard/scrollbar geometry, and a small set of truly app-wide primitives. Do not put page- or feature-specific styling there. Third-party package CSS belongs in its owning plugin.

Web and mobile share semantic tokens and primitives, but should use separate components or scoped feature styling when touch behavior, safe areas, drawers, keyboard handling or information density genuinely differ. Prefer CSS responsive utilities over render-time browser measurements, preserve SSR/hydration safety, include focus/disabled/reduced-motion states, and verify changes across light/dark plus the supported neutral palettes. Before adding CSS, remove obsolete ownership rather than leaving competing declarations in global, feature and inline layers.
