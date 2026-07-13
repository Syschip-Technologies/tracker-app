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
  shared.css      ← design tokens, phone frame, grid, header tools, floating header pill
  init.js         ← synchronous <head> script: applies stored theme + phone size + header state before paint
  theme.js        ← dark/light toggle + localStorage persistence
  controls.js     ← phone-size panel + floating header pill (collapse toggle + prev/next page nav)
  index.html      ← navigation hub (links to all product area pages only)
  [area].html     ← one file per product area or flow
  [area].md       ← design notes for [area].html (general notes + one section per mockup)
  logo.png        ← app logo asset (if available)
```

**Design notes live in Markdown, not in the HTML.** Each `[area].html` has a sibling `[area].md`. Do not embed `<details class="design-note">` or `<div class="page-design-notes">` blocks in the HTML — keep the mockup files pure markup and put all guidance in the `.md`.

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
  <div class="header-tools">
    <div id="phone-size-controls"></div> <!-- built by controls.js (omit on non-phone pages) -->
    <button class="theme-toggle-btn">    <!-- omit entirely on always-light pages (e.g. auth) -->
      <div class="toggle-track"><div class="toggle-thumb"></div></div>
      <span class="toggle-icon">🌙</span>
      <span class="toggle-label">Dark</span>
    </button>
  </div>
</div>

<div class="mockup-grid">
  <!-- mockup cells -->
</div>
```

- **No `subtitle`.** The old "N screens · …" description is gone — that content belongs in the page's `.md` notes.
- **`.header-tools`** is a right-aligned cluster (`margin-left:auto`). Order: phone-size → theme toggle.
- **Theme toggle** is plain markup wired by `theme.js`. Include it on every themed page; omit it on always-light pages that don't load `theme.js` (auth/onboarding).
- `controls.js` automatically injects one element into `document.body`: the **floating glass header pill**, fixed top-right — `‹ prev-page | collapse/expand header | next-page ›` in a single pill (not three separate buttons). Keep the page's basename in the `PAGES` array in `controls.js` so prev/next resolves; a missing edge renders a disabled chevron. `.page-header` reserves `padding-right: 200px` so its own content (title, header-tools) never sits behind this pill's footprint while the header is visible.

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
</div>
```

Notes for this screen go in `[area].md` under a `### ` heading matching the `.mockup-label` — never inline in the HTML.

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

## Design Notes  (in `[area].md`, not the HTML)

Every mockup page has a sibling Markdown file — `today.html` → `today.md`. It holds **all** design guidance so the HTML stays pure markup. Structure:

```markdown
# [Area] — Design Notes

> Extracted from `[area].html`. General notes first, then one section per mockup screen.

## General notes — [Page-level heading]

### [Section title]
Cross-screen rules: tap-target sizes, safe-area contract, haptic table, autosave
contract, shared composable names, platform base/iOS deltas. One short paragraph each.

## Screens

### [Mockup label — matches the .mockup-label text exactly]
- **▶ Animation** — entry/transition/interaction behaviour. 1–2 sentences.
- **iOS** — only what is visually different from the Android base.
- **◆ Note** — a critical UI constraint or edge case.
```

**Rules**
- **General notes at the top**, then a `### ` section per mockup, in the same order the screens appear on the page. Use the exact `.mockup-label` string as the heading so a reader can map note → screen.
- **Skip a screen** entirely if it has nothing worth saying. **Skip the General section** if there are no cross-screen rules (e.g. `auth.md` has none).
- **Content = UI and visual decisions only.** No backend logic, data fetching, storage, or platform-API detail beyond composable names.
- **Base mockup = Android.** Only note what differs on iOS. Omit the iOS bullet when the screen is identical on both.
- **Keep each bullet to 1–2 sentences.** If it needs more, it belongs in a dedicated spec doc, not here.
- Common iOS deltas worth noting: system nav back button replaces custom in-screen back UI on pushed routes; platform-required auth buttons (e.g. Sign in with Apple) sit above third-party alternatives; inline back links become redundant when a nav bar provides navigation.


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
4. For each product area, create `[area].html` using the standard template (with `.header-tools`, no subtitle), and add its basename to the `PAGES` array in `controls.js`.
5. Inside each page, add one `.mockup-cell` per key screen, state, or flow step.
6. Create the sibling `[area].md` — general notes first, then a `### ` section per mockup (matching each `.mockup-label`). Only note what a coding agent genuinely needs.
7. Update the area's card in `index.html` to Done when the page is complete.
