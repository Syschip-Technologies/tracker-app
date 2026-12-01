# T0041 — Cashfree web billing and the RevenueCat bridge

Type: ui+api
Created: 2026-10-12
Supersedes: the Paddle web channel in [T0029](../T0029__billing-entitlements-and-usage-limits.md) and [T0034](../T0034__billing-provider-activation-and-release-qualification.md). Native IAP, quotas and the server entitlement projection from T0029 stay.
Hands off to: T0034 for real-provider qualification, deletion/cancellation ordering and the closure evidence.

## Status

_As of 2026-12-01._ **CLOSED (owner, 2026-12-01): Razorpay is the fixed web provider ([T0053](../T0053__razorpay-web-billing.md)).** The Cashfree adapter, webhook, hosted-checkout return and config were deleted from `dev`; the last code with them is branch `archive/cashfree-web-billing`. The provider-neutral ledger, sync and RevenueCat outbox continue under T0053. Kept below as the decision record.

_As of 2026-11-23._ **Superseded for the provider decision: Razorpay is the lead web provider (owner, 2026-11-23), built in [T0053](../T0053__razorpay-web-billing.md); PayGlocal is paused ([T0052](T0052__payglocal-web-billing-provider.md)).** This ticket stays the decision record. Its provider-neutral ledger, sync and RevenueCat outbox are reused by T0053, and the Cashfree adapter is kept but no longer selected. The Razorpay test findings below (re-test after international enablement) are the evidence behind T0053.

_As of 2026-11-06._ **Settled (owner, 2026-11-06): Cashfree and Razorpay are out.** The provider-neutral ledger, sync and RevenueCat outbox stay; the Cashfree adapter will be replaced. Candidates: PayGlocal for international cards (UAT dashboard access 2026-11-11; reference and test plan `docs/payglocal-uat.md`, local probe `_ops/payglocal/uat.mjs`; our signing works and one-off USD/INR payments initiate; SI is not enabled on the UAT MID, so recurring tests wait on PayGlocal; the PayGlocal provider build is [T0052](T0052__payglocal-web-billing-provider.md)), with quotes to request from Unlimit India and Pine Labs Online. INR provider still open. Creem is the MoR fallback.

_Earlier, as of 2026-10-21._ **Provider re-evaluation (owner, 2026-10-21): paused until the providers answer the written questions in §Provider re-evaluation.** Cashfree stays the first candidate; PayGlocal is the international challenger; Stripe India (invite requested) is a backup. Analysis and data: `_ops/artifacts/payments/` (fee model, Reddit archive) and Astra sessions 01a15e82, 01a15ea3.

_Earlier status, as of 2026-10-13._ **Paused by the owner (2026-10-13)** at this state; resume with the preview sandbox purchases (USD card, INR UPI) and then the server/RevenueCat/webhook/cancel/refund checks.
- **Outcome so far:** Implemented and on preview (`0052`/`0053` applied, Cashfree sandbox keys installed), off by default (`NUXT_BILLING_WEB_ENABLED=false`).
  - Paddle removed; web is a provider-neutral channel.
  - Ledger (migration `0053`), pure derivation, Cashfree adapter, fenced sync, ordered RevenueCat outbox.
  - Checkout, return and webhook routes; cancel; deletion integration; operator refunds; low-noise notices through T0042.
  - Web paywall fields, stop-renewal, billing-history and "use a different card" (replaces a failing mandate) UI; automatic dispute handling (lost/accepted chargebacks revoke); runbook `docs/web-billing-operations.md`.
- **Changed from the plan (2026-10-13):** mandates are **ON_DEMAND**, not PERIODIC. Cashfree's periodic first charge must fall within 14 days, so AMD raises renewals and retries. Astra reviewed this.
- **Verified evidence:** `test:web-billing` 16/16, `test:email` 10/10, billing 61/61, account-data 50/50, security-privacy, notification-retention; typecheck clean; lint 0 errors (no warnings in changed files). No sandbox or live run yet.
- **Fixed 2026-10-15 (Astra finding):** operator refunds were recorded as successful on request, revoking access and emailing "refunded" before Cashfree confirmed. Refunds are now pending until a sync reads Cashfree's refund status (GET subscription refund; unknown after an hour = failed). Qualify that endpoint and its status values in the sandbox (T0034).
- **Remaining:**
  - **From T0040 D5 (owner, 2026-10-16), before web sales open:** the published Terms promise a full refund within 14 days of the first Pro purchase, plus the EU/UK 14-day withdrawal right on web purchases, refunded within 14 days of the request. Today the request is an email to support handled with the operator reversal endpoint. EU consumers also need an online **withdrawal function** (CRD Art. 11a, in force 2026-06-19): during the first 14 days, a clearly labelled "Withdraw from contract" action in the web Plan and usage section that confirms the request and sends an acknowledgement email; operator processing may stay behind it. UI work here needs the owner's go-ahead (T0040 scope was text only).
  - Sandbox credentials and qualification (T0034).
  - Numbered invoice and credit-note documents, once the accountant specifies the format.
  - Web billing is enabled on preview (2026-10-13; secrets and vars installed; the Cashfree webhook test passes). Next: sandbox qualification (T0034).
- **Decided (owner, 2026-10-13):** cancelling a subscription (Settings → Plan) and deleting the account stay separate; no scheduled "delete at period end". Deleting stops web renewal and ends remaining Pro time with **no automatic refund** (support may refund case by case through the operator reversal endpoint). Store subscriptions must be cancelled in the store; the delete flow says so and links there. Support-assisted recovery is deferred (K14).
- **Decisions needed from the human:** the six Cashfree support questions (Human setup); accountant sign-off on §12/§18.

## Provider re-evaluation (2026-10-21)

Settled by the owner on 2026-10-21 (approver: developer/owner):

| Topic | Decision |
| --- | --- |
| Merchant of record | Not used. Foreign VAT is handled per region once about $1,000 of VAT is owed there (KIM K10, accepted risk). With tax-inclusive prices an MoR cost ~7.5 points more. |
| Prices | Tax-inclusive international prices (as the Terms say). |
| If web billing slips | Launch the apps with store purchases first. |
| App-to-web link | Not at launch. |
| Checkout notice | One text line near the pay button: charged in USD by our payment partner in India; some banks add a foreign transaction fee. |
| Switch rule | Build PayGlocal for foreign cards (Cashfree keeps INR) if Cashfree will not confirm in writing that US/UK/EU cards can subscribe without mandatory 3DS (step-up only when the issuer asks), or if a small genuine-card beta shows repeated avoidable declines (3DS or risk-check codes). |

