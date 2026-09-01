---
name: All My Days
description: A calm personal archive for daily memories, journals, and habits.
---

# Design System: All My Days

## Overview

**Creative North Star: “The Calm Daily Ledger.”**

All My Days should feel like a personal record worth returning to: composed, warm, and precise rather than clinical or decorative. The interface keeps information load low through typography, rhythm, and progressive disclosure. Color identifies action or meaning; it is not used merely to make a surface look busy.

Web and mobile share semantic tokens, type, status language, and component character. Their composition may differ when desktop density, touch behavior, safe areas, keyboards, or platform navigation require it. Read [DESIGN_WEB.md](DESIGN_WEB.md) or [DESIGN_MOBILE.md](DESIGN_MOBILE.md) for the relevant platform.

### Authority

Use the first applicable source:

1. The latest explicit user direction.
2. This document and the relevant platform supplement.
3. The nearest accepted component on that platform.
4. Shared primitives and semantic tokens in source.
5. Historical mockups for rationale only; they may describe superseded designs.

Exact values remain authoritative in `app/assets/css/main.css`, Nuxt UI defaults in `app/app.config.ts`, and component-local classes. Do not copy the full token set into documentation.

## Colors

Use semantic tokens, never a parallel palette. The neutral-palette preference may change neutral surfaces, text, and borders; it must not recolor fixed semantic meaning.

- `--ui-*` owns application canvas, text, borders, and primary interaction color.
- `--app-*` owns shared web shell, modal, selected, and action surfaces.
- `--mobile-ledger-*` owns the mobile canvas, cards, headers, fields, dividers, and text hierarchy.
- `--journal-*`, `--habit-*`, `--story-*`, and `--home-resurfacing-*` own feature semantics. Reuse analogous web tokens on mobile rather than inventing look-alikes.
- Primary blue is for navigation, selection, focus, and principal actions. Green, amber/orange, and red communicate real success, warning/progress, and error/behind states.
- Dynamic user colors enter through CSS variables and are mixed with semantic surfaces so text and borders remain theme-safe.

**The Meaning Before Color Rule.** A label, icon, shape, or position must still communicate the state when color is unavailable.

**The Palette Boundary Rule.** Neutral palettes may tune neutral UI. Resurfacing accents, user swatches, and semantic status colors remain logically stable across palettes while adapting to light and dark themes.

## Typography

Body and title families are user-configurable. The defaults are Source Sans 3 and Outfit; use `font-sans` and `font-display` or their CSS variables instead of hardcoding a family. Auth and launch surfaces intentionally use Outfit throughout.

- Display type carries page titles, card metrics, dates, and short hierarchy anchors.
- Body type carries prose, labels, form values, and dense operational content.
- Prefer weight, size, and spacing over extra color for hierarchy.
- Keep labels concise. Uppercase tracking is reserved for compact section labels and metadata, not ordinary body text.
- Use tabular numerals where changing measurements or aligned counts would otherwise shift.
- Long-form journal text uses readable line height and measure; compact UI labels use tighter leading without crowding.

## Layout

- Organize by relationship: tight spacing inside a group, clearer separation between groups.
- Reuse Tailwind’s spacing scale and established component geometry. Add a token only for a repeated semantic dimension, not a single convenient number.
- Preserve a stable hierarchy under real data: long names, large counts, empty states, media aspect ratios, and translated labels must not break the composition.
- Prefer progressive disclosure to shrinking text or showing every option at once.
- Responsive behavior should recompose content, not merely compress a desktop arrangement.
- A loading state occupies the eventual content structure; never flash an empty-state message while data is unresolved.

## Elevation & Depth

The system is tonally layered. Borders and quiet shadows separate important surfaces; neither should be added by reflex.

- Cards use palette-aware surfaces and restrained elevation from existing tokens.
- Nested content usually uses tonal contrast or dividers instead of another fully elevated card.
- Drawers and modals may use stronger separation because they change interaction context.
- Hover can lift a desktop card subtly. Mobile press feedback stays immediate and does not simulate hover.

## Shapes

- Ordinary cards and grouped content use the established small/medium rounded treatment; reuse the owning component or radius token.
- Mobile surfaces and sheets use `--mobile-surface-radius` and `--mobile-sheet-radius`.
- Fully rounded pills belong to compact controls, counters, tags, and icon actions—not large containers.
- Keep control geometry invariant across active, disabled, loading, and historical/current states. State may change tone or opacity, not the component family.
- Dividers are subtle and normally inset when rows belong to one continuous card.

## Components

### Ownership order

Use the first layer that expresses the design clearly:

1. Existing accepted component or app primitive.
2. Semantic token in `main.css` when a value has repeated meaning across themes or surfaces.
3. Nuxt UI primitive and app-wide defaults in `app.config.ts`.
4. Tailwind utilities in the component for layout, spacing, type, and ordinary states.
5. Scoped component CSS for pseudo-elements, animation, complex selectors, or calculated/native geometry.
6. Prefixed unscoped feature CSS only for teleported or third-party DOM.
7. Global CSS only for tokens, reset/base behavior, native shell geometry, and truly app-wide primitives.

Remove obsolete ownership when moving a rule. Do not leave competing global, feature, and inline declarations.

### Standardization threshold

- Create or extend a shared component when the same visual structure and behavior recur and the API is stable.
- Create a semantic token when the value has a durable role across themes, palettes, or multiple components.
- Keep incidental similarity local. Two components that merely look alike today are not automatically one abstraction.
- Use `AppButton` for its established semantic web tones and `UButton` for ordinary actions. Raw buttons are for specialized interactions whose whole surface is the control.

### Design ratchet

At the end of a frontend change, ask: **Did this establish or change a reusable standard?**

Ratchet it when the user explicitly asks to keep or standardize it, later feedback retains it as the accepted base, the same decision applies to multiple surfaces, or it fixes recurring drift. Silence after one local change is not acceptance.

Enforce an accepted standard at the strongest useful layer: shared component or Nuxt UI configuration first, semantic token second, and documentation for the durable usage rule. Update these documents minimally; do not record one-off pixel adjustments or task history.

## Do's and Don'ts

### Do

- **Do** inspect the nearest accepted component before designing a new variant.
- **Do** preserve hierarchy and alignment in loading, empty, populated, disabled, and error states.
- **Do** verify relevant token changes conceptually across light, dark, and supported neutral palettes.
- **Do** include focus, reduced-motion, keyboard, and overflow behavior appropriate to the platform.
- **Do** self-review the final diff for hierarchy, token ownership, spacing/type consistency, invariant states, responsive behavior, accessibility, and stale duplicate styling.

### Don't

- **Don't** invent one-off colors, shadows, radii, button systems, or parallel mobile/web semantics.
- **Don't** overload a screen with badges, labels, cards, or unrelated accent colors.
- **Don't** use color alone, hover alone, placeholder copy, or an icon without an accessible label to carry essential meaning.
- **Don't** add a shared abstraction for hypothetical reuse.
- **Don't** run a browser-polish loop by default. Visual verification remains user-gated and bounded.
