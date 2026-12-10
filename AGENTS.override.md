## Project

All My Days is a digital archive for memories, journal and habit-tracking. Its an app for web, Android, and iOS. +

Stack: Nuxt 4 + Nuxt UI + Nuxthub + SQLite/Drizzle (deployed D1 for local work too). One codebase with separate web/mobile layouts or components where their UX genuinely differs. Web uses SSR where appropriate; mobile uses Capacitor.

Optimize for production simplicity, reliability, performance, and excellent UX. Prefer the simplest solution that fully satisfies the requirement and its necessary implications.

## Working rules

* **⚠️ Destructive or production-affecting changes (deletes, migrations, deploys, secrets, provider settings): read the current state first and get the user's explicit approval for each step. Prefer reversible changes; when in doubt, stop and ask.**
* Read `docs/STRUCTURE.md` once at the start of an unfamiliar session or cross-feature task; it is a short orientation, not policy. Update it only when a runtime boundary or a listed owner changes. Operational docs are indexed in `docs/README.md`; read one only when its trigger applies.
* Docs: follow the writing rules in `docs/README.md` (only what code cannot hold; same commit as the behavior change; code wins on conflict). Deferred work and latent risks go in the ticket or the Keep in mind table in `tickets/README.md`, never into docs. Keep each active ticket's Status block (≤200 words) current; it is what the human reads.
* **Orca owner tasks (source of truth under Orca):** When running in Orca, raise owner tasks natively through Orca rather than editing `HUMAN_TO_DO.md`: workers ask the Lead via `orca-ide orchestration ask` (or a plain session outside Orca hands off via `orca-ide orchestration send --to bot:Lead --type handoff …`), and the Lead records them with `orca-ide bot item add | set --status needs-you --ask …`.
* Owner tasks (accounts, identity, approvals, secrets) live in one file: `HUMAN_TO_DO.md` in the root checkout. From a slot, edit `../../HUMAN_TO_DO.md`, never the slot's stale copy, and commit it with `(cd ../.. && ./agent commit "<summary>" -- HUMAN_TO_DO.md)`. Its task list (between `<!-- todo:begin -->` and `<!-- todo:end -->`) is sorted into Do now / Waiting on others / Blocked / Later / Done by `./agent todo`, and `./agent commit` re-sorts it, so never move boxes between sections by hand. One box per line under a `### Track` heading: `- [ ] [⏳|🤖] ID text · needs ID, ID · when trigger`; ⏳ = an outside party, 🤖 = an agent step, unmarked = the owner. Every box has its own ID (sub-steps add a letter, outside or agent waits a `w`: `A6b`, `B2w`); `needs` lists only box IDs, so give every prerequisite (agent milestones, tickets, decisions) its own box and the narrowest real `needs`; `when` holds a trigger that isn't a box (a `YYYY-MM-DD` date moves it to Do now that day). Separate boxes where outcomes differ (submitted vs approved). Details live below the list under the same IDs and never record status. The owner ticks boxes and writes under Notes for the agent (feedback on a step as `ID: …`); read those notes before related work and never rewrite them. Add or correct boxes when work creates or changes an owner task, tick a 🤖 box when you finish it, and run `./agent todo check` after editing; don't edit it just to track progress.
* Use the narrowest reliable workflow; do not use multiple tools to rediscover the same fact.
  1. Start with the request, named files/errors and the nearest analogous code. Use `rg --files`, scoped `rg` matches and bounded file reads; use targeted `git log -S/-G`, `show` or `blame` for regressions. Filter large output at source.
  2. For unfamiliar or cross-layer flow and impact, follow imports and callers outward from the owner named in `docs/STRUCTURE.md` with scoped `rg`.
  3. Use `apply_patch` (or the edit tool) for content edits, including whole-symbol changes, and shell commands for whole-file copy, move, rename, or deletion. Before editing, identify the authoritative owner and affected callers in proportion to risk; afterwards inspect only the changed hunks and impacted contracts.
