# Mobile (Capacitor)

Purpose: native environment, Firebase/push setup and native builds. Owners: `capacitor.config.ts`, `app/composables/useNativeCapabilities.ts`, `app/plugins/capacitor-native.client.ts`, `server/middleware/01.native-cors.ts`, `scripts/agent.d/mobile.sh` (`./agent mobile`). Read before mobile builds, native auth/push changes, or store releases. Local iOS needs Xcode/simulator; Android needs the SDK and a device or emulator.

## Required Environment

- `NUXT_PUBLIC_APP_TARGET=capacitor` is set by the mobile scripts.
- `NUXT_PUBLIC_MOBILE_API_ORIGIN` must be set by the caller for every mobile build/sync. Use the deployed web/API origin, for example `https://allmydays.co`.
- Normal web builds do not require `NUXT_PUBLIC_MOBILE_API_ORIGIN` and keep SSR/NuxtHub behavior.

## Commands

```bash
pnpm install
NUXT_PUBLIC_MOBILE_API_ORIGIN=https://allmydays.co pnpm mobile:generate
NUXT_PUBLIC_MOBILE_API_ORIGIN=https://allmydays.co pnpm mobile:sync
pnpm mobile:open:ios
pnpm mobile:open:android
```

`mobile:generate` creates a client-rendered static bundle in `.output/public` and does not require Firebase files. `mobile:sync` validates both ignored Firebase app configuration files before copying that bundle into `ios/` and `android/`; this prevents Firebase Messaging from initializing an unconfigured native package.
The checked-in Capacitor configuration also keeps the Firebase Messaging Swift package behind a symlink, as required by the installed plugin to avoid an iOS package-name collision.

## Auth Redirects

Add this redirect URL to the target Supabase project's allowlist:

```text
allmydays://auth/callback
```

Native Google OAuth uses Capacitor Browser and the App `appUrlOpen` event. Email/password auth uses the Supabase client session stored in the native WebView.

## Backend Origin

Capacitor builds cannot call relative `/api` routes. Native Today reads and quick journal saves call:

```text
${NUXT_PUBLIC_MOBILE_API_ORIGIN}/api/home
${NUXT_PUBLIC_MOBILE_API_ORIGIN}/api/day/[date]
```

Native requests attach `Authorization: Bearer <supabase access token>`. The server validates that token with Supabase before accepting the request. The deployed API allows CORS only for the Capacitor localhost origins needed by the native WebView.

## Native rules

- Native-only calls no-op in the browser. Notification permission is never requested on first launch; call `useNativeCapabilities().requestAndRegisterPushDevice()` only from an explicit user action.
- Feature code uses the native composables in `app/composables/useMobileNativeContracts.ts` (`useNativeNetworkState`, `useNativeKeyboardState`, `useNativeHaptics`, `usePushRegistration`, `useNativeLifecycle`, `useOfflineCaptureQueue`, `useNotificationPreferences`) instead of importing Capacitor plugins, unless its ticket owns that platform integration.
- Supabase sessions persist through the Supabase client storage in the WebView; app-owned secure storage must not duplicate access/refresh tokens.

## Push Setup

Push delivery uses direct Firebase Cloud Messaging through the NuxtHub/Cloudflare backend.

Required Android setup:

- Create a Firebase project and Android app for package `co.allmydays.app`.
- Download `google-services.json`.
- Place it at `android/app/google-services.json` locally or in CI secrets before native builds. Do not commit real Firebase config files unless the project decides they are safe public client config.

Required iOS setup:

- Create the matching Firebase iOS app for bundle id `co.allmydays.app`.
- Add `GoogleService-Info.plist` to the App target in Xcode when the Firebase app is ready.
- In Apple Developer/Xcode, enable Push Notifications for the app id.
- Create/upload an APNs key or certificate to Firebase Cloud Messaging.
- Keep `ios/App/App/App.entitlements` in development until release signing is ready, then switch `aps-environment` to `production` for release builds.

Required backend secrets:

```bash
FCM_PROJECT_ID=<firebase-project-id>
FCM_CLIENT_EMAIL=<firebase-service-account-email>
FCM_PRIVATE_KEY=<firebase-service-account-private-key-with-newlines-or-\n-escapes>
```

Missing backend FCM secrets disable server sends without breaking web builds, mobile generation, or local web development. Native sync/package work requires both platform app configuration files above. Token generation remains disabled until the app explicitly calls the registration API after user opt-in.

## Native Verification

```bash
NUXT_PUBLIC_MOBILE_API_ORIGIN=https://<qualified-api-origin> pnpm mobile:sync
./agent mobile <root|slot> android-bundled
```

Useful checks:

- The app launches portrait-only on phone.
- The first screen accounts for notches/status bars.
- Login/session persists across app restart.
- Camera/photo and notification permission prompts appear only after user-initiated actions.
- Sign-out revokes the current device token where available.
- Reminder taps open their validated journal, habit, Story, or home destination while signed in.
- Background and terminated-app FCM delivery is qualified on both platforms before enabling server dispatch.
