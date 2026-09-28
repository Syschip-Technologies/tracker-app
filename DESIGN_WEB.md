# Web Design

Read [DESIGN.md](DESIGN.md) first. For web work, find the closest pattern below and inspect its owner before creating a variant.

## Pattern index

| Pattern | Canonical owner | Contract |
| --- | --- | --- |
| Authenticated shell | `app/components/app/AppHeader.vue`, `app/components/app/SidebarShell.vue` | Own desktop chrome, navigation spacing, and content bounds. Do not recreate shell geometry in pages. |
| Ordinary buttons/cards | `app/app.config.ts`; `app/components/ui/AppButton.vue` | Use Nuxt UI for ordinary controls. Use `AppButton` only for its established semantic tones. Keep variant and dimensions stable across state. |
| Dashboard journal | `app/components/home/HomeJournalCard.vue` | Accepted journal hierarchy and status-derived accent behavior. Resolve tint through `app/utils/homeAccent.ts`; never flatten it to a palette color. |
| Dashboard habits | `app/components/home/HomeHabitsCard.vue` | Accepted compact habit summary, progress, and action hierarchy. |
| Dashboard resurfacing | `app/components/home/HomeResurfacingCard.vue` | Source accent is fixed by journal/story/phase/habit semantics. Media orientation may change composition, not semantic color. |
| Journal day card/editor | `app/components/journal/JournalCard.vue`, `app/components/journal/JournalModal.vue` | Preserve day-summary/journal/media hierarchy and shared journal swatch behavior. Search and resurfacing links open the matching overview, journal, or media panel rather than an inferred default. Embed the live today-dated first-use example in today's web calendar cell without treating it as persisted data or including it in month totals; its hover guide needs a readable width and edge-aware alignment in every layout. Opening the example remains read-only and uses the shared example notice, while its Today action opens the real entry. Writing font and web writing size apply to the complete long-form entry. Writing size spans 10–24px with a 16px default; use 1.6 line spacing for the web editor. Keep the font menu as one plain list ordered body, title, then other families, and size both typography triggers exactly from their longest label. |
| Journal month/list layout | `app/components/journal/MonthFlowRows.vue`, `app/components/journal/WeekFlowRow.vue`, `app/components/journal/MonthAccordionHeader.vue` | Reuse established calendar/list grouping, loading structure, and month disclosure behavior. |
| Journal status UI | `app/utils/journalUi.ts`, `app/utils/homeAccent.ts` | Use shared dot, outline, selected, radial modal, and card-tint resolvers. |
| Habit summary | `app/components/habits/HabitSummaryCard.vue` | Canonical desktop summary density and semantic progress states. |
| First-use examples | `app/components/example/ExampleGuide.vue`; Journal, Habits, Story, and resurfacing owners | Preserve each feature's web placement and reveal behavior, while the shared guide mirrors mobile's concise title/subtext hierarchy and divided right action column. Let that column fit its widest action and give every action the same width without stretching a lone action vertically. Use the relevant create action above a compact Hide action; a preview that already provides exploration may show only Hide. |
| Habit log/edit/manage/chart | `HabitDayModal.vue`, `AddHabitModal.vue`, `HabitsManagerModal.vue`, `HabitChartModal.vue` in `app/components/habits/` | Habit creation uses the guided Details → Tracking → Goal → Schedule → Review flow. Creation advances sequentially; editing opens at Review and jumps directly to any section. Extend the existing modal/control language. |
| Story workspace | `app/components/story/StoryCanvas.vue`, `app/components/story/StoryRightPanel.vue`, story modals | Canvas is primary; supporting panels and editors remain subordinate and preserve story semantics. Timeline card category accents follow the shared Dots/Tint/None preference without recoloring structural ribbons or markers; Dots and None share the same neutral card surface. Mark true decade boundaries and one Birth boundary; Birth replaces the first partial-decade marker. Example cards may open their normal memory/phase modal, but the shared example notice and disabled mutation controls must make those modals strictly view-only. Saved event/phase editors expose the shared Story-card download preview beside Close; keep it disabled while fields or media are pending so exports never contradict canonical data. |
| Guided Story setup | `app/components/story/setup/StoryInitialSetup.vue`, `LifeSetupFlow.vue` | Show one radial setup card above the example timeline. Keep the birth-date row visible in the same composition and prefill it when known; Start, manual entry, and dismissal explicitly save it before continuing. Guided capture remains one focused Share → Review flow; proposals stay editable and selected before the single canonical commit action. Edit a proposal in a compact modal so the review list retains its geometry. |
| Authentication | `app/components/auth/AuthShell.vue`, `app/components/auth/AuthCard.vue`; `app/utils/authUi.ts`; auth slots in `app/app.config.ts` | Outfit throughout, low color load, one clear primary action, and shared semantic action/error/success styling across every auth route. |
| Settings and form rows | `app/components/app/OptionsModal.vue`, `app/components/habits/AddHabitModal.vue` | Label/control grids stack when the modal is narrow. Sentence-like control groups wrap instead of forcing horizontal overflow. |

## Web rules

- Use width to add useful context, not to stretch prose or multiply cards. Set meaningful minimum column widths before adding columns.
- Prefer responsive recomposition. Collapse persistent controls before the content becomes cramped; prevent page-level horizontal overflow.
- Hover may reveal secondary utilities, but every action remains visible or discoverable by keyboard/focus and understandable without hover.
- Use popovers for short contextual choices and modals for protected focus or multi-step work. Ordinary navigation remains `NuxtLink`/Nuxt UI `to`.
- Keep SSR output independent of browser measurements, random/current-time drift, and client-only preferences before hydration.
