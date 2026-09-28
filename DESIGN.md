# Design System

Use this as the shared contract for frontend work, then read only [DESIGN_WEB.md](DESIGN_WEB.md) or [DESIGN_MOBILE.md](DESIGN_MOBILE.md). The platform files are indexes to accepted implementations, not alternate design systems.

## Authority and lookup

Use the first applicable source:

1. Latest explicit user direction.
2. The relevant pattern row in these design docs.
3. The canonical component or token owner named by that row.
4. The nearest accepted component on the same platform.

Mockups and old commits are references only unless the user explicitly asks to restore them. Keep exact mutable values in source; do not create a second token catalog here.

## Shared contracts

| Concern | Contract | Canonical owner |
| --- | --- | --- |
| Typography | Use `font-sans` for prose and operational UI and `font-display` for titles, dates, and compact metrics. Defaults are Source Sans 3 and Outfit; auth and launch use Outfit throughout. | `app/assets/css/main.css` theme tokens; `app/composables/useUserPreferences.ts` |
| Responsive resilience | Preserve information and controls when available space shrinks or text enlarges. Reflow, wrap, or recompose before reducing ordinary type; do not put variable text in a fixed-height box. Critical content must not depend on truncation. | Relevant platform guide and owning component |
| Neutral themes | Theme and neutral-palette preferences may change canvas, surface, border, divider, field, and text tones. Every such surface must remain coherent in light/dark and supported palettes. | `app/assets/css/main.css` `--ui-*`, `--app-*`, `--mobile-ledger-*` families |
| Semantic color | The accepted mobile header/card-header color is the shared primary surface for large or soft fills on web and mobile; `--ui-primary` is its stronger action/accent companion. Journal, habit, story, error, warning, success, and resurfacing colors retain their fixed meanings across neutral palettes. Never rely on color alone. | `--app-primary-surface*`, `--ui-primary*`, and feature token families in `app/assets/css/main.css` |
| Journal color | Status dots, selected states, modal fills, and status-derived card accents resolve from the user swatch through the shared utilities. Do not reproduce their `color-mix` or radial logic in components. | `app/utils/journalUi.ts`; `app/utils/homeAccent.ts`; journal tokens in `app/assets/css/main.css` |
| Resurfacing color | Source kind selects a fixed semantic accent and a matching tinted surface; neutral palettes must not replace either. Web and mobile use the same source-color pathway and intensity model. | `app/utils/homeAccent.ts`; `--home-resurfacing-*` tokens |
| Exported memory cards | Story and resurfacing image exports share the same vertically centered “Made with · icon · All My Days” signature. Story export previews mirror the fixed-width file card, use thumbnails for responsive selection, and retain category-aware color, bounded crop/stretch cover layouts, and original photo media in the generated file. Story notes use a word-safe 420-character excerpt; expose its share-only editor only when the source exceeds that limit, offer the shared small/medium/large note sizes, and keep preview/export on the same draft without changing saved notes. | `AppExportBrand.vue`; `StoryShareCard.vue`; `StoryShareNotesControl.vue`; `useStoryCardExport.ts` |
| My Story card accent | The shared `Dots / Tint / None` preference controls category accents on timeline cards across web and mobile; Tint is the default. None removes category accents but retains a distinct neutral card surface/boundary. Rails, chronology markers, details, and editors keep the category identity needed for structure and context. | `storyCardAccentMode` in `lib/domain/userPreferences.ts`; Story timeline owners |
| Shape | Grouped cards use the established medium radius. Pills are for compact controls, tags, counters, and icon actions—not large containers. | `app/app.config.ts`; platform geometry tokens in `app/assets/css/main.css` |
| Controls | Use Nuxt UI defaults for ordinary controls. Checkboxes use the app-wide circular indicator treatment with clean edge spacing; their size may adapt to context. Keep check glyphs within circular selection/status badges centered and at most 70% of the badge diameter; standalone check icons are not badges. Preserve geometry and action family across availability, loading, and historical/current states. A selected-choice group may use its canonical filled treatment while keeping the same dimensions. Searchable settings selects keep the menu attached to and the same width as their trigger, with search first. | `app/app.config.ts`; `ReminderTimeZoneControl.vue`; accepted component named by the platform guide |
| Icons | Web and mobile share feature/action glyphs through `appIcons`; use the web baseline for new equivalents. Lucide Book Marked denotes the Journal feature or destination; Lucide Pen is reserved for long-form journal writing and saved long-form content. Lucide Camera denotes a memory/event, and Lucide Image denotes media everywhere, including counts, galleries, and add/select actions. Keep platform button geometry, Back/Close semantics, the custom Today mark, Solar streak/backspace, Bootstrap timeline carets, and user-selected icons. Ordinary actions use Lucide; do not replace icons merely for selected/disabled state. | `app/utils/appIcons.ts`; existing platform control owners |
| Settings copy | Use sentence case for setting sections, field labels, choices, and actions. Preserve product names, proper nouns, and acronyms. | Web/mobile settings owners named by the platform guides |
| Date picker states | Current-month future dates remain selectable unless the field has a real domain maximum. Show them with dimmed text only: quieter than ordinary current-month dates but clearer than adjacent-month dates; selection overrides the muted state. The month-selection grid spells out full month names; compact day-calendar triggers may abbreviate them on mobile. Story date editors lead with a compact, non-stretching shared popover picker and place the Day/Month specificity control to its right, wrapping the control below when space is limited; year-only specificity is not supported. | `app/components/ui/DatePopoverPicker.vue`; `StorySetupDateField.vue` |
| Destructive actions | Confirm deletion of persisted user data before applying it. Use stronger copy when deletion also removes references from history; newly added unsaved draft items may be removed directly. Confirmation dialogs own the top interaction layer and must remain above parent modals, fullscreen surfaces, nested editors, and their floating controls. | Platform confirmation primitive and feature data owner |
| Modal dismissal | True modal backdrops cover the viewport, including the web root's reserved scrollbar gutter, and intercept hover/clicks without shifting page layout; safe outside clicks dismiss the top modal, while destructive or in-progress flows may prevent dismissal. Only explicitly non-modal sheets allow interaction with the page beneath. Close X controls use error color on both platforms: web stays unfilled, including hover/press; mobile keeps the soft filled pill. Dark media viewers may use a contrast-safe light control. Do not duplicate an X with a “Not now” dismissal. When one modal leads to another surface, finish its exit before opening the next. | `app/app.config.ts` modal close slot; `.app-modal-backdrop-anchor` and `.web-close-x` in `main.css`; mobile fullscreen/sheet primitives; `useBillingPaywall.ts` |
| Story required fields | Open editors without missing-field errors, including generated proposals. Use the same concise Date / Start / End terminology on web and mobile. Memory requires Date; Phase requires Start and either End or an explicit Ongoing choice. Mark currently required date labels and do not offer a separate Clear date action. Done/Save validates without closing or saving an incomplete form, highlights missing controls, and focuses the first one. Clear highlights as fields are completed; omit repetitive visible required-field sentences while retaining accessible invalid/required semantics. Keep explanatory feedback for date conflicts and other non-obvious errors. | `EventModal.vue`; `PhaseModal.vue`; `MobileStoryEditor.vue`; `StorySetupDateField.vue`; `focusStoryInvalidField.ts` |
| Story review metadata | Proposal pills order Kind, optional Category, then Date. Date is the final segment, respects day/month precision, and uses a two-digit apostrophe year so it remains visible at mobile widths. Saved edits replace the local review item immediately while persistence continues through the owning draft flow. | `LifeSetupFlow.vue`; `formatStoryDateInputCompact()` |
| Guided Story setup eligibility | Show the setup invitation and guided-entry options only while the canonical timeline has no saved memories or phases; illustrative examples do not count. Offer Continue only when a valid active draft exists and the timeline remains empty. Apply the same rule on web and mobile. | `app/pages/app/story.vue`; `StoryInitialSetup.vue`; `MobileStoryView.vue` |
| Loading | Preserve the eventual layout while unresolved and never flash an empty state first. Use `USkeleton` (globally themed with the quiet `app-skeleton` treatment) or the same class for manual geometry; do not create feature/platform shimmer variants. A lazy modal may instead use one brief launcher indicator, but the assembled modal must then appear without replaying a second entrance. | `app/app.config.ts`; `.app-skeleton` in `app/assets/css/main.css`; owning layout |
| Media upload progress | Show upload progress inside the media workspace directly below its header, never in an item's details or writing area. Journal, memory, and phase editors share the same progress primitive; feature owners may add per-file recovery details beneath it. | `app/components/media/MediaUploadProgress.vue`; journal media panels; `StoryMediaRail.vue`; mobile media editors |
| Plan limits | Check expanding actions at their entry point and retain the user's draft when a concurrent server-side check rejects the save. Use one contextual limit surface with a clear Free alternative before showing subscription details; web and mobile use centered modals, with the mobile body scrolling inside the dialog on short screens. | `useBillingPaywall.ts`; `LimitReachedModal.vue`; `PaywallModal.vue` |
| Account time zone | Keep reminder-scheduling time zone in Account/Profile settings; Notifications owns delivery permission and schedules, not account-local time. My Story retains its separate date-display time zone. | `ReminderTimeZoneControl.vue`; platform settings owners |
| First paint | Render SSR-visible navigation, selected controls, theme/palette, and default typography in their final state. Do not depend on post-mount measurement or a movable indicator for an essential selected state. | Route-derived state; preference cookies; owning component state classes |
| Habit resolution motion | A successful log drives one calm sequence on existing progress UI: fill, brief semantic outline, then any section movement. When logging in a sheet, hold the underlying progress fill steady until the final queued save and leave transition finish, then start once. Do not add a separate completion badge: the progress state carries the result. Never trigger from mount, refresh, or historical navigation; reduced motion keeps the final semantic state without spatial effects. | `app/types/habitMotion.ts`; `HabitResolutionOutline.vue`; Today and habit-detail owners named by the platform guides |

