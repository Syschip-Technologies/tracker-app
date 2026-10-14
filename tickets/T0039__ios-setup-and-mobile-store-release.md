# T0039 - iOS setup and Android/iOS store testing and release

Renumbered on 2026-10-12 from T0037 (T0037 now owns backup/restore readiness), then from T0038 so backend hardening keeps T0038. Historical implementation commits still use T0037.

Status: Open — repo work that current credentials allow is done (2026-10-14, landed on `dev` via PR #58; preview flag flip follows). Remaining work needs owner setup in Apple/Play/Supabase, a Mac, or deployment approval.
Created: 2026-10-07

## Current status — 2026-10-14

- **Built:** Sign in with Apple — native iOS sheet, web/Android OAuth, hidden behind `NUXT_PUBLIC_AUTH_APPLE_ENABLED`; Apple token capture (AES-GCM) and revocation in the deletion job; deletion confirmation by fresh Apple/Google sign-in; iOS sign-out on revoked Apple ID; Supabase Apple-secret renewal script and dormant monthly workflow; Xcode Cloud post-clone script and shared scheme; iOS privacy manifest.
- **Fixed:** mobile bundles shipped `.gz` copies that broke Android packaging; first signed AAB (1.0.0 build 1, preview) built and verified: `_ops/artifacts/w5/T0039/allmydays-1.0.0-1-preview.aab`.
- **Checks:** full gate, account-data, security-privacy, mobile-release tests pass. Swift code is uncompiled until the Mac.
- **Preview owner setup done (2026-10-14):** Apple App ID, Services ID, Sign in with Apple key `5H62N5TMFV`, APNs key `M4GGX55GVV`, Supabase preview Apple provider and secret (expires 2027-04-13), relay sender SPF record. Migration 0056 applied to preview; preview Worker Apple secrets confirmed live after PR #58; `NUXT_PUBLIC_AUTH_APPLE_ENABLED=true` on preview (web) and in local `.env.mobile.preview`. Next: owner signs in with Apple on preview web (also with Hide My Email), then the Mac day.
- **Needs approval:** production steps (T0035 A4); setting the production FCM secret.
- **Blocked on owner:** steps in A/B below; Play registration (D-U-N-S).

## Goals

### A. iPhone test setup with Apple login working

The owner has only occasional Mac access, so the target is an **internal TestFlight build against preview**, built by Xcode Cloud, after one Mac bootstrap.

Owner, outside the repo:
1. Apple Developer: confirm membership/agreements. Identifiers: `co.allmydays.app` (Push Notifications, Sign in with Apple) and `co.allmydays.app.NotificationService`; Services ID `co.allmydays.app.auth` with Sign in with Apple **grouped under primary App ID `co.allmydays.app`**, return URL `https://vrxdffrmersyjbpqjavr.supabase.co/auth/v1/callback`. Keys: one APNs key and one Sign in with Apple key (`.p8`, download once, keep under `~/.local/share/allmydays-signing/apple/` with a backup; note Key IDs).
2. Sign in with Apple for Email Communication: register `notify.allmydays.co` and its sender addresses (`no-reply@`, `billing@`); SPF/DKIM must align with that exact domain.
3. Firebase (`all-my-days`) → Cloud Messaging → iOS app: upload the APNs key (Key ID, Team ID).
4. Supabase → Auth → Apple: enable; Client IDs `co.allmydays.app.auth,co.allmydays.app` (**Services ID first**); secret JWT from the Sign in with Apple key (expires ≤6 months; renewal job is repo work).
5. App Store Connect: create the app record (needed for TestFlight); add yourself as internal tester.
6. Mac bootstrap: Xcode 26+ (iOS 26 SDK), Node 24, pnpm 10.12.1; clone `dev`; copy `ios/App/App/GoogleService-Info.plist` from root; create `.env.mobile.preview` with `SUPABASE_URL`, `SUPABASE_KEY` (publishable), `APPLE_TEAM_ID`, `NUXT_PUBLIC_BILLING_REVENUECAT_IOS_KEY`; `pnpm install --frozen-lockfile && pnpm mobile:sync:preview ios && pnpm mobile:open:ios`; automatic signing for both targets; iPhone Developer Mode; Run. Then connect Xcode Cloud to GitHub, create a manual-trigger archive workflow to internal TestFlight, and install one cloud build before returning the Mac.

Owner, once the Apple key exists (exact names in `docs/mobile-capacitor.md`):
7. Supabase secret: `node scripts/apple-client-secret.mjs --print` with `APPLE_TEAM_ID`, `APPLE_SIGN_IN_KEY_ID`, `APPLE_SIGN_IN_PRIVATE_KEY` set. For renewal, add GitHub secrets (same three plus `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REFS` = the preview ref now; append the production ref, comma-separated, when T0035 A4 creates that project) and variable `APPLE_SECRET_ROTATION=enabled`.
8. Worker secrets (preview first): `APPLE_SIGN_IN_KEY_ID`, `APPLE_SIGN_IN_PRIVATE_KEY`, `APPLE_CREDENTIAL_ENCRYPTION_KEY`; then set `NUXT_PUBLIC_AUTH_APPLE_ENABLED` to `true` in Wrangler and the mobile build inputs.
9. Xcode Cloud workflow environment: `AMD_MOBILE_ENV=preview`, `AMD_GOOGLE_SERVICE_INFO_PLIST_BASE64`, `SUPABASE_URL`, `SUPABASE_KEY`, `APPLE_TEAM_ID`, `NUXT_PUBLIC_BILLING_REVENUECAT_IOS_KEY`, `NUXT_PUBLIC_AUTH_APPLE_ENABLED`.

Repo work (agent), remaining: land this branch and apply migration 0056 (with approval); fix anything the first Mac/Xcode build reports (Swift is uncompiled); run the Apple-login test pass below on device.

### B. Closed testing

iOS closed testing = **external TestFlight** (needs Beta App Review). Android closed testing follows Play registration.

Owner, outside the repo:
1. App Store Connect: Paid Apps agreement, banking, tax; subscription group with `co.allmydays.pro.monthly` and `co.allmydays.pro.annual`; Sandbox tester; App Store Server Notifications V2 URL from RevenueCat (Production and Sandbox); App Store Connect API key for RevenueCat.
2. RevenueCat: confirm the IAP key validates; attach both products to entitlement `pro` and a current offering; copy the `appl_` public key into the build inputs.
3. TestFlight Test Information: beta description, feedback email, review contact, a working **demo account** for reviewers, export-compliance answer, privacy policy URL (T0040); create the external group and submit for Beta App Review.
4. Before any production-backed build: set the production FCM secret.
5. Android, once D-U-N-S clears: Play Console organisation account → Play App Signing → register app-signing fingerprints with Firebase/Google → Play products/RevenueCat → Internal testing → closed testing. The 12-testers/14-days rule applies only to new **personal** accounts; an organisation account (D-U-N-S) is exempt — confirm in Play Console.

Repo work (agent): the iOS launch blockers below are implemented (unqualified until device tests); remaining are purchase/restore/manage qualification and the packaged checklist on both platforms. The privacy manifest (`ios/App/App/PrivacyInfo.xcprivacy`) must match the App Store Connect privacy answers; review both together.

After closed testing: store products/disclosures, privacy manifests, policy/support URLs, production config/migrations/credentials (T0035), submission only when explicitly authorized.

## Sign in with Apple — decided 2026-10-13 (Astra consulted)

- **Platforms:** native Apple sheet on iOS (`signInWithIdToken` with a fresh raw nonce; send its SHA-256 to Apple and avoid double-hashing in the plugin); Supabase OAuth (`provider: 'apple'`) on web and Android, reusing the Google popup/deep-link path without Google's `prompt=select_account`. Apple button first on iOS, below Google on web/Android. All paths must yield the same Supabase user ID.
- **iOS launch blockers:**
  - Apple token revocation on account deletion. Supabase does not revoke and our deletion job only calls `auth.admin.deleteUser`. Store encrypted Apple tokens with their client ID: native exchanges the authorization code server-side (single-use, 5 minutes); web/Android keep the `provider_refresh_token` from the first exchange. Deletion durably schedules `/auth/revoke` with retries; if tokens are unavailable, delete anyway and tell the user to remove the app in Apple ID settings (TN3194).
  - Deletion confirmation without email: the deletion challenge currently requires an email OTP, which fails if relay forwarding is disabled. Accept a fresh Apple re-authentication bound to the same account and challenge.
- **Operations:** the server holds the Sign in with Apple key for revocation; reuse that signing code for a scheduled Supabase Apple-secret renewal (Management API) with failure alerts and an independent expiry alert.
- **Profile/identity:** save a non-empty name from the first native authorization, never overwrite it with null; show the sign-in method in Account settings. Relay addresses won't auto-link to Google/email accounts; identity linking is deferred. Never ask relay users for their real email.
- **Tests:** same user across platforms in both signup directions, hidden/shared email, cancelled sign-in, cold-start Android callback, missing name, disabled relay, deletion/revocation retries, signup after deletion.

For packaged setup, use `pnpm mobile:sync:preview <platform>` (production command for release candidates). Supply signing/environment inputs first; set a new build number for each store upload. The guide below is the original sequence; the sections above are authoritative for status, decisions and remaining work.

## 1. Prepare the shared release foundation — Windows/WSL

Before either store build, finish a small repository-preparation pass:

- Explicit **preview and production mobile build configurations**: correct HTTPS API, auth and billing environments; bundled assets; no development `server.url`.
- Version/build numbering and signing configuration.
- Verify native login/session persistence, subscription restoration and account deletion.
- Keep backend secrets out of the mobile bundle.

Existing work we should reuse: **RevenueCat billing, native secure-storage utilities, iOS project and rich-notification extension**. Secure storage being installed does not establish that every auth credential uses it—we should check that integration.

Remaining iOS work includes **Sign in with Apple**, Firebase/Apple configuration, privacy-manifest review and Xcode Cloud scripts.

## 2. Android: test the actual package now

Your Android live-app testing is complete. Don’t repeat it wholesale; test what changes when the development server disappears.

1. Create/complete your **Play Console** account and app record.
2. Configure **Play App Signing**, securely back up the upload key, and build a signed **Android App Bundle (`.aab`)**.
3. Register the **Play app-signing certificate fingerprints** with Firebase/Google authentication where required. Debug signing success does not prove Play-installed login works.
4. Configure Google Play subscription products, RevenueCat mapping and license testers. In RevenueCat's Play Store app (`co.allmydays.app`): upload the service-account JSON (Play Console permissions: view financial data, manage orders and subscriptions, view app information), and enable Real-time developer notifications (paste RevenueCat's Pub/Sub topic into Play Console → Monetize → Monetization setup).
5. Upload to **Internal testing**, join using its tester link, and install through Google Play.

