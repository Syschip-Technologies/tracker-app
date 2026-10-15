# Ticket T0040 — Legal launch: pending decisions and launch work

Renumbered on 2026-10-12: originally T0037, then T0039 to avoid the mobile/backend collisions; now T0040 after resolving root's duplicate T0036 and advancing subsequent tickets.

Type: ui+api
Created: 2026-10-11 17:00

## Status

_As of 2026-10-15._
- **Decided (owner, 2026-10-15):** four pages; Terms-only 18+; operator protections without overriding mandatory consumer rights; iPhone-only v1. Refunds (agent, delegated): 14-day money-back on the first web purchase; annual web renewal refundable within 7 days on request; no voluntary refunds for monthly renewals/partial periods; deletion ends Pro without automatic refund; store purchases via Apple/Google; handled by email through the operator refund endpoint.
- **Done (draft, uncommitted):** `/privacy` (Cashfree, Accept/Deny/Not now, anchors kept), `/privacy/choices` (Play deletion URL), `/subprocessors`, `/terms`; footer, signup wording, paywall (guarantee line), web and mobile Privacy settings link the policies (native opens the system browser). Gemini permission dialog gates every `/process` request; acceptance stored as preference `lifeSetupAiPermission` (version, time); manual-entry alternative; one-line disclosure stays.
- **Not done:** Terms acceptance evidence (version/time) is not stored; see Implementation notes.
- **Owner before production:** counsel review; verify the items in Implementation notes; confirm support mailbox delivery and a named request owner; CIN; Apple App Privacy and Play Data safety/deletion URL forms.

## User Summary

- Close the legal/disclosure gaps found during launch preparation and publish accurate policies once the pending decisions are made.

## Worker Instructions

Decisions are recorded in Status (2026-10-15).

### Implementation notes (2026-10-15)

- Unverified facts kept out of visible copy (HTML comments at the top of each page): CIN and registered spelling; website identity/address obligation; provider regions, DPAs and transfer safeguards; configured retention for Supabase, D1/R2 backups, Sentry, PostHog, RevenueCat, Cashfree, stores and Purelymail; Gemini paid-project status and logging/data-sharing off (the paid-service no-training statement and the earlier "logging disabled" claim were removed until verified); provider privacy-policy URLs on `/subprocessors`; five-business-day refund target (not published).
- Agent choices for counsel to check: liability cap = greater of 12 months' fees or US$50; narrow indemnity (claims by others from breach/unlawful use); discontinuation refunds the unused paid period where law requires.
- Contractual acceptance evidence: signup shows the new wording but stores no version/time. Email signup could add it to Supabase user metadata, but OAuth paths cannot and metadata is user-editable, so a server-side record is a follow-up.
- `/app/settings/data?view=delete` opens the deletion view directly (used by `/privacy/choices`).
- Pricing FAQ says "Settings → Plan"; the section is labelled "Plan and usage".

### Specific gaps found

1. `app/pages/terms.vue` is a placeholder. `app/pages/privacy.vue` calls itself a product summary, not a finalized policy, and names Paddle rather than the confirmed launch provider.
2. Signup currently says the user agrees to both Terms and Privacy Policy. Prefer: **"By creating an account, you agree to the Terms of Service and acknowledge the Privacy Policy."** This does not replace any separately required processing consent. Cover email and OAuth entry points when implementing contractual acceptance; retain minimal version/time evidence rather than extra identifying data. The owner is handling the other signup pathways.
3. No public privacy-choices/deletion-request route was found. Existing authenticated export/deletion controls should be reused; a public email route can provide the access-recovery/request fallback without a new request-management backend. Never perform deletion from an unauthenticated email claim without proportionate ownership verification.
4. The inspected Story setup UI contains no named Gemini/provider-sharing disclosure or explicit permission step. Apple requires disclosure and explicit permission before sharing personal data with third-party AI. Add a concise notice at the AI action naming Google, the data sent and purpose, with a clear affirmative action and a manual-entry alternative. Microphone OS permission and Terms acceptance do not substitute for this.
5. Current privacy copy says analytics is enabled by choosing "Allow"; the recent UI uses Accept / Deny / Not now. Align copy with the actual consent flow. Preserve opt-in and withdrawal: absence of cookies does not itself remove consent requirements for localStorage/device tracking.
6. Address omission, legal identity/CIN, billing/refund details, applicable processing grounds, transfer safeguards, actual provider retention and a monitored rights-request process are unresolved launch dependencies.

Do not silently change these product flows as part of drafting. Make the legal text and necessary implementation changes together after the decisions and review are settled.

