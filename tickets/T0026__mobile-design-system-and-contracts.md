# Ticket T0026 — Mobile design system and implementation contracts

Type: ui
Created: 2026-07-08 14:41

## User Summary

- Build the shared mobile UI/system layer that Phase 5 workers will use to implement product surfaces in parallel.
- Use Nuxt UI + Tailwind + All My Days mobile primitives. Do not add Ionic, Framework7, Onsen, Konsta, or another full mobile UI framework.
- Establish mobile shell, bottom tabs, sheets/modals, scroll surfaces, state components, and native wrapper contracts.
- Keep this as a foundation/system ticket. Do not redesign Today, Journal, Habits, Story, or Settings end to end.

## Worker Instructions

### Acceptance criteria

- [ ] A reusable mobile shell exists for Capacitor/mobile contexts with safe-area-aware root, content surface, and five-tab bottom navigation: Journal, Habits, Today, Story, Settings.
- [ ] Today is the center tab and visually primary, but the implementation remains simple and stable.
- [ ] Desktop `AppHeader` and `SidebarShell` behavior remains unchanged for web/desktop.
- [ ] Mobile primitives exist for page container, scroll surface, bottom tab bar, route utility/header row, bottom sheet, full-screen modal, list row, form row, action row, empty state, error/offline state, saving/loading state, permission-denied state, and media strip/card shell.
- [ ] Nuxt UI components are wrapped where useful, especially `UDrawer` for bottom sheets and `UModal fullscreen` for substantial create/edit flows.
- [ ] No new full mobile UI framework dependency is added.
- [ ] Shared composables/contracts exist or are refactored into clear worker-facing APIs for native network, keyboard, haptics, notification preferences, push registration, lifecycle/resume, and offline-safe capture.
- [ ] Surface components do not import native Capacitor plugins directly unless they own a platform integration. They use shared wrappers.
- [ ] Mobile primitives enforce or document 44px minimum touch targets, no hover-only controls, safe-area spacing, keyboard-safe layout, dark mode, and accessible labels.
- [ ] A concise Phase 5 worker handoff doc is added or updated, explaining how workers should use the primitives and interpret mockups.
- [ ] Existing web behavior remains unchanged.

### Scope

#### In scope

- Create shared mobile UI primitives under a clear mobile component namespace.
- Adapt current safe-area CSS/runtime behavior into reusable mobile shell/page patterns.
- Add or refine native capability composables as stable contracts for future workers.
- Create a minimal mobile shell path for authenticated Capacitor/mobile contexts.
- Add enough visual structure to prove the shell and primitives work together.
- Document Phase 5 implementation rules and mockup handoff expectations.

#### Out of scope

- Do not complete the final mobile Today surface.
- Do not complete full mobile Journal, Habits, Story, Media, Settings, or Notification screens.
- Do not add Ionic, Framework7, Onsen, Konsta, or another competing UI framework.
- Do not rebuild auth, push, Firebase, FCM, native platform config, or secure storage unless a small adjustment is required to expose an existing wrapper cleanly.
- Do not add full offline-first history sync.
- Do not reference or rebuild removed Milestones functionality.
- Do not run Playwright unless the user explicitly requests UI checks.

### Required implementation strategy

#### 1. Mobile shell

- Introduce a distinct mobile shell for Capacitor/mobile contexts while preserving existing desktop layout.
- Use shared routes/domain logic where practical; do not create a full separate route tree in this ticket.
- The shell must provide:
  - safe-area-aware app frame
  - main scroll/content outlet
  - fixed bottom tab bar with safe bottom inset
  - bottom padding so page content is never hidden by the tab bar or home indicator
  - no persistent desktop-style top app header

#### 2. Mobile UI primitives

- Build small app-specific wrappers rather than broad generic abstractions.
- Prefer existing app tokens from `app/assets/css/main.css` and Nuxt UI `ui` props.
- Use Nuxt UI primitives where they fit:
  - `UDrawer` for bottom sheets
  - `UModal` with `fullscreen` for substantial create/edit flows
  - Nuxt UI buttons, inputs, tabs, toggles, alerts, and icons where consistent
- Add only the CSS utilities needed for safe-area, scroll, tab, sheet, and touch-target behavior.

#### 3. Native and state contracts

- Consolidate worker-facing native APIs around product actions:
  - network state and reconnect
  - keyboard visibility/height
  - haptics: selection, impact, success, warning, error
  - notification preference access
  - push registration and disabled-permission state
  - app lifecycle/resume hooks
  - offline-safe capture queue for today journal/status/habit ticks
- Native wrappers must no-op safely on web.
- Use lazy native imports where practical.
- Keep bridge calls minimal and avoid plugin access during startup unless required.

#### 4. Phase 5 handoff

- Add a short doc section for future surface workers:
  - mockups are directional, not pixel-perfect specs
  - workers must fill in loading, empty, error, offline, saving, permission, keyboard, and accessibility states
  - workers must reuse Phase 4 primitives before creating new UI patterns
  - deviations from mockups are allowed only when needed for safe areas, native ergonomics, accessibility, or consistency
  - frequent actions should fit the 15-20 second daily capture loop

### Critical Notes

- The architectural decision is settled: Nuxt UI + Tailwind + app-specific mobile primitives is the Phase 4 path.
- The goal is parallel-worker convergence. A smaller, stricter primitive layer is more valuable than a large component catalog.
- Keep the app native-feeling through shell, tabs, sheets, touch targets, keyboard behavior, haptics, and feedback rather than by importing a mobile framework.
- Do not let Phase 4 become screen redesign work. It should make Phase 5 faster and cleaner.

### Commands and Recursive Development

- Do not run `pnpm dev`; the dev server is managed externally.
- Required checks after implementation:
  - `pnpm mobile:generate`
  - `pnpm mobile:sync`
  - `pnpm -s gate`
- Do not run Playwright unless explicitly requested by the user.
- If native tooling is unavailable, complete repo implementation and document the precise unavailable check.

### Landing process (PR-only)

- When the user says the ticket is ready to land:
  - `./scripts/agent sync <slot>`
  - Run `pnpm mobile:generate`
  - Run `pnpm mobile:sync`
  - Run `pnpm -s gate`
  - Perform available Android/iOS native smoke checks if the environment supports them
  - `./scripts/agent sync <slot>` again, resolve conflicts if any, then `./scripts/agent pr <slot>`
  - Report concise summary, verification status, and PR link.
