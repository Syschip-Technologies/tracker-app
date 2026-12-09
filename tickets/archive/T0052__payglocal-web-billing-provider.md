# Ticket T0052 — PayGlocal web billing provider

Type: ui+api
Created: 2026-11-11 18:05

## Status

_As of 2026-12-01._ **CLOSED (owner, 2026-12-01): Razorpay is the fixed web provider ([T0053](../T0053__razorpay-web-billing.md)).** Kept as the record of the PayGlocal UAT.

_As of 2026-11-23._ **PAUSED (owner, 2026-11-23): Razorpay is the lead provider ([T0053](../T0053__razorpay-web-billing.md)), because PayGlocal can't renew INR subscriptions and Razorpay handles USD and INR in one integration.** PR #97 (production webhook observer) was closed unmerged; its branch `hotfix/payglocal-webhook-observer` and the PayGlocal account are kept, so this can resume if Razorpay fails the pilot or its answers on reserves or DCC are unacceptable. Everything below is the state at the pause.

_As of 2026-11-16._ Not started. Astra reviewed the plan (session 01a1cae0, 2026-11-11), and the review is folded in below.

**Phase 1, in progress (2026-11-16):**
- A PayGlocal webhook observer, behind a flag, to learn the webhook format and its signing.
- Preview first, so PayGlocal's UAT test delivery can be received.
- Production follows, via a hotfix to main that the owner has approved in principle; the path is still open, see Decisions.
- Astra reviewed it (session 01a1e3d6).

