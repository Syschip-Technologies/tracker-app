# Today — Design Notes

> Five mobile mockups for the daily capture hub and its supporting interactions. The three standalone header explorations were removed.

## Direction: Calm Daily Ledger

Today has one job: capture a mood, a habit, and a sentence quickly. The redesign keeps the established order—resurfacing, Journal, Habits, My Story—but removes the feeling of a dashboard made from equally loud cards.

The visual system now ports the web ledger tokens directly instead of maintaining a parallel mockup palette. Light mode uses the Slate-based ledger page, white card, Slate border/divider, and three-level text hierarchy from `main.css`. Dark mode switches to Neutral 900 page, Neutral 800 cards, Neutral 600 mixed borders, brighter text, and the web shadow treatment. Primary blue is reserved for navigation and actions; green, orange, and red remain semantic state colors.

## Interaction model

- Resurfacing remains first whenever present. The cards directly reuse the structure, dimensions, tone mixing, typography, metadata, quote gutters, numeral echo, celebration block, and SVG utility actions established in `mobile-resurfacing.html`.
- Journal summary and statuses autosave; the up-right action opens the full Journal entry.
- Habits retain four server buckets with live counts.
- Habit progress uses fill width for quantity and color for state.
- Boolean, duration, and count logging use a shared sheet grammar with explicit save actions.
- My Story returns to the earlier label-and-equal-actions layout, restyled in the current visual system.

## Screens

### Today — Daily Ledger

- **Header:** The earlier dark ledger header returns. Weekday and compact date are left aligned; active phases use the production layout logic on the right: long titles span the row and shorter titles pair beneath them.
- **Memory:** From Your Journey is a direct in-context port of the dedicated Journal quote-ledger design, including the Journey, view, share, and Journal source icons used by the web-rendered icon system.
- **Journal:** The summary prompt and selected statuses occupy one compact capture surface. The header uses the standard primary up-right action instead of explanatory link copy. Unset series show their label with a small plus affordance and dashed outline—never the placeholder word “Set.”
- **Habits:** The header uses the same up-right action. Filters retain all four server buckets, while habits move to a two-column progress-tile layout. Each tile keeps the color-bar fill, title/value line, and metadata line while removing checkbox chrome.
- **Story:** The earlier stacked label plus two equal actions closes the scroll without becoming another primary card.
- **Icons:** Navigation, My Story actions, resurfacing utilities, completion feedback, section actions, and sheet navigation use the same Lucide-style SVG symbol language as the web mockups.

### Today — Day Captured

- The Day captured / habits completed summary strip was removed; saved content communicates state directly without another mini-card.
- Saved Journal content and selected statuses remain visible.
- Completed habits use the production 24px rounded-square Lucide check treatment instead of rendering “Done” as text.
- The resurfaced habit milestone uses the dedicated numeral-echo composition rather than the generic media card.

### Habit Log — Boolean

- A 20px habit title, 11px goal copy, and restrained completion row correct the previous scale imbalance without exposing the internal goal type.
- Integrated date navigation supports back-logging; the forward control is disabled on Today.
- Weekly cadence bars provide context. Completion is selected in the row and confirmed with the shared primary “Save” action; Skip and Miss remain secondary.

### Habit Log — Measured

- A 30px readable value, 44px step controls, and equal quick increments support both precise and common inputs without dwarfing the sheet title. Quick options now use the same neutral outlined button language as the Boolean sheet.
- Goal progress explains the number before Save commits it.
- Add another session remains available for habits accumulated across multiple sessions.

### Habit Log — Count

- Count uses the same sheet anatomy as duration while presenting an integer value, count-specific quick additions, goal copy, progress, and a reset escape action. All drawers use the identical check-icon “Save” button.
- This prevents duration and count habits from drifting into separate visual systems.

The standalone full-screen Journey mockup was removed. This page now focuses only on the Today surface and its habit-log sheets.

## Theme parity

- **Light neutrals:** Slate 100/200 page foundation, white cards, Slate 300 mixed borders, Slate 900 headings, Slate 700 body, and Slate 500/400 metadata.
- **Dark neutrals:** Neutral 900 page, Neutral 800 cards, Neutral 600 mixed borders/dividers, Neutral 50 headings, Neutral 200 body, and Neutral 400/500 metadata.
- **Primary:** The web `--ui-primary` token drives section arrows, active filters, soft action surfaces, steppers, Save buttons, My Story icons, and active navigation.
- **Semantic:** Green means completion, orange means partial progress, and red remains reserved for behind/error states. Resurfacing keeps its content-specific blue and green tones.

## Heuristic assessment

This pass rates **9/10** against the Refactoring UI framework: hierarchy is legible in grayscale, the palette is token-driven, the header and phase context are balanced, habit density is substantially improved, and all logging modes share one proportion system. Reaching 10/10 requires interactive validation of narrow-device phase wrapping, long habit names, focus states, haptics, press-and-hold stepping, autosave failures, and destructive recovery.
