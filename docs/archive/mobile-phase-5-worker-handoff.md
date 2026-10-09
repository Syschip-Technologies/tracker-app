# Mobile Phase 5 Worker Handoff

Phase 5 workers should build mobile product surfaces on top of the Phase 4 shell, primitives, and native contracts. Mockups are directional product references, not pixel-perfect specifications.

## Shell and Navigation

- Capacitor/mobile contexts use `MobileAppShell` from `app/components/mobile`.
- The bottom navigation has five actions: Journal, Habits, Today, Story, Settings.
- Today is the center primary tab and maps to `/app`.
- Do not add a second mobile route tree unless a ticket explicitly asks for it. Prefer the existing `/app/*` routes and shared domain logic.
- Do not render desktop-only controls as the primary mobile navigation. Desktop `AppHeader` and `SidebarShell` stay web-only.

## UI Primitives

Use the mobile namespace before creating new patterns:

- `MobilePage` for page padding and optional title/actions.
- `MobileScrollSurface` for touch scrolling.
- `MobileHeaderRow` for compact route/action headers.
- `MobileBottomTabs` for the shell tab bar.
- `MobileBottomSheet` for lightweight contextual actions.
- `MobileFullscreenModal` for substantial create/edit flows.
- `MobileListRow`, `MobileFormRow`, and `MobileActionRow` for repeatable controls.
- `MobileEmptyState`, `MobileErrorState`, `MobileLoadingState`, `MobileSavingState`, and `MobilePermissionDeniedState` for required states.
- `MobileMediaStrip` and `MobileMediaCard` for a basic media row/card shell.

## Native Contracts

Surface workers should not import Capacitor plugins directly unless their ticket owns a platform integration. Use these composables instead:

- `useNativeNetworkState()` for online/offline state and reconnect ticks.
- `useNativeKeyboardState()` for keyboard visibility, height, and bottom inset style.
- `useNativeHaptics()` for selection, impact, success, warning, and error feedback.
- `useNotificationPreferences()` for notification opt-in and system permission state.
- `usePushRegistration()` for permission checks, registration, and sign-out cleanup.
- `useNativeLifecycle()` for resume hooks.
- `useOfflineCaptureQueue()` for narrow pending writes: today journal, today status, and habit ticks.

## Required States

Every mobile surface must account for:

- Loading and saving.
- Empty data.
- Error and offline states.
- Permission denied states for camera/photos/notifications.
- Keyboard-visible layout.
- 44px minimum touch targets.
- No hover-only controls.
- Accessible names for icon-only controls.
- Dark mode and safe-area spacing.

## Mockup Interpretation

- Preserve the intent, hierarchy, and daily capture loop rather than copying pixels.
- Deviate from mockups when needed for safe areas, native ergonomics, accessibility, or consistency with Phase 4 primitives.
- Frequent actions should fit the 15-20 second daily capture loop.
- Keep native bridge calls minimal and lazy. Product surfaces should call shared composables, not platform plugins.
