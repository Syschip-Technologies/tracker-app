# All My Days — Mobile Design

Read [DESIGN.md](DESIGN.md) first. This file contains Capacitor/mobile differences only.

## Character

Mobile is the most literal expression of the Calm Daily Ledger: low-load, touch-first, and optimized for a brief daily capture loop. It shares web semantics but may use different composition, drawers, and navigation to feel native rather than like compressed desktop UI.

## Canonical references

- `MobileAppShell.vue` and `MobileBottomTabs.vue` own the native frame, safe areas, and primary navigation.
- `MobileLedgerCard.vue` owns Today’s grouped card language and header/body relationship.
- `MobileBottomSheet.vue` owns contextual bottom drawers; substantial create/edit flows use the established fullscreen mobile surfaces.
- `MobileScrollSurface.vue` owns ordinary scroll behavior. Do not create a competing page scrollbar model.
- `MobileHabitRow.vue`, the mobile Journal components, and mobile Settings rows are the closest feature references.

## Shell and safe areas

- Use runtime safe-area variables. Never hardcode a simulated status-bar or home-indicator inset in production UI.
- Root tab headers use `--mobile-page-header-height`, the shared ledger header tokens, and consistent horizontal alignment.
- Page content must clear the bottom tabs, Android navigation area, iOS home indicator, and any fixed footer.
- Android and iOS system bars remain native surfaces; page headers do not absorb them unless the platform contract explicitly requires it.
- A keyboard may resize or translate the active surface, but persistent page chrome and focused content remain visible. Avoid rearranging unrelated content when only vertical space changed.

## Spacing and density

- Use `--mobile-page-x` for normal page and sheet gutters and existing card padding for internal rhythm.
- Visible icon buttons may be compact while retaining at least a 44px effective touch target.
- Root header actions may be visually larger than compact drawer controls. Date chevrons, disclosure chevrons, and principal actions keep their established families rather than sharing one arbitrary size.
- Lists of related records belong in one grouped surface with subtle inset dividers when that improves scanning.
- Use progressive disclosure for secondary statuses, tags, history, and settings. Do not solve density by making body text tiny.

## Cards and surfaces

- The page canvas, ledger card, field, divider, and header tokens form one coordinated hierarchy in every theme and neutral palette.
- Today cards use a clear header/body relationship. Feature accents may tint the header or meaningful state, but do not color every region.
- Resurfacing cards retain source-specific semantic accents across neutral palettes while adapting to light/dark theme.
- Media layouts preserve useful crops and realistic aspect ratios. Viewer controls recede behind the content.

## Navigation and overlays

- Use bottom sheets for quick selection, filtering, status/tag editing, and compact logging.
- Use a fullscreen surface for substantial create/edit/progress work that needs stable navigation and keyboard space.
- Back returns to the surface that launched the flow. Closing a nested overlay dismisses only that overlay.
- Outside interaction dismisses the topmost dismissible drawer before reaching content underneath.
- Keep one authoritative scroll container per surface. Scrollbars take no layout space, appear only while actual scrolling is possible and active, then disappear.

## Controls and feedback

- No essential action is hover-only. Press feedback is brief; haptics reinforce meaningful selection, success, warning, or error without replacing visible feedback.
- Icon-only actions use the app icon family and an accessible label. Do not use emoji or text glyphs as UI icons.
- Keep button variant and geometry stable when disabled or selected. Availability changes opacity/tone, not component identity.
- Drawers and forms account for saving, saved, failed/retry, offline, permission, and keyboard states where relevant.
- Motion explains a state transition or spatial relationship, respects reduced motion, and avoids decorative entrance effects on every element.

## Mobile review

- Check narrow width, short height, keyboard open/closed, safe-area edges, and the presence/absence of bottom tabs.
- Check long names, large progress values, empty and dense lists, several media shapes, and nested overlays.
- Confirm the page has one scroll owner, no persistent gutter, no accidental background click, and no content under native controls.
- Verify relevant visual changes across light/dark and every supported neutral palette; fixed semantic accents should remain recognizable.