## Styling ownership

Use the strongest existing owner that fits:

1. Existing accepted component or app primitive.
2. Nuxt UI defaults in `app/app.config.ts` for app-wide component behavior.
3. Semantic token in `main.css` for a repeated role that varies by theme/palette. Tailwind-exposed values use `@theme`; runtime semantic values use `:root`, `.dark`, or the relevant palette scope.
4. Tailwind classes or a component `ui` prop for normal local layout, spacing, type, and state.
5. Scoped component CSS for pseudo-elements, calculated geometry, complex selectors, or animation.
6. Prefixed unscoped component CSS only when the owner must reach slotted, teleported, or third-party DOM.
7. Global CSS only for tokens, base behavior, native shell geometry, or a truly app-wide primitive.

Do not leave competing ownership after moving a rule. Abstract only a repeated, stable structure or behavior; keep incidental visual similarity local.

## Design ratchet

Promote a decision when the user explicitly asks to keep/standardize it, later feedback clearly retains it as the accepted base, it gains a legitimate second use, or it fixes recurring drift. Silence after one local change is not acceptance.

Put the standard in the strongest useful owner first (shared component/config, then semantic token), and add or update one concise row in the relevant design doc only when an agent needs that usage rule to apply it correctly. Replace stale guidance; do not record task history or one-off pixel adjustments.

## Risk-based review

For routine frontend edits, inspect the changed hunks only enough to confirm the named owner was reused, no duplicate styling system was introduced, and there is no obvious theme or state regression.

Do a fuller design review only for substantial UI work, a new/reworked pattern, shared component or token changes, complex responsive/state behavior, unresolved uncertainty, or recurring visual drift. Then also check light/dark/palettes, invariant geometry, real-content overflow, accessibility, and platform interaction rules. Visual/browser verification remains user-gated.
