# Ticket T0022 — Modal edge stroke + surface pattern fix (rounded-correct)

Type: ui
Created: 2026-04-23 23:35 IST

## User Summary

- Modal visual treatment still looks like a box/frame instead of following modal corner rounding.
- Previous attempts likely styled the wrong layer (wrapper/overlay), so the stroke/fill did not clip to rounded content.
- Need a root-cause fix, not another local patch.

## Root cause to address first

Nuxt UI `UModal` has distinct layers (`overlay` and `content`). The rounded panel is the `content` layer.  
If border/background effects are applied to `overlay` (or any full-viewport/wrapper layer), visuals appear rectangular and disconnected from panel radius.

This also explains side effects seen earlier (position/open behavior drift): layout classes meant for content were mixed into cross-cutting overrides.

## Worker Instructions

### Acceptance criteria

- [ ] Any modal edge stroke/surface treatment is applied only on the rounded modal panel layer (`content`) and clips correctly to panel corners.
- [ ] No modal overlay/wrapper class introduces panel-like borders, rings, or backgrounds.
- [ ] Journal modal opening position/animation remains stable (no centering/translation regressions).
- [ ] Light theme uses a subtle panel edge treatment only if needed for contrast; dark theme does not get the same light-theme-only stroke unless explicitly intended.
- [ ] Playwright visual check (headed, 1536×768) confirms rounded-correct treatment on at least: `OptionsModal`, `HabitDayModal`, `AddHabitModal`, `HabitsManagerModal`, journal-related modal(s).

### Development Plan

1. Inspect Nuxt UI modal slot wiring (`overlay` vs `content`) and remove any global/local styling on non-panel layers that mimics a panel edge.
2. Define one canonical panel-surface pattern:
   - background token on panel surface
   - optional light-theme edge token applied on panel only
   - no overlay-frame styling
3. Normalize component-level `UModal` overrides so they do not accidentally reintroduce square-edge wrappers.
4. Verify modal geometry visually and check dev log for warnings/errors.
5. Commit atomically with a message describing modal layer-correct styling fix.

### Critical Notes

- Keep this fix structural: do not chase per-modal one-off overrides first.
- The panel must own both radius and edge treatment; if treatment is on any parent, it will look square.
- Prefer tokenized values in `app/assets/css/main.css`; avoid hardcoded duplicate color values.
- Preserve existing modal sizing behavior (`top/left/translate`, `max-h`, `overflow`) unless a clear bug requires change.

### Commands and Recursive Development

- Default gate: `pnpm -s gate`
- Optional UI quick-check (if requested): `pnpm -s gate T0022 --ui-check --base-url http://127.0.0.1:31XX`

### Landing process (PR-only)

- `./scripts/agent sync <slot>`
- Keep slot dev server running for review: `./scripts/agent dev <slot>`
- Run `pnpm -s gate` and iterate until green
- Playwright MCP visual pass on modal set above
- `./scripts/agent sync <slot>` again, resolve conflicts, then `./scripts/agent pr <slot>`
