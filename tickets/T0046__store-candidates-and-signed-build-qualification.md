# Ticket T0046 — Store candidates and signed-build qualification (stage 3)

Type: operations; fixes only for demonstrated blockers.
Created: 2026-10-14 18:45 · Split from [T0039](archive/T0039__ios-setup-and-mobile-store-release.md) (closed-testing setup, sections 8–10)

## Status

_As of 2026-12-01._
- **Scope:** stage 3 of [T0045](T0045__production-beta-and-public-release.md): signed production builds pass the packaged checklist and the stores are ready for the beta (includes T0036/T0043 A12 device checks).
- **Needs first:** T0034 sandbox policy and products, T0035 production release. Signed builds need Capacitor ≥8.4.3.
- **Play Console (2026-11-26):** identity verified, merchant account exists (no payout bank yet), BillDesk verification in progress. App content forms, Free pricing, content rating and listing copy saved. Data safety is a saved draft that submits after Target audience. Six phone screenshots (archive demo topped up 2026-12-02) and reviewer sign-in saved; missing reviewer Pro (item 6). Steps: root `HUMAN_TO_DO.md`, tracks 3–7.
- **Play billing:** products, RevenueCat, RTDN and licence testers set; preview takes Play purchases (PR #112). A11 (2026-12-01): purchase, deletion notice, reinstall, renewal and cancel pass. Fixed for the next build: Manage Google Play opens Play; buying ends the trial (expiry shows "Pro ended").
- **TestFlight on preview:** Apple sign-in, saves, photo upload, sign-out revocation, image swipe and the Apple credential save pass (2026-10-28); deletion → Apple revocation needs a disposable Apple account.
- **iOS push fixed (2026-10-28).** **Media:** the viewer rework needs an iPhone check; MP4/MOV faststart shipped (migration 0060).
- **Remaining:** everything below; submit only when told.

## Acceptance criteria

- [ ] Production Xcode Cloud workflow (`AMD_MOBILE_ENV=production`) and a signed production AAB build, install and pass the packaged checklist below on a real iPhone and Android phone.
- [ ] App Store Connect and Play are ready for the beta: subscriptions, RevenueCat wiring, Test Information with a demo account, Apple App Privacy matching `PrivacyInfo.xcprivacy`, Play Data safety, deletion URL and listing basics.
- [ ] External TestFlight group created and Beta App Review passed; Play closed track created with testers.

## Store setup for closed testing

iOS closed testing = **external TestFlight** (needs Beta App Review). Android closed testing follows Play registration.

Owner, outside the repo:
1. App Store Connect: Paid Apps agreement, banking and tax first (Business; Apple's review takes days and subscriptions cannot be tested before it); subscription group with `co.allmydays.pro.monthly` and `co.allmydays.pro.annual`; Sandbox tester; App Store Server Notifications V2 URL from RevenueCat (Production and Sandbox); App Store Connect API key for RevenueCat.
2. RevenueCat: confirm the IAP key validates; attach both products to entitlement `pro` and a current offering; copy the `appl_` public key into the build inputs.
3. TestFlight Test Information: beta description, feedback email, review contact, a working **demo account** for reviewers, privacy policy URL (T0040); create the external group with builds from a **Production** Xcode Cloud workflow only (`AMD_MOBILE_ENV=production`, after T0035 production bring-up; sequence in [T0045](T0045__production-beta-and-public-release.md)) and submit for Beta App Review. Export compliance is answered by `ITSAppUsesNonExemptEncryption=false` in `Info.plist`.
4. Before any production-backed build: set the production FCM secret.
5. Android, once the Play organisation account exists (KIM K21): upload key and Play App Signing → first AAB to Internal testing (Play allows subscriptions only after an upload with the billing permission) → licence testers → subscription `pro_subscription` with base plans `monthly`/`annual` → RevenueCat Play app (service account, real-time notifications, `goog_` key) → closed testing. `READ_MEDIA_IMAGES`/`READ_MEDIA_VIDEO` were removed from the manifest before the first upload (2026-11-26): nothing used them (uploads go through the WebView file chooser's system picker, the Camera plugin uses the Photo Picker), and they would have needed Play's photo and video permissions declaration, which only broad-library apps qualify for. Android test part 1 (A6 step 7 in `HUMAN_TO_DO.md`) checks that attaching a photo and a video still works on Android 13+. Apple App Privacy and `PrivacyInfo.xcprivacy` lack the Life Setup birth date that Play now declares ([legal-launch.md](../docs/legal-launch.md)). No fingerprint registration is needed today: Google sign-in runs in the system browser and returns by the `allmydays://` scheme, and FCM does not check signatures; add it only with App Links or native Google sign-in. Play requires the store listing basics (icon, feature graphic, two or more screenshots, descriptions), Data safety and a deletion URL before any closed track.
6. Reviewer account (Play App access and Apple demo account): one dedicated **production** account, `review@allmydays.co` (company alias), email and password sign-in, created shortly before the first closed-testing or TestFlight external submission and approved for sandbox purchases (`/api/internal/billing/sandbox-approvals`). Gap to decide before that submission: its 7-day trial ends and both stores re-review updates with the same login, which then lands in the read-only archive state; RevenueCat promotional grants with an end date now count as Pro (`promotionalGrant` in `server/utils/revenueCat.ts`; lifetime grants do not), the same path R10 uses for app testers. Recommended (owner to confirm, C4a): a 1-year `pro` grant on the reviewer account, renewed yearly. Other options: accept the archive state with a review note, or recreate the account per submission. Play (2026-11-26): its Sign-in details page says reviewers can't use free trials or buy with their own accounts, and it must be saved before Target audience (so before Data safety can be submitted); the owner can save the credentials now and create the account before the first review, but a durable reviewer Pro is now effectively required for Play.

Repo work (agent): the iOS launch blockers below are implemented (unqualified until device tests); remaining are purchase/restore/manage qualification and the packaged checklist on both platforms. The privacy manifest (`ios/App/App/PrivacyInfo.xcprivacy`) must match the App Store Connect privacy answers; review both together.



## Signed-build qualification (both platforms)

Run the Android packaged checklist ([T0039](archive/T0039__ios-setup-and-mobile-store-release.md) §2) on both platforms' production builds; on iOS add:

- Apple login (native sheet) and Google login (system browser, deep-link return) on iOS; Apple first.
- iPhone keyboard/safe areas.
- Notification extension and foreground/background/terminated behavior.
- Apple purchase/restore and subscription management.
- **Apple token revocation (carried from T0039, 2026-10-16):** the credential save after the first TestFlight Apple sign-in never reached `apple_sign_in_credentials` (last row 2026-10-15), so deleting that account could not revoke its Apple token. Sign-in no longer waits for the save. Do one Apple sign-in on a TestFlight build while tailing the preview Worker (`wrangler tail`), find why `POST /api/auth/apple/credential` fails, fix it, then qualify deletion → revocation end to end.
- TestFlight automation (owner): the Xcode Cloud workflow's post-action *TestFlight Internal Testing* with the internal group, and automatic distribution on that group, so a finished build reaches the phone without manual steps.

Native problems needing Xcode diagnostics run on the Mac build host over SSH (`./agent mobile <slot> ios-device|ios-bundled`; [T0039](archive/T0039__ios-setup-and-mobile-store-release.md) A).

Then invite external testers through **external TestFlight**, which requires beta review. Don’t use an “internal-only” build configuration for a candidate intended for external testing or App Store submission.

## Store candidates

Before public release:

- Build against the **production backend**, and qualify that configuration; a preview-backed beta is not the final candidate.
- Run the repository release process: `pnpm release:prepare android,ios`, required checks, and `pnpm release:verify`.
- Verify migrations and backend compatibility with already-installed app versions.
- Complete store screenshots, descriptions, support/privacy URLs, age/content ratings, encryption declarations, Apple privacy disclosures and Google Data Safety.
- Review app/dependency privacy manifests and provide working reviewer access and subscription details.

Submit the **tested production candidates**. Android and iOS need not launch together.

## Release and observe (run in T0045 stage 5)

Choose manual publication initially. Monitor crashes, authentication, uploads, notification delivery and billing after release. Keep backend rollback available; mobile binary fixes still require store distribution.

Official references: [Apple build requirements](https://developer.apple.com/news/upcoming-requirements/), [Xcode Cloud](https://developer.apple.com/xcode-cloud/), [Google testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465).