Do one short packaged-build check:

- Cold launch with the Nuxt server stopped.
- Login and auth return.
- Photo/video upload.
- Habit/check-in notifications and rich previews while backgrounded/closed; notification tap routing.
- Purchase/restore, offline recovery and update installation.

Android **Force stop** is different from closing/swiping away the app: notification suppression after Force stop is expected.

## 3. Start Android user testing while iOS is being prepared

After the internal package passes, create a **closed-testing release** for a small real-user group. Use dedicated accounts and clearly identify the backend/environment.

For personal Play developer accounts created after November 13, 2023, Google currently requires **12 opted-in testers for 14 continuous days**, followed by an application for production access. Internal testing does **not** satisfy this requirement. Start recruiting early.

Keep this group on stable builds, collecting feedback on onboarding, reliability and actual usefulness—not another exhaustive technical test pass.

## 4. Set up Apple accounts — any computer

In Apple Developer and App Store Connect:

1. Confirm membership is activated and accept agreements.
2. Register the existing bundle IDs:
   - App: `co.allmydays.app`
   - Notification extension: `co.allmydays.app.NotificationService`
3. Create the **All My Days** App Store Connect record.
4. Enable Push Notifications and Sign in with Apple for the main app.
5. Complete paid-app agreements, banking and tax details before subscription testing. Small Business Program enrollment is optional and can run in parallel.

