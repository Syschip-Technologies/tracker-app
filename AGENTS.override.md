## Project

All My Days is a digital archive for memories, journal and habit-tracking. Its an app for web, Android, and iOS. +

Stack: Nuxt 4 + Nuxt UI + Nuxthub + SQLite/Drizzle (deployed D1 for local work too). One codebase with separate web/mobile layouts or components where their UX genuinely differs. Web uses SSR where appropriate; mobile uses Capacitor.

Optimize for production simplicity, reliability, performance, and excellent UX. Prefer the simplest solution that fully satisfies the requirement and its necessary implications.

## Working rules

* Read `STRUCTURE.md` once at the start of an unfamiliar session or cross-feature task; it is a navigation map, not policy. Verify relevant paths before editing and update it only when architectural ownership, routing, or persistence boundaries change.
* Use the narrowest reliable workflow; do not use multiple tools to rediscover the same fact.
  1. Start with the request, named files/errors and the nearest analogous code. Use `rg --files`, scoped `rg` matches and bounded file reads; use targeted `git log -S/-G`, `show` or `blame` for regressions. Filter large output at source.
  2. Use `codebase-memory-mcp` only for unfamiliar or cross-layer architecture, flow and impact; use Serena once likely symbols are known for precise bodies and references. 
  3. Use `apply_patch` for targeted content edits, Serena for whole-symbol changes, and shell commands for whole-file copy, move, rename, or deletion. Before editing, identify the authoritative owner and affected callers in proportion to risk; afterwards inspect only the changed hunks and impacted contracts. Use Desktop Commander only when its non-text file or persistent-process support is genuinely useful.
* For unclear or version-sensitive library behavior, inspect local versions/types first, then use Nuxt/Nuxt UI MCP or Context7; use web search only if those are insufficient. 
* Read relevant skills only when they significantly improve a non-trivial judgment or provide expert knowledge.
* Use Playwright CLI when UI checks, interaction, screenshots or browser errors are needed. 
    - launch via `./scripts/agent pw-open <root|wN>`.
    - and use the short wrappers for control: `./scripts/agent pw <target> snapshot`
* Do not start `pnpm dev`, lint, typecheck, broad verification, or browser/Playwright verification unless the user explicitly requests it. Diagnostic commands needed to understand an active problem are fine.
* Treat pre-existing or concurrent worktree changes as valid work owned by others. Never revert, overwrite, stash, move, or temporarily edit them merely to isolate your own changes; inspect and preserve overlapping work when needed. Finish every completed turn with `./agent-commit.sh "<concise descriptive summary>"`. It is acceptable for this atomic commit to include preserved concurrent changes; separate them only through a supported non-destructive workflow. Do not use `git add` or perform ritual final status/diff checks.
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

## Frontend design

- For frontend work, read `DESIGN.md` and only the relevant `DESIGN_WEB.md` or `DESIGN_MOBILE.md` when their applicable rules are not already in context.
- Use the platform pattern index to open the canonical owner, then reuse its component, tokens, control family, and spacing before creating a variant. After implementation, apply the risk-based review policy in `DESIGN.md`; do not turn routine frontend edits into a ritual audit.
- For mobile work involving variable text, fixed geometry, dense controls, headers, sheets, or responsive layout, apply `DESIGN_MOBILE.md`'s responsive-resilience rules. Decide fitting and overflow behavior up front; do not add arbitrary breakpoints, truncation, or smaller type merely to hide an overflow.
- Treat visual requests such as “make this smaller” as desired outcomes, not permission to break responsive behavior. Adapt the implementation to preserve fitting, readability, and accessibility unless the user explicitly changes that contract.
- Do not achieve alignment by fixing or clamping a variable-text region. Use intrinsic/equal-height layout and anchor secondary content; if space is constrained, preserve the full primary label before perfect alignment.
- Follow the styling-ownership order in `DESIGN.md`; prefer existing ownership over duplicating it in local classes or CSS.
- Apply the design ratchet: when user feedback establishes a durable reusable standard, encode it minimally in the strongest shared component/token and update the relevant design document. Do not document one-off adjustments or infer acceptance from silence.
- Web and mobile share semantics but may use separate composition where touch, safe areas, keyboards, drawers, responsive density, or platform navigation genuinely differ.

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
