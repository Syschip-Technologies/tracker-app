# Shell — Design Notes

> Extracted from `shell.html`. General notes first, then one section per mockup screen.

## General notes — Phase 4 Shell Contract — General Notes

### Tap Targets
All tappable elements: minimum 44×44px. Primary CTAs (Done, Log, Apply): 44px tall, full-width or ≥120px wide. Today sqircle tap zone: full bar height (62px) × 1/5 bar width. Destructive actions always last in group; separated from adjacent actions by ≥8px margin and never below 44px tall.

### Autosave Contract
Journal text, mood, and habit ticks autosave on 800ms debounce. No Save buttons on any autosave surface. Show the `save-pill` strip (Saving… → Saved → Failed) below the modal toolbar or anchored in the page header. "Done" / "×" close without prompting unless the state is Failed. Use `useOfflineCaptureQueue` for these three data types offline only.

### Safe-Area & Keyboard Layout
The app root carries `native-safe-area-root` applying env() insets. Content must never extend under the status bar or home indicator. When the software keyboard is visible, `--native-keyboard-height` drives bottom padding — use this token, never hardcoded px. Scroll content above a focused input must remain scrollable.

### Haptic Feedback (via useNativeHaptics)
Habit tick: `impact.medium`. Successful autosave: `notification.success`. Save failed: `notification.warning`. Destructive confirm: `notification.warning`. Mood / filter selection: `selection`. Today tab press: `impact.light`. Never fire haptics on passive events.

### Android Base / iOS Differences
Base mockup targets Android. iOS differences: (1) iOS nav bar back replaces in-screen back links on pushed routes. (2) Sign in with Apple above Google on auth screens (App Store rule). (3) Destructive sheet actions at the bottom of action list on iOS, not top. (4) Dynamic Island: env(safe-area-inset-top) always — never hardcode 44px. (5) Tab bar: env(safe-area-inset-bottom) pads below home indicator.

## Screens

### App Shell — Light
- **◆ Note** — No persistent top app header. Page title and search live inside each screen's scroll content. The shell only owns the status-bar inset and the tab bar + home indicator at the bottom.
- **iOS** — Tab bar sits above the home indicator; env(safe-area-inset-bottom) pads below the bar. On Dynamic Island devices status bar height increases — always use env(safe-area-inset-top), never hardcode 44px.

### App Shell — Dark
- **◆ Note** — Dark mode: surfaces use neutral-900 (#111113) and neutral-800 (#1c1c1e), borders use rgba(white, 0.08–0.1). Inactive icons: rgba(white, 0.32). Active + Today: blue-400 (#60a5fa / #3b82f6) — brighter than light-mode blue-600 so it reads on dark glass.

### Tab Bar Anatomy
- **◆ Note** — Active tab: icon + label shift to --ui-primary; 2.5px indicator line appears at the top edge of the tab slot. No background tint — the icon color change is sufficient at this density.
- **▶ Animation** — Tab switch: icon + label cross-fade to primary tint (120ms ease-out), active indicator line slides horizontally (200ms ease-out). Today sqircle: scale 0.92→1 on press, spring release. Content cross-fades in place — no page slide.

### Page Container & Headers
- **◆ Dark app header** — Every page opens with the dark brand header (theme-aware via `--lg-*`). Today shows day↔date; list pages swap the date row for a page title + inline actions. Filter context lives as accent pills below (each carries its own colour, or none). The header stays dark in both themes so it reads as one unit with the status bar.
- **◆ Cards, not full-bleed lists** — Content sits in rounded cards on the muted page surface with symmetric 9px gutters. Rows divide with inset 1px lines (`--lg-divider`) — never full-bleed dividers. Mood/status is a coloured dot using the shared status palette.

### Row Primitives
- **◆ Progress-fill row** — The core habit primitive: a neutral track whose fill grows left→right by completion, coloured by state (amber in-progress · green done + tick · red behind · plain when unlogged). ≤4 items single-column; >4 a 2-column grid.
- **◆ Status & filter chips** — Statuses are single-select segmented tabs, each exposing 5 options. Bucket filters are colour-coded chips with live counts. All from the shared status palette (`--lg-due/prog/done/behind-*`).

### Cards & Media
- **◆ Card family** — One card shell (14px radius, subtle shadow, 9px gutters) with header label + optional action. Variants: plain, **status-accent** (mood-washed) and **resurfacing** (accent tint spread across the whole card + scrollable media carousel with 1/N counter, flat ✕).
- **▶ Animation** — Media strip is a horizontal snap-carousel; counter + dots update on scroll. Card shadow lifts on press (translateY 1px).

### Bottom Sheet Overlay
- **◆ Note** — Dim: rgba(15,23,42,0.44) + 2px backdrop-blur. Sheet corner radius: 22px top only. Sheet must clear the home indicator — add env(safe-area-inset-bottom) padding below the last action.
- **iOS** — Use Capacitor's native modal presenter for full-screen sheets (system rubber-band effect). This HTML sheet is for contextual quick-action sheets only.

### Full-Screen Modal
- **◆ No Save button** — Autosave on 800ms debounce; the strip shows Saving… → Saved → Failed (tap to retry). Flat **×** left, Done right. Date is integrated into the toolbar title (not a floating pill). Statuses use the same segmented tabs + 5-option chips as Today.
- **▶ Animation** — Slides up from bottom (300ms spring). Dismiss via × or swipe-down ≥30%. Keyboard safe area driven by `useNativeKeyboardState`.

### State Patterns
- **◆ States in the card system** — Loading, feedback, empty and offline all live inside the shared card shell on the muted page. Skeletons match real content height (`--app-skeleton-*` shimmer). Feedback pills reuse the status palette (amber saving · green saved · red failed).
- **◆ Offline is safe, not error** — The offline banner uses the red status tint but reads "saved locally, will sync" — informative, not alarming. Permission prompts appear inline where the feature lives, never as modal interruptions.
