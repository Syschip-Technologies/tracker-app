# Mobile Design

Read [DESIGN.md](DESIGN.md) first. For Capacitor/mobile work, find the closest pattern below and inspect its owner before creating a variant.

## Pattern index

| Pattern | Canonical owner | Contract |
| --- | --- | --- |
| Native frame/navigation | `app/components/mobile/MobileAppShell.vue`, `app/components/mobile/MobileBottomTabs.vue`, `app/composables/useNativeCapabilities.ts` | Own safe areas, app frame, bottom navigation/content clearance, and runtime system-bar contrast. The visible header surface continues through the status-bar inset, separated by the shared header boundary; dark surfaces use light system icons and light surfaces use dark icons. Keep system bars visible for ordinary app screens; pages must not simulate native insets or set system-bar styles. |
| Root tab header | `app/components/mobile/journal/MobileJournalHeader.vue`, `app/components/mobile/habits/MobileHabitsHeader.vue`, `app/components/mobile/settings/MobileSettingsHeader.vue`; `.mobile-root-tab-header` in `app/assets/css/main.css` | Shared 60px content height, ledger-header tokens, matching top/bottom boundaries, title alignment, safe-area handling, and the same owner for loaded/loading states. |
| Secondary page header | `app/components/mobile/MobileFullscreenHeader.vue`, nested `MobileSettingsHeader.vue`; `.mobile-secondary-header*` in `app/assets/css/main.css` | Manage/search/settings/editor pages use the neutral card surface and balanced 11px vertical rhythm. Keep branded color for root tabs and content-detail headers such as individual habits. |
| Page gutters | `--mobile-page-x` and native safe-area variables in `app/assets/css/main.css` | Use the shared page/sheet inset; do not hardcode substitute edge spacing. |
| Icon actions | `.mobile-icon-button*` in `app/assets/css/main.css` with `UButton` | Ordinary compact controls are 28px and root-header actions 38px, both with at least a 44px effective touch target. |
| Date navigation | `.mobile-date-chevron-button` in `app/assets/css/main.css` | Date-adjacent chevrons are ghost/transparent in every state. Disabled changes availability tone only—never variant, fill, or geometry. |
| Floating date/choice overlays | `app/composables/useMobileFloatingContent.ts`, `app/components/ui/DatePopoverPicker.vue`, `DateCalendarPanel.vue` | Portaled content must collide with the usable viewport, including native safe-area insets. Large mobile popovers use compact control density, stable internal geometry, abbreviated trigger labels where needed, and a viewport-bounded width; internal state changes must not flip an open overlay to the opposite side. Reuse the shared calendar panel instead of forking date-state logic. |
| Vertical disclosure | `.mobile-vertical-chevron-button` in `app/assets/css/main.css` | Use the shared compact circular disclosure control and stable surface treatment; do not invent per-feature colors. |
| Card surface | `app/components/mobile/MobileLedgerCard.vue`; `--mobile-ledger-*`, `--mobile-surface-radius` tokens | Use the coordinated canvas/card/header/field/border/divider/text hierarchy. Every grouped mobile surface and its loading placeholder use the shared surface radius. |
| Segmented choice / view switch | `app/components/mobile/MobileSegmentedControl.vue`; switch defaults in `app/app.config.ts` | Follow the web control family with a quiet inset rail and stable, filled selected segment, adapted to mobile touch geometry. Reuse it for settings choices and content tabs; full-width segments use equal tracks and selection never changes geometry. Binary switches share the web semantic fill tokens. Today habit-status filters remain their purpose-built semantic control. Optional help belongs inside its segment as a tap-accessible, background-free info action whose portal clears fullscreen layers. |
| Bottom sheet | `app/components/mobile/MobileBottomSheet.vue`; `--mobile-sheet-radius` | Use for quick selection, filtering, status/tag editing, and compact logging. It owns top border/radius, outside-dismiss capture, down gesture, keyboard bounds, and safe-area footer. |
| Fullscreen flow header | `app/components/mobile/MobileFullscreenHeader.vue` | Shared safe-area ownership, optional two-line description, and ledger/surface tone. Balanced geometry is the default; centered-actions reserves symmetric clearance for a title centered between asymmetric controls. Use it through the fullscreen owners rather than recreating headers. |
| Parent-preserving fullscreen flow | `app/components/mobile/MobileFullscreenSurface.vue` | Use when detail, create, or edit UI must cover but preserve the launching page and return without route/page flash. Nested portaled controls stay within this single fullscreen ownership model. |
| Standalone fullscreen modal | `app/components/mobile/MobileFullscreenModal.vue` | Reserve for flows that need protected dialog semantics and do not sit over another fullscreen surface. Do not mix modal and surface ownership within one flow. |
| Scrolling | `app/components/mobile/MobileScrollSurface.vue`; global transient-scrollbar rules in `app/assets/css/main.css` | One scroll owner per surface. A scrollbar reserves no gutter, appears only while scrollable content is actively scrolling, then disappears. |
| Surface footer/boundary | `.mobile-surface-footer`, `--mobile-surface-boundary`; fullscreen/sheet owners | Every rendered mobile footer has the same theme-aware top rule as drawer tops. The owning shell, fullscreen surface, or sheet also supplies bottom-system-inset clearance. Paired previous/next actions use the same visible height; width and fill communicate hierarchy. |
| Toasts | `app/app.vue` with Nuxt UI `UToaster` | Web keeps its corner placement. In the mobile shell, transient toasts are centered in the usable viewport so feedback remains visible above every page and overlay. |
| List row/navigation | `app/components/mobile/MobileListRow.vue`, `app/components/mobile/MobileActionRow.vue` | Pass `to` for ordinary navigation so the row renders as a Nuxt link; use button rows for actions, selection, or destructive commands. |
| Reorderable list | `app/composables/useMobileListReorder.ts`; `.mobile-reorder-row` and `--mobile-reorder-active-bg` in `app/assets/css/main.css` | One-axis lists use hold-to-activate, live reflow, edge autoscroll, haptics, cancel/rollback, and keyboard arrows. The active row uses the shared accent fill. Keep two-dimensional media grids on their dedicated reorder owner. |
| Habit row | `app/components/mobile/habits/MobileHabitRow.vue` | Canonical habit identity, progress indicator, cadence metric, divider alignment, and semantic state color. Reuse it in lists/history where the same record is shown. Unreported binary entries use “-”; recorded outcomes use “Done / Not done” or “Avoided / Not avoided” so wording and semantic color agree. |
| Habit detail/periods | `app/components/mobile/habits/MobileHabitDetail.vue`, `app/components/mobile/habits/MobileHabitPeriodNavigator.vue` | Preserve the launching page, date-window navigation, progress/chart structure, and return path. Align its log sheet with Today rather than forking behavior. |
| Habit create/manage | `app/components/mobile/habits/MobileHabitCreateFlow.vue`, `app/components/mobile/habits/MobileHabitsManager.vue` | Use the existing fullscreen ownership, question-first hierarchy, numbered/swipe step navigation, and safe-area footer. Native Back moves to the previous wizard step before leaving the flow. Group related fields on the established form-card surface and compose target controls as a readable sentence. All supported habit configurations must remain editable and round-trip across web and mobile. |
| Journal root/day flow | `app/pages/app/journal.vue`, `app/components/mobile/journal/MobileJournalView.vue`, `MobileJournalEntryModal.vue` | A day tap opens the quick drawer; Journal/Media or an upward gesture opens the route-backed Summary/Journal/Media page. While the drawer is open, a visible day switches it immediately and other outside taps dismiss it. Search and resurfacing open the full page at the matching tab, and Back returns to the exact launching surface. Preserve keyboard behavior and status-derived accents. |
| Journal calendar/list | `MobileJournalCalendarMonth.vue`, `MobileJournalDayRow.vue`, `MobileJournalMonthSummary.vue`, `app/composables/useMobileJournalBrowseScope.ts`, `useMobileJournalMonthDisclosure.ts` | Month chevrons disclose only the summary card, never the calendar. Current month defaults open and historical months closed; remember each user/device override locally. The period label opens the shared date picker. Keep list and calendar browsing cursors separate and session-only; a new session starts at the current period. Reuse current-day, loading, metadata, row, and summary semantics across modes. |
| Journal status/tag sheets | `app/components/mobile/journal/MobileJournalMetadataTrigger.vue`, `MobileJournalMetadataOption.vue`, `MobileJournalPickerSheets.vue`; Today usage in `MobileTodayJournal.vue` | Drawer and Today metadata share the same dot, selected/unselected, and empty-state language. Keep sheets for dense selection/editing and preserve topmost-sheet dismissal. |
| Today journal | `app/components/mobile/today/MobileTodayJournal.vue` | Canonical mobile journal field, status controls, and journal/media entry affordances. |
| Today habits | `app/components/mobile/today/MobileTodayHabits.vue` | Canonical compact logging states; align shared habit drawers with this flow. |
| Today story | `app/components/mobile/today/MobileTodayStory.vue` | Canonical My Story card/mini-card hierarchy and spacing. |
| My Story timeline | `app/components/mobile/story/MobileStoryView.vue`, `MobileStoryTimeline.vue`, `MobileStoryTimelineCard.vue`, `MobileStoryRibbons.vue`, `MobileStoryScrollAssist.vue`, `MobileStorySearch.vue` | One normal-flow card per memory/phase; duration belongs to continuous ribbons, with up to three lanes. The ribbon/card composition has equal outer gutters; Bootstrap filled carets sit centrally in its internal gap. Unused time uses a neutral pipe. Skipped-year dots share its axis and interrupt only that pipe with rounded ends and clear gaps; never interrupt active phases or add year headings. Keep these coordinates in the mobile ribbon owner. Density persists per account/device. Search preserves the parent and shows category-aware results; Life Arc uses a semicircle without a year browser. Life/Year/None controls the header progress boundary (default Life). Only the timeline scroll assist indicates position; suppress native scrollbars on its actual scroll ancestors while preserving overlay scrolling. Dragging shows subdued checkpoints/current year and primary fill on the aligned checkpoint. Category accents use shared Dots/Tint/None semantics. |
| My Story detail | `app/components/mobile/story/MobileStoryDetail.vue`, `MobileFullscreenHeader.vue` | Center the title in the full header with intrinsic height for up to two lines, then ellipsis. Share precedes an Edit/Delete overflow menu at the right. Keep compact period/category metadata, uncropped media, no footer, and the parent-preserving fullscreen owner. |
| Today resurfacing | `app/components/mobile/today/MobileTodayResurfacing.vue` | Use the shared source-accent tokens; neutral palette must not recolor the source identity. |
| Settings label/control row | `app/components/mobile/settings/MobileSettingsControlRow.vue`, `MobileSettingsField.vue`, `MobileSettingsInfoButton.vue` | Keep label and control side by side when they fit; stack within the row's own container before narrowing labels or controls. Put explanatory help behind the tap-accessible info action. Tooltip copy must use a viewport-bounded content slot that wraps normal and unbroken text; never use Nuxt UI's default single-line text slot for explanatory copy. |
| Confirmation dialog | `app/components/mobile/MobileConfirmDialog.vue` | Use the responsive two-action dialog for persisted destructive settings/actions and other compact mobile confirmations; name the consequence and keep history-impact copy conditional on actual usage. |