Findings that drive it (verify again before signing):
- Quoted costs are close, ex-GST: Cashfree 2.99% + 2.5% forex ≈ 5.5%; PayGlocal 2.75% + 0.3% fraud screening + 2.75% forex ≈ 5.8%; Razorpay 3% + 0.9% subscription + undisclosed card FX. At ~$500 web MRR one point ≈ $5/month; approval rates and engineering time dominate.
- PayGlocal's fraud screening excludes recurring/subscription/SI transactions (`payglocal.in/pg-go-tnc`), and its recurring product is international cards only ("supports Recurring Payments only on international credit and debit cards"), so it needs Cashfree beside it for INR.
- Razorpay: non-3DS for international cards is opt-in and Risk-approved, with seller fraud liability; its subscription FAQ requires 2FA on the first charge; settlement up to T+7. Reddit reports from several merchants cite 25–70% international success, mostly 3DS `card_not_enrolled` and risk-check declines.
- PayU recurring cards are INR only (out). Stripe India: invite-only; 4.3% USD-presentment international + 2% conversion; Stripe Billing 0.7% is avoided with RevenueCat Billing; disputes ₹1,000 each; account updater and Radar included on standard pricing; RevenueCat Billing does not support UPI.
- Reddit sentiment (PullPush, 2025+): PayGlocal 60 comments/29 authors (two authors 38%, some promotion); Cashfree 257/202 with copied text across accounts (discounted); Razorpay 613/407. Mention counts, not merchant base rates.
- All three contracts allow settlement withholding and post-termination retention (120–180 days).

PayGlocal docs check (2026-11-03; MID approved for integration, owner): from the public docs repo `PayGlocal-Technologies/payglocal-dev-docs` (last commit 2026-10-27):
- Recurring (standing instructions, SI) is **international cards only**, on hosted PayCollect and on PayDirect; UPI, net banking and domestic cards can't register SI. Indian cards can pay one-off on PayCollect.
- SI: `FIXED` or `VARIABLE`, `numberOfPayments` up to `"N"` (unlimited), `startDate` = first later debit. Auto debit (PayGlocal schedules `FIXED` debits) is a MID setting and disables `ONDEMAND`. On-demand (we raise `/si/sale`) charges immediately with no schedule date, while the ledger raises renewals `WEB_RENEWAL_LEAD_DAYS` (4) early with a future date that Cashfree honours; a PayGlocal gateway needs provider-specific timing (sale only when due, idempotent), checked by a test that no sale is sent before renewal time. Retries/dunning for auto debit and card updater are undocumented.
- Mandate status `POST /si/status`, cancel `PUT /si/status` (final), refund `POST /payments/{gid}/refund` (full/partial), transaction status `GET /payments/{gid}/status` (the documented source of truth).
- The browser callback is an RS256 JWT (`x-gl-token`, verify with the PUBCERT); the documented webhook is plain JSON with no signature, so treat it as a hint and confirm via status (the `webSync` pattern).
- Requests: JWE (RSA-OAEP-256, A128CBC-HS256) body plus a JWS (RS256) `x-gl-token-external` header. The public `payglocal-js-client` is ~50 lines over `jose`, but not Worker-ready as published: `generateJWS.js` calls `importPKCS8(privateKey)` without the algorithm, which `jose`'s WebCrypto runtime (selected on Workers) rejects; it needs `'RS256'`. The Node SDK the docs describe is in a private repo; check whichever SDK is used by producing a JWE and JWS with disposable keys in the Worker runtime.
- The "Product Showcase" the email links (`api-docs-demo-one.vercel.app`, a Flutter app; source in a PayGlocal developer's personal repo, July 2025) has INR SI examples but never says Indian cards can register SI, nor anything on pre-debit notices or bank-side revocation; its webhook-signature sample is hedged ("if plain JSON, skip"). Its Node SDK sample calls `importPKCS8(key, 'RS256')`; the SDK repo it links is private.
- Live check (2026-11-03): `payglocal.in/docs` serves the same pages as that repo and still says SI "supports international cards only". The `PayGlocal-Technologies` GitHub org has no Node SDK beyond `payglocal-js-client` (2022).
- The approval email cites a "travel business" payload: confirm the MID's business category is digital subscriptions.

Written questions sent by the owner are kept with the reply in this section once answered.

PayGlocal questions (owner, 2026-11-03): (1) is SI on Indian-issued cards enabled on our MID; (2) if so, who sends the 24-hour pre-debit notice, and is a bank-side revocation pushed to us; (3) enable on-demand USD card SI, and which Node SDK; (4) MID category and payload for subscriptions. Reply (2026-11-04), mostly a general integration guide:
- Not answered: 1, 2 and 3. The SDK link is again bare `https://github.com/`, and the webhook link is the docs root.
- 4, partly: a "SaaS" PayCollect sample (USD, `billingData` with name, address and email); the category isn't confirmed.
- New: **UPI AutoPay** through PayCollect (`siAllowedPaymentMethods: ["UPI"]`, `VARIABLE`, `maxAmount`, `frequency: ONDEMAND`, start and end dates as `YYYYMMDD`). The mandate goes PENDING → ACTIVE, or INACTIVE or CANCELLED (customer or merchant), and its `mandateId` comes from Get Status. It isn't said whether our MID has it; the owner was earlier told UPI "will take time".
- The endpoints differ from the public docs. The sale is `POST /gl/v1/inreach/si/sale` (`merchantTxnId`, `merchantUniqueId`, `mandateId`, amount, and `invoiceData` with buyer name and address); it returns `SENT_FOR_CAPTURE`, and the final state comes from Get Status by GID or `merchantUniqueId`. Revoke is `POST /gl/v1/inreach/si/update` with `action: REVOKE`; the public docs use `PUT /si/status`. It isn't said whether these apply to card SI.
- Stated requirements: use their SDK, not hand-built JWS/JWE; `Content-Type: text/plain`; the webhook is "required for reliable status updates". It is still unsigned, so it stays a hint confirmed by the status API.
- Still unknown for UPI `ONDEMAND`: whether `/si/sale` sends the NPCI pre-debit notice and waits 24 hours, or we must notify first; and whether a mandate revoked in the customer's UPI app is pushed by webhook.

PayGlocal UAT results (2026-11-11, MID `ptplsyschip82524`; probe `_ops/payglocal/uat.mjs`, reference `docs/payglocal-uat.md`):
- Our JWE/JWS (a `payglocal-js-client` equivalent with the RS256 import fix) is accepted: the USD and INR one-off PayCollect initiations return HTTP 200, `INPROGRESS` and GL-201-001, with a redirect to `api.uat.pygcl.com/gl/payflow-ui/`. The response carries `statusUrl` but no `mandateId`.
- Every standing-instruction initiation (USD card, INR card and UPI AutoPay) is refused: HTTP 400 GL-400-001 "Merchant is not enabled for Standing Instruction transactions". Until PayGlocal enables SI on the UAT MID, none of the recurring questions can be tested.
- The hosted page converts a USD order to INR when the card's BIN is Indian: $7.99 became ₹790.31, about ₹98.9 per dollar, with UAT test card 4111… read as SBI. That fits the rule that Indian cards at an Indian merchant are billed in INR. To check: the conversion rate and its markup, who receives the FX margin, and whether the order's currency or the charged currency is what gets reported back. The docs' `guides/testing.mdx` cards aren't valid in UAT (4111… is declined by the issuer); use `reference/test-cards.mdx` instead.
- Test card 4242… (UK Visa): the page offered the card currency and the customer paid in GBP; there's a "pay in other currency" option, so it's dynamic currency conversion (DCC). The status is `SENT_FOR_CAPTURE` with auth code 831000. It reports `Amount: 7.99`, `Currency: USD`, `txnCurrency: GBP` and `Country: GBP`, but not the GBP amount actually charged. Both the pre-signed `statusUrl` and our signed `GET /payments/{gid}/status` work.
- INR one-off: the domestic test card 5497… and 4111… were both declined by the issuer, yet afterwards Get Status still says `INPROGRESS` with no attempt recorded. A declined attempt doesn't end the order (the page allows retries), so our sync must treat `INPROGRESS` as non-final and expire it. INR card acceptance on our UAT MID is unproven.
- Questions for PayGlocal: (a) can DCC be turned off so foreign cards pay in USD, and who earns the DCC margin; how would DCC apply to SI renewals? (b) why are domestic test cards declined on our MID? (c) the decline reason isn't shown in Get Status.
- One-off orders in GBP, EUR, AUD, CAD, SGD, AED and JPY all initiate on the UAT MID. Not yet checked: whether the hosted page charges in that currency or applies DCC to it.
- DCC results: a GBP order paid with a UK card was charged £6.99 with no conversion offered. An INR order paid with a UK card offered GBP; the customer chose INR, and it was captured at ₹299. A USD order paid with a UK card was taken in GBP when DCC was accepted. Get Status reports `Currency` = order currency, `txnCurrency` = the currency the card was charged in, and `Country` = card country (written as a currency code, "GBP"). The domestic test card 5497… was declined for a third time; INR orders do succeed with a foreign card, so it's domestic-card acquiring on the MID that fails, not INR.
- INR arbitrage (owner concern, 2026-11-11): INR prices are discounted, and a foreign card can pay an INR order. DCC doesn't change what we receive; what leaks the discount is that a foreign card can pay the INR price at all. Controls: ask PayGlocal to restrict INR orders to Indian-issued cards and UPI; otherwise check `Country` after authorisation and refuse or refund non-Indian cards on INR orders (UPI is Indian by construction). Turning DCC off is still preferred (clean amounts, no customer markup), but it's secondary.
- Owner direction on pricing (2026-11-11): show round local prices per country where we have them, using Apple's per-storefront price points from base USD as the reference table; everywhere else, USD. The order currency is fixed when the order is created, before the customer enters a card, so the price has to come from the visitor's location (`cf-ipcountry`, which `webCheckout.ts` already reads for INR vs USD) and their billing country, not the card's country. This needs DCC off. Open: tax (Apple storefront prices include VAT/GST in most regions, and as a non-MoR exporter we'd owe UK/EU VAT on B2C digital sales), and whether PayGlocal settles every currency at the same forex markup.
- GCC offers a third key type, "Webhook JWS Keys" (an RSA public key), which isn't in the public docs. It suggests signed webhooks; still unconfirmed.