### Small launch workflow

1. **Factual confirmation:** verify company identity, monitored contact, permitted website disclosures, enabled vendors, processing regions/DPAs, backup/log retention and billing terms. Record evidence dates without secrets or home addresses in public artifacts.
2. **Draft:** produce the four pages from this inventory and actual launch behavior. Keep unresolved facts in internal notes, never publish guessed vendors/retention dates or placeholder legal text as final.
3. **Targeted legal review:** Indian technology/consumer/privacy counsel reviews website identity/address obligations (including company publication and e-commerce rules where applicable), terms-only 18+ eligibility/Gemini compatibility, sensitive life data, international scope/transfers, consumer subscriptions/refunds and current/phased Indian obligations. Determine whether an EU/UK representative or other regional requirement applies; do not assume a global policy resolves jurisdictional duties.
4. **Implement matching controls:** resolve AI disclosure/permission, public request route, policy links/version evidence and PayGlocal integration. Use existing consent/export/deletion systems. Set up mailbox aliases, SPF/DKIM/DMARC and a simple restricted request log; a helpdesk platform is optional.
5. **Store/payment declarations:** derive Apple App Privacy, Google Data Safety/deletion URL, permission explanations and payment-provider disclosures from actual enabled SDK behavior. The owner handles registrations. Include vendor processing, optional collection and uploaded content; a package dependency alone is not proof that data is collected.
6. **Focused launch check:** inspect public links signed out and on mobile; one synthetic analytics accept/revoke flow; AI notice before transfer; export/delete/request access including a lost-login case; checkout/cancel/refund instructions. Reuse release qualification evidence instead of duplicating broad tests. No tests were run for this planning document.
7. **Maintain:** review only when vendors, purposes, collection, retention, permissions, countries/age eligibility or commercial terms change. Keep request-response and incident escalation duties assigned to a named operator. Distinguish legally required response deadlines from the app's internal 30-day provider-erasure target.

### Payment and remaining-policy review: 2026-10-08

The following are researched recommendations, not accepted commercial terms or an implemented provider change. PayGlocal remains the owner's intended provider; its proposed RevenueCat connection is **not yet established**.

#### Decision framework

Evaluate four things before choosing or promising a payment flow:

| Criterion | Required outcome | Current finding |
| --- | --- | --- |
| Market coverage | Supported purchase and renewal methods for actual launch customers, especially India | PayGlocal's documented hosted recurring flow supports international cards only; domestic cards and UPI SI are explicitly unsupported there. One-time domestic acceptance does not establish domestic recurring support. |
| Operational ownership | Clear owner for collection, mandates, cancellations, refunds, failed payments and entitlement reconciliation | RevenueCat documents RevenueCat Billing with Stripe, Stripe Billing, and Paddle Billing. No first-party PayGlocal connector was found. |
| Legal and total cost | Seller/MoR, tax registration/remittance, invoices, FX, gateway/RevenueCat fees, reserves and disputes are understood | PayGlocal describes itself as a payment aggregator; do not assume it takes MoR tax/seller responsibilities. Obtain the actual merchant agreement and pricing. |
| Customer trust | Predictable charges, easy cancellation, fair refunds and continued control over private content | Fixed monthly/annual plans fit AMD. Avoid metered journal usage, surprise overage charges, or withholding export/deletion after cancellation. |

#### PayGlocal and RevenueCat findings

- PayGlocal documents hosted **PayCollect** checkout, fixed scheduled standing instructions including monthly/yearly, mandate cancellation/status, and full/partial refunds of captured transactions. Prefer hosted checkout so AMD does not handle card details. MID enablement and supported currencies/cards still need confirmation for the actual merchant account.
- Fixed auto debit is scheduled by PayGlocal. Do not also schedule merchant-initiated debits for the same subscription. A refund and cancellation of future debits are separate operations; a successful refund request is not proof of completed bank credit.
- The refund policy assigns refund eligibility to the merchant's published policy and supports API/dashboard initiation. Refunds normally return to the original payment method. Timing depends on the payment method and issuer; do not invent a guaranteed bank-credit deadline.
- RevenueCat's "Track External Purchases" documentation examined here is specifically for Stripe; it is not an arbitrary-gateway import API. RevenueCat Billing itself uses Stripe and currently documents a limitation for customers based in India. Its portal, tax and refund features cannot be assumed available for PayGlocal transactions.
- A custom PayGlocal connection may be feasible, but entitlement grants alone do not establish subscription/revenue/refund synchronization. It would need verified payment events, duplicate/out-of-order handling, reconciliation, mandate cancellation, refund/chargeback handling, and an agreed RevenueCat representation. Get written integration guidance before designing it around assumptions.
- The repo is not ready for that connection by changing keys: `lib/domain/billing.ts` and `server/utils/billingConfig.ts` model Paddle/Apple/Google; `server/utils/revenueCat.ts:sourceForStore` rejects unrecognized stores. Do not relabel PayGlocal as Paddle or weaken this validation.
- **Recommendation:** prefer a supported RevenueCat billing integration for a lean launch. Paddle + RevenueCat is already represented in the repo and provides a documented MoR route, subject to merchant approval and confirmation of payment-method/renewal coverage for target customers. If PayGlocal is required, explicitly budget a custom integration and settle the Indian web-payment gap first; a clearly labelled non-renewing paid period is a possible fallback, not an auto-renewing subscription.

