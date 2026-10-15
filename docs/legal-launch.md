# Legal launch plan and factual inventory

Status: internal reference, not a legal sign-off. Draft pages implemented 2026-10-15 (`app/pages/privacy/`, `terms.vue`, `subprocessors.vue`; shared frame `app/components/legal/LegalDocument.vue`); counsel review and fact verification pending before production. Launch work and open items are in [T0040](../tickets/T0040__legal-launch-pending-decisions.md).
Reviewed: 2026-10-07. Repository findings below do not verify live vendor settings.

## Confirmed product decisions

- Operator: **Syschip Technologie Private Limited**, Karnataka, India. Confirm the exact registered spelling and CIN against company records before publication.
- Worldwide launch with free and paid access. Worldwide availability remains subject to applicable sanctions, provider availability, and mandatory consumer/privacy law.
- Eligibility: **18+ in the Terms only**. Per the product owner's instruction, do not add an age declaration, gate, or additional birth-date collection. This does not verify age; assess its sufficiency for the intended audience and Gemini restrictions during legal review.
- Web payment provider (decided 2026-10-12): **Cashfree** subscriptions bridged into RevenueCat ([T0041](../tickets/T0041__cashfree-web-billing-and-revenuecat-bridge.md)); not yet implemented. Cashfree is a payment aggregator, not the merchant of record: the operator owns tax, invoices, refunds and consumer-law obligations. Prices: $7.99/month or $49.99/year USD; ₹299/₹1,999 INR including GST. No trials at launch. Apple Pay is not available for subscriptions.
- Guided Life Setup, including audio/text processing through paid Google Gemini, is intended to be enabled at launch.
- Public domain: `allmydays.co`. Use one monitored `operator-10@example.invalid` inbox for support, privacy requests, and complaints initially. `hello@allmydays.co` and `billing@allmydays.co` may be aliases to the same inbox. Mailbox creation, delivery and ownership have not been verified.
- The owner supplied a business address separately and requests **no postal address on public web pages**. Do not copy it into public source/content or this document. The owner will handle other registration pathways. Website disclosure remains an unresolved legal-review item, not an exemption established by this decision.

## Minimal maintainable setup

Accepted 2026-10-15 (T0040).

Keep four short public pages and this internal inventory. No legal SaaS subscription, separate per-platform policies, or general consent-management platform is needed for the current design.

| Page | Purpose |
| --- | --- |
| `/privacy` | One global Privacy Policy covering web, Android and iOS, with regional rights sections where needed. Explain data/purposes, recipients, processing grounds, international transfers, retention, security limits, rights and contacts. |
| `/terms` | One consumer agreement: eligibility, service, content ownership, subscriptions/refunds, acceptable use, termination, liability and mandatory consumer protections. Include cancellation/refund rules here unless the payment provider specifically requires a separate URL. |
| `/privacy/choices` | Public instructions and actionable paths for optional analytics, export, deletion and other requests; usable without installing the app. Provide a monitored email fallback for users who cannot sign in. |
| `/subprocessors` | Label the page **Service providers**. List each actual vendor, purpose, data categories, role, processing location/transfer information and relevant privacy links. Payment/store providers may act as independent controllers; do not label every recipient a subprocessor. |

Use version-controlled content and the existing Nuxt page/layout system. Do not add a CMS or Markdown rendering dependency solely for these pages. Keep one authoritative body per document, an effective date/version, and change history in Git. Archive material old versions as needed for accepted contractual terms. Do not maintain competing Markdown and Vue copies of the same published text.

Link policies from the public footer, signup and both settings layouts. Public policy/request URLs must load without login, an installed app, geofencing or a PDF reader. Preserve existing `/privacy#analytics` and other linked anchors. A nested `/privacy/choices` route must use a proper Nuxt parent/index arrangement rather than an inaccessible child of the current page.

## Preliminary engineering inventory

This is the drafting baseline. Check enabled production features and provider accounts before converting it into public assertions. The comprehensive account-owned table inventory remains in `account-data-ownership.json`; do not duplicate that table registry here.

