# Ticket T0025 — Native platform foundation

Type: ui+api
Created: 2026-07-07 00:00

## User Summary

- Harden the Capacitor mobile foundation after the tracer bullet so iOS and Android can move toward production with real native primitives.
- Add safe-area, status bar, splash, keyboard, network, camera/media permission, haptics, local-notification, push-notification, and secure-session foundations.
- Use direct FCM through the existing Cloudflare/NuxtHub backend for push notifications. Do not add OneSignal, Supabase Edge Functions, Novu, Knock, Courier, Pusher Beams, or another notification control plane in this phase.
- Keep this as a foundation ticket. Do not broaden into the full mobile UI conversion or final notification engagement-loop product design.

## Worker Instructions

### Acceptance criteria

- [ ] Baseline native plugins are installed, synced, and wrapped behind web-safe runtime helpers/composables:
  - `@capacitor/status-bar`
  - `@capacitor/splash-screen`
  - `@capacitor/keyboard`
  - `@capacitor/network`
  - `@capacitor/camera`
  - `@capacitor/haptics`
  - `@capacitor/local-notifications`
  - `@capacitor/push-notifications`
  - a maintained secure native storage package suitable for Capacitor 8, with `@aparajita/capacitor-secure-storage` as the recommended default unless you find a clearly better maintained option.
- [ ] Web behavior remains unchanged. All native-only code must no-op safely in normal browser/web mode.
- [ ] App-level safe-area support is added for Capacitor devices, including `viewport-fit=cover` and reusable safe-area CSS/runtime handling.
- [ ] Native status bar, splash-screen completion, keyboard state, network state, haptics, camera/media permission checks, local-notification capability, and push registration are available through narrow shared app utilities.
- [ ] Phone orientation is locked to portrait for v1. Do not optimize iPad/tablet orientation in this ticket.
- [ ] Native auth session persistence no longer stores Supabase access/refresh tokens in plain `localStorage` fallback unless you prove there is no viable secure-storage path and document the blocker.
- [ ] Before replacing the native session fallback, verify whether the current Supabase session persistence already makes the fallback unnecessary. If it is unnecessary, remove it rather than adding redundant secure-storage persistence.
- [ ] Sign-out clears any native secure session data and unregisters/revokes the current push device token where possible.
- [ ] Notification preferences are added to the existing user preferences model without breaking existing preference payloads.
- [ ] Device push tokens are stored separately from user preferences in D1, with registration/update and revocation paths.
- [ ] Direct FCM send infrastructure exists server-side and reads credentials from Cloudflare/NuxtHub environment secrets. Missing FCM credentials must not break normal local development, web builds, or mobile sync.
- [ ] Push permission is not requested on first launch. It is only requested from an intentional user action, such as notification/reminder settings or an explicit test action.
- [ ] Android and iOS native configuration is updated for the added capabilities where changes can be checked into the repo.
- [ ] Documentation notes are added for Firebase/APNs/manual setup that cannot be completed purely in repo.
- [ ] `pnpm mobile:generate` and `pnpm mobile:sync` complete successfully.
- [ ] iOS code/config work continues normally even if Apple Developer Program enrollment is not yet complete; only TestFlight/App Store distribution and real APNs push verification should be marked externally blocked.

### Scope

#### In scope

- Add the native plugin dependencies and Capacitor sync changes needed for Phase 3.
- Add small, focused wrappers/composables for native capability use. Keep APIs narrow and product-oriented.
- Add safe-area handling and native bootstrap behavior that preserves the existing web app.
- Replace or remove the current native plain-`localStorage` auth-token fallback after investigation.
- Add D1-backed device token storage, notification preference fields, token registration/revocation API paths, and FCM HTTP v1 send utility.
- Add a dev-gated push test path only if it is useful and remains disabled without credentials.
- Add required native manifest/plist/project configuration for permissions, notification setup, and phone portrait orientation.
- Add concise docs for required Firebase, APNs, secrets, and local verification steps.

#### Out of scope

- Do not complete the full mobile tab/shell UI conversion.
- Do not redesign Today, Journal, Habits, Story, or Settings screens.
- Do not build the final reminder schedule, habit-loop copy, segmentation, or production notification campaign logic.
- Do not ask notification permission on app launch.
- Do not add OneSignal, Novu, Knock, Courier, Pusher Beams, Supabase Edge Functions, or another external notification orchestration layer.
- Do not add full offline-first sync or background queueing in this ticket.
- Do not complete TestFlight, Play Store, store listing, signing, or production release submission work.
- Do not reference or rebuild removed Milestones functionality.

### Required implementation strategy

#### 1. Native plugin foundation

