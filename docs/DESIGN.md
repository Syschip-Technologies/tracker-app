# Design System

The design standard lives in code. This file holds what code cannot: principles, cross-owner contracts, and a lookup index. Feature-specific behavior lives in an `Invariants:` comment at the top of its owning file (`git grep -n "Invariants:" -- app lib`).

## Authority and lookup

1. Explicit user direction wins.
2. Code owns implementation: tokens (`app/assets/css/main.css`), Nuxt UI defaults (`app/app.config.ts`), icons (`app/utils/appIcons.ts`), shared components.
3. This file and `Invariants:` comments own intent. If code contradicts them, treat it as a bug or an outdated rule, settle it against the user's decision, and fix the one responsible owner.
4. Otherwise follow the nearest accepted component on the same platform.

To build or change UI: find the pattern below → open its owner → read its `Invariants:` → reuse its component, tokens and spacing before creating a variant. Web and mobile share semantics but compose separately where touch, safe areas, keyboards, sheets or navigation genuinely differ (`useMobileShellRuntime()`).

## Shared contracts

- **Typography:** `font-sans` (Source Sans 3) for prose and UI; `font-display` (Outfit) for titles, dates and compact metrics; auth/launch use Outfit throughout.
- **Color:** neutral palettes may retune canvas, surface, border, field and text tones only; every surface must work in light/dark and every palette. Journal, habit, story, resurfacing, error, warning and success colors keep fixed meanings; never rely on color alone. `--app-primary-surface*` is the shared large/soft fill, `--ui-primary*` its action companion. Journal accents resolve through `app/utils/journalUi.ts` / `homeAccent.ts`; resurfacing source kind picks a fixed accent and tint (`--home-resurfacing-*`). Never reproduce their `color-mix` logic locally.
- **Accent preferences:** My Story card accents use Dots/Tint/None (default Tint) on both platforms; None keeps a distinct neutral card surface, and structure (rails, markers, editors) keeps category identity. Journal status display is a separate per-platform preference: mobile defaults to tint (dots/tint/none), web to dots (with a combined option).
- **Shape:** grouped cards use the medium radius; pills only for compact controls, tags, counters and icon actions.
- **Controls:** Nuxt UI defaults for ordinary controls. Circular checkboxes; check glyphs at most 70% of a badge. Geometry and variant never change with selected/disabled/loading/historical state.
- **Icons:** use `appIcons` keys for shared meanings: `journal` (Journal destination), `journalEntry` (long-form writing and saved entries), `memory`/`event` (memories), `phase`, `media` (media everywhere: counts, galleries, add/select), `habits`, `story`, `settings`, `more`. Keep the custom Today mark, Solar streak/backspace, Bootstrap timeline carets and user-chosen icons; other actions use Lucide, unchanged by selected/disabled state. Icon-only controls need an accessible name (enforced by lint).
- **Loading:** keep the eventual layout and never flash an empty state first. Use `USkeleton`/`.app-skeleton` only; no feature shimmer variants. A lazy modal may show one brief launcher indicator, then appear without a second entrance.
- **First paint:** SSR renders navigation, selected controls, theme/palette and typography in their final state; no post-mount measurement for essential selection.
- **Overlays:** true modal backdrops cover the viewport (including the web scrollbar gutter) without layout shift; safe outside clicks dismiss the top modal; only explicitly non-modal sheets allow interaction beneath. Close X uses error color (web unfilled, mobile soft pill; dark media viewers may use light). Never pair an X with "Not now". Finish one modal's exit before opening the next surface.
- **Destructive actions:** confirm deletion of persisted data; stronger copy when history references are removed; unsaved draft items may be removed directly. Confirmations sit above every other layer.
- **Settings:** sentence case; web/mobile parity and section ownership are in `app/utils/optionsModal.ts`.
- **Notifications:** settings expose photo previews, daily check-in, memory and habit schedules (account delivery, return and custom reminders stay internal); on mobile, permission setup comes first and disappears once granted. Habit create/edit puts Reminder in its own section (default Off; enabling suggests 20:30, every weekday) using the same control as settings; times use the account time zone (set in Account) and weekdays follow the account week start. Owners: `reminders/RemindersSettingsCard.vue`, `reminders/HabitReminderControl.vue`.

## Roles

Same role, same treatment. Tokens live in `main.css` `@theme`; `lint` warns on hard-coded type and radius (`scripts/eslint/no-arbitrary-design-values.mjs`).