* For unclear or version-sensitive library behavior, inspect local versions/types first, then use Nuxt/Nuxt UI MCP or Context7; use web search only if those are insufficient. 
* Read relevant skills selectively, only when they significantly improve a non-trivial judgment or provide expert knowledge.
* Use Playwright CLI (see Commands) when UI checks, interaction, screenshots or browser errors are needed.
* Do not start `pnpm dev`, lint, typecheck, broad verification, or browser/Playwright verification unless the user explicitly requests it or the ticket's Settled browser verification mode allows it. Diagnostic commands needed to understand an active problem are fine.
* Run tests only for important or large changes, keeping them to the minimal critical checks. For smaller, low-risk changes, rely on targeted code inspection rather than routine test runs. Expand testing only when specifically asked.
* Treat pre-existing or concurrent worktree changes as valid work owned by others. Never revert, overwrite, stash, move, or temporarily edit them merely to isolate your own changes; inspect and preserve overlapping work when needed. Before `./agent commit`, inspect the current slot server log for new relevant errors or warnings. Finish every completed turn with `./agent commit "<concise descriptive summary>"`; committing is enough. Do not push `dev` (it deploys preview) unless the user asks or the task needs preview/production inspection. It is acceptable for this atomic commit to include preserved concurrent changes; separate them only through a supported non-destructive workflow. Do not use `git add` or perform ritual final status/diff checks.
* Never merge directly to `dev`. When explicitly asked to land work, follow the slot/PR workflow and required landing gates.
* Dev landing uses `pnpm -s gate --dev` (installed packages vs lockfile, lint, incremental typecheck) plus already-run focused tests. No local web build: Cloudflare builds every push to `dev` and a failed build does not deploy, so report the landing as preview-pending and confirm that commit's Cloudflare build. Native packaging changes still need their native build. A requested production release follows `docs/release-standard.md` and `docs/releasing.md`; “release this” authorizes the verified PR/merge/deploy/observation sequence, never skipping blockers. Routine dev landing is not production qualification.

## Commands

Agent tooling is the shared kit in `~/projects/agent-kit` (human guide there: `HUMAN_GUIDE.md`). Always call it through these project entry points:

| Need | Command |
| --- | --- |
| Commit finished work (every completed turn) | `./agent commit "<summary>"` |
| Second opinion (see Consult an advisor) | `./agent consult ask [--advisor auto\|verifier\|sol\|astra\|hydro] <brief\|->`, `./agent consult reply <id> <msg\|->`, `./agent consult route` |
| Browser checks (only when requested) | `./agent pw-open <root\|wN> [path]`, then `./agent pw <target> snapshot` |
| Dev server (only when requested) | `./agent dev <root\|wN>` |
| Slots and landing | `./agent status`, `./agent sync <wN>`, `./agent pr <wN>` |
| Files still committed but now gitignored | `./agent untrack-ignored` (review), then `--apply` |
| D1 query / remote migrations | `node scripts/sql_helper.mjs "<SQL>" --json`, `pnpm db:migrate <preview\|production>` |
| Cloudflare changes / live provider state | `wrangler` and project scripts; read-only provider MCPs where configured (`supabase-dev`, `cloudflare-builds`, `cloudflare-observability`, `sentry`, `posthog`) |
| Anything else | `./agent --help` |

## Advisor note

* Any reply may end with a short **Advisor note** (1–2 lines): what a candid, experienced mentor watching this work would want the developer to hear. Step back from the task at hand and think ahead — where the current path is likely to lead, what is being assumed or overlooked, a better route, a consequence that hasn't surfaced yet — or anything else you judge worth saying. Be specific and direct, and disagree when warranted. Write one only when you have something genuinely worth the developer's attention.

## Consult an advisor

On "Consult", get a second opinion before deciding; you own the decision. Default (`--advisor auto`, used for plain "consult" or unprompted consults) routes to the configured verifier model (`agy-verifier` / `gemini-4-hydrogen-high`) and falls back by live subscription quota to **Sol** (`gpt-6.2-sol` via Codex) or primary `agy` (`hydro`). "Consult Sol" uses `--advisor sol` (`gpt-6.2-sol`) and "Consult Astra" uses `--advisor astra` (`gpt-6.2-astra`), both at high effort. Advisors investigate, run tests and search the web, but never change the project.

* Brief it after your own investigation: goal, context, where to look, your position, 2–5 questions; include inconvenient evidence.
* Ask with `./agent consult ask` (check current routing with `./agent consult route`); at most 3 follow-ups with `consult reply`, which keeps the session's advisor (see Commands). Calls have no time limit, so run them in the background. Transcripts go to `_ops/<advisor>/`.
* Verify its claims, then report its view, your disagreements and your decision.

Also consult unprompted when an independent view would likely change the outcome:

* a consequential or hard-to-reverse choice between viable options (architecture, data model, framework or library, security, money or data-loss paths);
* a problem that has survived two genuine fix attempts, or a root cause you cannot pin down with evidence;
* low confidence in a plan whose failure would surface late or expensively.

Not for routine work, questions the code, docs or user already settle, or in place of the user's approval. At most once per task unless asked (completion reviews are separate); continue work that doesn't depend on the answer, and say in your summary that you consulted and what changed.

## Completion review

