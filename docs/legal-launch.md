# Legal launch plan and factual inventory

Status: internal planning record, not a published policy or legal sign-off.
Reviewed: 2026-10-08. Repository findings below do not verify live vendor settings.

## Confirmed product decisions

- Operator: **Syschip Technologie Private Limited**, Karnataka, India. Confirm the exact registered spelling and CIN against company records before publication.
- Worldwide launch with free and paid access. Worldwide availability remains subject to applicable sanctions, provider availability, and mandatory consumer/privacy law.
- Eligibility: **18+ in the Terms only**. Per the product owner's instruction, do not add an age declaration, gate, or additional birth-date collection. This does not verify age; assess its sufficiency for the intended audience and Gemini restrictions during legal review.
- Web payment provider: **PayGlocal**, planned but not yet wired into the backend. Do not describe Paddle as the launch provider merely because it exists in configuration. Do not assume PayGlocal is the merchant of record or assumes the operator's tax/refund obligations; confirm the signed arrangement.
- Guided Life Setup, including audio/text processing through paid Google Gemini, is intended to be enabled at launch.
- Public domain: `allmydays.co`. Use one monitored `operator-10@example.invalid` inbox for support, privacy requests, and complaints initially. `hello@allmydays.co` and `billing@allmydays.co` may be aliases to the same inbox. Mailbox creation, delivery and ownership have not been verified.
- The owner supplied a business address separately and requests **no postal address on public web pages**. Do not copy it into public source/content or this document. The owner will handle other registration pathways. Website disclosure remains an unresolved legal-review item, not an exemption established by this decision.

## Minimal maintainable setup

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
| Purchases, entitlements and provider identifiers | RevenueCat, Apple/Google as applicable; PayGlocal web integration pending | App-side billing associations are included in deletion. Provider financial records can have independent statutory retention. Account deletion does not automatically cancel store subscriptions. Verify actual web checkout data flow and seller/refund responsibility before drafting it as operational. |
| Optional usage events and acquisition | PostHog through `app/utils/analyticsClientControl.ts`; account consent repository | Explicit consent gates capture; localStorage persistence, opaque IDs and closed properties. Replay/autocapture are disabled in code. Runbook targets 13-month event retention where supported, but this is not verified live retention. Account deletion creates a manual provider-erasure handoff with a 30-day target. |
| Error/security diagnostics and infrastructure metadata | Sanitized Sentry, Cloudflare, Supabase; `lib/observability/sentry-scrub.ts`, security operations runbook | Sentry runbook targets 30-day retention where supported. Edge/provider metadata and network IP visibility are not eliminated by SDK scrubbing. Confirm actual stored logs, provider retention and erasure before promising no identifiers or IP processing. |
| Push tokens, timezone, notification preferences, scheduling/activity state | Native notification bridge, FCM and platform delivery services; reminder and retention repositories | Operational reminder records are distinct from optional analytics. Account cleanup covers tokens and app-owned scheduling data. Verify platform vendor categories and lock-screen content before store declarations. |
| Exports, deletion verification and cleanup records | Private R2/D1; `server/utils/accountExportJobs.ts`, `accountDeletionJobs.ts` | Export download authorization expires seven days after readiness; fallback storage lifecycle is not the same deadline. Deletion blocks account access and runs asynchronously. Completed deletion tombstones retire after 30 days; unresolved storage/provider cleanup can need intervention. |
| Support, billing correspondence and privacy requests | Intended support mailbox; email vendor not yet confirmed | Establish access, reasonable record retention, identity verification, provider deletion requests and escalation. Avoid asking users to email journal exports or identity documents routinely. |

On-device storage also needs disclosure: essential sessions/preferences, consent state, analytics storage after opt-in, and temporary recordings/downloads. User-downloaded exports remain outside the app's ability to erase. Confirm mobile/web sign-out cleanup rather than promising that every local copy disappears.

## Specific gaps found