Type scale (owner, 2026-10-16): type, spacing and icons are designed once, in CSS px, and do not change with screen width on phones (adapt wrapping and composition instead). The OS text-size setting scales text only: Android's WebView applies the system font size itself (its default text zoom; never set it), and iOS applies Dynamic Type through `-webkit-text-size-adjust` (`applyTextScale` in `useNativeCapabilities.ts`; WKWebView ignores Dynamic Type for px text). Never add platform- or screen-specific font sizes or zoom factors (`pageZoom`, CSS `zoom`, viewport width tricks): a size that looks wrong on one phone is first measured (OS text and display-size settings), then fixed in the shared scale for everyone. Text-bearing containers must grow with text rather than fix a height. Mobile form fields take `--mobile-field-text` (14px, the body size, so a field is never larger than its title); the one exception is iOS, where it is 16px (with a 16px floor in `main.css`) because WebKit zooms smaller fields on focus. Mobile keyboards: page content stays under the keyboard; only surfaces that rise with it (sheets, drawers, fullscreen editors and searches) keep clear of it, by padding with `--native-keyboard-inset` (CSS) or `useNativeKeyboardState().inset` (JS). Android's web view shrinks above the keyboard, so the inset is 0 there; iOS overlays the full-height web view (Keyboard resize `none`), so the inset is the keyboard height and a covered focused field is scrolled up in its own container.

| Role | Web | Mobile |
|---|---|---|
| Page title | `h1` (Outfit) | `.mobile-root-title` in the root tab header |
| Modal / card title | `text-base font-semibold text-highlighted` heading; large surfaces use the OptionsModal 64px bar | `MobileFullscreenHeader` (15px, centred); sheets match it |
| Eyebrow | `text-eyebrow uppercase text-muted`; Home card headers `text-xs font-semibold uppercase tracking-eyebrow` | `.mobile-section-label` |
| Meta / caption / counter | `text-xs text-muted` / `text-caption` / `text-micro` | 12.5px row description / `text-caption` / `text-micro` |
| Form | label `text-sm font-medium text-highlighted`, helper `text-xs text-muted`, error `text-xs text-error`; `USelect` | `MobileSettingsField`; inputs ≥16px |
| Actions | `AppButton` tones (primary, secondary, danger); `UButton` only for ghost/icon controls | footer primary: block solid `min-h-11 rounded-full` in `.mobile-surface-footer` |
| Close X (X glyph only closes/dismisses; deletes use trash) | `ui/CloseButton.vue`: error, never filled, including on hover, for dialog closes and in-card dismisses | `ui/CloseButton.vue`: dialog close = error soft pill on the right of the header (`header` on ledger headers); in-card dismiss (`kind="inline"`) = plain, no fill |
| Destructive | confirm `max-w-sm`: secondary + danger with trash icon | `MobileConfirmDialog`; row delete `.mobile-icon-button--danger` + trash |
| Card | `rounded-card` (≈2.4px web, 13px in the mobile shell), `border-default/60`; skeletons use the real shape | `rounded-card` + `--mobile-ledger-shadow`, gutter `--mobile-page-x` |
| States | dashed empty box, `UAlert` for page errors | `MobileEmptyState`, `MobileErrorState`, `USkeleton` |

## Responsive fitting

Design for the space a component receives. When content does not fit: (1) let flexible regions contract, wrap or reflow; (2) reduce optional gaps; (3) recompose; (4) use a shorter semantic format (e.g. abbreviated date); (5) truncate only secondary content available elsewhere; (6) shrink type only for bounded display metrics.

- Intrinsic layouts: text regions `min-w-0`, actions `shrink-0`, tracks `minmax(0,1fr)`, min-heights around variable text. Never fix, clamp or hide overflow to force alignment; stretch to the tallest item and anchor secondary content.
- Container queries for reusable components, viewport queries for shell structure or real height limits, JS measurement only when CSS cannot fit variable visual data.
- Narrow widths reflow; short or keyboard-visible windows keep chrome and the focused control while the owning scroll region uses the rest. Larger windows bound or recompose content rather than stretching phone layouts.
- Mobile: keep 16px inputs and 44px effective touch targets; no hover-only actions; progressive disclosure instead of smaller body text; shell/surface owners (not pages) handle tab, system-bar and keyboard clearance; outside taps dismiss the topmost overlay first and Back returns to the exact launching surface.

## Styling ownership

Use the strongest existing owner: (1) accepted component; (2) `app.config.ts`; (3) semantic token in `main.css` (`@theme` for Tailwind values, `:root`/`.dark`/palette scope for runtime values); (4) Tailwind classes or a `ui` prop; (5) scoped CSS for pseudo-elements, calculated geometry or animation; (6) prefixed unscoped CSS only for slotted/teleported/third-party DOM; (7) global CSS only for tokens, base behavior, shell geometry or app-wide primitives. Never leave competing owners. Abstract only repeated, stable structure.

## Pattern index

Web (`app/components/...`):
- Shell: `app/AppHeader.vue`, `app/SidebarShell.vue` · Buttons: Nuxt UI + `ui/AppButton.vue` (semantic tones only) · Close/dismiss X: `ui/CloseButton.vue` (both platforms)
- Home: `home/HomeJournalCard.vue`, `HomeHabitsCard.vue`, `HomeResurfacingCard.vue`
- Journal: `journal/JournalCard.vue`, `JournalModal.vue`, `MonthFlowRows.vue`, `WeekFlowRow.vue`, `MonthAccordionHeader.vue`
- Habits: `habits/HabitSummaryCard.vue`, `HabitDayModal.vue`, `AddHabitModal.vue`, `HabitsManagerModal.vue`, `HabitChartModal.vue`
- Story: `story/StoryCanvas.vue`, `StoryRightPanel.vue`, `EventModal.vue`, `PhaseModal.vue`; setup `story/setup/StoryInitialSetup.vue`, `LifeSetupFlow.vue` (first-run page `pages/app/welcome.vue`)
- Settings/forms: `app/OptionsModal.vue` (label/control grids stack when narrow; sentence-like groups wrap); sections composed once for web and mobile use `app/SettingsRow.vue` (Plan and usage, Your data and account)

