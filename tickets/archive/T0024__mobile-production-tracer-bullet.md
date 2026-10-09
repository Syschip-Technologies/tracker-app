# Ticket T0024 — Mobile production tracer bullet

Type: ui+api
Created: 2026-07-03 00:00

## User Summary

- Create the first production-shaped Capacitor tracer bullet for the iOS and Android apps.
- Prove the native path end to end: installed app opens to Today, authenticates a real user, loads Today data, saves quick journal summary/status, closes/reopens, and shows the saved state.
- Use the registered domain `allmydays.co` to align native identity: display name `All My Days`, iOS bundle ID / Android package `co.allmydays.app`, and native callback scheme `allmydays://auth/callback`.
- Keep this as a narrow native spine ticket. Do not broaden into full mobile screen conversion.

## Worker Instructions

### Acceptance criteria

- [ ] Capacitor is added with iOS and Android native projects using app name `All My Days` and app id/package id `co.allmydays.app`.
- [ ] The native bundle uses a configurable deployed backend origin and does not assume relative `/api` works inside Capacitor.
- [ ] Existing web SSR/NuxtHub build and web auth behavior remain intact.
- [ ] Native email/password auth works and persists across app close/reopen.
- [ ] Native Google OAuth works through Capacitor Browser/App deep-link handling, not the current web popup flow.
- [ ] Native authenticated `GET /api/home` succeeds.
- [ ] Native authenticated `PUT /api/day/[date]` succeeds.
- [ ] Installed native app opens to Today (`/app`), loads real Today data, edits quick journal summary/status, saves it, closes/reopens, and shows the saved state.
- [ ] Native app resume refreshes the Today snapshot when the session is valid.
- [ ] Web regression: `/login`, `/confirm`, `/app`, Today load, and Today quick journal save still work in the browser.
- [ ] Documentation is added for future workers: mobile env vars, build/sync/open commands, Supabase redirect allowlist, and known native risks.

### Scope

#### Scope clarification

- UI design/polish is intentionally deferred. Keep any mobile shell or route changes basic and functional, only as needed to prove the native Today tracer path.

#### In scope

- Add Capacitor dependencies and root native configuration.
- Add iOS and Android Capacitor projects.
- Add mobile build/sync/open scripts.
- Add a mobile Nuxt build mode for a bundled Capacitor client app.
- Add a narrow native API fetch boundary for the Today tracer path.
- Extend backend auth to accept validated Supabase bearer tokens while keeping existing cookie auth.
- Add native deep-link handling for Google OAuth.
- Wire the existing Today read/write path through the native-safe API/auth layer.
- Add concise worker-facing documentation.

#### Out of scope

- Do not redesign all mobile screens.
- Do not complete the full five-tab mobile UI.
- Do not port Journal, Habits, Story, Settings/Profile surfaces beyond what is required to prove Today.
- Do not add push notifications, camera/media, haptics, app icons, splash assets, store listings, signing, TestFlight, or Play Store setup in this ticket.
- Do not remove or rewrite the existing desktop/web shell.
- Do not hardcode staging or production backend URLs.
- Do not reference or rebuild removed Milestones functionality.

### Required implementation strategy

#### 1. Add the Capacitor foundation

- Add the minimum required packages:
  - runtime: `@capacitor/core`, `@capacitor/app`, `@capacitor/browser`
  - dev/native: `@capacitor/cli`, `@capacitor/ios`, `@capacitor/android`
- Add `capacitor.config.ts` at the repo root:
  - `appName: 'All My Days'`
  - `appId: 'co.allmydays.app'`
  - `webDir` pointing to the mobile Nuxt static output, expected to be `.output/public` unless the worker discovers a Nuxt-supported reason to choose a different generated asset folder.
- Generate `ios/` and `android/` through Capacitor.
- Add scripts similar to:
  - `mobile:generate` for the Nuxt Capacitor bundle.
  - `mobile:sync` for generate + `cap sync`.
  - `mobile:open:ios`.
  - `mobile:open:android`.