* A Stop hook has an advisor review large or risky committed passes in the background and wakes the session with the findings; it can't be skipped. For small but tricky work, run `./agent review now --note "<what was asked and changed>"` in the background.
* Changes that can move money, alter access or lose user data: commit them, then end the turn without merging, so the Stop hook's review runs on the committed candidate. Merge only after its findings are resolved. Be thorough before committing; the review is a backstop, not the first check.
* When one lands, finish the current request first. Verify each finding against the code (the reviewed head may be behind HEAD), fix what holds with its focused check, and commit the fixes separately. Optional: one consolidated `./agent consult reply <session> -` for disputed or unclear findings, one to check consequential fixes. Destructive or provider changes, product decisions and large new scope stay with the user.
* Close with `./agent review close <id> <fix-sha>...` and report each finding as fixed, already resolved, rejected (with evidence) or deferred (with reason).

## Backend reliability

Whenever backend behavior is introduced or extended — including APIs, DB state, uploads, auth, caching, synchronization, retries, concurrency, migrations, or failure recovery — trace the affected flow end-to-end before implementing.

Explicitly consider what is relevant among:

* data/state invariants and authoritative ownership;
* callers, API/schema contracts, validation and authorization;
* atomicity, concurrency, races and ordering;
* partial failure, retries, duplicates/idempotency, rollback and cleanup;
* resource lifecycle and realistic performance/query/memory/IO concerns.

Fix the underlying system behavior, not merely the observed symptom. Prefer enforcing invariants at the strongest appropriate layer. Before finishing a risky stateful change, name the invariant and the system that can confirm it (often the provider, not local state). Bind each write to the identity and state you verified (a conditional write or atomic re-check of the same target, never a fresh re-select). Check the invariant on every path that can reach it (resume, retry, recovery, alternate providers), including failure, concurrency and time-boundary cases.

## Execution efficiency

* Minimize model turns without reducing correctness. In Code Mode, batch independent read-only searches/inspections whose inputs are already known; keep dependent or adaptive work sequential.
* Filter potentially large tool output at source: pipe through `head`, `tail` or `grep`, and never `cat` large files. Return relevant matches/errors/counts or targeted slices; save full raw output to a file when useful instead of flooding context.
* Do not repeatedly poll background processes; use long waits and do other useful independent work where possible.
* Avoid redundant discovery, repeated skill/doc reads, speculative architecture exploration, elaborate planning for straightforward work, and unrelated refactoring.

## Engineering

* Write concise, cohesive code with clear ownership and responsibilities. Reuse existing patterns/libraries when they fit; do not add abstraction for hypothetical future needs.
* For non-obvious consequential architecture/product choices, discuss with the user. Make routine implementation decisions independently.
* Keep changes scoped to the requested behavior while covering its necessary edge cases and production implications.

## Nuxt

- When changing page data, SSR render paths, routing, shared state, or plugins, follow these Nuxt rules. Only if the right pattern is unclear, check the Nuxt 4 docs via the Nuxt MCP (best practices: hydration, performance, plugins; getting started: data fetching, state management).
- Initial route/page data: use `useFetch` / `useAsyncData`. Use `$fetch` for user-triggered actions, mutations, and client-only refreshes.
- Internal navigation: use `NuxtLink` or Nuxt UI `to="..."` props. Use `navigateTo()` only for imperative navigation, redirects, or middleware.
- Hydration safety: do not put `window`, `document`, `localStorage`, `navigator`, random values, current-time values, or layout measurement directly in SSR render paths.
- Browser-only setup: put DOM-dependent listeners, timers, and third-party setup in `onMounted` with cleanup in `onBeforeUnmount` when needed.
- Shared state: use `useState` / composables / stores, not module-scope `ref()` singletons.
- Plugins and page guards: prefer composables/utilities over app plugins; keep `definePageMeta` static/pure and use route middleware or `validate` for route-level checks.

## Frontend design

- For frontend work, use `docs/DESIGN.md` (read it if not already in context): find the pattern's owner in its index, read that owner's `Invariants:` comment, and reuse its component, tokens, control family and spacing before creating a variant.
- Decide fitting and overflow up front with `docs/DESIGN.md`'s responsive fitting order. Do not add arbitrary breakpoints, truncation, or smaller type merely to hide an overflow, and never fix or clamp a variable-text region to force alignment.
- Treat visual requests such as “make this smaller” as desired outcomes, not permission to break responsive behavior, readability, or accessibility unless the user explicitly changes that contract.
- Follow the styling-ownership order in `docs/DESIGN.md`; prefer existing ownership over duplicating it in local classes or CSS.
- Standards live in code: encode a durable, user-confirmed standard in the strongest shared component/token. Update an `Invariants:` comment only when intended behavior changes, and `docs/DESIGN.md` only for a cross-owner contract or a new pattern owner. Never document one-off adjustments or infer acceptance from silence.
- Web and mobile share semantics but may compose separately where touch, safe areas, keyboards, drawers, density, or platform navigation genuinely differ.