| Data / purpose | Current owners and recipients | Retention / deletion facts and limits |
| --- | --- | --- |
| Account identity, email, OAuth identity, profile and sessions | Supabase auth; `app/composables/useAuthFlow.ts`, `server/utils/auth.ts`; app-owned profile/preferences in D1 | Auth deletion is part of the durable account deletion job. Supabase location, auth/security logs, SMTP provider and backup retention require dashboard confirmation. |
| Journals, habits/logs, My Story events/phases/plans, preferences | Cloudflare D1 and private R2 for associated media; `server/db/schema.ts`, feature repositories | Saved data remains until user deletion/account deletion subject to actual cleanup. Operational caches/search records are separate. Backup retention and restoration handling must be established; do not promise immediate erasure from every copy. |
| Images/videos and uploaded metadata | Media/upload repositories and Cloudflare R2; original media export | Originals can contain device-supplied metadata, including location. Do not claim EXIF/location is always stripped. Describe permissions narrowly; do not imply access to an entire photo library where only selected files are used. |
| Life Setup source, audio, birth date, category labels and generated drafts | `server/utils/storyExtraction.ts`, `server/db/repositories/storyIngestion.ts`, paid Google Gemini; recorder composable holds local audio | Current policy describes audio as not persisted on app servers; it is still transmitted for processing. Draft lifetime is seven days; commit receipts have a separate 30-day lifetime. Typed source and proposals have different cleanup paths. Google processing/retention is separate from app cleanup. Verify these paths and live paid-project settings before publishing stronger promises. |
| Purchases, entitlements and provider identifiers | RevenueCat, Apple/Google as applicable; Cashfree for web (T0041, pending) | App-side billing associations are included in deletion. Provider financial records can have independent statutory retention. Account deletion does not automatically cancel store subscriptions. Verify actual web checkout data flow and seller/refund responsibility before drafting it as operational. |
| Optional usage events and acquisition | PostHog through `app/utils/analyticsClientControl.ts`; account consent repository | Explicit consent gates capture; localStorage persistence, opaque IDs and closed properties. Replay/autocapture are disabled in code. Runbook targets 13-month event retention where supported, but this is not verified live retention. Account deletion creates a manual provider-erasure handoff with a 30-day target. |
| Error/security diagnostics and infrastructure metadata | Sanitized Sentry, Cloudflare, Supabase; `lib/observability/sentry-scrub.ts`, security operations runbook | Sentry runbook targets 30-day retention where supported. Edge/provider metadata and network IP visibility are not eliminated by SDK scrubbing. Confirm actual stored logs, provider retention and erasure before promising no identifiers or IP processing. |
| Push tokens, timezone, notification preferences, scheduling/activity state | Native notification bridge, FCM and platform delivery services; reminder and retention repositories | Operational reminder records are distinct from optional analytics. Account cleanup covers tokens and app-owned scheduling data. Verify platform vendor categories and lock-screen content before store declarations. |
| Exports, deletion verification and cleanup records | Private R2/D1; `server/utils/accountExportJobs.ts`, `accountDeletionJobs.ts` | Export download authorization expires seven days after readiness; fallback storage lifecycle is not the same deadline. Deletion blocks account access and runs asynchronously. Completed deletion tombstones retire after 30 days; unresolved storage/provider cleanup can need intervention. |
| Support, billing correspondence and privacy requests | Intended support mailbox (Purelymail); app and auth email sent by Cloudflare Email Service (T0042) | Establish access, reasonable record retention, identity verification, provider deletion requests and escalation. Avoid asking users to email journal exports or identity documents routinely. |

On-device storage also needs disclosure: essential sessions/preferences, consent state, analytics storage after opt-in, and temporary recordings/downloads. User-downloaded exports remain outside the app's ability to erase. Confirm mobile/web sign-out cleanup rather than promising that every local copy disappears.

## Drafting rules

- Clearly state that private content is not sold or used for advertising. Explain necessary hosting/processing access; this is server-side privacy, not end-to-end encryption or a promise that operators can never access data.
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