## Responsive resilience

Design for the space a component actually receives, not a named device. When content does not fit, use this order:

1. Let flexible regions contract, then wrap or reflow content.
2. Reduce optional gaps or padding within the accepted pattern.
3. Recompose the component for the narrower container.
4. Use a shorter semantic format, such as an abbreviated date.
5. Truncate only secondary content whose full value is available elsewhere.
6. Reduce type only for bounded display metrics, never ordinary prose, labels, or controls.

Implementation rules:

- Build intrinsic layouts first: text regions use `min-w-0`, actions stay `shrink-0`, grid tracks use `minmax(0, 1fr)`, groups wrap when needed, and containers around variable text use minimum rather than fixed heights.
- For repeated cards or selectors, align rows by stretching items to the tallest content and anchoring secondary content. Never use a fixed label row, line clamp, or hidden overflow solely to force matching baselines.
- Use container queries when a reusable component must change with its own width. Use viewport queries for page/shell structure or a genuine height constraint. Use JavaScript measurement only when CSS cannot fit highly variable visual data reliably.
- Keep semantic text roles and effective touch targets stable. Fluid `clamp()` sizing is for prominent dates, headings, or metrics with explicit minimum and maximum sizes—not a global mobile type scale.
- Treat width and height pressure separately. Narrow widths reflow; short, landscape, or keyboard-visible windows preserve page chrome and the focused control while the owning scroll or overlay region uses the remaining height.
- Medium and expanded windows must not merely stretch a phone composition. Bound readable content or deliberately recompose it; a dedicated tablet layout is a product decision.

