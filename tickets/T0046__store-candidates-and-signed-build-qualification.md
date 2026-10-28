# Ticket T0046 — Store candidates and signed-build qualification (stage 3)

Type: operations; fixes only for demonstrated blockers.
Created: 2026-10-14 18:45 · Split from [T0039](archive/T0039__ios-setup-and-mobile-store-release.md) (closed-testing setup, sections 8–10)

## Status

_As of 2026-10-28._
- **Scope:** stage 3 of [T0045](T0045__production-beta-and-public-release.md): production-backed signed builds pass the packaged checklist and the stores are ready for the external beta (includes T0036/T0043 A12 device checks).
- **Needs first:** D-U-N-S (K20/K21: Apple organisation membership, Play account), T0034 sandbox policy and products, T0035 production release. Signed builds must include Capacitor ≥8.4.3.
- **TestFlight on preview:** Apple sign-in, saves, photo upload and sign-out revocation work; Capacitor 8.4.3, image swipe and the Apple credential save pass (2026-10-28). Deletion → Apple revocation still needs a disposable Apple account.
- **BLOCKED: iOS push on TestFlight (Human, Firebase console).** FCM rejects every iPhone send: `THIRD_PARTY_AUTH_ERROR` ("Invalid APNs credential"); Android receives. TestFlight uses production APNs, which Firebase (`all-my-days`) has no valid credential for. Unblock: upload the APNs auth key (.p8) under Cloud Messaging → Apple app `co.allmydays.app`, then resend a reminder. Rejections now log `[reminders] device_send_failed`.
- **Media pass (2026-10-28, Astra consulted):** swipes move between videos, larger mobile video controls, Vidstack buffering state, thumb-first images, PNG viewing copies; needs an iPhone check. Preview's Supabase still signs with the legacy HS256 secret (~2 s per authenticated call); migrating to ES256 needs owner approval.
- **Remaining:** everything below. Store submission only on explicit instruction (T0045).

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
5. Android, once the Play organisation account exists (KIM K21, blocked on the D-U-N-S number): Play App Signing → register app-signing fingerprints with Firebase/Google → Play products/RevenueCat → Internal testing → closed testing. Play requires the store listing basics (icon, feature graphic, two or more screenshots, descriptions), Data safety and a deletion URL before any closed track.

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