Razorpay recheck and search for alternatives (2026-11-06, research agents; key claims checked against primary pages):
- Razorpay pricing (May 2026): international cards "up to 3%" plus "0.9% + platform fees" on card subscriptions (3.9% ex-GST). The card FX markup is unpublished: "zero forex markup" covers bank transfers only. INR is 2% (UPI AutoPay subscriptions fee "on request"). Custom pricing starts above ₹5 lakh a month. The T&Cs allow international settlement up to 15 days. Fees aren't returned on refunds. Funds can be withheld for 120 days after exit.
- Razorpay contradicts itself on international renewals. The subscriptions FAQ says nothing changes for international card debits, but its blog (2026-09-01) says they fail "on the second renewal cycle and every cycle after". The token API is INR-only, so USD recurring means the Subscriptions product, which owns the renewal schedule. Non-3DS still needs Risk approval and puts fraud liability on the seller; two 2026 merchants were refused with a 90-day cooldown. Reddit reports (seven merchants, 2025-02 to 2026-10) put international success at about 10–80%, median about 33%; one merchant got 3 of 10 international renewals through. Trustpilot is 1.4/5. INR fit is good: UPI AutoPay; Razorpay sends the pre-debit notice and debits 25 hours later for UPI, 36 hours later for cards; debit-card recurring only on ICICI, Kotak, Citi and Canara cards.
- No missed provider reaches 5–7% end to end. Fixed fees per charge ($0.40–0.50, about 3 points on $7.99) put every MoR and global gateway at 8% or more before tax: Creem about 8.5%, Dodo about 10–12%, Fungies, 2Checkout, Whop, Tazapay. Others don't onboard Indian exporters or lack international card recurring: Airwallex, Rapyd, Adyen, Checkout.com, Zoho, Easebuzz, Instamojo, Skydo, Xflow, Payoneer. Licensed cross-border aggregators that may fit, unpriced and needing quotes: Unlimit India, Pine Labs Online, BillDesk (formerly Worldline India).
- Cost lever: under the RBI Payment Aggregator Directions 2025 (15 Sep 2025), para 11(i) lets an aggregator that onboarded an Indian exporter directly settle in non-INR currencies. USD settlement could replace the 2.5–2.75% forex markup with a bank conversion (inferred at about 0.25–1%). Ask Cashfree and PayGlocal. The text doesn't name EEFC accounts.

Razorpay re-test after international payments were enabled (owner reopened it for evaluation, 2026-11-21). Probes: `_ops/razorpay/probe.mjs` (live, GET only) and `_ops/razorpay/uat.mjs` (test mode only; evidence in `runs.json`).
- Live account, read-only, from `/v1/preferences` and `/v1/methods`:
  - **On:** international payments (`global: true`, no blocked countries) and DCC. Card recurring on Visa, Mastercard and RuPay credit and prepaid cards. Debit recurring at 51 banks, including HDFC, ICICI, SBI, Axis and Kotak. UPI AutoPay, eMandate and NACH. Apple Pay, with allmydays.co registered. Risk checks by Fingerprint, Sardine and Stripe Radar. Settlement in INR.
  - **Off:** Amex, Diners and JCB (Amex and Diners can be requested in the dashboard), and premium cards (`card_subtype.premium: 0`).
  - The owner turned on the "Superior plan". Razorpay describes it as approving more international card payments and covering fraud chargebacks. Its cost isn't published; the earlier quote listed chargeback protection at +1%.
- Test mode (2026-11-21):
  - USD and INR plans can be created, monthly, yearly and weekly.
  - **USD subscription:**
    - International Mastercard (test card 5104 0155…). The subscription went `active` and the payment was `captured`, with `international: true`.
    - A card token was saved; `base_amount` was ₹725.71 for $7.99. The test-mode fee was ₹28.32, which is 3.9% of the INR base.
    - No DCC prompt appeared.
    - 3DS appeared as a mock bank page.
  - **INR subscriptions:**
    - **UPI AutoPay (intent flow):** active, token saved, fee ₹8.26 including tax.
    - **Indian Visa credit card:** active after OTP-based 3DS, fee ₹8.68.
    - **Indian-card checkout:** the card-saving step adds an RBI tokenisation consent screen and a separate OTP, which can be skipped.
  - Cancelling (`cancel_at_cycle_end: 0`) and a full refund both worked through the API.
  - **Checkout friction:** a mobile number plus email are required, with +91 preselected, before any payment method is shown. International cards also ask for the name on the card and an email. On desktop, UPI is offered only as a QR code, with no field for a UPI ID.
