# Ticket T0040 — Legal launch: pending decisions and launch work

Renumbered on 2026-10-12: originally T0037, then T0039 to avoid the mobile/backend collisions; now T0040 after resolving root's duplicate T0036 and advancing subsequent tickets.

Type: ui+api
Created: 2026-10-11 17:00

## Status

_As of 2026-10-16._ **Done** (owner's practical launch; counsel review deferred to KIM K22).
- **Built (text in existing layouts, D11):** Privacy Policy (`app/pages/privacy/index.vue`, old anchors kept), Terms of Service, Your privacy choices (`/privacy/choices`, also Play's deletion URL), Service providers (`/subprocessors`); company identity in the Terms and Privacy contact sections from `app/utils/legal.ts` (footer: copyright line only); policy links in both settings layouts; Life Setup permission notice without provider naming (D12; shortened 2026-10-17); signup "agree / acknowledge" wording; accurate analytics consent copy; User ID in the iOS privacy manifest.
- **Live on production 2026-10-16** (scoped push to `main`, for Google brand verification); same pages on `dev`. Astra reviewed the drafts twice; its corrections are applied.
- **Evidence:** see Verification below; retention facts in `docs/legal-launch.md`.
- **Moved out:** the EU withdrawal button and refund flow → T0041; store refund mechanics → T0034; the auth audit-log purge (then "up to 90 days" in the policy) → T0035; Article 9 basis, phone omission, Gemini minors, unverified provider contracts → K22/K23.
- **Owner to enter:** the store privacy declarations in `docs/legal-launch.md`.

## Decisions and dependencies

| # | Decision | State | Approver, date |
| --- | --- | --- | --- |
| D1 | Four public pages (`/privacy`, `/terms`, `/privacy/choices`, `/subprocessors` labelled "Service providers") as in `docs/legal-launch.md` | Settled (default accepted) | Developer, 2026-10-16 |
| D2 | **Business identity:** company name, CIN, registered-office address (the owner's home address; no business address exists) and email in the Contact sections of the Terms and Privacy Policy. Revised 2026-10-16: the footer shows only "© year All My Days. All rights reserved." (r.26 asks for the home page; accepted risk, K22). Apple's EU trader listing and Play's organisation profile will show the same address | Settled | Developer, 2026-10-16 |
| D3 | **Grievance officer:** the owner, named with designation and contact (E-Commerce Rules r.4, SPDI r.5(9): acknowledge within 48 hours, resolve within a month), placed low in the privacy/terms pages and footer. `operator-10@example.invalid` stays the prominent contact everywhere | Settled | Developer, 2026-10-16 |
| D4 | **Gemini and minors:** keep the status quo (18+ in the Terms only, no age check, no birth-date block) | Settled, accepted risk (K23) | Developer, 2026-10-16 |
| D5 | **Refunds:** a 14-day full refund on the first Pro purchase, consistent across channels as far as each allows, stated as additional to statutory rights and shown next to the purchase button. Web (Cashfree): we refund, and the same flow is the EU online withdrawal function (in force 2026-06-19). Google Play: we refund (RevenueCat/Play refund API). App Store: Apple decides; the policy points to Apple's refund request, and RevenueCat's refund-request handling is set to recommend granting within 14 days. Store-side mechanics belong to T0034 | Settled | Developer, 2026-10-16 |
| D6 | Accidental-renewal refund (7 days): **dropped** (voluntary; the UK subscription regime expected in 2027 may bring a renewal cooling-off back, K22) | Settled | Developer, 2026-10-16 |
| D7 | Annual renewal reminder 15–45 days before renewal, web only (stores send their own); already specified in T0041 | Settled (obligation, T0041) | — |
| D8 | Legal review by counsel: not a launch blocker; tracked as KIM K22 | Settled | Developer, 2026-10-16 |
| D9 | Signup wording, Gemini pre-send notice, minimal acceptance evidence, public request route: the defaults below | Settled (defaults) | Developer, 2026-10-16 |
| D10 | Phone number not published (owner privacy); an accepted gap against r.26 | Settled, accepted risk (K22) | Developer, 2026-10-16 |
| D11 | Scope: text in existing layouts only; no new UI design or components | Settled | Developer, 2026-10-16 |
| D12 | No Google/Gemini naming in the app's own UI; the in-app notice became one line, "not used to train AI or for ads, name and email not sent" (owner, 2026-10-17); the public Privacy Policy and Service providers pages name Google | Settled | Developer, 2026-10-16 |
| D13 | Browser verification mode: runtime (signed-out page checks), chosen under the owner's end-to-end instruction | Settled | Developer, 2026-10-16 |

## Verification (2026-10-16)

| Check | Result |
| --- | --- |
| `/privacy`, `/privacy/choices`, `/terms`, `/subprocessors` render signed out (local dev, 1536px and 390px) | Pass: titles, all section anchors, no horizontal overflow, 0 console errors or warnings |
| Same pages on production (`https://allmydays.co`) | Pass: HTTP 200 with the new titles; company details in the Terms and Privacy contact sections; footer reduced to the copyright line at the owner's request |
| Lint (changed files) and `pnpm -s gate --dev` | Pass: 0 lint errors; typecheck passed |
| Factual claims against code | Astra review with file:line evidence; corrections applied (push payload, Cashfree fields, birth-date wording, deletion exceptions, analytics fields) |
| Provider retention and regions | `_ops/artifacts/t0040/retention-evidence.md`: D1/R2 APAC, D1 Time Travel 30 days, PostHog 1 year, Sentry US verified; the rest documented defaults or owner-to-confirm |
| In-app settings links | Not run (needs a signed-in browser); uses the existing `MobileListRow`/`NuxtLink`; typecheck passed |

## User Summary

- Close the legal/disclosure gaps found during launch preparation and publish accurate policies once the pending decisions are made.

## Worker Instructions

Work from *Decisions and dependencies*; where a section below conflicts with it, the decisions table wins.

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
- Provide receipts, an advance annual-renewal reminder (15–45 days before, per T0041; superseded the earlier seven-day proposal), and at least 30 days' notice of price increases where sufficient under applicable rules. New prices apply prospectively and require any mandated reauthorization. Cancellation/account deletion must not leave an AMD-controlled web mandate billing an inaccessible account; store cancellation remains a separately disclosed step.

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
- **Sentry/PostHog:** actual project event retention, disabled replay/autocapture, and historical-data erasure procedure. Existing runbook targets are 30 days for Sentry and 1 year (PostHog free plan) for PostHog where supported, not verified settings.
- **RevenueCat/PayGlocal/stores:** customer-record erasure versus legally retained transaction, tax, fraud and dispute records; retention duration/criteria under the contracted service.
- **Support email:** selected provider, inbox access, deletion/archive policy and a named owner for privacy requests. One inbox with aliases remains sufficient.

Public policy drafting can proceed with these items visibly unresolved internally, but do not publish guessed fixed periods or claim immediate deletion across providers. The existing 30-day analytics-erasure target describes AMD's follow-up process; it does not establish every provider's retention.

Additional sources reviewed:

- [PayGlocal recurring payments](https://payglocal.in/recurring-payments-subscriptions) and [PayCollect auto-debit reference](https://payglocal.in/docs/api-reference/payments-v2/paycollect/si-auto-debit): international-card limitation and scheduled fixed debits.
- [PayGlocal refund API](https://payglocal.in/docs/api-reference/payment/refund) and [refund policy](https://payglocal.in/refund-policy): full/partial refunds, merchant eligibility decisions and original-method return. API pages were available in the earlier research; repeat fetches later returned HTTP 403, so confirm current merchant documentation during integration.
- [RevenueCat web overview](https://www.revenuecat.com/docs/web/overview), [RevenueCat Billing](https://www.revenuecat.com/docs/web/web-billing/configuring-overview), and [external Stripe purchases](https://www.revenuecat.com/docs/web/integrations/stripe/track-external-purchases): supported engines, India limitation for RevenueCat Billing, and scope of external import.
- [RevenueCat Paddle integration](https://www.revenuecat.com/docs/web/integrations/paddle): Paddle owns billing/subscription management and acts as MoR; RevenueCat Billing features are not automatically shared across engines.
