# Habits View Styling Guide

This is the source-of-truth for current habits-card visual behavior (cards, tiles, ring, history, banner).  
It documents what the UI does today so future changes can be made safely.

## 1) Visual Language

### Tone semantics
- `neutral`: unresolved/unreported/default.
- `warning`: positive progress in-progress (not resolved yet).
- `success`: goal satisfied / safe resolved.
- `error`: goal violated / failed resolved.

### Core tokens
- Success fill: `--journal-green-bg`
- Warning fill: `--journal-yellow-bg` / `--habit-pill-warning-bg`
- Error fill: `--journal-red-bg`
- Neutral fill/track: `--habit-tile-neutral-bg`, `--ui-border`
- Ring overflow (at-least >100%): `--habit-ring-success-overflow`
- Ring text (resolved): `--habit-mark-success`, `--habit-mark-error`

## 2) Outcome Resolution Rules

Resolution drives card status, ring text color, and collapsed-day coloring.

- `at-least`:
  - Success is decided immediately when `actual >= required`.
  - Failure is decided only after window closes (`end < today`) and data is decidable (`missedEntryMode !== neutral` or any report exists).
- `at-most`:
  - Failure is decided immediately when `actual > required`.
  - Success is decided only after window closes and data is decidable (`missedEntryMode !== neutral` or any report exists).
- Otherwise: unresolved.

## 3) Card-Level Status + Sections

- Card status pill is shown only for `Due today` and `Behind`.
- `Current` cards have no status pill.
- Section model:
  - `Due today` (warning)
  - `Current` (neutral)
  - `Behind` (error)
- If “Divide Into Sections” is OFF: no section headers; cards are flat in habits-manager order.
- If ON: cards are grouped into collapsible sections; order inside each section still follows habits-manager order.

## 4) Progress Ring Rules

### Ring arc
- Base arc tone:
  - success/warning/error/neutral from period state.
- Unfilled track uses neutral border-mix token.
- Overflow arc:
  - Used for `at-least` only (`overRatio > 0`), with darker green overflow token.
  - `at-most` over-limit is represented as red resolved state (no second overflow arc in current card logic).

### Ring center content
- Binary once-per-day:
  - Resolved success: green check icon.
  - Otherwise: `-` (with resolved text color if decided).
- Other habits:
  - `actual/required` text.
  - Time goals use same unit for both values (e.g. `0.5/` + `3h` on next line).
  - Numerator has no unit when denominator already carries it.
- Ring text color:
  - resolved success => success text token.
  - resolved failure => error text token.

## 5) Window Tile Rules (Daily + Cadence)

All tile interactions and tones are computed per day marker; tooltip side is always bottom.

### Interaction
- Past + current eligible days are clickable.
- Future days are non-clickable.
- “Today” tile gets primary outline ring.
- Hover lift exists for interactive tiles.

### Fill behavior (when partial-fill setting is ON)
- `at-least + count-style` (special rule): any day with progress is full green tile (not proportional).
- Other cases with numeric goal:
  - Fill is proportional `actual/required`, clamped 0..1.
  - `at-most` explicit zero report => solid green fill.
  - Over-limit `at-most` => red tone.
  - In-progress positive work (`at-least`) => warning tone.
- If Partial Fill setting is OFF:
  - Any non-zero fill becomes full fill (binary/full visual).

### Collapsed-outcome muted days
- If window outcome is already decided and a day has no progress/fill:
  - Past day becomes resolved tone (success or error).
  - Current day stays neutral.

### Long windows (> 7 markers)
- Grid uses max 7 columns.
- If row height can stay readable, show compact tiles.
- If space is too tight, auto-switch to condensed line-like markers.
- Long-window tile tooltips include date + progress summary.

## 6) Behavior Matrix (Direction × Reporting Type × Cadence)

Cadence changes layout (single-day tile vs window tiles), not the core color semantics.

### A) Binary (once-per-day)
- `at-least`:
  - Done => success.
  - Not done (reported 0 or resolved miss) => error.
  - Unreported current => neutral.
- `at-most` (avoid):
  - Not done (0) => success.
  - Did it (>0) => error.
  - Unreported unresolved => neutral.

### B) Count / Measure (daily or periodic)
- `at-least`:
  - 0 progress unresolved => neutral (or error only when resolved fail).
  - >0 but <goal => warning.
  - >=goal => success.
  - >100% keeps success; ring may show overflow arc.
- `at-most`:
  - 0 => success when explicitly reported (or when resolved by closed window rules).
  - 0<usage<=goal => warning while unresolved (or success when resolved).
  - >goal => error immediately.

## 7) History Footer Rules

- Footer title is `History`.
- Dots are color-only status:
  - success: green
  - failure: red
  - current unresolved: primary/purple
  - inactive: neutral muted
- Selected history item gets a primary ring.
- If fewer than 10 items, dots are right-aligned.
- “No history” state: count label is `No history`.

## 8) Top Banner Rules

- Left label: `Today’s Snapshot` (stacked words).
- Main stat: `Logged Today X / Y`
  - `Y` = habits scheduled today.
  - `X` = habits with any explicit report today.
- Status pills: `Due today`, `Behind` (clickable only when section divide is enabled).
- Bottom dots:
  - Up to 18 habits: one dot per habit, filled left→right by logged count.
  - Above 18: fallback to 10 connected percentage dots (floor to nearest 10%).
  - Percent tooltip shown only in fallback mode.

## 9) User Settings That Change Styling

- `Partial Fill` (default `true`): proportional tile fill vs full-fill simplification.
- `Streak Pill` (default `true`): show/hide streak badge on cards.
- `Card Footer` (default `true`): show/hide history footer.
- `Divide Into Sections` (default `false`): grouped collapsible sections vs flat grid.