- **Embedded Standard Checkout** (`checkout.js` with `subscription_id`), tested 2026-11-21 with a local page:
  - Prefilling name and email, set read-only, skips the email step and fills in the name on card.
  - `hidden.contact: true` alone doesn't help: the mobile-number modal still appears at Continue. The docs say Razorpay Support has to enable optional contact.
  - Prefilling `contact` (+44) and setting it read-only sends an international card straight to 3DS with no modal at all, and the subscription went active.
  - An Indian card with a +44 contact fails with "Login Failed" at Razorpay's card-saving OTP. With a +91 number it works: RBI tokenisation consent, a save-card OTP that can be skipped, then the issuer OTP.
  - Our current paywall and `webCheckout.ts` (written for Cashfree) collect a phone number before checkout. That has to change as well.
- **Docs and test facts (2026-11-21):**
  - **Deferred signups (`start_at`).** These take a refundable authorisation instead of a payment: $0.50 for USD, ₹5 for INR. Both were refunded, with no invoice attached. The ledger must not grant a paid period for these.
  - **Card and UPI retries.** Failed charges are retried on T+1, T+2 and T+3, then the subscription moves to `halted`. Razorpay emails the customer a card-update link.
  - **Test mode limits.** Card tokens last 3 days, and scheduled charges don't fire on their own: a deferred subscription stayed `authenticated` after its `charge_at`. To simulate renewals and failures, use **Charge this now** / **Charge as Failure** on the test dashboard.
  - **Settlement.** International payments settle at T+7 working days, with early settlement available for a fee. Rolling reserves can hold 30–100% of each payment for up to 75 days; this account's terms are in its dashboard.
  - **International renewals.** The Subscriptions FAQ says international-card debits are unaffected by the RBI rules. Razorpay's blog says renewals fail "from the second cycle", but that refers to card-on-file billing outside a mandate, and the same post names Subscriptions as the fix.
  - **Apple Pay.** Its docs don't mention subscriptions, and test mode can't process Apple Pay tokens.
  - **Superior plan.** Recurring payments need no extra details. The ticket's earlier "Chargeback Shield" is the same product under its old name.
  - **Debit-card recurring.** The FAQ lists four banks, but the live `/methods` lists 51.
- **Renewals in test mode, run with "Charge this now" (2026-11-21):**
  - **International card renewal works.** `sub_U2qiFur4IItupO` on international test card 5104 0600…: the renewal invoice was paid and captured in USD on the same token, `international: true`, `paid_count` 2.
  - **Indian card renewal works.** The ₹299 charge on `sub_U2pxEURommSHYY` sat in `created` through the RBI pre-debit window, then was captured.
  - **Failure path works.** Four forced failures on `sub_U2pOZaLmAwuhNa` moved it to `halted`, with the unpaid invoice still open.
  - **Two USD renewals failed before any payment was created.** Both used test card 5104 0155…, which Razorpay's docs call international credit but the API reports as an Indian (KARB) debit card. That points to a test-data quirk; there's no evidence of a real problem.
- **DCC:**
  - An international card denominated in TND got a "Select currency to pay" prompt, with the **card currency preselected** ("includes currency conversion fee") and USD $7.99 as the second option. Paying in USD worked.
  - **No merchant control for DCC is documented.** The Standard Checkout options, the Custom Checkout docs and the whole India docs index have no DCC or default-currency setting. DCC is an account feature (`features.dcc: true` in `/v1/preferences`). `checkout.js` has `dcc_info.preferred_currency` only under `s2s_apple_pay`.
  - **Ask Razorpay** to turn DCC off for the account, or to make the order currency the default.
- **Astra review (session 01a1fe42, 2026-11-21):**
  - Pilot Razorpay for USD and INR, with PayGlocal as the international fallback.
  - Use embedded checkout and keep the hosted subscription link for card updates and recovery.
  - The ledger must not treat a refundable authorisation as a paid period.
  - Razorpay owns every scheduled debit and retry; the ledger reconciles against its invoices.
  - Store our own attempt record before creating the Razorpay subscription, so a lost create response can be recovered.
  - Use a capped, owner-approved live pilot for evidence on real cards.
- **Pending:**
  - **Renewals.** The weekly subscriptions (USD `sub_U2pOZaLmAwuhNa`, INR UPI `sub_U2pOccrEqBcyKV`) and the deferred ones (USD `sub_U2pxE2P6360yWi`, INR `sub_U2pxEURommSHYY`) need **Charge this now** on the test dashboard. The card tokens expire about 2026-11-24.
  - **Questions to Razorpay:**
    - Do USD renewals succeed on every cycle, given their blog's claim that they fail from the second cycle?
    - What is the FX markup and the Superior plan fee?
    - How long does international settlement take?
    - Can the mobile number be made optional or hidden for international customers?
    - Can DCC be turned off?
    - Why are premium cards off?

## Objective

Sell Pro on the web through Cashfree subscriptions in USD and INR. Feed every verified Cashfree state into RevenueCat so that one RevenueCat entitlement (`pro`) gives access on web, iOS and Android. Keep Cashfree knowledge behind a narrow provider adapter, and keep an AMD-owned ledger that records what happened financially, so that a future second web provider can run alongside Cashfree ("drain migration"). Billing must heal itself: no event may be lost, and missed webhooks must be recovered by polling.

## Decisions and rationale (do not reopen without the owner)

