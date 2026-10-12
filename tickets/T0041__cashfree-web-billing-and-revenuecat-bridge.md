# T0041 — Cashfree web billing and the RevenueCat bridge

Type: ui+api
Created: 2026-10-12
Supersedes: the Paddle web channel in [T0029](T0029__billing-entitlements-and-usage-limits.md) and [T0034](T0034__billing-provider-activation-and-release-qualification.md). Native IAP, quotas and the server entitlement projection from T0029 stay.
Hands off to: T0034 for real-provider qualification, deletion/cancellation ordering and the closure evidence.

## Status

_As of 2026-10-12._
- **Outcome so far:** Planned and Astra-reviewed (3 rounds). Not implemented.
- **Decided by the owner, 2026-10-12:**
  - Cashfree for web.
  - RevenueCat as the single access authority, fed by the External Purchases API. The owner has beta access and an External Source app exists.
  - Native stays Apple/Google IAP only.
  - USD $7.99/month, $49.99/year; INR ₹299/₹1,999 including GST, as a test price.
  - No trials on any channel at launch.
  - INR plans need an Indian instrument.
- **Verified evidence:** none. Provider facts come from the docs and Cashfree support (USD `plan_currency` supported; no Apple Pay for subscriptions).
- **Remaining:** Stages 1–6 below. External setup, credentials and the Cashfree support questions are listed under Human setup. Phone handling, payment methods and the 7-day grace period are decided in the table below.
- **Decisions needed from the human:**
  - Supply the credentials and dashboard settings listed under Human setup.
  - Have an accountant confirm GST, export (LUT), invoice and place-of-supply evidence before INR or USD goes live.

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
| Plan change | Not supported in v1 except cancel followed by resubscribing at the period end. | EPA has no product-change events; `CHANGE_PLAN` is capped by the mandate's max amount. |
| Prices | USD $7.99/month, $49.99/year. INR ₹299/month, ₹1,999/year, consumer price including GST. India's native store prices are set to the nearest store tier to the web INR price. One Pro tier. | Comparables: Day One Silver, Journey and Habitify Pro are all $49.99/yr. Both prices are hypotheses, to be revisited with retention and contribution data. |
| Trials | None on any channel at launch. The first planned experiment, outside this ticket, is a 14-day annual trial offered at the first quota encounter, randomised against immediate purchase. Keep the existing trial-history code and don't create store intro offers. When access ends, the existing downgrade contract applies (T0029 §3). | The Free plan already works as the trial. A trial gives away value the user keeps, so measure it before adopting it. |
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
12. **Tax and finance evidence.** Store transaction currency, amounts, the declared billing country, instrument country, IP country and catalog version: only what the accountant requires. Invoicing and GST stay separate from subscription state, so a tax provider can be added later.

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
  1. Can INR subscriptions be restricted to Indian cards and UPI, so international cards are blocked before authorisation?
  2. For USD subscriptions on international cards, may we pass one agreed default phone number instead of collecting the customer's?
  3. Do subscription webhooks use the client secret or a separate webhook secret? Does `x-idempotency-key` apply to them?
  4. Which `redirectTarget` values does `subscriptionsCheckout` support (`_self`, modal or inline)?
  5. How are disputes and chargebacks on subscription payments reported (webhook, API or report)?
  6. Is any batch resend or event-list API available for missed subscription webhooks?
  7. What are the subscription fees (per-mandate fee plus transaction rate) for domestic and international cards, and for UPI?
- Create PERIODIC plans: USD monthly and annual, INR monthly and annual.
- Set the subscription webhook URL in the Subscriptions tab.

**RevenueCat:**
- In the External Source app, create products `pro_monthly` and `pro_annual` and attach them to the `pro` entitlement.
- Confirm the beta settings: strict refund matching, metadata, payment objects in exports.
- Confirm the RevenueCat app webhook stays on the existing endpoint.
- Remove Paddle web billing if it was configured.

**Stores:** set the App Store and Play prices to the nearest tier to $7.99/$49.99, with India set to the tier nearest ₹299/₹1,999. No intro offers.

**Accountant:** GST for Indian consumers (price includes 18%), export of services and LUT for foreign customers, invoices and credit notes, and the place-of-supply evidence required.

## Environment variables and secrets

The exact names are set in Stage 1. Expected:

| Name | Where | Secret |
| --- | --- | --- |
| `CASHFREE_CLIENT_ID`, `CASHFREE_CLIENT_SECRET` | Worker secret (preview = sandbox, production = live), `.env.local` (sandbox) | yes |
| `CASHFREE_WEBHOOK_SECRET` (if separate from the client secret) | Worker secret | yes |
| `NUXT_PUBLIC_CASHFREE_MODE` (`sandbox`/`production`) | build var | no |
| `CASHFREE_PLAN_*` ids per product and currency | Worker var | no |
| `REVENUECAT_EXTERNAL_SECRET_API_KEY` | Worker secret, `.env.local` (present locally) | yes |
| `REVENUECAT_EXTERNAL_APP_ID` (now `REVENUECAT_REST_API_IDENTIFIER` locally; rename) | Worker var | no |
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
  - deletion with a cancelled mandate.

## Acceptance criteria

- [ ] Web checkout in USD and INR creates a Cashfree mandate. Access appears only after server verification and RevenueCat acceptance; the browser redirect never grants access.
- [ ] Every lifecycle row in Architecture §6 reaches RevenueCat correctly and survives duplicate, out-of-order and missed webhooks and a RevenueCat outage.
- [ ] Reconciliation recovers missed events, posts expiries, drives card retries, and alerts only on persistent drift.
- [ ] Nothing outside the provider adapter and catalog knows Cashfree ids. A second provider could coexist with Cashfree without changing entitlement logic.
- [ ] Paddle is removed. Native shows web subscribers truthfully and never links to web checkout.
- [ ] Deletion cancels the Cashfree mandate durably before billing rows are erased, and support-assisted recovery is implemented. Qualification belongs to T0034.
- [ ] Focused tests pass. Provider setup and the env names are documented in the billing runbook, with no values.