- Keep existing `build`, `deploy:*`, `preview`, `gate`, and web scripts unchanged in behavior.

#### 2. Add explicit mobile Nuxt build mode

- Introduce a target flag such as `NUXT_PUBLIC_APP_TARGET=capacitor`.
- In Capacitor mode:
  - make the Nuxt app client-rendered/static for Capacitor;
  - clear prerendered route enumeration so the output is a SPA-style bundle with fallback files;
  - disable or avoid server endpoint assumptions inside the generated bundle.
- Keep normal web mode universal/SSR as it is today.
- Add public runtime config for native API origin, recommended name:
  - `NUXT_PUBLIC_MOBILE_API_ORIGIN`
- For Capacitor builds, fail early or surface a clear error if `NUXT_PUBLIC_MOBILE_API_ORIGIN` is missing.
- Do not bake environment-specific origins into source code.

#### 3. Create a native-safe API boundary

- Add a small shared composable/helper for app API calls.
- Behavior:
  - Web/browser SSR and normal web client: use relative `/api/...`.
  - Capacitor/native runtime: use `${NUXT_PUBLIC_MOBILE_API_ORIGIN}/api/...`.
  - Native authenticated requests: attach `Authorization: Bearer <supabase access token>` when a session exists.
- Keep this helper narrow for Phase 2. It must cover:
  - Today initial load: `/api/home`.
  - Today refresh: `/api/home`.
  - Quick journal save: `/api/day/[date]`.
- Do not convert every API caller in the app during this ticket unless it is needed to keep the Today tracer working.

#### 4. Extend backend auth without weakening web auth

- Update `server/utils/auth.ts` so `requireUserId` supports:
  - existing Supabase cookie/session auth for web;
  - validated Supabase bearer token auth for native;
  - existing demo behavior exactly as today.
- Bearer-token auth must validate through Supabase server-side auth, for example by using the server Supabase client to call `auth.getUser(token)` or the equivalent supported API.
- Do not trust decoded JWT fields without validation.
- Preserve current behavior for malformed Supabase cookies, demo read-only mode, and unauthenticated `401`.
- Add a local helper inside `server/utils/auth.ts` if that keeps the change contained and testable.

#### 5. Implement native auth and deep links

- Keep current web login behavior unchanged.
- Detect Capacitor/native runtime with the official Capacitor runtime API rather than user-agent sniffing.
- For native Google OAuth:
  - call `supabase.auth.signInWithOAuth` with `skipBrowserRedirect: true`;
  - use `redirectTo: 'allmydays://auth/callback'`;
  - open the returned URL with `@capacitor/browser`;
  - listen for `appUrlOpen` from `@capacitor/app`;
  - when the callback returns a PKCE `code`, exchange it for a Supabase session;
  - if a token hash response is returned instead, handle it robustly with Supabase session setting;
  - close the native browser and navigate to Today after success.
- Register the `allmydays` URL scheme in both native projects.
- Document that `allmydays://auth/callback` must be added to the Supabase redirect allowlist for the target Supabase project.
- Email/password auth should continue to use Supabase auth directly and persist the native session.

#### 6. Prove the Today tracer path

- Native app should default to Today (`/app`) after auth.
- Use the existing Today/Home domain path rather than creating a separate duplicate feature:
  - current Today load path is based on `/api/home`;
  - current quick journal save path uses `upsertDay` and `/api/day/[date]`.
- Route the Today load/refresh/save calls through the native-safe API helper.
- Keep optimistic UI behavior and current save feedback intact where practical.
- On native app resume, refresh the Today snapshot if the Supabase session is valid.
- If a minimal mobile shell is needed, keep it thin:
  - no desktop sidebar;
  - no persistent desktop-style app header;
  - Today can be the only fully proven surface;
  - other mobile tabs/routes are not acceptance targets in this ticket.

#### 7. Add concise documentation

