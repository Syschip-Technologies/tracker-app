# Habits — Design Notes

> Extracted from `habits.html`. General notes first, then one section per mockup screen.

## General notes — Bringing the web Habits page to mobile

The web Habits page (`app/pages/app/habits.vue`) groups habits into four live buckets — Due Today, In Progress, Completed, Behind — and renders each as a dense `HabitSummaryCard` with a progress ring, weekly/monthly cycle tiles, and a history footer. That card is built for a wide desktop grid and doesn't compress into a single mobile column without losing readability. Mobile instead ports the same data model into a single-column **list row**, and reuses the habit-log **bottom sheet grammar already established in `today.html`** (Boolean / Measured / Count sheets) rather than re-designing logging from scratch — Today and Habits log the same entries and should feel identical when they do it.

- **Token system:** `--hb-*` custom properties mirror `today.html`'s `--d-*` values exactly (same slate/green/amber/red/blue mix formulas), so Habits reads as the same visual system as the Today ledger, not a parallel one.
- **Color logic, not decoration:** fills and history marks only ever use `--hb-green/amber/red` (success/warning/error) or neutral gray — never blue. Blue is reserved for navigation and primary actions app-wide (per `today.md`'s theme-parity rule), so a habit row's own status never competes visually with a real button.
- **Reused, not rebuilt:** Boolean/Measured/Count day-logging sheets are **not** duplicated here — see `today.html`'s "Habit Log — Boolean/Measured/Count" screens, which this page's rows and "Log for Today" buttons both open.

## Screens

### Habits — Zero Progress · Quiet Tracks

- **Recommended variant.** Every untouched row retains a faint progress baseline with a visible start node and goal terminus, so zero progress reads as a deliberate state rather than absent styling. Once logged, the existing semantic fill grows over this same track—no second progress language is introduced.
- The small page-level summary acknowledges the shared state once (`0 started`) instead of repeating “not started” in every row. Goal values split the current value from its target to keep the right edge useful but visually quiet.
- Non-daily cadence is a tertiary line inside that same trailing metric column (`1W`, `3D`), with no chip, icon, border, or status color. Daily cadence is omitted where the section already establishes “today”; the compact label appears identically in untouched, partial, on-track, and completed examples so the period context never has to be recalled from Habit Detail.
- **◆ Note:** the introductory line appears only while every visible habit is untouched; after the first log, normal section and row status treatments take over.

### Habits — Zero Progress · Action Lanes

- Individual rounded lanes create stronger rhythm and separation when a section contains many visually identical untouched habits. A hollow readiness marker supplies a consistent scan target beside the goal value without behaving like a checkbox or claiming completion.
- Habit icons receive a restrained primary-tinted stroke because they represent identity/action, not status; green, amber, and red remain reserved for actual progress outcomes. This variant is more tactile and inviting, but intentionally consumes slightly more vertical space than Quiet Tracks.
- Cadence uses the same restrained metric-stack treatment as Quiet Tracks. Keeping it beneath the value preserves the fixed trailing column and avoids adding badge clutter to an already richer row treatment.
- **◆ Note:** the readiness marker is informational and the whole row remains the tap target; it must not become a second quick-log control.

### Habits — Mixed Progress · Quiet Tracks

- Partial progress grows directly along the formerly empty baseline: amber for an open goal, green for an at-most habit that is safely on track, and a full green line plus endpoint/check when complete. Untouched rows keep the same faint baseline, allowing mixed states to scan without changing row geometry.
- Semantic emphasis stays concentrated in the track, current value, and icon; the row surface remains neutral. This makes Quiet Tracks the lower-load option for users with very long habit lists.

### Habits — Mixed Progress · Action Lanes

- Partial lanes gain a low-saturation semantic wash and a compact radial progress marker; completed lanes use the same restrained green surface with a filled check. Icon treatment follows the lane state so the eye can scan identity and progress together.
- This variant provides stronger reward and differentiation as progress accumulates, at the cost of more color and vertical separation. The trailing metric column uses the width required by its longest value, keeping every divider on one vertical axis. Values remain right-aligned while cadence is centered beneath them within that shared space.

### Habits — Mixed Progress · Action Lanes · Centered Metrics

- Direct comparison variant for the trailing metric treatment: lane fills, pie progress, cadence, and fixed divider position are unchanged, but both the progress value and cadence are centered inside the column to form one balanced stack.
- The original Action Lanes mockup intentionally remains right-aligned, making alignment the only variable under review between the two progress-present variants.

### Habits — List · No History / Mini Bars History / Right-Aligned Vertical History

- **Left-to-right fill replaces the ring.** Each row is its own progress surface: a translucent tone-colored wash grows from the row's left edge across its full width (`.hb-row-fill`, width = today's/current-period completion ratio), with icon, title, streak, and a trailing value (`1/4`, `1h/3h`, or a green check for a satisfied habit) layered on top. This directly follows `today.md`'s existing rule for the Today ledger — *"Habit progress uses fill width for quantity and color for state"* — so List now speaks the same visual language as Today's habit tiles instead of introducing a second progress idiom (the ring).
- Fill tone follows the same decision logic as `getHabitPeriodVisualState`/`progressDisplayForPeriod` in `habits.vue`: amber while a goal is open with partial progress, green once the current period is safely on track (e.g. an avoid-habit still under its limit) or fully met, gray/neutral before anything's been logged. A fresh `PENDING` boolean habit shows no fill at all.
- Rows are noticeably shorter than the previous pass (tighter vertical padding, a 26px icon instead of 30px, single-line values) — with the ring gone there's no tall element forcing row height, so the list itself can compress.
- **No cadence/goal caption line** (`Daily · 1 of 4 days this week`) under the title anymore — the fill width, tone, and trailing value already say "how much" and "how am I doing," so a text restatement of the same numbers was pure redundancy. Title + streak is all the identity a row needs; the goal sentence still exists, just one tap away in Habit Detail's header.
- The trailing value (`1/4`, `1h/3h`) is a single inline baseline now, not a stacked numerator-over-denominator — reads as one fraction-like unit instead of wrapping onto two lines.
- **Alignment:** `.hb-row-content` top-aligns its children (icon, title block, trailing value/check) instead of centering them. With the history strip living *under* the title, center-alignment made the trailing value float in the visual gap between the title line and the bars, matching neither. Top-aligning pins the value to the title's own baseline — the row's "headline" (title + value) now reads as one line, with any history mark sitting underneath as a clearly secondary, second line.
- **Three variants for the per-row history strip**, since removing the ring freed up room for one and each answers a different "how much chrome does this list need" question:
  - **No History** — just icon, title, meta, and value. The cleanest and shortest row; history lives one tap away in Habit Detail, so List can stay purely a status-at-a-glance screen.
  - **Mini Bars** — a compact 7-bar strip under the meta line where bar *height* still encodes magnitude and *color* encodes tone, deliberately preserving both dimensions the original (pre-redesign) history bars had — a flat color-only strip loses "how much," which mattered enough to bring back even at this small size.
  - **Right-Aligned Vertical** — the same magnitude+color bar data, rotated into a small vertical sparkline pinned to the row's trailing edge (value caption above it), rather than running under the title. Keeps the row's left side purely identity (icon/title/meta) and puts all quantitative signal in one glanceable column on the right.
  - All three keep the current day marked with a thin blue outline — the one place blue legitimately appears in the list, since it means "you are here," not a status.
  - **◆ Note:** pick one for production — they're alternate answers to the same question, not meant to ship side by side.
