# Legal launch plan and factual inventory

Status: internal reference, not a published policy or legal sign-off. Decisions and the launch work are in [T0040](../tickets/archive/T0040__legal-launch-pending-decisions.md) (done 2026-10-16); legal review is KIM K22.
Reviewed: 2026-10-07. Repository findings below do not verify live vendor settings.

## Confirmed product decisions

- Operator: **Syschip Technologies Private Limited**, CIN U26103KA2025PTC208452, Karnataka, India (owner-confirmed 2026-10-16). Identity text lives in `app/utils/legal.ts`; the phone number is deliberately not published (owner decision 2026-10-16, an accepted gap against Companies (Incorporation) Rules r.26, KIM K22).
- Worldwide launch with free and paid access. Worldwide availability remains subject to applicable sanctions, provider availability, and mandatory consumer/privacy law.
- Eligibility: **18+ in the Terms only**. Per the product owner's instruction, do not add an age declaration, gate, or additional birth-date collection. Gemini's terms bar apps likely to be used by under-18s; the owner accepted this risk on 2026-10-16 (KIM K23).
- Web payment provider (decided 2026-11-23, fixed 2026-12-01; Cashfree before): **Razorpay** subscriptions bridged into RevenueCat ([T0053](../tickets/T0053__razorpay-web-billing.md)); built, in a live gateway test on preview. Razorpay is a payment aggregator, not the merchant of record: the operator owns tax, invoices, refunds and consumer-law obligations. Prices: $7.99/month or $49.99/year USD; ₹299/₹1,999 INR including GST. No trials at launch. Apple Pay is not available for subscriptions.
- Guided Life Setup, including audio/text processing through paid Google Gemini, is intended to be enabled at launch.
- Public domain: `allmydays.co`. Use one monitored `operator-10@example.invalid` inbox for support, privacy requests, and complaints initially. `hello@allmydays.co` and `billing@allmydays.co` may be aliases to the same inbox. Mailbox creation, delivery and ownership have not been verified.
- Website identity (owner, 2026-10-16, T0040 D2–D3): company name, CIN, registered-office address, phone and email on the website, placed low (footer); the owner is the named grievance officer; `operator-10@example.invalid` is the prominent contact. The address is supplied by the owner at implementation; keep it out of this document.

## Minimal maintainable setup

Accepted 2026-10-16 (T0040 D1).

Keep two public pages and this internal inventory (owner, 2026-10-30: privacy choices and service providers became sections of the Privacy Policy; their old pages were removed before any store listing used them). No legal SaaS subscription, separate per-platform policies, or general consent-management platform is needed for the current design.

| Page | Purpose |
| --- | --- |
| `/privacy` | One global Privacy Policy covering web, Android and iOS, with regional rights sections where needed. Explain data/purposes, recipients, processing grounds, international transfers, retention, security limits, rights and contacts. Its **Your choices** section (`#your-choices`, with `#export`, `#delete-account`, `#notifications`, `#other-requests`) gives public, actionable paths for export, deletion and other requests, usable without installing the app, with a monitored email fallback for users who cannot sign in. Its **Service providers** section (`#service-providers`) lists each actual vendor, purpose, data categories, processing location and privacy link; payment and store providers may act as independent controllers, so do not label every recipient a subprocessor. `/delete-account` redirects to `#delete-account` (302). |
| `/terms` | One consumer agreement: eligibility, service, content ownership, subscriptions/refunds, acceptable use, termination, liability and mandatory consumer protections. Include cancellation/refund rules here unless the payment provider specifically requires a separate URL. |

Use version-controlled content and the existing Nuxt page/layout system. Do not add a CMS or Markdown rendering dependency solely for these pages. Keep one authoritative body per document, an effective date/version, and change history in Git. Archive material old versions as needed for accepted contractual terms. Do not maintain competing Markdown and Vue copies of the same published text.

Link policies from the public footer, signup and both settings layouts. Public policy/request URLs must load without login, an installed app, geofencing or a PDF reader. Preserve existing `/privacy#analytics` and other linked anchors. Keep `/delete-account` working: it is Play's account-deletion URL.

## Preliminary engineering inventory

This is the drafting baseline. Check enabled production features and provider accounts before converting it into public assertions. The comprehensive account-owned table inventory remains in `account-data-ownership.json`; do not duplicate that table registry here.

