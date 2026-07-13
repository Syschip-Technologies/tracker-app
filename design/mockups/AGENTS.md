# Design Mockups — Agent Workflow

Static HTML mockup workspace for web and mobile designs. Use one HTML file per product area or flow; mobile pages can show grids of phone-sized screens, while web pages can use layouts appropriate to their target viewport.

---

## Core Rules

- All mockup files are **isolated in their own output directory** — never inside the app's source, public, or build folders.
- Mockups are **static** — no interactivity, no routing, no real data, no API calls.
- No placeholder demo buttons, "Try it" banners, or filler content. Every screen should depict a realistic, meaningful state.
- Do not commit or run the dev server as part of this workflow.

---

## File Structure

```
[output-dir]/
  shared.css      ← design tokens, phone frame, grid, controls, design-note styles
  init.js         ← synchronous <head> script: applies stored theme + phone size + header state before paint
  theme.js        ← dark/light toggle + localStorage persistence
  controls.js     ← phone size control panel + floating header toggle button
  index.html      ← navigation hub (links to all product area pages only)
  [area].html     ← one file per product area or flow
  logo.png        ← app logo asset (if available)
```

---

## Standard Page Template

Every mockup page `<head>` must include in this exact order:

```html
<link rel="stylesheet" href="shared.css" />
<script src="init.js"></script>    <!-- synchronous, no defer/async -->
<script src="theme.js"></script>   <!-- omit on always-light pages (e.g. auth/onboarding) -->
<script src="controls.js"></script>
```

Standard body structure:

```html
<div class="page-header">
  <a href="index.html" class="back-link">← All Mockups</a>
  <span class="divider">/</span>
  <h1>[Area Name]</h1>
  <span class="subtitle">[N screens · comma list of screen names]</span>
  <div id="phone-size-controls"></div>  <!-- injected by controls.js -->
</div>

<div class="mockup-grid">
  <!-- mockup cells -->
</div>
```

`controls.js` automatically injects the floating glass header-toggle button into `document.body`.

---

## Mockup Cell Structure

```html
<div class="mockup-cell">
  <div class="mockup-label">Screen Name</div>
  <div class="phone">
    <div class="status-bar">
      <span class="time">9:41</span>
      <div class="icons"><!-- signal + battery SVGs --></div>
    </div>
    <div class="screen">
      <!-- screen content -->
    </div>
  </div>
  <!-- optional: design-note -->
</div>
```

---

## Mobile Phone Frame Conventions

- **Status bar height**: `44px`. Matches the most common iOS safe-area inset and is visually proportionate for Android. Content is vertically centred; clock left, icons right.
- **Camera cutout**: `14×14px` circle, centred horizontally, at `top: 15px` (vertically centred in the 44px bar) via `::after` on `.phone`. Represents the punch-hole camera — the most universal form factor across modern Android and iPhone.
- **Screen content**: starts at `top: 44px` (set by `.screen` in shared.css).
- **Splash / full-bleed screens**: override `.screen` with `top: 0` and set the status bar to `background: transparent`.
- **Bottom safe area**: add `padding-bottom: 20px` inside `.screen` on screens with bottom nav or floating actions.
- **Status bar icon colour**: dark `fill="#0f172a"` on light screens, `fill="white"` on dark/transparent.

---

## Mobile Grid Layout

`.mockup-grid` is CSS Grid — always **3 columns**, `justify-content: space-evenly`. Column width = `var(--phone-w)`. `controls.js` keeps `gridTemplateColumns` in sync when the user resizes phones, so the 3-column lock is maintained at all sizes.

---

## Phone Size Controls & Persistence

All user settings are stored in `localStorage` and applied before first paint by `init.js` (no flash):

| Key | Value | Default |
|---|---|---|
| `phone-size` | `{ w, h }` px | `390 × 845` |
| `mockup-theme` | `"light"` \| `"dark"` | `"light"` |
| `header-visible` | `"true"` \| `"false"` | `"true"` |

