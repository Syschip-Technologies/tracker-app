# Mobile Capacitor Tracer

This repo has a narrow Capacitor spine for proving the native Today path on iOS and Android.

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

`mobile:generate` creates a client-rendered static bundle in `.output/public`. `mobile:sync` copies that bundle into `ios/` and `android/` and updates Capacitor plugin metadata.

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

## Deferred Risks

- App icons, splash screens, signing, TestFlight, Play Store setup, push, media capture, and full mobile navigation are intentionally out of scope.
- The current mobile bundle still includes broad app code; later passes should reduce native bundle size and convert mobile screens deliberately.
- Native verification requires local Xcode/iOS simulator and Android SDK/emulator availability.