Mobile (`app/components/mobile/...`; preview any route with `?mobileShell=1`):
- Frame/tabs: `MobileAppShell.vue`, `MobileBottomTabs.vue` · Root tab headers: `.mobile-root-tab-header` (60px) · Secondary headers: `MobileFullscreenHeader.vue`, `.mobile-secondary-header*`
- Surfaces: `MobileFullscreenSurface.vue`, `MobileFullscreenModal.vue`, `MobileBottomSheet.vue`, `MobileScrollSurface.vue`, `MobileLedgerCard.vue` (`--mobile-ledger-*`), `.mobile-surface-footer`
- Controls: `MobileSegmentedControl.vue`, `.mobile-icon-button*` (28px, 38px in root headers; `--close`, `--plain`, `--danger`), `.mobile-date-chevron-button` (always ghost), `.mobile-vertical-chevron-button`, `MobileListRow.vue`/`MobileActionRow.vue`, `MobileConfirmDialog.vue`, `useMobileListReorder.ts`, gutters `--mobile-page-x`
- Today: `today/MobileTodayJournal.vue`, `MobileTodayHabits.vue`, `MobileTodayStory.vue`, `MobileTodayResurfacing.vue` (canonical compact versions; align related sheets with them)
- Journal: `journal/MobileJournalView.vue`, `MobileJournalEntryModal.vue`, `MobileJournalPickerSheets.vue`; flow in `app/pages/app/journal.vue`
- Habits: `habits/MobileHabitRow.vue`, `MobileHabitDetail.vue`, `MobileHabitCreateFlow.vue`, `MobileHabitsManager.vue`
- Story: `story/MobileStoryTimeline.vue`, `MobileStoryDetail.vue`, `MobileStoryEditor.vue`
- States: `MobileEmptyState.vue`, `MobileErrorState.vue`, `MobileConfirmDialog.vue`
- Feedback: no success toasts in the mobile shell (owner): confirmations go through `useConfirmationToast` (web only); downloads show `MobileDownloadConfirmation.vue`; errors and warnings still toast
- Settings: `settings/MobileSettingsControlRow.vue`, `MobileSettingsField.vue`; toasts centered in the mobile shell

Public site (dark only, `.marketing` tokens in `main.css`): shell `layouts/landing.vue` (Compare menu `landing/LandingCompareMenu.vue`); legal `legal/LegalDocument.vue`, `LegalSection.vue`; comparisons and guides `marketing/MarketingArticle.vue` (app colours and icons `lib/marketing/brands.ts`, every app icon on one tile `MarketingAppIcon.vue`, table `MarketingTable.vue`, worked example `MarketingExample.vue`, All My Days panel `MarketingPanel.vue`); landing composition stays scoped in `pages/index.vue`, pricing in `pages/pricing.vue`.

Shared: auth `auth/AuthShell.vue`; dates `ui/DatePopoverPicker.vue`, `DateCalendarPanel.vue`; media `media/MediaUploadProgress.vue`, `mobile/MobileMediaGridHeader.vue`; examples `example/ExampleGuide.vue`, `mobile/MobileExampleGuide.vue`; account data `account/AccountDataModal.vue`; plan limits `useBillingPaywall.ts`; consent `analytics/AnalyticsConsentPrompt.vue`; beta feedback `app/FeedbackButton.vue`; exports `useStoryCardExport.ts` (credit `ui/AppExportBrand.vue`); brand: masters and every generated asset `design/brand/` (`pnpm brand:assets`; never hand-edit outputs), mark `app/Logo.vue` (full colour, never on brand blue: use a white tile), lockup `app/BrandLockup.vue` (light surfaces), recolourable wordmark `app/BrandWordmark.vue`, Today glyph `AppHomeMark.vue`, email header in `server/utils/email/templates.ts`; habit motion `app/types/habitMotion.ts`; habit statuses `lib/domain/homeHabits.ts`.

## Changing the standard

- Put a standard in the strongest code owner. Edit an `Invariants:` comment only when intended behavior changes, and this file only when a cross-owner contract changes or a new pattern owner appears. Do not record one-off tweaks, pixel adjustments or task history.
- Promote a decision only when the user asks to standardize it, keeps it as the accepted base, it gains a second use, or it fixes recurring drift. Silence is not acceptance.
- Review routine edits only for owner reuse, no duplicate styling and no theme/state regression. Do a fuller review (light/dark/palettes, real-content overflow, accessibility, platform interaction) for new patterns or shared component/token changes.