Default phone size (390×845px) approximates a modern flagship phone as it appears in-hand at normal viewing distance on a 15–16" laptop. Do not hardcode sizes in HTML — always use `var(--phone-w)` and `var(--phone-h)`.

---

## Colour & Theming

- Define all semantic colours as CSS custom properties in `shared.css` (e.g. `--surface`, `--text`, `--primary`, `--border`).
- Borrow tokens directly from the app's own CSS where possible — keeps mockups visually consistent with production.
- Dark/light theming is driven by `[data-theme="dark"]` on `<html>`, toggled by `theme.js`.
- Hardcoded hex is acceptable only for fixed-palette elements (brand logo colours, gradient stops, third-party button styles).

---

## Design Notes

There are two scopes of design notes:

### Per-screen notes

Add a `<details class="design-note">` **below the `.phone`** (inside `.mockup-cell`) only when there is something a coding agent genuinely needs to know about that specific screen. **Skip entirely if nothing important to say.**

```html
<details class="design-note">
  <summary>Design Notes</summary>
  <div class="design-note-body">
    <div class="dn-section">
      <span class="dn-section-label anim">▶ Animation</span>
      <p class="dn-text">One or two sentences max.</p>
    </div>
    <div class="dn-section">
      <span class="dn-section-label ios"> iOS</span>
      <p class="dn-text">One or two sentences max.</p>
    </div>
  </div>
</details>
```

**Label types**:
- `anim` — entry/transition animations and interaction behaviours
- `ios` — iOS-specific visual differences from the Android base
- `note` — critical UI constraints or edge cases

**Content rules**:
- **Max 1–2 sentences per section.** If it needs more, it belongs in a separate spec doc.
- **UI and visual decisions only.** No backend logic, data fetching, storage, or platform API details.
- **Base mockup = Android.** Only note what is visually different on iOS.
- **Common iOS differences worth noting**: system nav bar back button replaces custom in-screen back UI on pushed routes; platform-required auth buttons (e.g. Sign in with Apple) must appear above third-party alternatives; inline back links become redundant when a nav bar provides navigation.
- If a screen is visually identical on both platforms, omit the iOS section.

### Page-level design notes

Add a `<div class="page-design-notes">` block **after the `.mockup-grid`** (outside it, at the bottom of `<body>`) when there are general notes that apply to the whole page rather than a single screen. Use this for: tap target rules, safe-area contract, haptic feedback table, platform base/iOS delta summary, shared composable contracts, and any cross-screen constraint that would otherwise repeat across every per-screen note.

```html
<div class="page-design-notes">
  <h2>[Page Name] — General Notes</h2>

  <div class="pdn-section">
    <div class="pdn-label">Section Title</div>
    <p>Notes here. Use <code>code</code> for composable names and token names.</p>
  </div>
</div>
```

**When to use**: surface pages that will be handed to worker agents building real screens — where cross-screen rules need to be stated once rather than repeated.
**When to skip**: pages that are design explorations or concept comparisons rather than implementation-ready specs.

---

## index.html (Navigation Hub)

`index.html` is a card grid linking to each product area page — no mockups of its own.

After completing a page, update its card:
- Screen count badge
- Status badge (`Planned` → `Done`)
- Description listing the actual screens included

---

## Workflow Summary

1. Read the app's existing design system / CSS tokens before starting.
2. Copy tokens into `shared.css` as CSS custom properties.
3. Build `index.html` first with all planned areas as cards (marked Planned).
4. For each product area, create `[area].html` using the standard template.
5. Inside each page, add one `.mockup-cell` per key screen, state, or flow step.
6. Add a `<details class="design-note">` only where an agent building the real screen would genuinely need guidance.
7. Add a `<div class="page-design-notes">` block after the grid for cross-screen rules when the page is implementation-ready.
8. Update the area's card in `index.html` to Done when the page is complete.
