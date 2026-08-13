# Today — Design Notes

> Extracted from `today.html`. General notes first, then one section per mockup screen.

## General notes — Today Page — General Notes

### Theming & Tokens
The Today screen is fully theme-aware. Every colour resolves from `--lg-*` custom properties defined once on `:root` and overridden under `[data-theme="dark"]` — never hardcode hex in components. The brand header stays intentionally dark in both themes (deepening in dark) so status bar + header read as one unit; page, cards, chips, and all habit status colours invert. Habit status colours map to buckets: `--lg-due-*` (blue), `--lg-prog-*` (amber), `--lg-done-*` (green), `--lg-behind-*` (red).

### Header & Phases
Date-led dark header (no greeting): **weekday sits left, full date right** on a shared baseline (day larger, date smaller, both display face). Render up to 3 active phase pills (`homePayload.activePhases`) in a wrapping row below; **each pill carries its own phase accent** (`colorKey`) as a coloured dot + subtly tinted chip, and phases with no accent render neutral. No icons — the accent dot is the identifier. Hide the row when there are none.

### Capture Speed Contract
The Today tab must let a user log a status + one habit tick + a summary sentence in under 20 seconds. Section order is resurfacing (if present, dismissable — **always the first card**) → journal → habits → My Story. Status options require a single tap — no modal. Habit ticks open a bottom sheet (not a full-screen page) and Confirm closes immediately on success.

### Statuses
Up to 4 status groups per day (Mood is always one), each with up to 5 options. On Today they live as single-select segmented tabs inside the Journal card — one group's options visible at a time, keeping vertical space fixed. A dot marks tabs already set. Statuses are **colour-oriented** (domain swatches: mood great=emerald, okay=yellow, challenging=rose): the selected **mood tints the whole Journal card** with a spread wash echoing the day's colour. Autosave: journal summary + statuses fire on 700ms debounce via `useTodayComposerAutosave`; the `save-pill` goes idle → Saving… → Saved (fades after 3s). No Save button anywhere.

### Habit Filter & Progress Fill
An always-visible, single-select filter switches the four server buckets — Due today / In progress / Completed / Behind — each colour-coded with a live count (`useHomeHabitsSummary`). Each habit cell is a neutral track that **fills proportionally to progress**: colour encodes state (amber in-progress · green complete+ticked · red behind), width encodes completion (an at-least habit at 2/4 = 50%, a measured 15/30 min = 50%, an at-most habit fills toward its cap). Layout: ≤4 habits → single-column full-width rows; >4 → 2-column grid. Completion animates the fill to 100% and ticks the box.

### Resurfacing Card
Appears when `homePayload.resurfacing` is non-null, **always as the first card**. Carries its **characteristic accent surface — a tint spread across the whole card** (broad radial centred mid-card + a gentle full-card wash, layered like `home-dashboard-card`, not a hot top band), accent per `sourceKind`: blue journal/media, amber story/phase, green habit-milestone. Constant title **"From Your Journey"**; kicker shows the lookback ("1 year ago today"); dismiss is a **flat ✕**. The media strip is a horizontal snap-carousel with a position counter (1 / N) and dots; caption clamps to 2 lines with Show more / Hide. Tapping opens the full-screen experience (which needs a bespoke body per `sourceKind`); mark-seen fires after 1800ms visible via `useHomeResurfacingSeen`.

### Tap Targets
All tappable habit rows: min 44px tall. Mood chips: min 26×44px touch zone. Boolean habit "Mark as Done" CTA: 46px tall full-width. Measured habit steppers (± buttons): 44×44px minimum. "Add Details →" extends to the full right half of the card header (not just the text label).

## Screens

