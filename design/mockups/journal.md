# Journal — Design Notes

> Extracted design rationale for `journal.html`. General notes first, then one section per mockup screen. Mobile translation of the web Journal (`app/pages/app/journal.vue` + `JournalModal.vue`) — researched live via the running app before designing.

## General notes

### Two views replace the web's three
Desktop offers Calendar / Month Flow / Week Flow (a `useUserPreferences().journalLayout` enum) because a mouse-driven wide viewport can afford a dense grid. On mobile that's collapsed to **List** (default) and **Calendar** (secondary, icon-toggle in the header) — Month Flow and Week Flow both become redundant once List already reads as a continuous, content-first scroll. This mirrors the established simplification pattern from Today (which cut its own redundant exploration variants) and matches how native journaling apps (Day One, Apple Notes) offer exactly List ↔ Calendar.

### Single month per screen, no infinite scroll
The header's month-stepper (`‹ July 2026 ›`) scopes the whole page to one month at a time, so there's no need for sticky "JULY" section dividers or an accordion — every day row on screen belongs to the currently selected month. Desktop's "Show Entire Year" toggle and per-month accordion are dropped for mobile; jumping between months is a single tap on the chevrons (swipe-left/right on the day-row list is a reasonable native gesture to also bind to this, note for implementation).

### Mood colour is the shared status language
Journal's legacy `color` (`red`/`yellow`/`green`/`neutral`, derived from the `mood` status series: Great→green, Okay→yellow, Challenging→red) reuses the **exact same bucket tokens** as Today's habit progress fills: `--lg-done-*` (green/Great), `--lg-prog-*` (amber/Okay), `--lg-behind-*` (red/Challenging), `--lg-h-base` (neutral/no entry). This is deliberate — one colour system spans Today and Journal so users learn it once. Tag colours are separate (arbitrary swatch per tag, `--pc` custom property pattern) and never reuse the mood bucket colours.

### Full-screen compose, not split-pane
Desktop's `JournalModal` is a wide two-pane layout (core fields left, Media/Journal extension right) — impossible on a phone. Mobile uses the established **full-screen modal** shell primitive (flat ✕ / centered title+date / Done, autosave strip, keyboard-safe footer) from `shell.html`, with the Media/Journal split becoming a **segmented control** that swaps the body content instead of a side panel.

### Tags are multi-select, Status is single-select — visually distinct
Status options (`lg-st-opt`, from Today) are a single-select segmented row — picking one deselects the rest. Tags (`jl-tag-chip`) are a multi-select toggle row — any number can be active at once, each carrying its own tag colour as a left dot + tinted fill when selected. Never merge these two chip styles; the shape difference (tabs+options vs. standalone toggle chips) is what signals single- vs multi-select at a glance.

