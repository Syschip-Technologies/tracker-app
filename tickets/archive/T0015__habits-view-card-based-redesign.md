# Ticket T0015 — Habits view card-based redesign (semantic summary tiles)

Type: ui
Created: 2026-02-28 21:05

## User Summary

- Redesign `/app/habits` to match the new card-based design reference (no shared timeline grid).
- Keep backend/data model as-is; focus on a high-signal, low-cognitive-load UI with clear “what to do next”.
- Apply the accepted “high ROI” UX tweaks: simpler copy (avoid “window”), unified history visuals, consistent status colors, and clearer streak semantics.

## Design reference

- Image: `LLM/screenshots/Screenshot 2026-02-28 192408.png`

## Current implementation (for orientation)

- Current page is a large shared-day timeline grid with a sticky habit info column:
  - `app/pages/app/habits.vue`
- Data + progress logic already exists and should be reused:
  - Domain cadence/period logic: `lib/domain/habitProgress.ts` (`getHabitPeriodBounds`, `getHabitPeriodStatus`, `getHabitPeriodStackState`, `getHabitDayTileState`)
  - Habits API: `app/composables/useHabitsApi.ts` → `GET /api/habits`
  - Entries cache + bulk fetch: `app/composables/useHabitEntries.ts` → `POST /api/habits/entries` (supports `from`/`to`)
  - CRUD endpoints exist under `server/api/habits/*`

## Worker Instructions

### Acceptance criteria

- [ ] `/app/habits` renders as a grid/list of per-habit cards (no shared timeline row).
- [ ] The page is split into two sections: `Needs attention` and `On track` (cards sorted so urgent items are first).
- [ ] Each habit card shows, at minimum:
  - Title (with tooltip for description if present)
  - `Day streak` (🔥 + number; streak definition remains “completed days”, not cadence windows)
  - A clear status label using consistent language and colors:
    - `On track` (green), `At risk` (amber), `Behind/Missed` (red), `Not logged today` (neutral→action)
  - A “current period” progress visualization:
    - At-least goals: progress toward required (0–100%)
    - At-most goals: usage toward cap (0–100%), and “over cap” state when exceeded
  - Simple, human copy (avoid “window / evaluation window”):
    - Use “This period” phrasing + due text (`Due today`, `Due tomorrow`, `Due in X days`)
    - Show “Need X more” (at-least) or “X remaining” (at-most) when applicable
- [ ] History row is visually unified across habit types (single component, same glyph language):
  - 1-day cadence: shows last `N=14` days
  - Multi-day cadence: shows last `N=6` completed periods
  - Encodes state with consistent color mapping and does not rely on color alone (pair with subtle icon/pattern/outline differences)
  - Includes a “today / current period” anchor marker (small notch/outline) so users can orient quickly
- [ ] Works for all supported tracking modes:
  - Boolean daily + boolean count-in-period (e.g. `3× every 5 days`)
  - Measured at-least + measured at-most (including time formats and count category)
- [ ] Existing create/edit/log flows remain accessible from the redesigned view:
  - Logging today still possible (tap/click card opens the existing day modal OR provides a clear primary action)
  - Chart + edit actions remain available (can be secondary icons/menu)
- [ ] UI: Verify in Playwright MCP (headed 1536×768):
  - Open `/app/habits`, confirm both sections render, cards look correct, and interactions open the existing modals.

### Development Plan

1. Implement a new card-based layout for `/app/habits` (extracting into components is recommended).
2. Implement a shared “habit history” renderer component that supports:
   - binary state dots/blocks
   - proportional fill for measured habits (and at-most caps)
3. Define a small, deterministic “attention classifier” for each habit:
   - `Not logged today` for daily habits with no report today
   - `Behind/Missed` when the current/most-recent completed period failed
   - `At risk` when still completable but time is running out (simple heuristic is fine; tune by UX)
   - otherwise `On track`
4. Fetch entries for the minimum range needed to support:
   - current period summary for every habit
   - the history row for every habit
   Suggested approach: compute required lookback per habit from cadence bounds and request a single bulk `/api/habits/entries` with `from=minLookback` and `to=today`.
5. Polish copy and visual consistency:
   - replace any “window” language with “This period”
   - unify history glyphs + add today marker
6. Gate: run `pnpm -s gate` until green.

### Critical Notes

- Keep streak semantics unchanged but make it explicit in UI: label it `Day streak` so it doesn’t conflict with period goals.
- Status/copy recommendations (use as the new standard):
  - Prefer: `This period: 2/3 done • 1 day left` + `Need 1 more`
  - Daily missing: `Not logged today • Log by midnight`
  - At-most: `Under limit • 0.9h remaining` (and `Over limit` when exceeded)
- Color semantics should be consistent across the entire habits screen:
  - success/green = satisfied / safe
  - warning/amber = at risk / partial progress near deadline
  - error/red = missed / over limit / failed
  - neutral/gray = not due yet / no report (when `missedEntryMode=neutral`)
- Avoid long explainer paragraphs at the top of the page. If onboarding text is needed, keep it short and/or behind an info tooltip.

### Commands and Recursive Development

- Default gate: `pnpm -s gate`. If failed, ENSURE that you work on the solution till the command passes. ONLY give up if you've failed after 2 loops and share a detailed bug report.

### Landing process (PR-only)

- When the user says the ticket is ready to land:
  - `./scripts/agent sync <slot>`
  - Run/keep slot dev server running (for user review): `./scripts/agent dev <slot>` (do not close dev terminal)
  - Run `pnpm -s gate`
  - Use Playwright MCP + dev logs/console checks and iterate until resolved/accepted
  - `./scripts/agent sync <slot>` again, resolve conflicts if any, then `./scripts/agent pr <slot>`
  - Report concise summary + important updates + PR link, and ask user to review/merge