- Sectioned exactly like the web bucket order (Due Today → In Progress → Completed → Behind), each with a count pill in its section's tone color and a collapse chevron — `habitsSectionCollapse` is a real user preference in the web app, so mobile keeps the same affordance.
- Tapping a row opens Habit Detail; there's no separate quick-tick control on this pass — a satisfied habit's row already reads as "done" via its full green fill + check, and anything still open invites a tap through to detail/log rather than a silent one-tap toggle buried in a dense list.

### Habit Detail — Progress Tab / Chart Tab

- **Fixed header, not a hero.** `.hb-dtab-head` (title + goal sentence + the `Progress | Chart` segmented control) sits above the scroll area, outside both tabs' content — it never moves when you switch tabs, and it's the same element in both screenshots. This replaced the earlier pass where a big ring "hero" sat above the tabs on *every* screen; that made the ring feel like fixed chrome (like the header) when it's actually Progress-specific content.
- **The ring only renders inside the Progress tab's scroll content now** — it's the habit's current-period status, not its identity, so it has no business appearing on the Chart tab. This was the actual point of the fixed header: separating "always visible" (title, goal, tabs) from "tab-specific" (ring vs. chart) instead of stacking both onto every screen.
- **Progress tab** is the "what's happening right now" view: ring + streak pill, then a single current-period row using the *same* left-to-right fill + Mini-Bars treatment as the List screen (not a coincidence — tapping into a habit should feel like zooming into its own list row), followed by a plain-list "Recent Entries" of the last few periods.
- **Chart tab — rebuilt to match the real `HabitChartModal.vue`**, after actually opening it in the running app (a flat 0–100%-height column chart, which is what the first pass shipped, is not what that component looks like). The real chart has a numeric Y-axis, thin per-period bars sized to the *actual logged value* (not a normalized percentage), a dashed goal reference line, a color legend (Met / Below / Goal), range presets, and a prev/next date-range navigator with the visible range spelled out (`4 May – 6 Jul`) — the mobile version ports all of that, just condensed: a 4-tick Y-axis instead of a full numeric scale, a shorter legend, and the "Show Goal Line" / "Color Bars" power-user toggles dropped since mobile should default to the useful state rather than exposing settings for it.
- **◆ Maximizing chart space:** with the ring gone from this tab entirely, the plot area grew from 110px to 190px tall and bars widened (5px→6px, gaps 11px→14px) to use the freed vertical room — this was only possible *because* the ring moved to Progress-only; the two changes (tabs owning their own hero, bigger chart) are the same fix.
- Below the chart, a 2×2 stat grid (Current Streak, Best Streak, Goal Met %, Avg/Week) stands in for the desktop's inline stat-pill cluster (Streak/Goal Streak, Best Streak/Best Goal Streak, Goal Met %/Avg per week) — same numbers, laid out for a narrow screen instead of a horizontal pill row.
- **◆ Note — real date labels:** x-axis labels show the actual day number per bar, with the month spelled out only on the first bar and at each month boundary (`4 May`, `11`, `18`, `25`, `1 Jun`, `8`…). At the available column width, a full date on every bar would collide; day-only with month-on-change is the same compact-axis convention chart libraries use, and it's the one point on the chart where the current bar's date actually matters, so it earns being spelled out too (`6 Jul`).
- Footer actions unchanged: primary "Log for Today" + secondary edit icon, present under both tabs since logging/editing isn't tab-specific.

