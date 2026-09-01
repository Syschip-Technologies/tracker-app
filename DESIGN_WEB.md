# All My Days — Web Design

Read [DESIGN.md](DESIGN.md) first. This file contains desktop and responsive-web differences only.

## Character

Web is a calm personal workspace: editorial enough to make memories feel meaningful, but operational enough for fast journaling and habit management. It can show more context than mobile without turning every fact into a card or badge.

## Canonical references

- `AppHeader.vue` and `SidebarShell.vue` own authenticated desktop chrome.
- `HomeJournalCard.vue`, `HomeHabitsCard.vue`, and `HomeResurfacingCard.vue` show the accepted dashboard hierarchy and feature accents.
- `JournalCard.vue`, `HabitSummaryCard.vue`, and the Story panels show feature-specific density; reuse their domain semantics, not necessarily every local class.
- `AppButton.vue`, Nuxt UI buttons/cards/modals, and `app.config.ts` own ordinary control families.

## Composition

- Use responsive grids to take advantage of width while keeping each reading column coherent. Set meaningful minimum column widths before adding another column.
- Keep primary work and supporting context visually distinct. Side panels and secondary cards should not compete with the active editor or timeline.
- Use bounded prose width and let data grids expand. Avoid stretching text merely because viewport space exists.
- Desktop may expose persistent controls or summaries when they improve scanning; collapse them before the content becomes cramped.
- Preserve link semantics with `NuxtLink` or Nuxt UI `to` props for ordinary navigation.

## Components and interaction

- Use `UCard` for true grouped surfaces and token-backed section backgrounds for internal grouping. Avoid nested elevated cards.
- Primary actions are rare and clear. Secondary and reversible actions use the established `AppButton` tones or Nuxt UI variants.
- Hover may reveal utility actions or add slight elevation, but all actions remain keyboard reachable and understandable without hover.
- Popovers fit short contextual selection. Use modals for protected focus or multi-step work, not ordinary navigation.
- Selected, disabled, loading, and historical states keep the same control geometry and variant family.
- Use tooltips only for unfamiliar icon-only actions; labels are preferable when space permits.

## Typography and density

- Page and major panel titles use display type; operational controls and prose use body type.
- Compact uppercase labels may identify ledger sections, but sentence-case labels remain the default.
- Desktop card body text normally begins at readable body size; tiny type is limited to metadata and dense chart axes.
- Use whitespace to separate major dashboard regions and smaller gaps inside card sections.

## Responsive and state review

- Check the intended desktop layout plus the narrowest width before the mobile shell takes over.
- Confirm long titles, large metrics, portrait and landscape media, empty sections, and loading skeletons.
- Prevent horizontal page overflow. A deliberately scrollable rail must make its boundary and purpose obvious.
- SSR output must not depend on browser measurements, current-time drift, random values, or client-only preferences before hydration.
