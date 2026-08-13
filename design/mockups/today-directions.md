# Today Visual Directions

## Problem

Without a resurfacing memory, the current Today page becomes a stack of similarly weighted dark rectangles. The page is functional, but Journal, Habits, habit entries, and My Story all use nearly the same surface treatment, so there is little hierarchy or emotional momentum.

The redesign should not add decoration for its own sake. Energy should come from clearer composition, meaningful color, and better feedback around the actions a user performs every day.

## Shared constraints

- Preserve the fast daily workflow: journal, habits, then story actions.
- Keep the compact day/date and active-phase header.
- Keep two-column habit entries and the short status labels: Due, Active, Done, Behind.
- Do not invent scores, streaks, completion percentages, or motivational claims.
- Use color semantically: cyan for journal capture, amber for habits, violet for story, blue for navigation and the active phase.
- Resurfacing remains an optional inserted card; the page must feel complete without it.
- Keep section headers and action locations consistent so the page remains predictable.

## Direction A - Chromatic Chapters

Journal, Habits, and My Story become broad semantic color chapters. Soft tonal fills and depth establish grouping without drawing borders around rounded elements.

**Strengths:** most welcoming and expressive; clear workflow identity; still compatible with the existing section components.

**Risk:** tint strength needs careful theme testing so color remains calm rather than decorative.

## Direction B - Editorial Flow

Outer cards and habit tiles largely disappear. Typography, whitespace, straight rules, and small semantic markers establish the hierarchy. The habit list reads like a compact daily ledger.

**Strengths:** lowest visual load; strongest content hierarchy; avoids card-inside-card styling almost entirely.

**Risk:** demands precise spacing and typography; likely the largest departure from current component boundaries.

## Direction C - Signal Deck

The page becomes a compact, tactile control surface. Filled segmented status controls, inset habit tiles, semantic headers, and immediate selected-state feedback emphasize repeated daily action.

**Strengths:** strongest interaction feedback; dense without becoming chaotic; lowest implementation risk.

**Risk:** still card-based, so shadows and surface contrast must remain restrained.

## Recommendation

Start from **Direction A** if the goal is to make Today feel warmer and more distinctive without changing its interaction model. Start from **Direction B** if visual calm and long-term native-mobile character matter more than implementation similarity. Direction C is the pragmatic fallback when minimizing component change is the leading constraint.
