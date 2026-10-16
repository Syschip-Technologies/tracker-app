# T0039 - iOS setup and Android/iOS store testing and release

Renumbered on 2026-10-12 from T0037 (T0037 now owns backup/restore readiness), then from T0038 so backend hardening keeps T0038. Historical implementation commits still use T0037.

Status: Open — repo work that current credentials allow is done (2026-10-14, landed on `dev` via PR #58; preview flag flip follows). Remaining work needs owner setup in Apple/Play/Supabase, a Mac, or deployment approval.
Created: 2026-10-07

## Current status — 2026-10-16

- **Goal A done (2026-10-16):** the Preview Xcode Cloud workflow (branch `dev`) built, uploaded and installed through internal TestFlight; owner live-dev testing passed on iPhone and Pixel. Remaining: a ~10-minute TestFlight smoke (cold launch without a dev server, Apple + Google login, one photo reminder with the app closed, one upload), the RevenueCat Server Notification URL in App Store Connect, B1 and B2. Android Play setup (§2) waits on B2 and goes straight to a production-backed internal build in T0046, so the full packaged checklist runs once, there.
- **TestFlight smoke (2026-10-16):** both sign-ins and uploads work. Fixed: splash grew mid-load (the Vue copy was in rem, which iOS text scaling enlarges; the static splash now stays until loading ends, and both are in px); Google return shows the splash instead of "Signing you in"; Apple sign-in no longer waits up to 10s for the credential save. Keyboard failure was an iOS glitch (cleared by switching apps). **Open:** the Apple credential save from that TestFlight sign-in never reached the database (last row 2026-10-15), so deletion could not revoke that token; trace it on the next Apple sign-in (`wrangler tail`). Mac builds: `./agent mobile <slot> ios-device|ios-bundled`.

- **Built:** Sign in with Apple — native iOS sheet, web/Android OAuth, hidden behind `NUXT_PUBLIC_AUTH_APPLE_ENABLED`; Apple token capture (AES-GCM) and revocation in the deletion job; deletion confirmation by fresh Apple/Google sign-in; iOS sign-out on revoked Apple ID; Supabase Apple-secret renewal script and dormant monthly workflow; Xcode Cloud post-clone script and shared scheme; iOS privacy manifest.
- **Fixed:** mobile bundles shipped `.gz` copies that broke Android packaging; first signed AAB (1.0.0 build 1, preview) built and verified: `_ops/artifacts/w5/T0039/allmydays-1.0.0-1-preview.aab`.
- **Checks:** full gate, account-data, security-privacy, mobile-release tests pass. Swift code is uncompiled until the Mac.
- **Preview owner setup done (2026-10-14):** Apple App ID, Services ID, Sign in with Apple key `5H62N5TMFV`, APNs key `HBXRPFU722` (Sandbox & Production; replaced Production-only `M4GGX55GVV` on 2026-10-16), Supabase preview Apple provider and secret (expires 2027-04-13), relay sender SPF record. Migration 0056 applied to preview; preview Worker Apple secrets confirmed live after PR #58; `NUXT_PUBLIC_AUTH_APPLE_ENABLED=true` on preview (web) and in local `.env.mobile.preview`. Next: owner signs in with Apple on preview web (also with Hide My Email), then the Mac setup (SSH build host, decided 2026-10-15).
- **Mac build host working (2026-10-15):** SSH over Tailscale to `sanju@sanjits-macbook-air` (`~/rohit/allmydays`, pushed from WSL; separate signing keychain `~/rohit/signing.keychain-db`, password `MAC_SIGNING_KEYCHAIN_PASSWORD` in `.env.local`). Signed Debug build and wireless install via `devicectl` work; Swift compiles with 0 errors, and the 23 warnings are all in third-party plugins. Fixed on device: iOS start-path crash, missing icons (native builds now bundle every icon). Next: owner test pass on device; script the loop as an `./agent mobile` mode.
- **Needs approval:** production steps (T0035 A4); setting the production FCM secret.
- **Blocked on owner:** steps in A/B below; Play registration (D-U-N-S).
- **Sequence:** this ticket is stage 1 (personal testing) and supplies store accounts and the packaged checklist to [T0045](T0045__production-beta-and-public-release.md); external testers use production builds.

## Goals

### A. iPhone test setup with Apple login working

Decided 2026-10-15 (owner): the Mac (brother's, separate `AMD Build` macOS user) stays available as a **build host the agent drives over SSH via Tailscale**, so native builds, Swift error fixing and device installs run from WSL without relaying logs. Targets: a **dev build** that loads a WSL slot dev server over Tailscale (HMR, like Android), built and installed by the agent over SSH; **preview builds** from one Xcode Cloud workflow through internal TestFlight (release builds stay independent of the borrowed Mac). Both share the bundle ID, so one is installed at a time: TestFlight reinstalls the preview build, the agent reinstalls the dev build (Mac awake, iPhone on the same Wi-Fi). If the Mac becomes unavailable, add the Xcode Cloud "Dev build" workflow (`AMD_DEV_SERVER_URL`, supported by the post-clone script) instead.

Owner, outside the repo:
1–4. Done 2026-10-14: identifiers, both keys, relay senders (SPF record on `notify` verified), Supabase preview Apple provider; GitHub renewal secrets and variable set.
5. APNs: done 2026-10-16. `HBXRPFU722` (Sandbox & Production) is in Firebase; a dev-build iPhone test push was accepted. The earlier `M4GGX55GVV` was Production-only (sandbox `BadEnvironmentKeyInToken`), which made dev builds fail with FCM `THIRD_PARTY_AUTH_ERROR`. App Store Connect app record and internal tester confirmed by the first TestFlight install (2026-10-16).
6. Tailscale: on Windows (signed in as `rohit-vivobook.tail884ad5.ts.net`) and on the iPhone, same account; enable HTTPS certificates in the admin console (DNS page). Then `./agent mobile <slot> ios-live` and open the URL in iPhone Safari.
7. Mac setup (owner, once): `AMD Build` admin user; Xcode 26+; Homebrew, Node 24 and pnpm 10.12.1 on the PATH in `~/.zshenv` (SSH commands don't read `~/.zprofile`); Tailscale (same account, key expiry off); Remote Login for `AMD Build` only; never sleep on power; Apple ID in Xcode; iPhone paired in Device Hub (Xcode 27 replaced the Devices and Simulators window; cable or + → Pair Nearby Device, after which it is available over Wi-Fi) with Developer Mode on; WSL key installed with `ssh-copy-id`. The agent then builds the preview app over SSH, the owner runs the device test pass, and the agent installs the dev build (`pnpm mobile:dev-shell:ios https://rohit-vivobook.tail884ad5.ts.net`).
8. Xcode Cloud: one manual workflow, **Preview** (variables below; TestFlight internal testing only). The external beta uses a separate Production workflow (T0046).

Xcode Cloud variables: `AMD_MOBILE_ENV=preview`, `AMD_GOOGLE_SERVICE_INFO_PLIST_BASE64`, `SUPABASE_URL`, `SUPABASE_KEY`, `APPLE_TEAM_ID`, `NUXT_PUBLIC_BILLING_REVENUECAT_IOS_KEY`, `NUXT_PUBLIC_AUTH_APPLE_ENABLED=true`.

Repo work (agent), remaining: once SSH works, create the Mac build checkout (pushed from WSL, no GitHub credentials on the Mac), copy `GoogleService-Info.plist` and `.env.mobile.preview` over SSH, build with `xcodebuild` and install with `xcrun devicectl`; fix anything the first build reports (Swift is uncompiled); then script the loop as an `./agent mobile` mode. If code signing fails over SSH (locked keychain), the owner either runs one ⌘R in Xcode or adds `MAC_BUILD_PASSWORD` to `.env.local` for `security unlock-keychain`. Run the Apple-login test pass on device.

### B. Store accounts (stage 1, long lead)

1. App Store Connect → Business: Paid Apps agreement, banking and tax.
2. Play: organisation developer account once the D-U-N-S number arrives (exempt from the 12-testers/14-days rule; confirm in Play Console).

Signed production builds, store products, listing basics, disclosures and the external beta setup moved to [T0046](T0046__store-candidates-and-signed-build-qualification.md) on 2026-10-14.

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
- Brand assets (T0043 A12), on a fresh install and on an upgrade over the previous build: the new home-screen icon, the Android themed (monochrome) icon, the notification icon, and the launch splash in light and dark. Then the same on the first iPhone build, including the iOS 18 dark and tinted icons. Record results in T0043 A12. The Android resources have never been compiled (no SDK in WSL), so a resource error in the first Gradle build points at T0043's generated drawables or `styles.xml`.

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

## 6. Mac: bootstrap one working iPhone build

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

## 7. Establish Xcode Cloud

We need to add the cloud-build preparation to the repository; it is not already configured.

1. Share the app’s Xcode scheme and connect Xcode Cloud to GitHub.
2. Add an executable post-clone script that installs pinned Node/pnpm, restores Firebase configuration, generates mobile assets and runs `cap sync ios` before native dependency resolution.
3. Configure matching app/extension build numbers and automatic signing.
4. Create an archive workflow with internal TestFlight distribution.
5. Trigger it manually initially, or only on a designated branch—not every worker commit.

Membership includes **25 compute hours/month**.

Install TestFlight, add yourself as an internal tester, and successfully install one cloud-built app.

Routine workflow is then:

**Windows changes → GitHub → Xcode Cloud → TestFlight → iPhone**

Native changes work through this workflow too; they require a new build, not HMR.

## 8–10. Moved

iOS qualification on signed builds, store candidates and release moved to [T0046](T0046__store-candidates-and-signed-build-qualification.md) (2026-10-14); the release itself is [T0045](T0045__production-beta-and-public-release.md) stage 5.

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
