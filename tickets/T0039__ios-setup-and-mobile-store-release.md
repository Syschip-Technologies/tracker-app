# T0039 - iOS setup and Android/iOS store testing and release

Renumbered on 2026-10-12 from T0037 (T0037 now owns backup/restore readiness), then from T0038 so backend hardening keeps T0038. Historical implementation commits still use T0037.

Status: Open — shared release foundations implemented in w5; integration, signed packages, iOS setup and store qualification remain pending.
Created: 2026-10-07

## Current status — 2026-10-12

- **Implemented in w5:** explicit preview/production mobile build and sync commands, public-only build inputs, shared version/build numbering, Android release-signing inputs, iOS signing/team inputs, release guards against live-server assets and version mismatches, and secure native Supabase session/PKCE storage with legacy-session migration. Commits: `857106269` (guide), `7925ce052` (release foundations).
- **Verification recorded on 2026-10-07:** preview Android and production iOS web bundles generated; 17 focused release/auth/billing/deletion checks passed. Gradle configuration and release-signing validation passed. These do not establish signed-package or physical-iPhone qualification.
- **External setup completed:** Android upload key generated outside the repo at `/home/myuser/.local/share/allmydays-signing/upload-keystore.p12`; credentials are in the adjacent private `signing.env`. Gradle accepted those inputs; secure backup and Play Console registration still need confirmation. Android live-app testing is complete.
- **Root versus w5:** this ticket's release foundations have not landed in root. Root has a valid `ios/App/App/GoogleService-Info.plist` for `all-my-days` / `co.allmydays.app`, confirmed on 2026-10-07; w5 still lacks it. Root currently has an unfinished merge; integration is a separate operation, not authorized by this status update. Root's separate legal-launch ticket is T0040 after renumbering; it is not this mobile ticket.
- **Credentials previously verified:** FCM credentials existed in root/w5, Google accepted the root service-account key, and preview had its deployed FCM secret. Production lacked it at that check. Recheck deployment state during rollout; this is historical evidence, not a current production inspection.
- **Apple membership:** purchased by the owner. Activation, Team ID, app/extension registrations, APNs configuration and App Store Connect setup still require confirmation.

### Missing for completion

1. Integrate the w5 release foundations into the chosen candidate branch, reconcile its current release tooling, and supply the iOS Firebase file there. Confirm Android upload-key backup and Play App Signing.
2. Build a signed Android AAB, distribute through Play Internal testing and run the small packaged checklist below. Then start closed user testing and satisfy any account-specific production-access requirements.
3. Implement Sign in with Apple; configure Apple/Supabase callbacks, Team ID, APNs/Firebase and app/extension signing. Bootstrap and test a bundled physical-iPhone build on the Mac, including the rich-notification extension.
4. Add Xcode Cloud scripts/shared scheme and configure archive/signing/TestFlight distribution; qualify internal then external TestFlight builds.
5. Complete store products/RevenueCat setup and actual purchase/restore/manage tests through T0034. Its subscription cancellation/deleted-purchaser recovery work remains open. Web-provider selection is unresolved and should not be inferred from this guide's original Paddle wording.
6. Review privacy manifests, publish the required policy/support/request URLs, complete store disclosures, and qualify export/deletion, production backend configuration, migrations and credentials through T0035 and the relevant account-data tickets.
7. Submit tested store candidates, release only when explicitly authorized, and observe launch behavior. No signed AAB/Xcode archive, store upload or public release has been completed as part of this ticket.

For packaged setup, use `pnpm mobile:sync:preview android` or `pnpm mobile:sync:preview ios` (and the corresponding production command for release candidates), rather than the original generic generate/sync sequence below. Supply signing/environment inputs first; set a new build number for each store upload. Keep the original guide below as the sequence, with this status section authoritative for completed work and remaining prerequisites.

I’d run **Android packaged testing now, while preparing iOS**, rather than wait for iOS to catch up. Keep Windows/WSL as your development machine; use the Mac for initial setup and native debugging, then Xcode Cloud for routine iPhone builds.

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

Implement Sign in with Apple through the existing Supabase authentication structure, configure the required Apple/Supabase callbacks, and test returning users, private-relay email and deletion. Google login already exists; simply enabling an Apple capability will not add Apple login.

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

- Apple login.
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