### Tag/status editing lives in a bottom sheet
Desktop edits tags/status options inline inside the popover (drag-reorder, swatch picker, rename, delete). Mobile moves this into a dedicated **bottom sheet** (reusing the `hs-sheet` shell from Today's habit-logging sheet) reached via the "+ Edit" chip. Swatch selection expands inline within the row (shown expanded for "Family" in the mockup) rather than opening yet another nested popover — keeps it to one sheet, one interaction depth.

## Screens

### Journal — List (Default)
- **◆ Row anatomy** — Each day is a `jl-day-row`: a colour-coded date badge (mood bucket bg/fg) + 2-line summary clamp + up to 2 tag pills + a 44×44 media thumbnail with a count badge (bottom-right) when `mediaCount` > 1. Empty/future days render with a dashed badge and muted italic "No entry yet" placeholder — still tappable to start an entry.
- **◆ Today is highlighted, not just another row** — the current day gets an accent-ring badge and a blue "tap to add your entry" prompt instead of the usual muted placeholder, nudging daily capture without duplicating the Today tab's own quick-capture flow.
- **◆ Single card, internal dividers** — all day rows for the month live inside one `lg-card` with 1px dividers (not one card per day) to keep the list feeling like a continuous ledger rather than a stack of disconnected tiles.

### Journal — Calendar (Month Grid)
- **◆ Native month-grid pattern** — 7-column grid, Mon-first, each cell a rounded square with the date number tinted by mood bucket (same tokens as the List badges) and a small dot for days with media. Today gets an accent ring instead of a fill so it doesn't get confused with a logged mood.
- **◆ Legend, not a filter** — the Great/Okay/Challenging colour key at the bottom is informational only (matches desktop's read-only aggregate popover); there's no tap-to-filter-by-mood interaction, consistent with the web app not offering mood filtering either.
- **◆ Tap → opens the day directly** — unlike List (which is itself the entry point), tapping any calendar cell opens the Day Entry modal straight away, since the grid has no room to preview summary text.

### Journal — Day Entry (Journal tab)
- **◆ Date stepper in the toolbar** — instead of a floating date pill (the off-pattern element removed from Today's habit modals), the toolbar centre is `‹ Friday, 10 July · 2026 ›`, letting the user page to adjacent days without leaving the modal. Same integrated-stepper convention as Today's habit-logging sheets.
- **◆ Status + Tags before the body** — both sit above the Journal/Media segmented control, always visible regardless of which tab is active, since they apply to the whole day rather than to either sub-panel.
- **◆ Compact rich-text toolbar** — a horizontally-scrollable icon row (paragraph/H1/H2/Bold/Italic/list) sits just above the text field rather than floating over the keyboard, avoiding overlap with the OS's own predictive-text bar.

### Journal — Day Entry (Media tab)
- **◆ Camera-first add row** — "Add photos or videos" leads with the device camera/library (the mobile advantage over desktop's QR-from-phone workaround, since the phone already *is* the camera). Cap communicated inline ("12 max") rather than only on error.
- **◆ 2-column masonry, natural aspect ratios** — mirrors desktop's masonry approach at mobile scale; each tile keeps its real aspect ratio (no forced squares) so photos and portrait/landscape video thumbnails sit naturally. Video tiles get a centred play glyph + duration badge (bottom-left); every tile has a persistent remove (✕) badge (top-right) since mobile has no hover state to reveal it on demand.

### Journal — Media Viewer (full screen)
- **◆ Full-bleed with minimal chrome** — black background, a soft top gradient carries the close ✕ and a `2 / 3` position counter; no persistent bottom bar, only a thin dot row. Swipe left/right pages between items (note for implementation: preload the adjacent 1–2 items like desktop's slideshow preloading, just windowed much smaller given mobile memory constraints).
- **◆ Tap-to-toggle chrome** — tapping the media (not swiping) should hide/show the top overlay and dots for an immersive view, standard native photo-viewer behaviour.

### Journal — Search
- **◆ Full-screen page, not an overlay modal** — desktop's `JournalSearchModal` is a centred overlay; mobile promotes search to its own full-screen route (back-chevron + input) since a phone keyboard already consumes half the viewport, and a centred modal would feel cramped. Opened from the List/Calendar header's search icon.
- **◆ Result rows match List's information hierarchy** — date label + snippet with the matched term `<mark>`-highlighted, no other metadata — kept intentionally sparse since this is a fast lookup tool, not a browsing surface.

### Journal — Edit Tags (bottom sheet)
- **◆ One sheet, one depth** — swatch selection expands inline within its row (no nested picker screen). Drag handle + delete (✕) sit at the row's trailing edge; "Add tag" is a dashed affordance row at the list's end, and a single primary "Done" commits, matching the `hs-primary` button convention from Today's habit sheets.
- **◆ Same sheet doubles for Status options** — swap the title to "Edit Mood Options" and the swatch grid to the same 15/24-preset palette used on desktop's `JournalSwatchPicker`; no separate mockup needed since the row/sheet anatomy is identical.
