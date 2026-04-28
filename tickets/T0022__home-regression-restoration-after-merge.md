# Ticket T0022 — Home regression restoration after merge

Type: ui+api
Created: 2026-04-28 22:10

## User Summary

- A recent PR merge regressed the home page and unintentionally removed previously shipped behavior.
- Restored behavior must include the missing home interactions and visual states, not just superficial styling.
- One confirmed example is the home habit mini-card completion/error animation no longer matching the intended behavior.
- Restore the home page to the latest intended UX without throwing away the valid Nuxt/SSR/UI-system work from T0021.

## Worker Instructions

### Acceptance criteria

- [ ] Home habit mini-card completion and failure handoff animations match the pre-regression behavior, including timing, containment, and section handoff.
- [ ] Home journal card persists status selections correctly, shows the correct selected state after save/reload/navigation, and applies the correct accent/tint source.
- [ ] Home “My Story” card no longer changes columns after first paint; placement is deterministic on initial render.
- [ ] Home resurfacing card behavior matches the intended pre-regression implementation: stable media sizing, consistent card structure, restored title/text/footer treatments, and no interaction-driven layout instability.
- [ ] Home page card placement, widths, action row states, and section behavior are aligned with the intended latest UX rather than the older merged branch snapshot.
- [ ] UI: verify in Playwright MCP, headed at `1536x768`, on `/app` in both light and dark theme.
- [ ] Check dev logs after implementation and resolve any new home-related warnings/errors introduced by the restoration.

### Development Plan

- Build a regression inventory by comparing current home files against the known-good commit chain before the merge, rather than diffing blindly against `HEAD`.
- Use commit-level anchors per area, then selectively restore behavior onto the current T0021 base so SSR/data-loading improvements remain intact.
- Restore home layout orchestration in `app/pages/app/index.vue`, including deterministic card placement and correct state persistence flows.
- Restore home habit card animation and transition behavior in `app/components/home/HomeHabitsCard.vue`, using the known-good animation commits as the visual/behavioral reference.
- Restore home journal card persistence/tint logic in `app/components/home/HomeJournalCard.vue` and its supporting composable/domain paths, ensuring saved state and displayed state cannot diverge.
- Restore home resurfacing card behavior in `app/components/home/HomeResurfacingCard.vue` from the known-good stable-media and layout commits, while preserving valid T0021 performance/structure improvements where they are not regressive.
- Re-run targeted visual verification on `/app`, then inspect `dev_logs.log` and iterate until the home view is behaviorally aligned.

### Critical Notes

- Root cause is not one isolated bug. The merge brought in older snapshots of the core home files:
  - `app/pages/app/index.vue`
  - `app/components/home/HomeHabitsCard.vue`
  - `app/components/home/HomeJournalCard.vue`
  - `app/components/home/HomeResurfacingCard.vue`
  - `app/components/home/HomeAddMemoryCard.vue`
- Do **not** fix this by reverting the whole merge. T0021 also introduced useful Nuxt/data-loading/UI-standardization changes that should stay.
- Restore behavior selectively using these commit anchors:
  - Habit mini-card transition/animation lineage: `07300256c`, `dc93d3882`
  - Resurfacing stability lineage: `b7c1f1d3a`, `dc93d3882`, and the 2026-04-23 resurfacing refinement chain
  - Home journal card/status behavior lineage: `c3ac5e6fa`, `b2bb30b75`, `fcd605b40`, plus latest tint fixes
  - Home layout/header/grid orchestration lineage: `fcd605b40`, `ed40331fd`
- Treat this as a behavioral restoration task, not a textual merge-resolution task. The correct method is:
  1. identify the specific intended behavior,
  2. find the last known-good implementation,
  3. port it onto current code with the smallest clean change set.
- Pay particular attention to cases where current code preserves state in one source but renders from another. That pattern is a likely cause of several home regressions.

### Commands and Recursive Development

- Default gate: `pnpm -s gate`. If failed, ENSURE that you work on the solution till the command passes. ONLY give up if you've failed after 2 loops and share a detailed bug report.
- Optional (only if explicitly required by the ticket): `pnpm -s gate T0022 --ui-check --base-url http://127.0.0.1:31XX`

### Landing process (PR-only)

- When the user says the ticket is ready to land:
  - `./scripts/agent sync <slot>`
  - Run/keep slot dev server running (for user review): `./scripts/agent dev <slot>` (do not close dev terminal)
  - Run `pnpm -s gate` (optional quick UI check when needed: `pnpm -s gate T0022 --ui-check --base-url http://127.0.0.1:31XX`)
  - Use Playwright MCP + dev logs/console checks and iterate until resolved/accepted
  - `./scripts/agent sync <slot>` again, resolve conflicts if any, then `./scripts/agent pr <slot>`
  - Report concise summary + important updates + PR link, and ask user to review/merge