1. `app/pages/terms.vue` is a placeholder. `app/pages/privacy.vue` calls itself a product summary, not a finalized policy, and names Paddle rather than the confirmed launch provider.
2. Signup currently says the user agrees to both Terms and Privacy Policy. Prefer: **"By creating an account, you agree to the Terms of Service and acknowledge the Privacy Policy."** This does not replace any separately required processing consent. Cover email and OAuth entry points when implementing contractual acceptance; retain minimal version/time evidence rather than extra identifying data. The owner is handling the other signup pathways.
3. No public privacy-choices/deletion-request route was found. Existing authenticated export/deletion controls should be reused; a public email route can provide the access-recovery/request fallback without a new request-management backend. Never perform deletion from an unauthenticated email claim without proportionate ownership verification.
4. The inspected Story setup UI contains no named Gemini/provider-sharing disclosure or explicit permission step. Apple requires disclosure and explicit permission before sharing personal data with third-party AI. Add a concise notice at the AI action naming Google, the data sent and purpose, with a clear affirmative action and a manual-entry alternative. Microphone OS permission and Terms acceptance do not substitute for this.
5. Current privacy copy says analytics is enabled by choosing "Allow"; the recent UI uses Accept / Deny / Not now. Align copy with the actual consent flow. Preserve opt-in and withdrawal: absence of cookies does not itself remove consent requirements for localStorage/device tracking.
6. Address omission, legal identity/CIN, billing/refund details, applicable processing grounds, transfer safeguards, actual provider retention and a monitored rights-request process are unresolved launch dependencies.

Do not silently change these product flows as part of drafting. Make the legal text and necessary implementation changes together after the decisions and review are settled.

## PayGlocal follow-up — 2026-10-08

- **Confirmed mismatch:** T0034 still mandates Paddle, and `app/utils/billingSdk.ts` implements a Paddle/RevenueCat web purchase and management path. PayGlocal is the intended provider, not an active integration. Revise T0034's web-provider requirements before implementing that work; preserve native Apple/Google billing. Do not assume PayGlocal has the same RevenueCat integration, renewal, cancellation or recovery APIs.
- **Public offer mismatch:** `/pricing` still advertises Plus, Lifetime, $5/$50 pricing, first-purchase seven-day refunds, student discounts and restricted Free journal editing. These conflict with the Free/Pro implementation and cannot be treated as approved commercial terms. Align pricing, checkout disclosures and Terms together before payment-provider submission.
- **Owner decisions needed for drafting:** confirm exact registered company name/CIN and that `operator-10@example.invalid` is monitored; choose the web refund policy. Proposed policy for approval: cancellation stops the next renewal, paid access lasts through the current period, and first web purchases have a seven-day refund request window, with mandatory consumer rights preserved. This proposal is not yet approved or published; treatment of trials, renewals and refund-related entitlement revocation must be explicit.
- **PayGlocal evidence needed:** obtain the onboarding website checklist and confirm the contracted seller/payment role, recurring-payment support for launch markets/currencies, refund execution/settlement timing, and required contact/address disclosures. Add separate cancellation/refund, contact or digital-delivery URLs only if required; do not invent physical shipping promises for this digital service.
- **Implementation pending:** replace placeholder Terms and privacy summary; add public privacy choices and Service providers pages; align signup acknowledgment and policy links; add the named Gemini disclosure/affirmative permission before data transfer. Provider retention/regions and the address-disclosure question remain open from the inventory above.

## Drafting rules

- Clearly state that private content is not sold or used for advertising. Explain necessary hosting/processing access; this is server-side privacy, not end-to-end encryption or a promise that operators can never access data.
- Limit the content licence to providing, securing, backing up and operating the service. Users retain ownership. Avoid perpetual promotional/model-training licences.
- Explain that journals may contain sensitive information and information about other people. Counsel must assess sensitive-data processing grounds, including GDPR Article 9 where applicable; a contract alone is not a universal answer. Avoid imposing a blanket requirement to obtain permission from everyone mentioned in a private journal.
- State accurately that paid Gemini terms exclude using prompts/responses to improve Google's products, while allowing limited safety/security retention. Verify project billing, optional data-sharing settings and current terms. Do not promise zero retention or universally on-device audio processing.
- Distinguish service delivery, security and legally required records from optional analytics. No new marketing/ad tracking is implied by this plan. Keep cookie/device-storage information within the Privacy Policy; a separate cookie policy is unnecessary at present.
- Describe service changes and material-term notices fairly. Preserve access to export/deletion. Use India/Karnataka as a proposed governing-law framework only after review; preserve mandatory local consumer rights and lawful remedies.
- Explain each purchase channel, recurring price/period, renewal, cancellation, downgrade/data consequences and refunds before purchase. Do not use blanket "no refunds" wording or assume store terms waive statutory rights. Confirm withdrawal/cancellation rules for international digital services.
- Use a narrow liability clause with non-excludable rights preserved. Avoid a sweeping consumer indemnity. State that journaling/habit reminders and AI drafts are not medical advice or guaranteed safety-critical reminders.