### Today — Ledger (Default)
- **◆ Theme-aware** — Every surface, text, border and status colour resolves from `--lg-*` tokens that flip on `[data-theme]` — toggle the header theme switch to see light↔dark. The brand header stays intentionally dark in both themes (deepening in dark) so the status bar and header read as one unit; cards, page, chips and habit tints all invert.
- **◆ Header (redesigned)** — Greeting removed. **Weekday sits left, full date right** on a shared baseline (day larger, date smaller — both display face). Up to 3 active phase pills wrap below; each pill carries **its own phase accent** (`colorKey`) as a coloured dot + subtle tinted chip. Phases with no accent render neutral (see "Reading 2026"). Icons dropped — the accent dot is the identifier.
- **◆ Resurfacing card (always top)** — Pinned as the **first card whenever a candidate exists**. Titled **From Your Journey** (constant). Its accent tint is now **spread across the whole card** — a broad soft radial centred mid-card plus a gentle full-card wash (layered like the app's `home-dashboard-card`), rather than a hot band at the top. Accent per `sourceKind`: blue journal/media, amber story/phase, green habit-milestone. Dismiss is a **flat ✕** (no squircle). Media strip = horizontal snap-carousel with a **1 / 3** counter + dots; caption clamps to 2 lines with Show more / Hide.
- **◆ Symmetric spacing** — Inter-card gap equals card-to-edge gap (9px all round) for a balanced, symmetric grid.
- **◆ Journal status accent** — Statuses are colour-oriented in the domain (mood: great=emerald, okay=yellow, challenging=rose). The selected **mood tints the whole Journal card** with a spread wash echoing the day's colour (green here = Great). The compose field is ~2× taller by default; up to 4 status groups (Mood + 3) are single-select segmented tabs, each with its 5 options, a dot marking set tabs.
- **◆ Habits — filter + progress fill** — An always-visible filter switches buckets — Due today / In progress / Completed / Behind — each colour-coded with a live count. Each cell is a **neutral track that fills proportionally to progress**: an at-least habit at 2/4 is half-filled amber, a measured 15/30 min is 50%, a completed habit is full green and ticked, an at-most habit fills toward its cap. Colour = state (amber in-progress · green done · red behind), width = completion. ≤4 habits render as single-column rows; >4 (5 due here) switch to a 2-column grid.

### Today — Day Captured
- **◆ Captured** — Journal saved (green ✓ in header) with a **green status wash** (mood = Great); Mood + Energy set (dots on both tabs). Habits filter shows "Completed (5)" active; cells are fully-filled green with ticked checkboxes.
- **◆ Resurfacing always on top** — "From Your Journey" is pinned as the first card whenever a candidate exists — here a habit-milestone (green accent). The accent tint is spread across the whole card, not just the top. Dismiss is a flat ✕.

### Habit Modal — Boolean
- **◆ Mobile-first, one gesture** — Rebuilt for touch, not ported from desktop. The **whole tile is the target** — one tap marks today done (tile fills green, check animates, sheet auto-dismisses; haptic `impact.medium`). No Reset/Confirm footer: swipe down to cancel. "Skip today / Log a miss" cover the explicit non-completion cases.
- **◆ Date, integrated** — The off-pattern date pill is gone. A **date stepper** (‹ Today · Fri, 10 Jul ›) sits at the top of the sheet in the drawer's own type scale, letting you back-log earlier days; the forward chevron is disabled on today. Weekly cadence shows as pips (1 of 4) so the tap has visible context.

### Habit Modal — Measured
- **◆ Mobile-first numeric entry** — No desktop text field. A **large value** flanked by 54px round − / + steppers (long-press to accelerate), plus **quick-add chips** (+15m / +30m / +1h) for the common increments. The tile also opens a native time/number picker on tap. A single **Save** confirms (measured values need an explicit commit, unlike the boolean one-tap).
- **◆ Goal feedback & date** — A progress bar shows the value against the daily goal (83% of 3h, amber → turns green on reaching it), so the number has meaning. Multiple sessions log via "Add another session". Same integrated **date stepper** as the boolean sheet keeps the pattern consistent.

### From Your Journey (full screen)
- **◆ Full-screen resurfacing** — Opened from the Today "From Your Journey" card. Fully theme-aware (same `--lg-*` tokens): dark header with the constant "From Your Journey" title + share/close, kicker date, a large scrollable media carousel with a 1/3 counter, the full (un-clamped) caption, and a source CTA (**"Go to this Day →"**). An **accent wash spreads through the entire screen** (not just the top), tinted per `sourceKind`: blue journal/media, amber story/phase, green habit-milestone.
- **⚠ Per-variant custom design** — This mockup shows the **journal/media** variant only. Each resurfacing `sourceKind` (journal-day, media-day, story-event, phase-start/end, habit-milestone) needs its **own bespoke full-screen layout** — a habit milestone leads with the metric, a phase with a chapter header, a photo memory with the gallery, etc. Treat this as the shared shell; design each variant's body properly at build time (no mockups required here).
- **▶ Animation** — Media carousel: horizontal snap-scroll; the counter and dots update on scroll. Mark-seen fires after 1800ms visible via `useHomeResurfacingSeen`. "Hide this memory" fades out and advances to the next candidate.