### Add / Edit Habit — Variant A · Single Sheet *(reference only — unchanged this round)*

- Kept exactly as previously designed: one scrollable sheet with Name, Description, Tracking Method, Goal & Cadence, once-per-day checkbox, and a collapsed Advanced Options section for missed-entry mode + dates.
- Still the recommended shape for **Edit mode** — correcting one field on an existing habit shouldn't require stepping through a wizard.

### Add Habit — Variant B · Guided Steps *(now the primary Add flow — fully fleshed out)*

Five steps, one question each, with a dot stepper + `n / 5` counter replacing the sheet title:

1. **Name & Description** — just the two text fields, large and unhurried; no back button (there's nothing before it), full-width Continue.
2. **Track Method** — the two-card Check Off / Measure choice, unchanged from the previous pass.
3. **Goal & Cadence — two content variants for the same step position**, chosen by what step 2 picked:
   - *Measured* (e.g. "Drink Water"): the big center-stage `−`/`+` stepper for the goal value, an At Least/At Most segmented control, and a cadence row.
   - *Check Off* (e.g. "Meditation"): a Do/Avoid segmented control, a "1 time every 1 day" cadence row, and the once-per-day toggle — this is where that checkbox lives for the guided flow, since it only makes sense once you're already inside the check-off branch.
   - **◆ Note:** these are genuinely different forms, not a cosmetic reskin of one screen — the wizard branches here and rejoins after.
4. **Extras & Schedule** — missed-entry mode (Neutral/Missed) and start/end dates, framed as plain step content rather than an "Advanced" disclosure (the guided flow's whole point is that nothing is hidden behind a chevron; defaults are just pre-filled so most people tap straight through).
5. **Review & Create** — a summary card (icon, name, and three plain-language confirmation lines built from whatever was picked in steps 1–4) with the final CTA swapping from "Continue →" to a check-icon "Create Habit" button. Back is still available for a last correction; there's no forward chevron since this is the end of the line.

### Manage Habits — Reorder & Archive

- Ports `HabitsManagerModal.vue`'s drag-to-reorder + archive list to mobile's edge-to-edge row convention (drag handle, icon, title, delete) — on mobile this becomes a long-press-and-drag gesture on the `ic-drag` handle.
- Archived habits sit in their own list, dimmed, with a text "Restore" action replacing the trash icon — matches the desktop manager's active/archived split (`activeHabits` / `archivedHabits`).
- "Add Habit" sits as a dashed, low-emphasis row at the very bottom rather than a header button, since this screen's primary job is reordering/cleanup, not creation.