| Data / purpose | Current owners and recipients | Retention / deletion facts and limits |
| --- | --- | --- |
| Account identity, email, OAuth identity, profile and sessions | Supabase auth; `app/composables/useAuthFlow.ts`, `server/utils/auth.ts`; app-owned profile/preferences in D1 | Auth deletion is part of the durable account deletion job. Supabase location, auth/security logs, SMTP provider and backup retention require dashboard confirmation. |
| Journals, habits/logs, My Story events/phases/plans, preferences | Cloudflare D1 and private R2 for associated media; `server/db/schema.ts`, feature repositories | Saved data remains until user deletion/account deletion subject to actual cleanup. Operational caches/search records are separate. Backups: D1 Time Travel (30 days) plus encrypted off-platform copies of D1 and Supabase auth at Backblaze (US), each deleted after about 30 days; restores replay deletions ([backup-recovery.md](./backup-recovery.md)). Do not promise immediate erasure from every copy. |
| Images/videos and uploaded metadata | Media/upload repositories and Cloudflare R2; original media export | Originals can contain device-supplied metadata, including location. Do not claim EXIF/location is always stripped. Describe permissions narrowly; do not imply access to an entire photo library where only selected files are used. |
| Life Setup source, audio, birth date, category labels and generated drafts | `server/utils/storyExtraction.ts`, `server/db/repositories/storyIngestion.ts`, paid Google Gemini; recorder composable holds local audio | Current policy describes audio as not persisted on app servers; it is still transmitted for processing. Draft lifetime is seven days; commit receipts have a separate 30-day lifetime. Typed source and proposals have different cleanup paths. Google processing/retention is separate from app cleanup. Verify these paths and live paid-project settings before publishing stronger promises. |
| Purchases, entitlements and provider identifiers | RevenueCat, Apple/Google as applicable; Razorpay for web (T0053) | App-side billing associations are included in deletion. Provider financial records can have independent statutory retention. Account deletion does not automatically cancel store subscriptions. Verify actual web checkout data flow and seller/refund responsibility before drafting it as operational. |
| Optional usage events and acquisition | PostHog through `app/utils/analyticsClientControl.ts`; account consent repository | Explicit consent gates capture; localStorage persistence, opaque IDs and closed properties. Replay/autocapture are disabled in code. Event retention is 1 year on the PostHog free plan (verified 2026-10-16; the policy says up to one year), so this is now verified live retention. Account deletion creates a manual provider-erasure handoff with a 30-day target. |
| Error/security diagnostics and infrastructure metadata | Sanitized Sentry, Cloudflare, Supabase; `lib/observability/sentry-scrub.ts`, security operations runbook | Sentry runbook targets 30-day retention where supported. Edge/provider metadata and network IP visibility are not eliminated by SDK scrubbing. Confirm actual stored logs, provider retention and erasure before promising no identifiers or IP processing. |
| Push tokens, timezone, notification preferences, scheduling/activity state | Native notification bridge, FCM and platform delivery services; reminder and retention repositories | Operational reminder records are distinct from optional analytics. Account cleanup covers tokens and app-owned scheduling data. Verify platform vendor categories and lock-screen content before store declarations. |
| Exports, deletion verification and cleanup records | Private R2/D1; `server/utils/accountExportJobs.ts`, `accountDeletionJobs.ts` | Export download authorization expires seven days after readiness; fallback storage lifecycle is not the same deadline. Deletion blocks account access and runs asynchronously. Completed deletion tombstones retire after 30 days; unresolved storage/provider cleanup can need intervention. |
| Support, billing correspondence and privacy requests | Intended support mailbox (Purelymail); beta feedback in the owner's Google Form, opened from the app's Feedback button (`app/components/app/FeedbackButton.vue`; version, platform and route pattern only, name optional); app and auth email sent by Cloudflare Email Service (T0042) | Establish access, reasonable record retention, identity verification, provider deletion requests and escalation. Avoid asking users to email journal exports or identity documents routinely. |

On-device storage also needs disclosure: essential sessions/preferences, consent state, analytics storage after opt-in, and temporary recordings/downloads. User-downloaded exports remain outside the app's ability to erase. Confirm mobile/web sign-out cleanup rather than promising that every local copy disappears.

## Evidence kept (decided 2026-10-16)

- **Terms acceptance:** the signup notice ("By creating an account, you agree to the Terms of Service and acknowledge the Privacy Policy") sits on the signup screen for every method. Evidence is the account's Supabase `created_at` plus the dated version history of the Terms in Git (`LEGAL_EFFECTIVE` in `app/utils/legal.ts`); no extra per-user record. A material Terms change is notified by email before it takes effect.
- **AI permission (Apple 5.1.2(i)):** small print under Create draft says what you share goes to "a third-party AI service", is not used to train AI or for ads, and that name and email are not sent (the request carries only the prompt, birth date, category names and the source; no account identifiers). Owner wording, 2026-10-17; no provider naming in app UI. Shown on iOS only: Play requires prominent disclosure only for data use users would not expect, and on the web the policies carry it (owner, 2026-10-17; EU point-of-use consent is under K22).

## Retention evidence (2026-10-16)

Full table: `_ops/artifacts/t0040/retention-evidence.md` (local). Verified: production D1 and R2 in eastern North America (`enam`, fresh 2026-10-21), D1 Time Travel 30 days, R2 lifecycle (exports 15 days, export scratch and incomplete uploads 8 days), PostHog free plan 1-year events with replay/autocapture off and IPs anonymised, Sentry US region. Documented defaults: Workers Logs 7 days, Sentry 30 or 90 days by plan (policy says up to 90), Gemini paid tier 55-day abuse logging and no training, FCM token data up to 180 days after last use. Production Supabase: us-east-2, Free (T0035). Gemini paid tier attested by the owner (2026-10-21; production `NUXT_STORY_LIFE_SETUP_PROVIDER_POLICY_ATTESTED=true`). Sign-in audit log (`auth.audit_log_entries`) purged after 90 days by a daily `pg_cron` job in production (2026-10-21). Open: Cashfree contract retention; Purelymail retention; web billing records proposed 8 years after the financial year (accountant to confirm).

