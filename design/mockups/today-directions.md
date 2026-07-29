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

## Direction A - Dayline

A fine vertical rail connects Journal, Habits, and My Story as one day. Small colored nodes identify each workflow while the existing card interactions remain familiar.

**Strengths:** strongest sense of continuity; clear section identities; modest implementation change.

**Risk:** the rail needs careful behavior when sections are hidden or reordered.

## Direction B - Open Canvas

Outer cards become full-width workflow bands. Journal receives a calm capture tint, habits use the largest neutral working area, and My Story closes the page with lightly outlined actions.

**Strengths:** least visually repetitive; most spacious and contemporary; removes card-inside-card appearance.

**Risk:** largest departure from the current component boundaries and therefore the highest implementation effort.

## Direction C - Pocket Ledger

The existing card model is retained, but every card uses one consistent header anatomy and a compact semantic accent. Nested controls are quieter and the cards have more deliberate visual rank.

**Strengths:** lowest implementation risk; easiest to align with the web card system; predictable at all content lengths.

**Risk:** still card-based, so spacing and surface contrast must remain disciplined to avoid returning to the current visual monotony.

## Recommendation

Start from **Direction A**. It adds a recognizable daily rhythm while preserving the current information architecture and component boundaries. Borrow Direction C's standardized card headers and restrained nested surfaces. Direction B is a useful longer-term option if the product moves toward a more native, section-based mobile composition.
