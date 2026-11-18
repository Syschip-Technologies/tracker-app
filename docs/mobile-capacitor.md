# Mobile (Capacitor)

Purpose: native environment, Firebase/push setup and native builds. Owners: `capacitor.config.ts`, `app/composables/useNativeCapabilities.ts`, `app/plugins/capacitor-native.client.ts`, `server/middleware/01.native-cors.ts`, `scripts/agent.d/mobile.sh` (`./agent mobile`). Read before mobile builds, native auth/push changes, or store releases. Local iOS needs Xcode/simulator; Android needs the SDK and a device or emulator.

## Packaged builds

```bash
pnpm mobile:sync:preview <android|ios>      # or mobile:sync:production for store candidates
pnpm mobile:open:ios                        # Xcode; Android: cd android && ./gradlew bundleRelease
```

`scripts/mobile.mjs` takes the backend origin from the matching Wrangler config and passes only allowlisted public inputs (`.env`, `.env.local`, `.env.mobile.<env>`, then the shell) to a bundled, client-rendered build. Store uploads need a new `MOBILE_BUILD_NUMBER` each time; Android signing reads `ANDROID_KEYSTORE_*`/`ANDROID_KEY_*`, iOS reads `APPLE_TEAM_ID`. Sync validates the platform's ignored Firebase file first.
Xcode Cloud runs `ios/App/ci_scripts/ci_post_clone.sh`, whose header lists the workflow environment it needs. The legacy `mobile:generate`/`mobile:sync` scripts are for live development only.
The checked-in Capacitor configuration also keeps the Firebase Messaging Swift package behind a symlink, as required by the installed plugin to avoid an iOS package-name collision.

### iPhone dev build (live reload from WSL)

`./agent mobile <slot> ios-live` points Tailscale's tailnet-only `https://<pc>.<tailnet>.ts.net` at that slot's dev server (needs MagicDNS and HTTPS certificates enabled for the tailnet). A dev build bakes that URL, so it is built once and switching slots only re-points Tailscale. `./agent mobile <slot> ios-device` does both: it re-points Tailscale, then builds the dev shell on the Mac build host over SSH and installs it on the paired iPhone (`scripts/mac-ios-build.sh`; signing keychain password `MAC_SIGNING_KEYCHAIN_PASSWORD` in `.env.local`). `ios-bundled` installs the preview app as TestFlight ships it (Release, no dev server). Without the Mac, use an Xcode Cloud workflow with `AMD_DEV_SERVER_URL` (internal TestFlight only). Native code changes still need a new build. Like `android-live`, a slot's dev server serves one phone at a time; use separate slots for both.

## Auth Redirects

Add this redirect URL to the target Supabase project's allowlist:

```text
allmydays://auth/callback
```

Native Google OAuth (and Apple OAuth on Android) uses Capacitor Browser and the App `appUrlOpen` event. iOS Sign in with Apple uses the native sheet (`ios/App/App/AppleSignInPlugin.swift`) and `signInWithIdToken`.

Sign in with Apple stays hidden until `NUXT_PUBLIC_AUTH_APPLE_ENABLED=true` (Worker var and mobile build input). Before enabling it:

- Apple: App ID `co.allmydays.app` with Sign in with Apple; Services ID `co.allmydays.app.auth` grouped under that App ID, return URL `https://<supabase-ref>.supabase.co/auth/v1/callback`; a Sign in with Apple key; Private Email Relay sender domain `notify.allmydays.co` and its sender addresses.
- Supabase Apple provider: Client IDs `co.allmydays.app.auth,co.allmydays.app` (Services ID first) and a secret from `node scripts/apple-client-secret.mjs --print`. The `Renew Apple sign-in secret` workflow renews it monthly for every project in the `SUPABASE_PROJECT_REFS` repository secret once the repository variable `APPLE_SECRET_ROTATION=enabled` and its secrets are set; each Supabase project also needs its own callback URL on the Services ID.
- Worker secrets `APPLE_SIGN_IN_KEY_ID`, `APPLE_SIGN_IN_PRIVATE_KEY`, `APPLE_CREDENTIAL_ENCRYPTION_KEY` (32 random bytes, base64). Without them account deletion refuses Apple-linked accounts, because their Apple tokens must be revoked.

## Backend Origin

Capacitor builds cannot call relative `/api` routes. Native Today reads and quick journal saves call:

```text
${NUXT_PUBLIC_MOBILE_API_ORIGIN}/api/home
${NUXT_PUBLIC_MOBILE_API_ORIGIN}/api/day/[date]
```

Native requests attach `Authorization: Bearer <supabase access token>`. The server validates that token with Supabase before accepting the request. The deployed API allows CORS only for the Capacitor localhost origins needed by the native WebView.

## Native rules

- Native-only calls no-op in the browser. Notification permission is never requested on first launch; call `useNativeCapabilities().requestAndRegisterPushDevice()` only from an explicit user action.
- Feature code uses the native composables in `app/composables/useMobileNativeContracts.ts` (`useNativeNetworkState`, `useNativeKeyboardState`, `useNativeHaptics`, `usePushRegistration`, `useNativeLifecycle`, `useOfflineCaptureQueue` (not used by any screen yet), `useNotificationPreferences`) instead of importing Capacitor plugins, unless its ticket owns that platform integration.
- Native Supabase sessions live in secure device storage via `app/plugins/native-auth-storage.client.ts`; nothing else stores access/refresh tokens.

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
- `ios/App/App/App.entitlements` keeps `aps-environment` at `development`; confirm that a TestFlight archive is exported with the production APNs entitlement.

Required backend secrets:

```bash
FCM_PROJECT_ID=<firebase-project-id>
FCM_CLIENT_EMAIL=<firebase-service-account-email>
FCM_PRIVATE_KEY=<firebase-service-account-private-key-with-newlines-or-\n-escapes>
```

Missing backend FCM secrets disable server sends without breaking web builds, mobile generation, or local web development. Native sync/package work requires both platform app configuration files above. Token generation remains disabled until the app explicitly calls the registration API after user opt-in.

## Native Verification

```bash
pnpm mobile:sync:preview android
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