Ask PayGlocal/RevenueCat to confirm: supported connector/API and RevenueCat plan; domestic and international recurring methods enabled on this MID; monthly/yearly mandates and renewal notifications; cancellation/refund/dispute events and status queries; customer management links; seller/tax/invoice responsibilities; transaction/refund/FX/dispute fees and settlement reserves. This is a small commercial/integration confirmation, not a request for a new analytics or billing architecture.

#### Recommended consumer payment/refund terms

- Keep existing Free/Pro packaging and predictable monthly/annual billing. Display total charged, currency, tax treatment, renewal frequency/date and any trial-to-paid transition before authorization. Obtain recurring-payment authorization separately from privacy consent.
- Cancellation stops future renewal; paid access continues to the already-paid period end unless that period is refunded. Provide self-service cancellation through the relevant channel. Handle cancellation/renewal races and duplicate purchases rather than imposing an arbitrary multi-day cancellation cutoff.
- For direct web purchases, offer a **14-day full refund on the first paid purchase**, monthly or annual. Offer a **7-day full-refund window for an accidental renewal**. No routine prorating after those windows, while preserving statutory remedies, duplicate/incorrect-charge corrections and remedies for service failures. Do not inspect journal content to decide eligibility. These are proposed voluntary benefits, not a complete statement of jurisdiction-specific withdrawal law.
- After a full refund, cancel further renewal and end the refunded paid entitlement; preserve any independently paid entitlement from another channel. Preserve saved content and export/deletion access. At Free limits, block only applicable additional usage rather than deleting historical media on downgrade. Confirm long-term inactive/over-quota retention separately before promising perpetual free storage.
- Route Apple/Google purchases through the relevant store refund process and applicable consumer rights; do not promise AMD can unilaterally approve every store refund. If a web MoR is selected, align voluntary guarantees and instructions with its actual policy and authority before publication.
- Set an achievable operational target to initiate approved direct-web refunds within **five business days**, with original-method return and issuer-dependent credit timing. Verify staffing/provider terms before publishing that target. Support can handle requests through one monitored inbox; no new helpdesk is necessary.
- Provide receipts, an advance annual-renewal reminder (recommend seven days, or earlier where required), and at least 30 days' notice of price increases where sufficient under applicable rules. New prices apply prospectively and require any mandated reauthorization. Cancellation/account deletion must not leave an AMD-controlled web mandate billing an inaccessible account; store cancellation remains a separately disclosed step.

#### Gemini wording: what remains to confirm

Engineering already establishes the intended payload: submitted text/audio, birth date and enabled Story category labels. Confirm the deployed request still matches that description. We do not need the owner to invent legal wording.

Before enabling production, verify the actual API key's project is using the paid Gemini API terms (not a free-tier key or a different Vertex AI arrangement), optional request logging/data sharing is off, and no additional provider tools or persistent caches are enabled. Record the applicable DPA, processing locations and provider safety-retention/deletion rules; any special zero-retention agreement must be evidenced rather than inferred.

Proposed notice immediately before transmission:

> To create your draft, we'll send your text or recording, birth date and enabled Story category labels to Google Gemini. Google processes this information to generate suggested memories and phases and may retain it for safety and legal purposes. Nothing is added to My Story until you confirm it. [Privacy details]

Use an affirmative **Send to Google and create draft** action and a manual-entry alternative. Keep a concise disclosure visible on subsequent submissions; record only the permission version/time and necessary operational metadata. Microphone permission is separate. Add the paid-service no-training statement in the linked policy after verifying the project's configuration and applicable terms. Retain the owner's Terms-only 18+ decision and its unresolved legal/provider review; do not introduce an age prompt.

#### Actual retention: evidence needed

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