| Topic | Decision | Why |
| --- | --- | --- |
| Native channels | Apple/Google IAP through RevenueCat only. No Cashfree mobile SDK. No in-app link-out to web checkout at launch. Native shows Cashfree subscribers neutral copy ("Purchased on the website"), with no purchase link. | Apple 3.1.1 and the Play payments policy require store billing for in-app digital subscriptions. 3.1.3(b) lets web purchases unlock in the app because IAP is also offered there. Link-outs are allowed only on the US iOS storefront; Google User Choice Billing (India) isn't supported by RevenueCat. |
| Access authority | RevenueCat is the only access read path for every channel. The server keeps its existing flow: `GET /v1/subscribers` → `billing_entitlements` → `billing_access_projection`. Web access appears only after RevenueCat has accepted the External Purchases post. No local break-glass grant. | One authority, and RevenueCat is already critical for native access. EPA posts are processed synchronously. Access lapses at `current_period_ends_at` if no update arrives, which fails safe. |
| Financial record | The AMD Cashfree ledger is the validated *desired state* and the money record. RevenueCat is not the record of what Cashfree settled. | EPA doesn't validate data, and it doesn't track commissions retained on refunds. |
| RevenueCat identity | `customer_id` = the existing opaque, per-environment `billing_customers.app_user_id`, never the Supabase UUID or the email. | `customer_id` can't be changed after posting. Moving a subscription to another customer uses v2 transfer. |
| Cashfree plan type | `PERIODIC` plans, so Cashfree schedules charges and sends RBI pre-debit notices. | `ON_DEMAND` makes AMD the charge scheduler and adds handling for ambiguous charge responses, and it doesn't solve mandate portability. |
| Cancellation | When the user cancels, call Cashfree `CANCEL` immediately (it stops future charges and refunds nothing). AMD keeps access through the paid-through date and posts `will_not_renew`. To resubscribe, the user creates a new mandate whose first charge is at the old period end. | Cashfree has no cancel-at-period-end. |
| Plan change | Not supported in v1 except cancel followed by resubscribing at the period end. A stopped renewal cannot be resumed (Cashfree cancellation is final and a new mandate charges a full period up front); the subscriber can subscribe again once the paid period ends. | EPA has no product-change events; `CHANGE_PLAN` is capped by the mandate's max amount. |
| Prices | USD $7.99/month, $49.99/year. INR ₹299/month, ₹1,999/year, consumer price including GST. India's native store prices are set to the nearest store tier to the web INR price. One Pro tier. | Comparables: Day One Silver, Journey and Habitify Pro are all $49.99/yr. Both prices are hypotheses, to be revisited with retention and contribution data. |
| Trials | **Superseded 2026-10-27 by [T0051](../T0051__seven-day-free-trial.md): a 7-day no-card app trial; store trials and introductory offers stay out.** Original: None on any channel at launch. The first planned experiment, outside this ticket, is a 14-day annual trial offered at the first quota encounter, randomised against immediate purchase. Keep the existing trial-history code and don't create store intro offers. When access ends, the existing downgrade contract applies (T0029 §3). | The Free plan already works as the trial. A trial gives away value the user keeps, so measure it before adopting it. |
| Renewal discounts | None at launch (owner + Astra, 2026-10-12). The annual reminder states the date, amount, period and cancel link, plus one value sentence. A later experiment: offer 20% off one annual renewal before cancellation is confirmed (cancel stays equally easy), once per account, randomised against no offer and judged on net contribution. | A blanket discount pays everyone, including those who would renew anyway. At a 70% renewal rate, 20% off needs 87.5% renewal just to break even. |
| Currency and eligibility | Cloudflare country *suggests* INR for India, and the user can switch. Choosing INR requires a declared billing country of India and an India-only instrument (UPI AutoPay or an Indian-issued card). USD plans use international cards. Prefer a provider-side domestic-only restriction; otherwise check the instrument's country on the authorisation and cancel and refund a non-Indian instrument. Accept modest leakage. | Indian cards can't run USD subscriptions, so the split mostly enforces itself. |
| Customer phone | Cashfree's create-subscription API requires `customer_phone` as well as email. Cashfree uses it for payment links and mandate/pre-debit notifications. Dummy numbers are blocked for card mandates. Cashfree only documents a merchant default number, agreed with the account manager, for one-time orders. **INR:** collect the phone; Indian UPI and card mandates depend on it, and Indian users expect it. **USD:** ask Cashfree whether an agreed default number is allowed for international card subscriptions. If it is, skip the field. If not, collect it as one field with country code, `autocomplete="tel"` and the reason shown ("Your bank sends renewal notices here"). Don't store the phone in D1; pass it through to Cashfree. | Asking for a phone without a reason is a well-known cause of checkout abandonment. One autofilled field with a stated reason costs little, and skipping it where Cashfree allows removes the cost entirely. |
| Payment methods | INR: `upi` and `card` (no eNACH; it's slow, T+4, and needs bank details). USD: `card` only. Set `plan_max_amount` below ₹15,000 or its equivalent so no extra authentication (AFA) is needed and cards and UPI stay visible. | Per the Cashfree FAQ. |
| Grace period | 7 days after a failed card renewal. The scheduler retries the charge on days 1, 3 and 6 (Cashfree allows at most 3 per cycle). Access continues during grace. After that, `in_billing_retry` without access until the mandate dies or a charge succeeds. | Routine default. UPI keeps its own automatic retries. |
| Quick checkout | None. UPI AutoPay intent is the fast path in India. Cashfree One Click Checkout is for e-commerce, and Card Link works only on Cred/Android; neither is documented for subscriptions. Apple Pay doesn't support subscriptions. | Per the docs and Cashfree support. |

## Provider facts this design depends on (requalify on implementation)

Cashfree Subscriptions (PG API; pin the `x-api-version` you qualify, currently `2025-01-01` in the samples and `2026-01-01` latest):
- **Flow:** server `POST /pg/subscriptions` returns `subscription_session_id`. The browser runs `cashfree.js` `subscriptionsCheckout({subsSessionId, redirectTarget})`. Cashfree then POSTs signed form fields to `return_url`: `cf_status`, `cf_subscriptionId`, `signature`. A GET-only page receives 405.
- **Required fields:** `subscription_id` (merchant-chosen and unique), `customer_details.customer_email`, `customer_details.customer_phone`, and the plan (by `plan_id` or inline). Card and UPI authorisation is at least ₹1 or the currency equivalent, optionally auto-refunded.
- **Webhooks** are configured in the dashboard's **Subscriptions** tab, which is separate from PG webhooks. Signature: `Base64(HMAC-SHA256(x-webhook-timestamp + rawBody, secret))`. Delivery is at least once and **unordered**. **Subscription webhooks can't be replayed**, so poll the fetch APIs.
- **Statuses:** INITIALIZED, BANK_APPROVAL_PENDING, ACTIVE, ON_HOLD, PAUSED, CUSTOMER_PAUSED, CUSTOMER_CANCELLED, CARD_EXPIRED, LINK_EXPIRED, EXPIRED, COMPLETED, CANCELLED.
- **Failed payments:** cards and eNACH are **not retried automatically**; a failure moves the subscription to `ON_HOLD`. The merchant may `RETRY` a payment at most 3 times per cycle. UPI retries itself.
- **No card update**, and no hosted customer portal. A UPI user can pause or cancel from their UPI app.
- **Refunds:** `POST /subscriptions/{id}/refunds`; Cashfree keeps its fees.

RevenueCat External Purchases (beta; spec at `https://www.revenuecat.com/docs/redocusaurus/openapi-external-purchases-beta.yaml`):
- **Endpoint:** `POST /v1/receipts/external` with the External Source app's secret key, body `{purchase, payment}`. A subscription is a chain of periods keyed by a stable `source_subscription_identifier`.
  - **Generators** create a new period: purchase, renewal, recovery.
  - **Mutators** edit the current period and must match one **identical boundary to the millisecond**, with a strictly later `updated_at`.
  - `gives_access:false` ends access at the time of the update.
  - Expiry must be posted explicitly, including `current_period_starts_at`.
- **Payments** attach to a period purely by `processed_at`, can't be changed once attached, and are deduplicated by `payment_identifier`. Refunds are new negative payments; revoking access also needs a separate purchase update.
- **Updates older than 30 days** are a silent backfill and fire no webhooks.
- **Limits:**
  - `customer_id` can't be changed;
  - no product-change events;
  - no validation of posted data;
  - a different subscription identifier creates a concurrent transaction;
  - the webhook `store` value for external purchases isn't documented.

## Architecture

```text
Cashfree webhook ─┐                       ┌─ outbox (per-subscription FIFO) ─► RC POST /v1/receipts/external
Cashfree poll ────┼─► verify ─► fetch ─► ledger transition (fenced) ─┤
Checkout return ──┘   (sig)   (auth.)   + financial events           └─ after 2xx: refreshAccountEntitlement(user)
                                                                             (existing RC read → projection)
```

1. **Provider seam.** `server/utils/billing/providers/cashfree.ts` holds Cashfree HTTP, signatures and status mapping only. Its narrow interface: `createCheckout`, `fetchSubscription`, `fetchPayments`, `cancel`, `retryPayment`, `refund`, and `parseWebhook` → normalized event. Don't build a framework; a second provider would be a sibling file. RevenueCat sync is a separate module (`server/utils/billing/revenueCatExternal.ts`).
2. **Ledger.** New tables through one migration, named to fit `server/db/schema.ts`:
   - `billing_web_subscriptions`:
     - identity: internal id (the stable `source_subscription_identifier`), user_id, environment, provider, provider subscription id (unique per provider and environment), RC `customer_id`;
     - plan: logical product (`pro_monthly` or `pro_annual`), currency, amount, catalog version;
     - state: lifecycle state, mandate status, paid-through date, `cancel_requested_at`, owner fence/generation;
     - RevenueCat sync: the persisted RC period boundaries exactly as first posted, and a monotonic revision.
   - `billing_web_payments`: unique provider payment id, kind (charge, auth, refund), amount, currency, status, processed_at, and the evidence for instrument country and declared billing country.
   - `billing_rc_outbox`: an ordered command per subscription, exact payload, attempts, next attempt, lease, last error.

   Reuse `billing_webhook_inbox` (provider=`cashfree`) for webhook dedupe and leasing.
3. **Invariants.**
   - One current owner per provider subscription.
   - Paid access never comes from `ACTIVE` alone: a period needs a settled payment, or a qualified authorisation-plus-first-charge rule.
   - Mandate status, settled payments and paid-through access are separate fields.
   - Generator and mutator order is preserved, and financial events are never merged away.
   - Outbox commands are persisted once and retried unchanged. A fresh timestamp is never attached to an obsolete command.
   - Revocations (refund, chargeback, expiry) go ahead of other queued work for the same subscription.
   - Outbox work for a subscription whose owner changed or whose account deletion was accepted is fenced off.
4. **Checkout** (`POST /api/billing/web/checkout`, authenticated, rate-limited).
   - Refuse if the user already has verified Pro from any source, or if a checkout is already pending.
   - Collect the declared billing country, and the phone number per the Customer phone decision. INR also needs the India eligibility above.
   - Create the ledger row first. Its id is the Cashfree `subscription_id`, so retries are idempotent.
   - Return the session id. The checkout return endpoint (`POST`, Cashfree origin) checks the signature and redirects (303) to the app in a "confirming" state.
   - Access appears only once the server has verified the purchase and RevenueCat has accepted it. Reuse T0029's pending, no-second-charge and recovery UX. Check whether any existing origin/CSRF guard needs a narrow exemption for the Cashfree return and webhook POSTs.
5. **Webhooks** (`POST /api/billing/webhooks/cashfree`).
   - Read a bounded raw body, verify the signature, check the timestamp window and the environment.
   - Write to the inbox. Processing fetches the authoritative subscription and payments from Cashfree, then runs the ledger transition and queues the outbox command.
   - Unknown events are recorded for diagnosis and never grant access.
6. **Lifecycle mapping (ledger → RC).**

   | Situation | Post to RevenueCat |
   | --- | --- |
   | First charge settled | Generator: `active`, `will_renew` + payment |
   | Renewal settled | New period + payment |
   | Card charge failed | `in_grace_period`, period end = grace deadline (7 days). The scheduler retries on days 1, 3 and 6 |
   | Grace exhausted | `in_billing_retry` with `gives_access:false` (still recoverable), or `expired` once the mandate is dead (`CANCELLED`, `CARD_EXPIRED`, `CUSTOMER_CANCELLED` after the period) |
   | User cancel | Cashfree `CANCEL`, then `will_not_renew` with access kept |
   | Period end with no renewal | `expired` |
   | Refund | Negative payment; plus `gives_access:false` only when the refund revokes access (a full refund of the current period) |
   | Dispute or chargeback | Revoke and record. Confirm how Cashfree reports these |
7. **Reconciliation** (existing minute/hourly scheduled work; no new loop).
   - Poll every outstanding paid subscription, including cancelled annual ones (to catch refunds) and anything near its period end, `ON_HOLD` or pending. This is how missed webhooks are recovered.
   - Drive card retries and the grace period, post explicit expiries, and drain the outbox with backoff.
   - Compare the ledger's desired state with RevenueCat's view. First qualify whether RC's read APIs expose enough transaction identity and boundaries to spot an extra or overlapping period. If they can't, define and test a correction procedure.
   - Alert, without personal data, only on drift or backlog that persists after retries.
8. **Normalization.**
   - Teach `server/utils/revenueCat.ts` the external store: product ids `pro_monthly`/`pro_annual` mapped per currency, source `web` (rename the `paddle` enum to a provider-neutral `web`, with `provider` as a detail).
   - Keep `verification_unavailable` semantics. Review the stale-verification path that can return `plan: free` during a RevenueCat outage (`server/utils/entitlements.ts` ~172) and make outages read as unavailable, never as confirmed Free.
9. **Management UI.**
   - Settings → Subscription shows one coherent view, routed by source.
   - Web/Cashfree: cancel renewal (with confirmation, showing the paid-through date), resubscribe, and update payment method (re-authorise a new mandate whose first charge is the current period end, then cancel the old mandate only after the new one is active).
   - Apple/Google: the existing store management. Native screens never link to web checkout.
   - Show the charge amount, currency and renewal date before consent.
10. **Paddle removal.** Delete the Paddle web adapter, its config, the returning-Paddle catalog, the portal allowlist and the copy (`billingSdk.ts`, `billingConfig.ts`, `useBilling.ts`, billing components, `privacy.vue`, `AccountDataModal.vue`, analytics enums). Keep `@revenuecat/purchases-js` only if something still uses it; otherwise remove the dependency.
11. **Deletion and recovery (implement here; T0034 qualifies it).**
    - **On accepted deletion:** persist the cancellation work before any billing row is erased. Then call Cashfree `CANCEL`, post `will_not_renew`, and keep the subscription in the ledger until paid-through plus the reconciliation window, unless a refund resolves it first.
    - **Ordering:** don't delete the RevenueCat customer while web cancellation, recovery or an outstanding obligation still needs it (the current deletion job deletes it at `accountDeletionJobs.ts` ~323).
    - **Recovery** of the remaining paid time onto a new account is support-assisted for v1. The operator endpoint checks ownership through Cashfree, moves ledger ownership (fenced), and uses RC v2 transfer. Qualify the transfer's scope and the EPA updates that follow before promising it.
12. **Tax and invoices (minimal, common practice; the accountant confirms).**
    - **If GST-registered:**
      - **INR:** price includes 18% GST. One emailed tax invoice per charge. Checkout collects the customer's **State** (one dropdown; for online services to unregistered customers the invoice needs it, and it decides CGST+SGST vs IGST). No name or address is needed below ₹50,000. No GSTIN field at launch.
      - **USD:** export, zero-rated under an annual LUT (no IGST charged). The invoice carries the LUT endorsement, the USD amount, and the customer's name and country.
      - **Accepted risk (owner, 2026-10-12):** export invoices omit a street address for less checkout friction. Collect a billing address only if the accountant insists.
    - **If not registered:** a simple receipt per charge with no GST lines, until turnover nears the ₹20 lakh threshold.
    - **Numbering:** one invoice series per financial year (≤16 characters, for example `AMD/2627/000123`) and credit notes for refunds, generated from the ledger, separate from subscription state.
    - **Evidence stored per payment:** currency, amounts, State (INR), declared country, card country, IP country, catalog version. Cashfree FIRA/FIRS covers the foreign-currency receipt.
    - **Foreign VAT/GST** (EU, UK and others): not handled at launch; see Keep in mind K10.
13. **Provider portability (drain migration).** Software can be portable even though card and UPI mandates can't be moved between providers.
    - Every subscription permanently records its owning provider. Config chooses the provider for *new* checkouts only (`BILLING_WEB_CHECKOUT_PROVIDER`). Existing subscriptions keep renewing on their owner, and the adapter, reconciliation and webhooks stay active for every provider that still owns a subscription. There is no global switch that assumes subscriptions move.
    - **Mandate maximum (`plan_max_amount`) equals the price** (owner, 2026-10-12). A later price increase goes through the replace-mandate flow, with the customer re-authorising.
    - We own every identifier. The Cashfree `subscription_id` is our ledger id, plan ids are ours, and contact data comes from our auth. Nothing depends on Cashfree customer objects. RevenueCat products (`pro_monthly`/`pro_annual`) and `pro` are logical. RevenueCat credentials are keyed by provider, so each provider gets its own External Source app.
    - **One provider-neutral "replace mandate" flow** serves card expiry, payment-method update, currency change and provider migration:
      - create the new mandate (same or another provider) with its first charge at the current paid-through date;
      - post the old subscription as `will_not_renew`, then cancel the old mandate only once the new one is active;
      - the new subscription starts as a new chain in RevenueCat at that date.
    - A migration then means: route new checkouts to the new provider, and invite existing subscribers to re-authorise through this flow before renewal. Those who don't keep renewing on Cashfree until they cancel.
    - Prove it with a test-only dummy provider adapter that coexists with Cashfree, without touching entitlement code (verification below).
14. **Security and data handling.**
    - No card data, mandate references or Cashfree secrets in D1, logs, Sentry or analytics. Store only provider ids, status, amounts and the evidence fields.
    - Checkout is rate-limited per user and IP and requires a verified email, so the ₹1 / $ authorisation can't be used to test stolen cards. Use Cashfree Risk Shield for velocity rules.
    - Return and webhook endpoints are bounded, check signatures and timestamps, and are idempotent.
15. **Disputes and refunds.**
    - Disputes arrive as PG dispute webhooks (`DISPUTE_CREATED`/`UPDATED`/`CLOSED`) keyed by `cf_payment_id`, and the "get disputes by payment id" API can be polled. Map them to ledger payments.
    - A dispute opening marks the payment disputed and keeps access. A lost or accepted chargeback revokes access and posts a negative payment to RevenueCat.
    - Refunds are operator-initiated only, through an idempotent internal endpoint, under the refund terms in T0040. There is no self-serve refund.
16. **Cross-channel duplicates.** Web checkout refuses when the user has verified Pro from any source. Native paywalls hide purchase for web subscribers and show the "Purchased on the website" state. If both still happen through a race, keep both, surface it in diagnostics and resolve via support; never auto-cancel a store subscription.
17. **Customer notices and tax documents (low-noise; owner, 2026-10-12).** Every charge and refund gets an invoice or credit note number and a stored document, generated from the ledger and separate from subscription state. Most of them are not emailed.
    - **Settings → Subscription → Billing history:** list every invoice, with **Download** and **Email me a copy**. This is how a monthly subscriber gets an invoice.
    - **Emailed** through the [T0042](T0042__transactional-email-service.md) outbox, queued in the same batch as the ledger change:
      - **First purchase:** a confirmation and receipt that names the charge descriptor, so the user recognises later statement lines. This cuts "unknown charge" disputes.
      - **Annual renewals:** the renewal reminder 15–45 days before (auto-renewal laws such as California's), plus the receipt after the charge.
      - **Cancellation confirmation.**
      - **Failed payment** and card-expiry re-authorisation. These recover revenue.
      - **Refund:** the credit note.
    - **Not emailed:** monthly renewal receipts, which stay in Billing history. RBI pre-debit notices for Indian mandates are sent by Cashfree and can't be skipped.
    - Set a clear Cashfree statement descriptor (for example "ALLMYDAYS"), and confirm it during setup.
18. **Retention on account deletion.** Payment, refund, dispute and invoice rows are financial records. They outlive account deletion for 8 years from the end of the financial year (this covers GST's 72 months and the Companies Act's 8 years; the accountant confirms). The account link is replaced by the opaque billing id. The fields the invoice itself requires (name, State or country) stay on the invoice, and nothing else about the account is kept. Subscription rows stay until paid-through plus the reconciliation window. Update `docs/account-data-ownership.*` accordingly.

## Implementation stages

1. Config and catalog: env names, logical products, Cashfree plan ids per currency and environment. Remove Paddle config.
2. Migration and repositories for the ledger, payments and outbox, with focused tests on the invariants.
3. Cashfree adapter, checkout and return endpoints, the webhook route and inbox processing (in the sandbox).
4. RevenueCat External sync: outbox drain, normalization of the external store, refresh after post.
5. Reconciliation, retries and grace, expiry, drift detection, diagnostics.
6. Web paywall and management UI, native "Purchased on the website" state, deletion and recovery wiring, copy updates (privacy page, account data modal). Hand off to T0034.

## Human setup (before Stage 3; values never go in the repo)

**Cashfree** (sandbox first, then production):
- Enable Subscriptions and the international PG for USD subscriptions on international cards.
- Ask support:
  - Resolved from the docs on 2026-10-12:
    - **Webhook signature:** HMAC of timestamp plus raw body with the PG secret (the client secret). Confirm on the first sandbox webhook.
    - **`redirectTarget`:** PG checkout supports `_self` (default), `_blank`, `_top`, `_modal` and an inline element; the subscription docs show `_blank` and `_self`. Use `_self` and confirm in the sandbox.
    - **Disputes:** PG dispute webhooks and APIs keyed by `cf_payment_id`.
    - **Fees:** the standard domestic rate is 1.95%.
  - Also settled 2026-10-13 (docs and Context7):
    - **Fees:** international cards 2.99% (Visa/Mastercard), plus GST and a forex conversion charge; domestic 1.95%.
    - **Disputes:** subscription payments carry a PG order (`cf_order_id`), so PG dispute webhooks should cover them.
    - **Card filters:** the order API can filter cards by BIN, scheme or bank, but subscriptions only accept a method list (`upi`, `card`), so domestic-only is not self-serve.
  - Still open, for the owner to ask support (final list in the session of 2026-10-13):
    1. Can INR subscriptions accept only Indian-issued cards and UPI (block international cards before authorisation)? If not, can a RiskShield card-country rule apply to subscription authorisations?
       - Docs check (2026-10-22): there's no subscription-level card filter (the BIN/bank filters are Orders API only). RiskShield Smart Rules can match on Card Country (issuer), IP Country and Proxy Type (VPN/TOR), but don't say whether they cover subscription authorisations; Cashfree must confirm that. The subscription auth webhook carries `payment_method.card.card_country`, so a post-authorisation check is possible. PayGlocal has no per-transaction country restriction, and its recurring product is international-only, so it can't serve INR.
    2. For ON_DEMAND subscriptions in USD on international cards: supported, including an authorisation charge equal to the first period's price (not refunded) and merchant-raised charges 2–14 days ahead? Does the 21:00 IST T+1 cut-off apply to international cards?
    3. Can we pass one agreed default phone number for USD subscriptions instead of collecting the customer's?
    4. Dispute and chargeback webhooks: the dashboard's Payment Gateway webhook event list has no dispute events (checked 2026-10-13). Please enable dispute webhooks (`DISPUTE_CREATED`/`UPDATED`/`CLOSED`) for our account to `https://<origin>/api/billing/webhooks/cashfree`, and confirm they fire for subscription charges, keyed by `cf_payment_id`. Until then disputes are handled by hand with the operator reversal endpoint.
    5. Does Batch Resend (or any API) cover missed subscription webhooks?
    6. Are there subscription-specific fees (per-mandate or setup) on top of the standard rates?
    7. Do Cashfree's EMAIL/SMS notifications include payment receipts, or only mandate and pre-debit notices? Can we turn off duplicate customer emails if we send our own receipts?
    8. Please enable international cards (USD) for Subscriptions in sandbox and live, and set the statement descriptor to `ALLMYDAYS`.
- Set the subscription webhook URL in the Subscriptions tab.

**RevenueCat:**
- Done 2026-10-13: the External Source app "CashFree" (`offline-review-11`) has products `pro_monthly` and `pro_annual`, attached with the Test Store products to a new `pro` entitlement (`entla1350f2cc6`). The earlier `all_my_days_pro` entitlement is archived (the code reads `pro`).
- Confirm the beta settings: strict refund matching, metadata, payment objects in exports.
- Confirm the RevenueCat app webhook stays on the existing endpoint.
- Remove Paddle web billing if it was configured.

**Stores:** set the App Store and Play prices to the nearest tier to $7.99/$49.99, with India set to the tier nearest ₹299/₹1,999. No intro offers.

**Accountant:** confirm the minimal approach in Architecture §12 and the retention period in §18. The short question list is kept by the owner.

## Environment variables and secrets

Cashfree mode follows `NUXT_BILLING_ENVIRONMENT`; plans are inline, so there are no plan ids. Preview (2026-10-13): Cashfree, RevenueCat and `BILLING_OPERATIONS_SECRET` secrets installed; `NUXT_BILLING_ENABLED`, `NUXT_BILLING_WEB_ENABLED`, `REVENUECAT_PROJECT_ID`, `REVENUECAT_EXTERNAL_APP_ID` are preview vars. The operator secret's value is in `.env.local` as `BILLING_OPERATIONS_SECRET_PREVIEW`.

| Name | Where | Secret |
| --- | --- | --- |
| `CASHFREE_CLIENT_ID`, `CASHFREE_CLIENT_SECRET` | Worker secret (preview = sandbox, production = live), `.env.local` (sandbox) | yes |
| `CASHFREE_WEBHOOK_SECRET` (if separate from the client secret) | Worker secret | yes |
| `REVENUECAT_EXTERNAL_SECRET_API_KEY` | Worker secret, `.env.local` (present locally) | yes |
| `REVENUECAT_EXTERNAL_APP_ID` (`offline-review-11`) | Worker var | no |
| Existing: `REVENUECAT_SECRET_KEY` (project v1/v2 read, delete, transfer), `REVENUECAT_PROJECT_ID`, `REVENUECAT_WEBHOOK_AUTH_SECRET`, `REVENUECAT_WEBHOOK_SECRET`, native public keys | Worker secret / build var | mixed |

`REVENUECAT_EXTERNAL_PUBLIC_API_KEY` isn't needed: the web client never talks to RevenueCat.

## Minimal verification

- **Focused unit tests:**
  - the ledger transition table, with duplicate and out-of-order webhooks;
  - outbox order and fencing, retries unchanged, revocation priority;
  - RevenueCat payload builder: boundaries identical to the millisecond, monotonic `updated_at`, refunds as negative payments;
  - signature verification;
  - INR eligibility;
  - deletion fence against stale outbox work.
- **Sandbox, recorded in T0034:**
  - USD and INR signup;
  - a duplicate webhook;
  - a missed webhook recovered by polling;
  - a failed charge, then retry and recovery;
  - cancel with access kept to period end, then expiry;
  - a refund;
  - RevenueCat unavailable, then the outbox drains;
  - a web purchase that gives Pro on iOS and Android at once;
  - deletion with a cancelled mandate;
  - the replace-mandate flow;
  - a dummy second provider coexisting with Cashfree, with no change to entitlement code.

## Acceptance criteria

- [ ] Web checkout in USD and INR creates a Cashfree mandate. Access appears only after server verification and RevenueCat acceptance; the browser redirect never grants access.
- [ ] Every lifecycle row in Architecture §6 reaches RevenueCat correctly and survives duplicate, out-of-order and missed webhooks and a RevenueCat outage.
- [ ] Reconciliation recovers missed events, posts expiries, drives card retries, and alerts only on persistent drift.
- [ ] Nothing outside the provider adapter and catalog knows Cashfree ids. A second provider could coexist with Cashfree without changing entitlement logic.
- [ ] Paddle is removed. Native shows web subscribers truthfully and never links to web checkout.
- [ ] Deletion cancels the Cashfree mandate durably before billing rows are erased, and the delete flow offers "Stop renewal instead" and states per source what deletion does. Support-assisted recovery is deferred (K14): support refunds case by case. Qualification belongs to T0034.
- [ ] Focused tests pass. Provider setup and the env names are documented in the billing runbook, with no values.
