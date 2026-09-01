# Mobile Design

Read [DESIGN.md](DESIGN.md) first. For Capacitor/mobile work, find the closest pattern below and inspect its owner before creating a variant.

## Pattern index

| Pattern | Canonical owner | Contract |
| --- | --- | --- |
| Native frame/navigation | `app/components/mobile/MobileAppShell.vue`, `app/components/mobile/MobileBottomTabs.vue` | Own safe areas, app frame, bottom navigation, and content clearance. Pages must not simulate native insets. |
| Root tab header | `app/components/mobile/journal/MobileJournalHeader.vue`, `app/components/mobile/habits/MobileHabitsHeader.vue`, `app/components/mobile/settings/MobileSettingsHeader.vue`; `.mobile-root-tab-header` in `app/assets/css/main.css` | Shared 60px content height, ledger-header tokens, border, title alignment, safe-area handling, and the same owner for loaded/loading states. |
| Page gutters | `--mobile-page-x` and native safe-area variables in `app/assets/css/main.css` | Use the shared page/sheet inset; do not hardcode substitute edge spacing. |
| Icon actions | `.mobile-icon-button*` in `app/assets/css/main.css` with `UButton` | Ordinary compact controls are 28px and root-header actions 38px, both with at least a 44px effective touch target. |
| Date navigation | `.mobile-date-chevron-button` in `app/assets/css/main.css` | Date-adjacent chevrons are ghost/transparent in every state. Disabled changes availability tone only—never variant, fill, or geometry. |
| Vertical disclosure | `.mobile-vertical-chevron-button` in `app/assets/css/main.css` | Use the shared compact circular disclosure control and stable surface treatment; do not invent per-feature colors. |
| Card surface | `app/components/mobile/MobileLedgerCard.vue`; `--mobile-ledger-*`, `--mobile-surface-radius` tokens | Use the coordinated canvas/card/header/field/border/divider/text hierarchy. Every grouped mobile surface and its loading placeholder use the shared surface radius. |
| Segmented choice | `app/components/mobile/MobileSegmentedControl.vue` | Reuse the same full-fill selected treatment for compact settings and full-width form choices; selection must not change control geometry. |
| Bottom sheet | `app/components/mobile/MobileBottomSheet.vue`; `--mobile-sheet-radius` | Use for quick selection, filtering, status/tag editing, and compact logging. It owns top border/radius, outside-dismiss capture, down gesture, keyboard bounds, and safe-area footer. |
| Parent-preserving fullscreen flow | `app/components/mobile/MobileFullscreenSurface.vue` | Use when detail/edit UI must cover but preserve the launching page and return without route/page flash. |
| Standalone fullscreen modal | `app/components/mobile/MobileFullscreenModal.vue` | Use for established standalone create/manage flows. Do not swap modal/surface ownership mid-flow. |
| Scrolling | `app/components/mobile/MobileScrollSurface.vue`; global transient-scrollbar rules in `app/assets/css/main.css` | One scroll owner per surface. A scrollbar reserves no gutter, appears only while scrollable content is actively scrolling, then disappears. |
| List row/navigation | `app/components/mobile/MobileListRow.vue`, `app/components/mobile/MobileActionRow.vue` | Pass `to` for ordinary navigation so the row renders as a Nuxt link; use button rows for actions, selection, or destructive commands. |
| Habit row | `app/components/mobile/habits/MobileHabitRow.vue` | Canonical habit identity, progress indicator, cadence metric, divider alignment, and semantic state color. Reuse it in lists/history where the same record is shown. |
| Habit detail/periods | `app/components/mobile/habits/MobileHabitDetail.vue`, `app/components/mobile/habits/MobileHabitPeriodNavigator.vue` | Preserve the launching page, date-window navigation, progress/chart structure, and return path. Align its log sheet with Today rather than forking behavior. |
| Habit create/manage | `app/components/mobile/habits/MobileHabitCreateFlow.vue`, `app/components/mobile/habits/MobileHabitsManager.vue` | Use the existing fullscreen ownership, header rhythm, step navigation, and safe-area footer. |
| Journal root/day flow | `app/components/mobile/journal/MobileJournalView.vue`, `app/components/mobile/journal/MobileJournalEntryModal.vue` | Preserve accepted list/calendar headers, day drawer/fullscreen relationship, keyboard behavior, and status-derived accents. |
| Journal calendar/list | `MobileJournalCalendarMonth.vue`, `MobileJournalDayRow.vue`, `MobileJournalMonthSummary.vue` in `app/components/mobile/journal/` | Reuse current day, loading, disclosure, metadata, row, and month-summary semantics across modes. |
| Journal status/tag sheets | `app/components/mobile/journal/MobileJournalPickerSheets.vue` | Extend the same dot/option/edit language and nested-sheet dismissal behavior for mood and tags. |
| Today journal | `app/components/mobile/today/MobileTodayJournal.vue` | Canonical mobile journal field, status controls, and journal/media entry affordances. |
| Today habits | `app/components/mobile/today/MobileTodayHabits.vue` | Canonical compact logging states; align shared habit drawers with this flow. |
| Today story | `app/components/mobile/today/MobileTodayStory.vue` | Canonical My Story card/mini-card hierarchy and spacing. |
| Today resurfacing | `app/components/mobile/today/MobileTodayResurfacing.vue` | Use the shared source-accent tokens; neutral palette must not recolor the source identity. |

## Mobile rules

- Keep persistent page chrome and the focused field visible when the keyboard changes available height. Translate/resize only the active overlay as its owner defines; do not rearrange unrelated content.
- Bottom-tab, Android navigation, iOS home-indicator, and keyboard clearance belong to the shell/surface owner, not page-local padding.
- Outside interaction dismisses the topmost dismissible overlay before content beneath can receive the event. Back returns to the exact launching surface.
- Use progressive disclosure for dense statuses, tags, history, and settings. Do not solve density by shrinking ordinary body text.
- No essential action is hover-only. Use the app icon family with accessible labels; haptics supplement visible feedback.
- Check narrow/short screens, keyboard open/closed, long names and metrics, empty/dense states, nested overlays, and realistic media ratios when the user requests visual verification.