- Add the required Capacitor packages through `pnpm`.
- Keep existing `@capacitor/app`, `@capacitor/browser`, `@capacitor/core`, `@capacitor/ios`, `@capacitor/android`, and `@capacitor/cli` versions aligned.
- Prefer lazy/native-only imports where practical so browser mode does not eagerly execute native-only logic.
- Extend the current native plugin area rather than scattering runtime checks across feature components.
- Preserve the existing mobile build scripts:
  - `mobile:generate`
  - `mobile:sync`
  - `mobile:open:ios`
  - `mobile:open:android`

#### 2. Safe area, launch, keyboard, network, and haptics

- Add `viewport-fit=cover` in the Nuxt head/app metadata path.
- Add reusable safe-area CSS helpers or app-shell utilities using existing design-token conventions.
- Configure status bar behavior for light/dark themes without causing visible flashes.
- Configure splash screen behavior so the app hides it only after the native app is ready enough to avoid a blank first frame.
- Add keyboard resize/state handling for native runtime. Keep forms usable when the keyboard is open.
- Add a network-state wrapper that can support future offline messaging but does not introduce full offline behavior yet.
- Add a tiny haptics wrapper for future journaling/habit feedback. Use it sparingly and no-op on web.

#### 3. Camera/media and permission readiness

- Add Camera plugin capability and required platform permission strings for the media flows already present or expected soon.
- Do not rebuild media upload UX in this ticket.
- Ensure the app has clear permission text in native config for photo/library/camera access, using plain product-specific language.
- Avoid requesting camera/photo permissions until the user initiates a media action.

#### 4. Secure native session handling

- Current context: `app/plugins/supabase-session.client.ts` has a native `tracker.auth.native.session.v1` fallback stored in plain `localStorage`.
- First determine whether Supabase's configured native/browser persistence already restores sessions reliably in the Capacitor runtime without this fallback.
- If the fallback is unnecessary, remove it and keep the auth bootstrap simpler.
- If a fallback is still required, replace it with secure native storage as the sole native fallback. Do not keep both secure storage and plain `localStorage` for the same token data.
- Do not store Supabase access or refresh tokens in Capacitor Preferences, browser localStorage, or other plain-text client storage.
- Ensure sign-out clears the secure native session fallback and any pending native auth/callback state.
- Keep web cookie/auth behavior unchanged.

#### 5. Notification preferences and push-token storage

- Add user-facing notification preferences to the existing user preferences model. Keep the v1 shape small:
  - `notificationsEnabled`
  - `dailyReminderEnabled`
  - `dailyReminderTime`
  - optional quiet-hours fields only if they stay simple and do not expand the ticket.
- Store device push tokens in a separate D1 table, not in preferences JSON.
- Recommended device-token fields:
  - user id
  - stable device id or generated app-device id
  - FCM token
  - platform (`ios`, `android`, or `unknown`)
  - provider (`fcm`)
  - app version if available
  - enabled/revoked state
  - created, updated, last seen, and revoked timestamps
- Add registration/update and revocation API endpoints. Keep them authenticated through the existing auth boundary.
- On push token refresh, update the server record.
- On sign-out, revoke or mark the current token disabled where possible.

#### 6. Direct FCM backend foundation

- Use official Capacitor Push Notifications on the client and FCM HTTP v1 on the server.
- Treat Firebase/FCM as the native delivery gateway for both Android and iOS. iOS APNs setup is configured through Firebase later, not through a separate custom APNs sender in this phase.
- Add a server-side FCM utility that:
  - reads service account/project credentials from environment secrets;
  - creates an OAuth access token for FCM HTTP v1;
  - sends to a device token;
  - returns structured success/failure data;
  - handles missing credentials as a disabled capability, not as an app-wide failure.
- Add a dev-only/test-only send path if useful for validation. It must be gated to development/admin context and must not expose arbitrary push sending in production.
- Keep the notification content generic and test-oriented in this phase. The final engagement-loop copy and timing are Phase 6/product work.

#### 7. Native platform configuration

- Android:
  - Add `POST_NOTIFICATIONS` permission for Android 13+.
  - Add required push notification icon/channel metadata if needed by the plugin.
  - Set `android:allowBackup="false"` unless you document a strong reason not to.
  - Keep dev-server cleartext behavior limited to explicit `CAPACITOR_DEV_SERVER_URL` development mode.
  - Ensure phone orientation is portrait for v1.
- iOS:
  - Add privacy strings for camera/photo-library access.
  - Configure portrait orientation for iPhone.
  - Add the repo-checkable push-notification configuration that Capacitor requires.
  - Document manual Apple Developer, APNs key, Firebase iOS app, and Xcode capability steps that cannot be fully automated here.