## Small launch workflow

1. **Factual confirmation:** verify company identity, monitored contact, permitted website disclosures, enabled vendors, processing regions/DPAs, backup/log retention and billing terms. Record evidence dates without secrets or home addresses in public artifacts.
2. **Draft:** produce the four pages from this inventory and actual launch behavior. Keep unresolved facts in internal notes, never publish guessed vendors/retention dates or placeholder legal text as final.
3. **Targeted legal review:** Indian technology/consumer/privacy counsel reviews website identity/address obligations (including company publication and e-commerce rules where applicable), terms-only 18+ eligibility/Gemini compatibility, sensitive life data, international scope/transfers, consumer subscriptions/refunds and current/phased Indian obligations. Determine whether an EU/UK representative or other regional requirement applies; do not assume a global policy resolves jurisdictional duties.
4. **Implement matching controls:** resolve AI disclosure/permission, public request route, policy links/version evidence and PayGlocal integration. Use existing consent/export/deletion systems. Set up mailbox aliases, SPF/DKIM/DMARC and a simple restricted request log; a helpdesk platform is optional.
5. **Store/payment declarations:** derive Apple App Privacy, Google Data Safety/deletion URL, permission explanations and payment-provider disclosures from actual enabled SDK behavior. The owner handles registrations. Include vendor processing, optional collection and uploaded content; a package dependency alone is not proof that data is collected.
6. **Focused launch check:** inspect public links signed out and on mobile; one synthetic analytics accept/revoke flow; AI notice before transfer; export/delete/request access including a lost-login case; checkout/cancel/refund instructions. Reuse release qualification evidence instead of duplicating broad tests. No tests were run for this planning document.
7. **Maintain:** review only when vendors, purposes, collection, retention, permissions, countries/age eligibility or commercial terms change. Keep request-response and incident escalation duties assigned to a named operator. Distinguish legally required response deadlines from the app's internal 30-day provider-erasure target.

## Sources checked

