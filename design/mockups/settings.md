# Settings – Mobile Mockup Notes

## Overview

The Settings page converts the web `OptionsModal` (split-panel: nav left / content right) into a native-feeling mobile experience. Two variants are proposed — choose one or merge ideas.

---

## Web → Mobile Mapping

| Web section | Web controls | Mobile equivalent |
|---|---|---|
| **Appearance** | Theme radio, Palette dropdown, Body Font, Title Font | Segmented control + pill dropdowns |
| **Profile** | Display Name input, Birth Date, Life Span | Stacked input cells |
| **Account** | Email (read-only), Sign Out button | Simple cell rows |
| **Views → Journal** | Default Scroll radio, Week Starts radio, Status Coloring dropdown, Tint Source dropdown, Status Groups (drag/toggle/edit) | Segmented controls + pill dropdowns + grouped status items |
| **Views → Habits** | Partial Fill toggle, Streak Pill toggle, Card Footer toggle, Divide Into Sections toggle | Toggle cells |
| **Views → My Story** | Life Progress Bar toggle, Descriptions dropdown | Toggle + pill dropdown |

---

## Variant A — Grouped Scrollable List

**Pattern:** iOS-style grouped sections on a single scrolling page. All settings visible at once; no navigation required.

**Pros:**
- Fast access — everything visible in one scroll
- No navigation depth / back button confusion
- Good for power users

**Cons:**
- Longer scroll; may feel dense if more settings are added
- Less room for sub-settings with complex UIs (e.g. Status Group editing)

**Screens shown:**
- `A1` — Full main settings page
- `A2` — Status Groups expanded inline (as a deeper expansion within the Journal section)

---

## Variant B — Drill-Down Navigation

**Pattern:** Root page shows category rows. Tapping navigates to a focused sub-screen. Mirrors iOS Settings.app navigation.

**Pros:**
- Clean root screen — no cognitive overload
- Sub-screens can go deeper without cluttering root
- Scales well if settings grow

**Cons:**
- More taps to reach a specific setting
- Need to maintain navigation state

**Screens shown:**
- `B1` — Root screen (category nav rows)
- `B2` — Appearance sub-screen
- `B3` — Journal sub-screen (includes Status Groups management)
- `B4` — Habits sub-screen
- `B5` — Profile sub-screen
- `B6` — My Story sub-screen (with life progress preview widget)

---

## Design Tokens

Uses `--s-*` token layer mirroring `--hb-*` / `--d-*` for full dark/light parity.  
All semantic colors (blue, green, red) pull from shared `--ui-primary`, `--color-*` base tokens.

## Notable Design Decisions

1. **Profile tile** — Shown prominently at top (not buried in Account tab) since it's personally relevant and helps orient the user.
2. **Segmented controls** — Preferred over dropdowns for 2–3 option radio groups; faster on mobile (no tap-to-open).
3. **Pill dropdowns** — Used where option count is high (fonts, palette, coloring mode) so screen width isn't wasted.
4. **Toggles** — Standard iOS-style for boolean preferences.
5. **Status Groups** — Complex enough to deserve their own section with drag-to-reorder handles; not collapsible in Variant B (full sub-screen gives enough room).
6. **Life Progress preview** — Added in My Story sub-screen (Variant B) so the birth date / lifespan settings feel immediately meaningful.
7. **Sign Out** — Placed in Account group with red destructive styling; no confirmation shown in mockup (would be a bottom sheet in production).
