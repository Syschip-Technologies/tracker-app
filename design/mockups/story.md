# My Story — Mobile Mockup

Two layout variants covering all key flows of the web My Story page adapted to a mobile-first, touch-native experience.

---

## Web → Mobile Mapping

| Web element | Mobile mapping |
|---|---|
| StoryCanvas — SVG absolute-positioned timeline with alternating left/right cards | **Not replicated.** Mobile uses a scrollable vertical list (simpler, touchable, accessible). |
| StoryRightPanel — fixed 260px sidebar with active phase cards, life bar, stats, year lens, create buttons | Split across: **hero header** (active phase + add actions) + **year lens bar** (inline strip) + **year lens bottom sheet** (tapped) |
| Life progress bar (track + pin + % label + tooltip) | Compact bar in the year lens sheet; life stats (days lived / ahead) shown as subtitle |
| Year Lens section (year picker, year progress, year timeline items) | Inline lens bar shows year + progress fill; tapping opens sheet with full year timeline |
| Jump To (decade/calendar section picker) | Omitted from primary flow; accessible via ⋯ menu |
| Phase popover (searchable list, jump) | Phase list via Phases tab in Variant B, or phase marker tap on timeline in A |
| Memory popover (searchable list, jump) | Memories tab in Variant B |
| PhaseModal (create/edit) | Bottom sheet form (A6-style) |
| EventModal (create/edit memory) | Bottom sheet form (B4-style) |
| Delete confirm modal | Bottom sheet (B5) |
| Setup card (no birth date) | Full screen onboarding (A1) |

---

## Variant A — Timeline Focus

**Philosophy:** The timeline IS the product. Every interaction radiates from it.

### Screens
| Screen | Description |
|---|---|
| A1 | Birth date onboarding with illustrated timeline preview |
| A2 | Populated timeline — dark gradient hero with active phase card, year lens bar strip, scrollable timeline sections |
| A3 | FAB expanded showing Phase + Memory action buttons |
| A4 | Year Lens bottom sheet — life bar, Phases/Memories stats, year progress, up to 5 year timeline items |
| A5 | Memory detail — dark header with date/title/description/category, photo grid, phase context, edit/delete actions |
| A6 | Add Memory bottom sheet — title (focused), date chip, description, color picker, save CTA |

### Key design decisions
- **Active phase card in hero**: the most current context always visible without scrolling
- **Year lens bar as always-on scrim**: year + mini progress strip under the header; tapping opens the full sheet
- **FAB not pill buttons**: keeps timeline canvas clean; the + reveals two ghost-circle actions with labels
- **Color in timeline**: phase markers use their category color as dot border + card tint; event dots use their color only; prevents over-decoration

---

## Variant B — Navigator Shell

**Philosophy:** List-first, drill-down. Mirrors how most mobile apps present hierarchical data. Works better for browsing and search.

### Screens
| Screen | Description |
|---|---|
| B1 | Main navigator — condensed life bar in header, Phases/Memories/All toggle, section-grouped phase list with color accent bars |
| B2 | Memories tab — chronological year-grouped list with photo thumbnails |
| B3 | Phase detail drill-down — phase hero with duration badge, memories belonging to this phase, Add Memory CTA |
| B4 | Add Phase sheet — name, date range (start → ongoing), color picker, description |
| B5 | Delete confirm sheet — warning copy, keeps-memories note, danger CTA |
| B6 | Empty state — illustrated prompt with dual add actions |

### Key design decisions
- **Left accent bar on phase cards**: 3px wide bar in phase color — instantly readable, low noise
- **Toggle tabs (Phases / Memories / All)**: avoids deep drill when you want to browse all memories quickly
- **Phase detail owns its memory sub-list**: contextual — you don't need to go back to the memories tab to add a memory to a phase
- **Delete sheet preserves clarity**: explicit copy that memories survive deletion reduces anxiety

---

## Shared Design Principles

- **Color system**: `--phase-{blue,rose,emerald,amber,violet,cyan,neutral}` — mirrors the app's `storyCategoryColorKey` color families exactly. No new palette invented.
- **Dark/light parity**: all tokens use `[data-theme=dark]` overrides. Header stays dark regardless of theme (matches web behavior).
- **No SVG canvas on mobile**: the web's complex absolute-positioned canvas is a power-user experience not translatable to touch. Mobile gets a scrollable list — same data, better touch ergonomics.
- **Life bar placement**: always in the header (B) or in the year lens sheet (A). Never distracting, always reachable.
- **One FAB / clear add CTA**: mobile users expect a single clear add path. Both variants achieve this without duplicating add buttons everywhere.

---

## Tokens Used

```css
--s-bg           /* page background */
--s-paper        /* card surface */
--s-ink          /* primary text */
--s-muted        /* secondary text */
--s-faint        /* disabled / placeholder */
--s-line         /* border / divider */
--s-soft         /* input / chip background */
--s-header       /* dark gradient header */
--s-primary      /* brand blue (maps to --ui-primary) */
--s-primary-soft /* light primary wash */
--phase-violet / --phase-blue / --phase-emerald / --phase-amber / --phase-rose / --phase-cyan
```