**Phase 2, BLOCKED:** the full PayGlocal provider, replacing Cashfree.
- Unblock gates (owner: PayGlocal, via the owner's email of 2026-11-11):
  - G1: card SI. **Met for international cards (UAT, 2026-11-16):** a USD mandate on a UK card went ACTIVE and a `/payments/si/sale` debit was captured.
  - G2: UPI AutoPay. Open: UPI isn't offered on the hosted page.
- Still open with PayGlocal: Indian cards (declined one-off; "not supported for recurring"), INR orders accept foreign cards, DCC still on, webhooks, UPI test VPA.
- Phase 2 also needs a design pass first: renewal timing, provider references and checkout expiry are under "Phase 2 design" below.

UAT evidence is in T0041 "PayGlocal UAT results".

Webhook URL for the UAT MID: `https://preview.allmydays.co/api/billing/webhooks/payglocal`. Production URL `https://allmydays.co/api/billing/webhooks/payglocal` is requested in the same email (owner, 2026-11-11, to minimise emails). It returns 404 until Phase 2 ships, which is harmless while there are no production transactions; check before go-live that PayGlocal doesn't disable a URL after failed deliveries.

## User Summary

- Cashfree and Razorpay are out (owner, 2026-11-06). PayGlocal will take web subscriptions: international cards, and INR (UPI AutoPay, plus domestic cards if PayGlocal supports them).
- The outcome: a web subscriber pays on PayGlocal's hosted page, renews automatically, and gets Pro on every platform through the existing ledger and RevenueCat bridge.

## Worker Instructions

### Scope

- In, Phase 1: `POST /api/billing/webhooks/payglocal`, active only when `NUXT_PAYGLOCAL_WEBHOOK_OBSERVE=true`.
  - Default off everywhere; on in preview, and in production for the agreed observation window.
  - It observes only: no billing writes and no outbound requests.
  - Production availability of the observer is in scope. Production payment-provider enablement is not.
  - It must be replaced explicitly by the Phase 2 handler, never kept as a fallback, and it must not receive real payment traffic while it discards events.
- In, Phase 2: everything below, once the "Phase 2 design" is agreed and expanded into criteria:
  - the PayGlocal `ProviderGateway`;
  - the provider-neutral fixes it needs;
  - checkout, return and the client redirect;
  - webhook-driven sync;
  - refunds, config and the runbook;
  - Cashfree removal.
- Out:
  - per-country local pricing (owner direction, T0041), which needs a separate ticket after the tax decision (KIM K10);
  - production enablement (T0034/T0045);
  - price-increase or replacement-mandate flows, since the existing fixed-price-per-mandate policy holds.

### Decisions and dependencies

- Settled by the developer, 2026-11-11:
  - **Structure:** phased, in one ticket linked from T0041. Phase 1 lands and completes on its own.
  - **Test depth:** focused unit tests, PayGlocal HTTP-contract tests built on recorded response fixtures, a check that the JWE/JWS envelope works in the Worker runtime, and one scripted UAT run (signup, renewal, failed renewal, cancellation, refund).
  - **Browser verification:** `runtime` (checkout, then PayGlocal's page, then the return, with no runtime errors).
  - **Webhook URLs:** one per PayGlocal MID; UAT gets preview and production gets production. PayGlocal registers each on request. Both are requested now, along with production enablement of the same features, in a single email (owner, 2026-11-11).
  - **Domestic cards:** needed (owner, 2026-11-11). PayGlocal says domestic recurring is UPI only, so whether INR subscriptions also accept Indian cards depends on its reply.
- **Phase 1 production path** (owner, 2026-11-16): a hotfix with only the observer, not a full dev release.
  - Astra found `origin/main` (8681852f, 2026-10-30) is 3,895 commits behind `origin/dev`. It lacks `boundedRequestBody.ts` and the release tooling (`scripts/release.mjs`, `release:*` commands).
  - So a main-based hotfix is an exception to `docs/releasing.md`. It must be self-contained, and its own source tree must be qualified on preview.
  - The owner decides the exception and approves the production deploy step.
- Open, for PayGlocal's reply; these block the Phase 2 design:
  - Which INR rails exist (UPI only, or also domestic card SI)?
  - **Webhooks:** event coverage, signing, whether the signature covers the body, retries, and a test delivery.
  - **UPI on-demand:** who sends the pre-debit notice, and with what lead time. Does mandate registration also collect the first payment? How long can a mandate stay PENDING?
  - **Card SI:** confirm hosted PayCollect card SI; which endpoints apply (`inreach` or `/payments/si/*`); that Auto Debit is off.
  - **DCC:** can it be turned off; how it affects renewals and refunds.

### Owners and contracts

- `server/api/billing/webhooks/payglocal.post.ts` (new). Use `cashfree.post.ts` for the bounded body and fixed log codes.
- `server/utils/billing/webSync.ts` `ProviderGateway`/`gateway()`. Sync stays the single owner of state changes, and the scheduler keeps calling `syncWebSubscription`, never the gateway directly.
- Provider-neutral code that is Cashfree-bound today (Phase 2 must change each):
  - `webSync.ts` catches only `CashfreeError`;
  - `webLedger.ts` `mandateFromStored` remaps stored statuses with Cashfree enums, so a PayGlocal `PENDING` would read as `dead`;
  - `server/api/internal/billing/web-reversal.post.ts` refunds through Cashfree directly;
  - `billingConfig.ts` makes checkout availability require Cashfree credentials;
  - `webCheckout.ts` calls `cancelMandate(config.cashfree)` directly;
  - `lib/domain/webBilling.ts` checkout input lacks the buyer name and address PayGlocal may require.
- `server/db/repositories/webBilling.ts` `createCheckoutRow` abandons expired checkout rows by timestamp alone. `setWebProviderRef` holds a single provider ref, set once.
- `docs/payglocal-uat.md` is the envelope, endpoints and status-field reference. `docs/web-billing-operations.md` becomes provider-neutral or gains a PayGlocal section.

### Phase 2 design (agree before building; from Astra's review, checked against the code)

1. **Renewal timing.** `providerScheduleDate` always returns at least two IST days ahead and is recomputed on every sync. A gateway that defers a sale until that date would never send it, and deferred retries would use up attempts. Instead:
   - Give each debit a stable due time, stored on the payment row.
   - For immediate-debit rails, the ledger emits the action only when it is due, and `nextSyncAt` includes that time.
   - The UPI submission time follows PayGlocal's pre-debit answer.
   - A debit that hasn't been submitted isn't an attempt.
2. **Provider references.** Store durable mappings for:
   - AMD subscription and payment ids → PayGlocal merchant references;
   - initial and renewal GIDs → AMD payments;
   - full mandate id and `siId` → subscription (`maskedMandateId` is not usable);
   - refund references → payment.

   Recovery must work when PayGlocal accepted a request but our response or commit was lost. `fetchSnapshot` must not write state. `merchantUniqueId` is alphanumeric, 15–40 characters, and AMD ids (36–45 characters, with `_` and `-`) don't fit. Derive a deterministic, constrained reference from the AMD id and store the mapping. Resend an uncertain request with the same reference; a new attempt after a confirmed decline gets a new one.
3. **Checkout expiry.** Abandon a checkout only when PayGlocal confirms it can no longer be paid. Otherwise apply a late-payment policy: if an old checkout is paid after a replacement exists, refund it rather than revive it (one open subscription per account is a DB constraint). Re-check the timestamp-only abandonment in `createCheckoutRow` against this.
4. **Payment validation.** Grant a period only when the captured amount and currency match the order: never pair the order `Amount` with the charged `txnCurrency`. `SENT_FOR_CAPTURE` counts as captured; `AUTHORIZED` is not final. Keep transaction, mandate and API-envelope states separate.
5. **Webhooks and the return.** Both only resolve a known reference, check the provider and environment, and mark the subscription due. Never fetch a `statusUrl` supplied in a webhook; build the status request against the configured host. The return keeps `?ref=` (check that PayGlocal preserves the query) and stays UX-only.
6. **Polling.** Reconcile only unresolved attempts, with backoff and a maximum unresolved age, rather than rereading every transaction on each sync.

### Answered from docs and UAT (2026-11-11)

- **Duplicates and recovery:** a repeated `merchantUniqueId` on initiate is refused with HTTP 429 "Too many request with same merchantUniqueId", so no second order is created. Get Status accepts the `merchantUniqueId` in place of the GID (`GET /gl/v1/payments/{merchantUniqueId}/status`, verified). Recovering an initiate that was accepted but not recorded is therefore: resend, then look the order up by reference. Sale and refund behaviour is still to be checked once SI is enabled.
- **Abandonment:** unpaid hosted orders turn `ABANDONED` within about 2 hours. One was still `INPROGRESS` at 42 minutes. The status enum also has `EXPIRED`, `CUSTOMER_CANCELLED` and `PRE_PAYNOW_ABANDONED`. An `ABANDONED` order's hosted link no longer opens: the owner reopened one and got "something went wrong", and it can't be paid. An old checkout therefore can't be paid late once PayGlocal has marked it `ABANDONED`. Expiry still has to wait for that status, which comes from a fresh read.
- **First payment:** SI registration has `mode: REGISTER | PAYREGISTER` (openapi `SIData`). Use `PAYREGISTER` to collect the first period with the mandate.
- **On-demand SI:** on-demand SI is a MID setting. Its request takes `maxAmount`, `amount`, `numberOfPayments` and `frequency`, and must not send `startDate`/`endDate`, which are auto debit only. The probe's card SI cases need `amount` added back.
- **DCC:** PayCollect has a request flag `dcc_indicator` (boolean). With `dcc_indicator: false`, the hosted page still switched a UK card to GBP as soon as the card was entered, and the change-currency option stayed. So the flag doesn't turn DCC off on PayCollect; PayGlocal must disable it on the MID (asked in the 2026-11-11 email).
- **Webhooks:** `merchant/webhooks.mdx` documents a per-transaction JSON payload (`gid`, `merchantTxnId`, `status`, `amount`, `currency`, `country` as a card-country name, `paymentMethod`, `cardBrand`), retried when we answer slowly. Signing is undocumented, and Phase 1 shows it.
- **Disputes:** shown in the GCC dashboard; no API or event is documented. Plan for manual reconciliation.

### UAT results (2026-11-16)

SI initiation now returns 200 with a `mandateId` for USD card, INR card and UPI cases (previously GL-400-001).
- **USD card SI with 4242 (UK card):**
  - The first payment was captured in USD, `siStatus: SUCCESS`, and `si-status` returned `mandateStatus: ACTIVE`.
  - `POST /gl/v1/payments/si/sale` for 7.99 USD returned `SENT_FOR_CAPTURE`, which Get Status confirmed.
  - A second sale the same day through `/gl/v1/inreach/si/sale` got 400 GL-400-001, "Sale transaction already scheduled for scheduled date for given mandate ID". Use the `/payments/si/*` flavour, and allow one sale per mandate per day.
- **INR card SI with 5497 (Indian card):** the hosted page says "Indian cards are not supported for recurring payment plans".
- **UPI SI:** the hosted page offers no UPI option.
- **Unchanged:**
  - The USD one-off still switches to GBP with a UK card (DCC).
  - The INR one-off with 5497 is declined.
  - The INR one-off with a UK card goes through.

### Currency behaviour per the PayGlocal team (2026-11-19; test before Phase 2)

- **DCC stays on in production.** It can't be disabled.
- **Choices on the hosted page:** the customer chooses between our order currency and their card's currency, nothing else.
- **What to test:** for USD and for INR orders, try a foreign card and an Indian card. Confirm that only those two currencies are offered. Record which currency each renewal (`si/sale`) is charged in after the customer picked the card's currency on the first payment.
- **Default currency:** keep it simple. Default from IP country (IN → INR, else USD), and let the user switch. VPN, traveller and NRI mismatches are an accepted edge case.

### Acceptance criteria

Phase 1:
- [ ] A1: In `staging`, any POST returns 200 within the body cap. It logs one `[billing] payglocal_webhook_probe` line, sampled or rate-limited, with only fixed, bounded facts:
  - body size and kind (`json`, `jws`, `form`, `unparseable`);
  - a normalized content type;
  - whether `x-gl-token`-like headers or form fields are present;
  - whether a GID and status are present, plus a hash of a well-formed GID;
  - the status and `alg`, mapped to an allowlist (otherwise `other`);
  - which configured key (`common`, `webhook`, none) verifies any RS256 token;
  - whether the token binds the body (`verified`, `failed`, `unknown`).

  No raw header names, JSON keys, `kid`, ids or other request-supplied text are logged.
- [ ] A2: With the flag off, the route returns 404 before reading the body, importing keys or logging.
- [ ] A2 continued: bounded outcomes `missing_key`, `invalid_key`, `invalid_signature`, `unsupported` and `budget_skipped`. At most 2 token candidates × 2 keys, budgeted before any crypto. Import promises, including failures, are cached. Signature validity and body binding are reported separately; only original bytes are hashed. An invalid `Content-Length` keeps the shared reader's 400. An oversized body gets 413. A malformed body gets 200 with kind `unparseable`. Parsing and verification work is capped, and imported keys are cached.
- [ ] A3: At least one real PayGlocal delivery is observed on preview, and its facts and the resulting verification rule are recorded here. This is separate from A1/A2. Synthetic tests don't satisfy it.

Phase 2: expand from the design above when unblocked. At minimum it covers:
- no early debit, eventual debit, and no retry used up while deferred (clock-controlled tests);
- recovery after an accepted-but-unrecorded initiate, sale or refund;
- a captured first payment with a PENDING mandate, and an ACTIVE mandate with no captured first payment;
- an amount or currency mismatch, including DCC;
- INACTIVE, EXHAUSTED or revoked mandates, with paid access kept;
- the annual mandate's duration;
- an old checkout paid after its replacement;
- refunds, and disputes (opening a dispute alone does not revoke access);
- an INR order paid on a rail it doesn't allow (checked by payment method, not by the currency-coded `Country`);
- the G1/G2 UAT runs and a RevenueCat entitlement check.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1 | Unit tests with JSON, form and JWS bodies (disposable keys: valid, invalid, digest-bound and unbound) assert the exact log object. After deploy, a synthetic POST shows one probe line in preview Workers Logs. | PR #96 (merged to dev, b43be425): `pnpm test:web-billing` 23 pass, `pnpm -s gate --dev` passes. On preview: plain and signed POSTs return 200 and an oversized one returns 413 (2026-11-16). The log line itself hasn't been checked yet, because wrangler has no Cloudflare token here; check it in Workers Logs. |
| A2 | Unit tests: non-staging gives 404; oversized gives 413; garbage gives `unparseable`; caps hold; keys are cached. | Covered by PR #96's tests. Production hotfix: PR #97 to main (a self-contained copy, no keys, no flag; revert to turn it off). It passes the build and a wrangler dry run, and it waits for the owner's go before merging. |
| A3 | Workers Logs line from a PayGlocal delivery (owner confirms registration and requests a test delivery). | Pending |
| Phase 2 | Defined when the design is agreed. | Blocked |

### Development plan

1. Phase 1:
   - Add the route and a small verify helper (RS256 over WebCrypto; no new dependency).
   - Add preview vars `PAYGLOCAL_PUBLIC_KEY_COMMON` and `PAYGLOCAL_PUBLIC_KEY_WEBHOOK`, and the tests.
   - Land to `dev` and confirm A1. A3 follows the first real delivery.
   - Trusting both keys is for discovery only; Phase 2 sets the rule.
2. Phase 2, after G1/G2 and PayGlocal's answers:
   - Turn the design into criteria and get owner sign-off on any policy in it (late payments, rails).
   - Then build in this order: the provider-neutral fixes, then the gateway (`jose` with `importPKCS8(key, 'RS256')`), then checkout, return and webhook, then the runbook, the UAT runs, and Cashfree removal once no Cashfree subscriptions, refunds or reconciliation remain.