Keep these identifiers; there is no reason to invent new ones.

## 5. Configure iOS services — mostly Windows/browser

**Notifications**

- Register the iOS app in Firebase using the existing bundle ID.
- Download `GoogleService-Info.plist`; supply it to the iOS app target.
- Create an Apple APNs authentication key and configure it in Firebase with its Key ID and Team ID. Keep the `.p8` private.
- Configure the notification extension’s HTTPS media origin. The repo currently leaves it blank and rich-media capability disabled pending qualification.

**Authentication**

See **Sign in with Apple — decided 2026-10-13** above. Google login already exists; enabling the Apple capability alone does not add Apple login.

**Subscriptions**

Configure App Store subscription products and connect them to the **existing RevenueCat integration** (entitlement `pro`). Web billing is Cashfree (T0041). Deliberately configure sandbox handling: TestFlight purchases are sandbox purchases even when the app uses your production backend.

RevenueCat App Store app (`co.allmydays.app`, created 2026-10-13; In-App Purchase key uploaded, validation pending until the App Store Connect app record is recognised):
- **Now:** paste RevenueCat's *Apple Server Notification URL* into App Store Connect → the app → App Information → App Store Server Notifications, Version 2, for both Production and Sandbox. Leave RevenueCat's forwarding URL empty; our server takes state from RevenueCat.
- **Before the iOS launch:**
  - Decide *Track new purchases from server-to-server notifications*. Off by default; turn it on only if purchases can happen outside the app (offer codes, promoted purchases).
  - Set *Refund request handling* (RevenueCat answers Apple's consumption requests); pick the policy with the owner.
  - Add an App Store Connect API key so RevenueCat can import products and prices.
  - After Apple approves the Small Business Program, enter its start date.
- **Skip unless the plan changes:**
  - StoreKit Subscription Offer key (only for promotional or win-back offers; there are no offers).
  - Retention Messaging API (preview).
  - StoreKit testing framework (local Xcode testing only).
  - Legacy shared secret (StoreKit 2 is used).

## 6. Borrow the Mac: bootstrap one working iPhone build

Use a separate macOS user account if practical, so your signing credentials are separate from your brother’s.

1. Install current supported Xcode, launch it once and install its iOS components. Apple currently requires **Xcode 26+ with the iOS 26 SDK+** for uploads.
2. Install Git, a compatible pinned Node version, and **pnpm 10.12.1**.
3. Clone the repository and check out the chosen candidate branch.
4. Supply the Firebase file and selected public mobile environment configuration.
5. Run:

```bash
pnpm install --frozen-lockfile
pnpm mobile:generate
pnpm exec cap sync ios
pnpm mobile:open:ios
```

Our project uses **Swift Package Manager, not CocoaPods**. Avoid the generic `mobile:sync` here: it also validates/syncs Android.

In Xcode:

- Add your Apple account.
- Select your paid Developer Team and automatic signing for **both targets**.
- Connect/unlock the iPhone, trust the Mac and enable Developer Mode.
- Select the phone and Run.

First establish packaged launch, login, uploads and push. Then qualify the rich-notification extension and enable its capability. Verify distribution archives receive production APNs signing entitlements.

## 7. Establish Xcode Cloud before returning the Mac

We need to add the cloud-build preparation to the repository; it is not already configured.

1. Share the app’s Xcode scheme and connect Xcode Cloud to GitHub.
2. Add an executable post-clone script that installs pinned Node/pnpm, restores Firebase configuration, generates mobile assets and runs `cap sync ios` before native dependency resolution.
3. Configure matching app/extension build numbers and automatic signing.
4. Create an archive workflow with internal TestFlight distribution.
5. Trigger it manually initially, or only on a designated branch—not every worker commit.

Membership includes **25 compute hours/month**.

Install TestFlight, add yourself as an internal tester, and successfully install one cloud-built app **before giving the Mac back**.

Routine workflow is then:

**Windows changes → GitHub → Xcode Cloud → TestFlight → iPhone**

Native changes work through this workflow too; they require a new build, not HMR.

## 8. iOS qualification, then external TestFlight

Run the same small packaged checklist as Android, adding:

- Apple login (native sheet) and Google login (system browser, deep-link return) on iOS; Apple first.
- iPhone keyboard/safe areas.
- Notification extension and foreground/background/terminated behavior.
- Apple purchase/restore and subscription management.

Borrow the Mac again only for native problems requiring Xcode diagnostics.

Then invite external testers through **external TestFlight**, which requires beta review. Don’t use an “internal-only” build configuration for a candidate intended for external testing or App Store submission.

## 9. Prepare the actual store candidates

Before public release:

- Build against the **production backend**, and qualify that configuration; a preview-backed beta is not the final candidate.
- Run the repository release process: `pnpm release:prepare android,ios`, required checks, and `pnpm release:verify`.
- Verify migrations and backend compatibility with already-installed app versions.
- Complete store screenshots, descriptions, support/privacy URLs, age/content ratings, encryption declarations, Apple privacy disclosures and Google Data Safety.
- Review app/dependency privacy manifests and provide working reviewer access and subscription details.

Submit the **tested production candidates**. Android and iOS need not launch together.

## 10. Release and observe

Choose manual publication initially. Monitor crashes, authentication, uploads, notification delivery and billing after release. Keep backend rollback available; mobile binary fixes still require store distribution.

**My recommended order:** Android internal package → Android closed testing → iOS Mac bootstrap → Xcode Cloud/internal TestFlight → external TestFlight → independent store launches.

Official references: [Apple build requirements](https://developer.apple.com/news/upcoming-requirements/), [Xcode Cloud](https://developer.apple.com/xcode-cloud/), [Google testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465).

## Step 1 implementation evidence — 2026-10-07

Repository preparation implemented: explicit `mobile:build:preview|production` and
`mobile:sync:preview|production` commands (append `android` or `ios`), public-only
build inputs, shared `release/mobile.json` versioning, Android upload-signing inputs,
iOS automatic-signing/team inputs, and release guards against live-server assets
or mismatched native/web versions. Native Supabase sessions and PKCE now use secure
storage, preserving existing cookies/local sessions through migration.

Preview Android and production iOS web bundles passed generation and credential
checks; 17 focused release/auth/billing/deletion checks passed. Gradle configuration
passed and unsigned release packaging was correctly rejected. Physical package and
Xcode archive qualification remain in the later steps.

FCM credentials exist in root and w5; Google accepted the root service-account key.
Preview has its deployed private-key secret; production does not. Android Firebase
configuration is available in w5. Subsequent setup created and validated the Android
upload key and confirmed the iOS Firebase file in root; see Current status above.
Apple Team ID/APNs setup, store/RevenueCat setup and production rollout configuration
remain unqualified. No store upload or backend deployment performed.