- [Apple App Review Guidelines, 5.1.1 and 5.1.2](https://developer.apple.com/app-store/review/guidelines/): public/in-app privacy policy, retention/deletion, permissions and third-party AI disclosure/permission.
- [Google Play account deletion](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en): in-app deletion plus a public web request resource and service-provider deletion follow-through.
- [Google Play User Data policy](https://support.google.com/googleplay/android-developer/answer/10144311?hl=en): developer responsibility for third-party SDK/AI data handling and disclosures.
- [Gemini API terms](https://ai.google.dev/gemini-api/terms): paid-service processing commitments and API-client under-18 restrictions. A Terms-only age limit is not evidence of compliance with the "likely to be accessed" wording.
- [Apple EU trader requirements](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements/): organizations display their D-U-N-S-associated address; the P.O. box option described for individuals is not a blanket alternative for organizations.
- [Google developer-account requirements](https://support.google.com/googleplay/android-developer/answer/13628312?hl=en): organization legal name/address and developer contacts are public.
- [India DPDP Rules notification, 13 November 2025](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf): rule 1 phases commencement; rules 3, 5-16, 22 and 23 commence eighteen months after Gazette publication. Check the Act commencement notifications, subsequent amendments and other currently applicable Indian obligations at actual launch. Do not describe the entire regime as already in force or its transition as a general privacy exemption.

These sources inform the product plan; the applicability of legal duties and final wording require the targeted review above.

## Payment and remaining-policy review: 2026-10-08

The following are researched recommendations, not accepted commercial terms or an implemented provider change. PayGlocal remains the owner's intended provider; its proposed RevenueCat connection is **not yet established**.

### Decision framework

Evaluate four things before choosing or promising a payment flow:

| Criterion | Required outcome | Current finding |
| --- | --- | --- |
| Market coverage | Supported purchase and renewal methods for actual launch customers, especially India | PayGlocal's documented hosted recurring flow supports international cards only; domestic cards and UPI SI are explicitly unsupported there. One-time domestic acceptance does not establish domestic recurring support. |
| Operational ownership | Clear owner for collection, mandates, cancellations, refunds, failed payments and entitlement reconciliation | RevenueCat documents RevenueCat Billing with Stripe, Stripe Billing, and Paddle Billing. No first-party PayGlocal connector was found. |
| Legal and total cost | Seller/MoR, tax registration/remittance, invoices, FX, gateway/RevenueCat fees, reserves and disputes are understood | PayGlocal describes itself as a payment aggregator; do not assume it takes MoR tax/seller responsibilities. Obtain the actual merchant agreement and pricing. |
| Customer trust | Predictable charges, easy cancellation, fair refunds and continued control over private content | Fixed monthly/annual plans fit AMD. Avoid metered journal usage, surprise overage charges, or withholding export/deletion after cancellation. |

### PayGlocal and RevenueCat findings

- PayGlocal documents hosted **PayCollect** checkout, fixed scheduled standing instructions including monthly/yearly, mandate cancellation/status, and full/partial refunds of captured transactions. Prefer hosted checkout so AMD does not handle card details. MID enablement and supported currencies/cards still need confirmation for the actual merchant account.
- Fixed auto debit is scheduled by PayGlocal. Do not also schedule merchant-initiated debits for the same subscription. A refund and cancellation of future debits are separate operations; a successful refund request is not proof of completed bank credit.
- The refund policy assigns refund eligibility to the merchant's published policy and supports API/dashboard initiation. Refunds normally return to the original payment method. Timing depends on the payment method and issuer; do not invent a guaranteed bank-credit deadline.
- RevenueCat's "Track External Purchases" documentation examined here is specifically for Stripe; it is not an arbitrary-gateway import API. RevenueCat Billing itself uses Stripe and currently documents a limitation for customers based in India. Its portal, tax and refund features cannot be assumed available for PayGlocal transactions.
- A custom PayGlocal connection may be feasible, but entitlement grants alone do not establish subscription/revenue/refund synchronization. It would need verified payment events, duplicate/out-of-order handling, reconciliation, mandate cancellation, refund/chargeback handling, and an agreed RevenueCat representation. Get written integration guidance before designing it around assumptions.
- The repo is not ready for that connection by changing keys: `lib/domain/billing.ts` and `server/utils/billingConfig.ts` model Paddle/Apple/Google; `server/utils/revenueCat.ts:sourceForStore` rejects unrecognized stores. Do not relabel PayGlocal as Paddle or weaken this validation.
- **Recommendation:** prefer a supported RevenueCat billing integration for a lean launch. Paddle + RevenueCat is already represented in the repo and provides a documented MoR route, subject to merchant approval and confirmation of payment-method/renewal coverage for target customers. If PayGlocal is required, explicitly budget a custom integration and settle the Indian web-payment gap first; a clearly labelled non-renewing paid period is a possible fallback, not an auto-renewing subscription.

Ask PayGlocal/RevenueCat to confirm: supported connector/API and RevenueCat plan; domestic and international recurring methods enabled on this MID; monthly/yearly mandates and renewal notifications; cancellation/refund/dispute events and status queries; customer management links; seller/tax/invoice responsibilities; transaction/refund/FX/dispute fees and settlement reserves. This is a small commercial/integration confirmation, not a request for a new analytics or billing architecture.

### Recommended consumer payment/refund terms

- Keep existing Free/Pro packaging and predictable monthly/annual billing. Display total charged, currency, tax treatment, renewal frequency/date and any trial-to-paid transition before authorization. Obtain recurring-payment authorization separately from privacy consent.
- Cancellation stops future renewal; paid access continues to the already-paid period end unless that period is refunded. Provide self-service cancellation through the relevant channel. Handle cancellation/renewal races and duplicate purchases rather than imposing an arbitrary multi-day cancellation cutoff.
- For direct web purchases, offer a **14-day full refund on the first paid purchase**, monthly or annual. Offer a **7-day full-refund window for an accidental renewal**. No routine prorating after those windows, while preserving statutory remedies, duplicate/incorrect-charge corrections and remedies for service failures. Do not inspect journal content to decide eligibility. These are proposed voluntary benefits, not a complete statement of jurisdiction-specific withdrawal law.
- After a full refund, cancel further renewal and end the refunded paid entitlement; preserve any independently paid entitlement from another channel. Preserve saved content and export/deletion access. At Free limits, block only applicable additional usage rather than deleting historical media on downgrade. Confirm long-term inactive/over-quota retention separately before promising perpetual free storage.
- Route Apple/Google purchases through the relevant store refund process and applicable consumer rights; do not promise AMD can unilaterally approve every store refund. If a web MoR is selected, align voluntary guarantees and instructions with its actual policy and authority before publication.
- Set an achievable operational target to initiate approved direct-web refunds within **five business days**, with original-method return and issuer-dependent credit timing. Verify staffing/provider terms before publishing that target. Support can handle requests through one monitored inbox; no new helpdesk is necessary.
- Provide receipts, an advance annual-renewal reminder (recommend seven days, or earlier where required), and at least 30 days' notice of price increases where sufficient under applicable rules. New prices apply prospectively and require any mandated reauthorization. Cancellation/account deletion must not leave an AMD-controlled web mandate billing an inaccessible account; store cancellation remains a separately disclosed step.

### Gemini wording: what remains to confirm

Engineering already establishes the intended payload: submitted text/audio, birth date and enabled Story category labels. Confirm the deployed request still matches that description. We do not need the owner to invent legal wording.

Before enabling production, verify the actual API key's project is using the paid Gemini API terms (not a free-tier key or a different Vertex AI arrangement), optional request logging/data sharing is off, and no additional provider tools or persistent caches are enabled. Record the applicable DPA, processing locations and provider safety-retention/deletion rules; any special zero-retention agreement must be evidenced rather than inferred.

Proposed notice immediately before transmission:

> To create your draft, we'll send your text or recording, birth date and enabled Story category labels to Google Gemini. Google processes this information to generate suggested memories and phases and may retain it for safety and legal purposes. Nothing is added to My Story until you confirm it. [Privacy details]

Use an affirmative **Send to Google and create draft** action and a manual-entry alternative. Keep a concise disclosure visible on subsequent submissions; record only the permission version/time and necessary operational metadata. Microphone permission is separate. Add the paid-service no-training statement in the linked policy after verifying the project's configuration and applicable terms. Retain the owner's Terms-only 18+ decision and its unresolved legal/provider review; do not introduce an age prompt.

### Actual retention: evidence needed

For each enabled production vendor, record **data category, configured retention or contractual criterion, deletion path/delay, backup exception, and evidence date**. Public defaults alone are insufficient. Confirm these from dashboard access or operator-provided settings; no secrets or private content are needed:

- **Google Gemini:** paid-project status, optional logging/sharing, safety retention and deletion exceptions.
- **Cloudflare:** actual D1 recovery window, R2 export/scratch/multipart lifecycle rules, Workers logs and any Logpush destinations. Confirm how deletion is re-applied if a backup is restored.
- **Supabase:** auth/security log and backup retention, region, and the actual outbound authentication email provider.
- **Sentry/PostHog:** actual project event retention, disabled replay/autocapture, and historical-data erasure procedure. Existing runbook targets are 30 days for Sentry and 13 months for PostHog where supported, not verified settings.
- **RevenueCat/PayGlocal/stores:** customer-record erasure versus legally retained transaction, tax, fraud and dispute records; retention duration/criteria under the contracted service.
- **Support email:** selected provider, inbox access, deletion/archive policy and a named owner for privacy requests. One inbox with aliases remains sufficient.

Public policy drafting can proceed with these items visibly unresolved internally, but do not publish guessed fixed periods or claim immediate deletion across providers. The existing 30-day analytics-erasure target describes AMD's follow-up process; it does not establish every provider's retention.

Additional sources reviewed:

- [PayGlocal recurring payments](https://payglocal.in/recurring-payments-subscriptions) and [PayCollect auto-debit reference](https://payglocal.in/docs/api-reference/payments-v2/paycollect/si-auto-debit): international-card limitation and scheduled fixed debits.
- [PayGlocal refund API](https://payglocal.in/docs/api-reference/payment/refund) and [refund policy](https://payglocal.in/refund-policy): full/partial refunds, merchant eligibility decisions and original-method return. API pages were available in the earlier research; repeat fetches later returned HTTP 403, so confirm current merchant documentation during integration.
- [RevenueCat web overview](https://www.revenuecat.com/docs/web/overview), [RevenueCat Billing](https://www.revenuecat.com/docs/web/web-billing/configuring-overview), and [external Stripe purchases](https://www.revenuecat.com/docs/web/integrations/stripe/track-external-purchases): supported engines, India limitation for RevenueCat Billing, and scope of external import.
- [RevenueCat Paddle integration](https://www.revenuecat.com/docs/web/integrations/paddle): Paddle owns billing/subscription management and acts as MoR; RevenueCat Billing features are not automatically shared across engines.
