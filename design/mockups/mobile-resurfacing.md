# Mobile Resurfacing - Design Notes

> Companion notes for `mobile-resurfacing.html`. Each source uses its selected treatment; phase memory is shown with and without media, and habit achievement compares three subtle metric effects.

## General notes - Shared mobile shell

### Header hierarchy
Keep one 45px utility row: journey glyph + **From Your Journey** on the left, icon actions on the right. Source type, lookback and source date belong in the body context row; do not stack all three as centered headings above the content.

### Date treatment
The source date and lookback use the resolved card accent at two strengths. Point-in-time memories show one date plus elapsed time; phase memories show their full period (`start - end` or `start - Present`) plus duration because a phase is not a single-day event.

### Source identity
Journal/media use blue and habit milestones use green. Story events and phase starts inherit the resolved My Story category swatch (`storyCategoryColorKey`): these examples use Work/blue and Learning/violet. Neutral is only the fallback for an item without a valid category/color assignment.

### Colour visibility
Every card receives an explicit assignment in these mockups, expressed as a visible full-card wash, border and icon/text accent. Production should pass the resolved category `colorKey` with story/phase resurfacing payloads rather than infer a source-wide tone.

### Content priority
The remembered object leads: journal words, media, event title, phase title or habit metric. Keep dates and labels secondary, cap body copy at roughly three mobile lines, and omit chip rows and footer actions so the cards end on their meaningful content.

### Shared actions
Eye/unblur, download and share remain 36px icon targets in a fixed utility row. Media opens only from the media region; the rest of the card can open its source item without a labelled footer.

### Recommendation
Use **Quote Ledger**, **Gallery First**, **Timeline Moment**, and **Chapter Opening** as the canonical family. The three Milestone Ledger effects remain under comparison; all eight screens share the same tag-free, footer-free shell, and phase endings remain excluded until they can carry meaningful boundary-specific content.

## Screens

### Journal Day - Quote Ledger
- **Selected** - Gives the user's own words the largest visual weight. Matching quotation marks sit in narrow side gutters: the text begins near the opening mark's midpoint and the closing mark overhangs the final line symmetrically without adding a separate row.
- **Data** - Uses `longText` first, then `headline`; omit the card when neither contains meaningful journal text.

### Media Day - Gallery First
- **Selected** - Media immediately answers why the card resurfaced. Use the stable 4:3 card viewport, center-crop thumbnails, and preserve uncropped media in the slideshow.
- **Interaction** - Tap or horizontal swipe in the photo region opens/navigates media; the caption remains a separate text target.

### Story Event - Timeline Moment with Media
- **Selected** - Closest to My Story's chronology and handles both brief and descriptive events without duplicating the date above the title.
- **Media** - When attached media exists, place a stable 16:9 center-cropped preview after the description, inside the timeline. Omit the media region entirely when absent; the resolved Work/blue swatch still drives the whole card.

### Phase Memory - Chapter Opening
- **Selected** - Adapts the web Chapter Card into a compact mobile hierarchy. The heavier period rail starts with one rounded end and fades toward an open present marker so it reads as duration rather than decoration.
- **Data** - The right metadata uses the phase range and duration from `storyDetails.startDate` and `endDate`; this ongoing Learning phase resolves to violet.

### Phase Memory - With Media
- **Media** - Uses the same hierarchy and period rail as the text state, adding a stable 16:9 center-cropped media region below the description. Omit this region without media; open the slideshow only from the media area.
- **Constraint** - Keep the card range independent of the media dates: the range describes the phase, while the media represents moments within it.

### Habit Achievement A - Soft Glow
- **Treatment** - Centres the glowing-star cue, habit title, metric number, and metric label in a clear vertical hierarchy. A soft radial accent wash emphasizes the number without a disc, divider, or competing container.
- **Data** - The metric and unit come from the achievement payload, with the unit label on its own line. The lower strip renders deterministic curated `longText`; do not add cadence, measurement mode, or generic explanatory copy.

### Habit Achievement B - Open Brackets
- **Treatment** - Uses two low-contrast corner brackets to frame the metric without enclosing it in another surface. The open centre keeps the number dominant and the composition airy.

### Habit Achievement C - Framed Echo
- **Treatment** - Combines B's open corner brackets with the close, solid accent-colour numeral echo. The brackets provide structure while the small diagonal echo adds depth without introducing another filled surface.
