# Icon Design - Design Notes

> Companion notes for `icon-design.html`. This first pass compares source artwork only, without surrounding controls or product UI.

## General notes - Comparison method

### Rendering
Each candidate occupies one compact row: identity, 18px and 24px source renderings, and a shared source-card header with realistic labels, metadata and actions. The SVG paths are embedded directly, so the comparison does not depend on an icon CDN or browser font.

## Comparisons

### Journey
- **Mockup** - Custom 24px rounded-stroke path used by the mobile resurfacing card.
- **Current app** - Exact `game-icons:journey` filled path used by `HomeResurfacingCard` and `MobileTodayResurfacing`.
- **Variant A - Forward Trail** - One large origin, a broad winding trail and an integrated forward arrow express movement and direction without relying on multiple small waypoints.
- **Variant B - Journey Compass** - A large compass ring and simple directional needle use a familiar navigation metaphor with a strong silhouette that remains clear at 18px.
- **Variant C - Footsteps** - The exact `lucide:footprints` mark shifts from navigation to the path already travelled, making it a semantically relevant library option with strong small-size recognition.

### Journal
- **Mockup** - Custom 24px rounded-stroke book path used for the journal source label.
- **Current app** - Exact `lucide:notebook-pen` path used by the web resurfacing card and mobile shell.