- Do not hand-edit generated native files beyond what is required for durable checked-in configuration.

#### 8. Documentation

- Add concise operational docs in the existing project-doc location used for mobile worker notes.
- Include:
  - new dependencies and native capabilities;
  - required Firebase project and `google-services.json` / iOS Firebase setup;
  - Cloudflare/NuxtHub secrets needed for FCM HTTP v1;
  - push permission behavior;
  - secure-storage/session behavior;
  - native verification steps;
  - known deferred work.

### Current repo context

- Phase 2 Capacitor baseline exists:
  - `capacitor.config.ts` uses `appId: 'co.allmydays.app'`, `appName: 'All My Days'`, `webDir: '.output/public'`, and `/native-launch`.
  - `package.json` already includes core Capacitor packages and mobile scripts.
  - `ios/` and `android/` exist.
- Current installed native plugins are still minimal:
  - `@capacitor/app`
  - `@capacitor/browser`
  - `@capacitor/core`
- Current Android manifest has `android:allowBackup="true"` and only `INTERNET` permission.
- Current iOS Info.plist has the `allmydays` URL scheme and currently supports landscape as well as portrait.
- Current native auth bootstrap stores fallback Supabase session tokens in plain `localStorage` under `tracker.auth.native.session.v1`.
- Existing preferences are stored as JSON in the `user_preferences` table and modeled in `lib/domain/userPreferences.ts`.
- There is no existing push-token table, push registration API, notification preference model, or FCM utility.

### Critical Notes

- Direct FCM is the selected v1 architecture. Do not reopen provider selection unless implementation proves it impossible.
- OneSignal is intentionally deferred. It is useful for managed campaigns later, but it adds a second SDK/control plane before this app needs it.
- Supabase is not the push orchestration layer for this app. Keep backend ownership in the existing Cloudflare/NuxtHub stack.
- Apple Developer Program enrollment is deferred until iOS beta/release readiness unless it becomes the active blocker. Continue implementing iOS Capacitor/Firebase/plist/orientation/privacy configuration in repo, and use Android to validate the shared native foundation and FCM backend path first.
- Do not request notification permission on first launch. Use a user-initiated settings/reminder/test action.
- Keep notification defaults ethical and quiet. This app should build useful reminder loops, not spam loops.
- Treat secure storage as a way to remove plain-token storage, not as an excuse to add duplicated session state.
- Use direct environment secrets for FCM service account material. Do not commit Firebase private keys, service account JSON, APNs keys, or generated secret files.
- If Firebase/APNs native setup files are unavailable, add placeholders/docs and keep the app buildable without production push credentials.
- Use official docs as source of truth when plugin behavior differs by Capacitor version:
  - Capacitor Push Notifications: `https://capacitorjs.com/docs/apis/push-notifications`
  - Firebase FCM HTTP v1: `https://firebase.google.com/docs/cloud-messaging/send/v1-api`
  - Cloudflare Workers secrets: `https://developers.cloudflare.com/workers/configuration/secrets/`
  - Cloudflare Cron Triggers: `https://developers.cloudflare.com/workers/configuration/cron-triggers/`
  - Cloudflare Queues: `https://developers.cloudflare.com/queues/`
  - Secure storage candidate: `https://github.com/aparajita/capacitor-secure-storage`

### Commands and Recursive Development

- Do not run `pnpm dev`; the dev server is managed by the agent workflow.
- Install dependencies after editing package files:
  - `pnpm install`
- Required checks after implementation:
  - `pnpm mobile:generate`
  - `pnpm mobile:sync`
  - `pnpm -s gate`
- Native verification where available:
  - Android emulator/device launch
  - iOS simulator/device launch if the environment supports it
  - push-token registration path with credentials if configured
  - safe no-op behavior without FCM credentials
- If native tooling or Firebase/APNs credentials are unavailable, do not stop early. Complete repo implementation and document the precise missing external requirement.
- Default gate before landing: `pnpm -s gate`. If failed, iterate until it passes. Only stop after 2 serious unsuccessful loops with a precise blocker report.

### Landing process (PR-only)

- When the user says the ticket is ready to land:
  - `./scripts/agent sync <slot>`
  - Run/keep slot dev server running only if user review needs it: `./scripts/agent dev <slot>`
  - Run `pnpm mobile:generate`
  - Run `pnpm mobile:sync`
  - Run `pnpm -s gate`
  - Run native checks available in the environment
  - Verify web regression for `/login`, `/confirm`, and `/app`
  - `./scripts/agent sync <slot>` again, resolve conflicts if any, then `./scripts/agent pr <slot>`
  - Report concise summary, native verification status, missing external setup if any, and PR link.