- Add worker-facing notes in `LLM/` or another existing docs location used by this repo.
- Include:
  - required env vars for mobile builds;
  - install/build/sync/open commands;
  - Supabase redirect allowlist requirement;
  - expected backend origin behavior;
  - known risks deferred to later phases.
- Keep the documentation operational and concise. This is not a new strategy document.

### Current repo context

- There is currently no root Capacitor setup, no root `ios/`, and no root `android/`.
- `package.json` currently has no Capacitor dependencies.
- `nuxt.config.ts` currently supports web SSR/NuxtHub and does not yet expose a mobile API origin.
- Current auth is web-oriented:
  - `app/pages/login.vue` uses a popup flow for Google OAuth.
  - `app/pages/confirm.vue` handles the web popup/callback behavior.
  - `server/utils/auth.ts` currently relies on `serverSupabaseUser(event)` for protected API auth.
- Current Today tracer path:
  - `/app` is `app/pages/app/index.vue`.
  - home payload reads use `/api/home`.
  - quick journal save eventually calls `/api/day/[date]`.
- Product decisions from Phase 1 still apply:
  - Today is the default mobile launch destination.
  - Mobile should use a distinct mobile shell direction, but this ticket only needs enough shell work to prove Today.
  - Do not port the desktop sidebar/header model into mobile.

### Critical Notes

- This ticket is a production tracer bullet, not a prototype. Keep scope thin but code real.
- The most important technical risk is auth: a bundled Capacitor app should not depend on browser cookies behaving like the web app. Use Supabase session tokens for native API calls and validate them server-side.
- Avoid a broad API abstraction rewrite. Create the minimum native-safe fetch path needed for Today.
- Keep web behavior stable. Any new mobile code should be gated by Capacitor/runtime or explicit mobile build flags.
- Use official Capacitor APIs for runtime detection and native browser/deep-link handling.
- Use official Nuxt patterns for client-rendered/static output. In static Capacitor output, server endpoints are not bundled, so the deployed backend origin is required.
- Native projects will create many generated files. Do not hand-edit generated native project files unless required for URL scheme registration or build correctness.
- If CocoaPods/Xcode/Android SDK tooling is missing in the worker environment, still complete repo setup and document the local blocker precisely.

### Docs consulted

- Capacitor setup/sync/deep links: `https://github.com/ionic-team/capacitor-docs`
- Nuxt client-side/static rendering behavior: `https://nuxt.com/docs/4.x/guide/concepts/rendering`
- Supabase native OAuth/deep-link pattern: Supabase auth docs for native/mobile OAuth and PKCE callback handling

### Commands and Recursive Development

- Do not run `pnpm dev`; the dev server is managed by the agent workflow.
- Install dependencies after editing `package.json`:
  - `pnpm install`
- Recommended native setup commands after Capacitor config exists:
  - `pnpm mobile:generate`
  - `pnpm exec cap add ios`
  - `pnpm exec cap add android`
  - `pnpm mobile:sync`
- Native open commands should be available through package scripts after implementation:
  - `pnpm mobile:open:ios`
  - `pnpm mobile:open:android`
- Default gate before landing: `pnpm -s gate`. If failed, iterate until it passes. Only stop after 2 serious unsuccessful loops with a precise blocker report.
- UI/native verification is required manually for this ticket, because the acceptance target is an installed native app:
  - iOS simulator if available;
  - Android emulator if available;
  - web regression in browser.

### Landing process (PR-only)

- When the user says the ticket is ready to land:
  - `./scripts/agent sync <slot>`
  - Run/keep slot dev server running for user review if web regression review is needed: `./scripts/agent dev <slot>`
  - Run `pnpm -s gate`
  - Run the native build/sync/open checks available in the environment
  - Verify web regression for `/login`, `/confirm`, and `/app`
  - `./scripts/agent sync <slot>` again, resolve conflicts if any, then `./scripts/agent pr <slot>`
  - Report concise summary, native verification status, known environment blockers, and PR link.