| Content | Required fitting behavior |
| --- | --- |
| Journal text, summaries, descriptions | Wrap and grow vertically; never clip a line. |
| Titles, dates, habit names, setting labels | Preserve meaning. Wrap where the pattern allows; shorten dates semantically rather than using an ellipsis. |
| Tags, statuses, option groups | Wrap or progressively disclose; do not shrink labels into unreadability. |
| Secondary metadata | A single-line truncation is acceptable when it does not hide the task or state. |
| Variable metrics and units | Keep value, separator, and goal as structured parts; use bounded container-aware sizing or content-length variants so they never overlap. |
| Actions, tabs, and selectors | Preserve readable labels and touch areas; stack, reflow, or move secondary actions before shrinking them. |

For responsive work, inspect the closest accepted component with long real content. Consider narrow width, compact height, enlarged text, and keyboard/safe-area pressure in proportion to the change. Browser or device verification remains user-gated.

## Mobile rules

- Journal status display has its own persisted mobile preference: tint by default, with dots/tint/none choices. Web keeps its separate dots default and combined option. List status dots sit before the date pill.
- Keep persistent page chrome and the focused field visible when the keyboard changes available height. Translate/resize only the active overlay as its owner defines; do not rearrange unrelated content.
- Bottom-tab, Android navigation, iOS home-indicator, and keyboard clearance belong to the shell/surface owner, not page-local padding.
- Outside interaction dismisses the topmost dismissible overlay before content beneath can receive the event. Back returns to the exact launching surface.
- Use progressive disclosure for dense statuses, tags, history, and settings. Do not solve density by shrinking ordinary body text.
- No essential action is hover-only. Use the app icon family with accessible labels; haptics supplement visible feedback.
- Check narrow/short screens, keyboard open/closed, long names and metrics, empty/dense states, nested overlays, and realistic media ratios when the user requests visual verification.
