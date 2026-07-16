# Today — Design Notes

> Five mobile mockups for the daily capture hub and its supporting interactions. The three standalone header explorations were removed.

## Direction: Calm Daily Ledger

Today has one job: capture a mood, a habit, and a sentence quickly. The redesign keeps the established order—resurfacing, Journal, Habits, My Story—but removes the feeling of a dashboard made from equally loud cards.

The visual system is neutral paper, ink, fog, and one functional blue. Green, amber, and red appear only for real state. The full date now carries the header hierarchy while the weekday becomes a compact contextual label. Phases remain a quiet contextual row rather than a second header. Rounded geometry is retained, but shadows and tinted surfaces are limited to elements that need separation or meaning.

## Interaction model

- Resurfacing remains first whenever present. The cards directly reuse the structure, dimensions, tone mixing, typography, metadata, quote gutters, numeral echo, celebration block, and SVG utility actions established in `mobile-resurfacing.html`.
- Journal summary and statuses autosave; Add details opens the full Journal entry.
- Habits retain four server buckets with live counts.
- Habit progress uses fill width for quantity and color for state.
- Boolean habits complete in one tap; measured habits require an explicit Save.
- My Story returns to the earlier label-and-equal-actions layout, restyled in the current visual system.

## Screens

### Today — Daily Ledger

- **Header:** The full date leads; the weekday is a small uppercase orientation cue. Active phases stay visible as compact dot labels.
- **Memory:** From Your Journey is a direct in-context port of the dedicated Journal quote-ledger design, including the Journey, view, share, and Journal source icons used by the web-rendered icon system.
- **Journal:** The summary prompt and selected statuses occupy one compact capture surface. Series names remain visible, and secondary details stay behind Add details.
- **Habits:** Filters are a short single row. Habits render as full-width color-bar ledger rows, with the oversized checkbox circles removed. Completion is communicated by fill, value, and a compact check next to Done.
- **Story:** The earlier stacked label plus two equal actions closes the scroll without becoming another primary card.
- **Icons:** Navigation, My Story actions, resurfacing utilities, completion feedback, and full-screen Journey actions use the same Lucide-style SVG symbol language as the web mockups; arbitrary text glyphs are avoided for interface actions.

### Today — Day Captured

- A restrained Day captured state replaces celebratory chrome. It confirms completion without changing the page structure.
- Saved Journal content and selected statuses remain visible.
- Completed habits use the same rows and progress language as the default state, now filled green with compact checked labels.
- The resurfaced habit milestone uses the dedicated numeral-echo composition rather than the generic media card.

### Habit Log — Boolean

- The bottom sheet is intentionally one-action: tap the large completion tile and dismiss automatically.
- Integrated date navigation supports back-logging; the forward control is disabled on Today.
- Weekly cadence pips provide context. Skip today and Log a miss remain secondary escape actions.

### Habit Log — Measured

- A large readable value, 50px step controls, and quick increments support both precise and common inputs.
- Goal progress explains the number before Save commits it.
- Add another session remains available for habits accumulated across multiple sessions.

### From Your Journey — Full Screen

- The shared shell leads with lookback and date, then a large media surface, full caption, source navigation, share, close, and Hide.
- This mockup represents the journal/media variant. Habit milestones and story/phase memories should keep the shell but receive content-specific bodies.

## Heuristic assessment

The previous Today implementation was functionally strong but visually dense, approximately **7/10**: repeated card headers, a large resurfacing block, and compact two-column habits competed for attention. This pass targets **9/10** through a clearer primary path, progressive disclosure, larger touch rows, state-only color, and consistent bottom-sheet behavior. Interactive validation is still needed for autosave failures, haptics, long-press acceleration, and destructive recovery.