## Store privacy declarations

Enter these in the consoles; they match `ios/App/App/PrivacyInfo.xcprivacy` and the Privacy Policy. Nothing is used for tracking or advertising; everything is linked to the user's account; all data is encrypted in transit.

| Data | Apple App Privacy | Google Play Data safety | Purpose | Optional |
| --- | --- | --- | --- | --- |
| Email address, name | Contact Info | Personal info: email address, name | App functionality, account management; Play also lists developer communications for email (trial and terms emails) | Name optional |
| Birth date (Life Setup) | Not yet declared (T0046) | Personal info: other info | App functionality | Yes |
| Journal, Story, habits and other content | User Content: other user content | App activity: other user-generated content | App functionality | No |
| Photos and videos | User Content: photos or videos | Photos and videos | App functionality | Yes |
| Life Setup recording | User Content: audio data | Audio: voice or sound recordings | App functionality | Yes |
| Purchases | Purchases: purchase history | Financial info: purchase history | App functionality | Yes |
| Account ID | Identifiers: user ID | Personal info: user IDs | App functionality, analytics | No |
| Push token | Identifiers: device ID | Device or other IDs | App functionality | Yes |
| Crash and error data | Diagnostics: crash data | App info and performance: crash logs, diagnostics | App functionality | No |
| Product events | Usage Data: product interaction | App activity: app interactions | Analytics | Yes (consent) |
| Feedback form (Google Forms, while the Feedback button is on) | User Content: customer support (not linked to the account) | App activity: other user-generated content | App functionality | Yes |

Play: data is not "shared" (all recipients are service providers acting for us); users can request deletion in the app and at `https://allmydays.co/delete-account` (Play's deletion URL; it redirects to `/privacy#delete-account`, and production must serve it before any Play review). Account creation: username and password, and OAuth. The optional "delete some data without deleting the account" question is left unanswered: answering Yes needs a public page with those steps. Apple: Sign in with Apple and account deletion are in the app; privacy policy URL `https://allmydays.co/privacy`.

## Drafting rules


- Clearly state that private content is not sold or used for advertising. Explain necessary hosting/processing access; this is server-side privacy, never imply end-to-end encryption or that operators can never access data, and do not volunteer a statement either way (owner, 2026-10-30).
- Commercial posture (owner, 2026-10-30): purchases final after the 14-day first-purchase refund unless law requires otherwise; no pro-rata refunds; service may change or close with notice and time to export; liability capped at 12 months' payments (counsel to confirm, KIM K22); news emails only with unsubscribe and consent where required; describe safeguards as designed behaviour, not absolutes. Resulting promises: [H_guarantees.md](H_guarantees.md).
- Limit the content licence to providing, securing, backing up and operating the service. Users retain ownership. Avoid perpetual promotional/model-training licences.
- Explain that journals may contain sensitive information and information about other people. Counsel must assess sensitive-data processing grounds, including GDPR Article 9 where applicable; a contract alone is not a universal answer. Avoid imposing a blanket requirement to obtain permission from everyone mentioned in a private journal.
- State accurately that paid Gemini terms exclude using prompts/responses to improve Google's products, while allowing limited safety/security retention. Verify project billing, optional data-sharing settings and current terms. Do not promise zero retention or universally on-device audio processing.
- Distinguish service delivery, security and legally required records from optional analytics. No new marketing/ad tracking is implied by this plan. Keep cookie/device-storage information within the Privacy Policy; a separate cookie policy is unnecessary at present.
- Describe service changes and material-term notices fairly. Preserve access to export/deletion. Use India/Karnataka as a proposed governing-law framework only after review; preserve mandatory local consumer rights and lawful remedies.
- Explain each purchase channel, recurring price/period, renewal, cancellation, downgrade/data consequences and refunds before purchase. Do not use blanket "no refunds" wording or assume store terms waive statutory rights. Confirm withdrawal/cancellation rules for international digital services.
- Use a narrow liability clause with non-excludable rights preserved. Avoid a sweeping consumer indemnity. State that journaling/habit reminders and AI drafts are not medical advice or guaranteed safety-critical reminders.

## Sources

- [Apple App Review Guidelines, 5.1.1 and 5.1.2](https://developer.apple.com/app-store/review/guidelines/)
- [Google Play account deletion](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en)
- [Google Play User Data policy](https://support.google.com/googleplay/android-developer/answer/10144311?hl=en)
- [Gemini API terms](https://ai.google.dev/gemini-api/terms)
- [Apple EU trader requirements](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements/)
- [Google developer-account requirements](https://support.google.com/googleplay/android-developer/answer/13628312?hl=en)
- [India DPDP Rules notification, 13 November 2025](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf)
