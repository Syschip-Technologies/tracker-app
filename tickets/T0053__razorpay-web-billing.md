# Ticket T0053 — Razorpay web subscriptions (USD + INR) and friends pilot

Type: ui+api
Created: 2026-11-23 15:30

## Status

_As of 2026-11-23._ **Six-currency checkout, phone picker and Pro-member upgrade link are on `dev`** (PR #107); preview runs Razorpay test mode with all secrets set and its webhook verified.

**New plan (owner, 2026-11-23): two tester groups instead of a live pilot in the app.**
- **Group A, gateway test (preview, no login):** `/pay-test` behind one signed shared link (expiry and a soft cap of paying testers, default 20); each tester enters name, email and number, and pays a token monthly subscription in their currency (₹10, $1, €1, £1, CA$1, A$1), capped at 1 charge on a monthly plan, or 2 on a weekly plan if they tick the renewal box (the renewal comes 7 days later; the monthly plans still prove monthly mandate registration); one payment per email across links; all refunded and cancelled by `scripts/gateway-test.mjs`. Built and run end to end in Razorpay test mode.
- **Group B, app testers (production at launch):** Pro granted in RevenueCat (e.g. 3 months), now honoured by the app.

Also fixed: web purchases could not be saved (the deployed `billing_entitlements.source` CHECK rejects `web`); stored as NULL and derived on read.

**2026-11-25: group A is live on preview** (short shared link; COEP header that blocked Razorpay's checkout frame removed). Owner's INR card payment captured (renewal due ~2 Dec). **Blocker: non-INR recurring is not enabled on the Razorpay account** (`recurring_payment_not_enabled` on a $1 USD subscription), so only INR testers can pay, and non-INR web subscriptions would fail at launch until Razorpay enables it. The live account also reports DCC on (`dcc: true`); not yet seen live (Indian card on INR saw INR only).

**2026-11-27:** Razorpay says international recurring is on but works only with foreign cards (an Indian card on USD still gets `recurring_payment_not_enabled`). The first foreign tester (Singapore, USD) could not start: Razorpay rate-limited (429) the start's 12 parallel plan listings. Fixed (PR #111: one account-wide listing, reads retried on 429/5xx). **Then the foreign card paid:** Singapore Visa debit, $1 USD subscription, 3DS2, captured, card token saved (`pay_U59Pbt7mPbcBvv`, base ₹91.10, fee ₹4.48, no GST); renewal due 2026-12-03 18:30 UTC. An Indian card can't pay non-INR, so visitors in India are now offered INR only. Open: what currency Razorpay's window showed her (DCC), and the off-session renewal on a foreign card.

**2026-12-01: Razorpay is the web provider (owner),** after both foreign-card payments went through. Cashfree code deleted from `dev` (kept on branch `archive/cashfree-web-billing`; no Cashfree rows on preview or production); T0041 and T0052 closed and archived. **First card renewal failed:** the owner's HDFC debit Mastercard (`sub_U4Swe306zmTIiY`). The invoice was raised 1 Dec 01:00 IST and failed within about 22 minutes, with no payment entity, so it never reached a charge. Razorpay retries 3 Dec (3 attempts left). The reason is unread (the subscription GET returned 503); to ask Razorpay. The two UPI renewals failed 1 Dec 10:39 IST with Razorpay's own `duplicate_request` ("already processed for the current cycle", source business); new attempts started 3 Dec and were still `created` on 4 Dec.

**2026-12-04: first renewal charged.** Singapore Visa 2269 (`sub_U59K2hleAQqQ0g`) renewed off-session on the saved token: $1 captured 00:30 IST, 30 min after `charge_at` (`pay_U7gJh7qkREoMjX`). The HDFC subscription was closed by Razorpay as `completed` with 1/2 paid and the renewal invoice unpaid: with `total_count` 2 the term ended 2 Dec, and retries stopped there (no 5 Dec retry). Production plans use a long `total_count`, so this ending is test-only; the HDFC cause is still unknown. Domestic card renewal is now tested by an Axis Mastercard credit card (`sub_U7dBwtLNhX8gRQ`, paid 3 Dec, renews 10 Dec 00:00 IST); US Visa 8867 renews 5 Dec 00:00 IST. UPI renewal retry `pay_U7U0lKLUsZOAG9` (`sub_U4TfOsqyoI3sOM`) failed again 4 Dec with the same `duplicate_request`; its mandate token shows ₹10 cap, ₹10 blocked and ₹10 already debited, expiring 6 Dec. The payer's Google Pay shows the mandate as Weekly, up to ₹10, 25 Nov to 6 Dec, 1 payment completed, so the frequency matches the plan. The 1 Dec attempt came about 13 h before the new cycle (2 Dec 00:00 IST), so it may have fallen in the first week's cycle; the 3 Dec retry falls in the second week and is unexplained. Cause unknown, asked of Razorpay. UPI renewal is unproven for launch.

**2026-12-05: likely UPI cause (from Razorpay data; not yet confirmed by Razorpay).** Both renewal invoices bill week 2 (from 2 Dec 00:00 IST) but were raised and first attempted 1 Dec 10:39, still inside the mandate's first week, which had already had its one allowed debit (NPCI allows one per cycle). The 3 Dec retries reused the same order, so they probably repeat that cycle-1 execution. Razorpay's cycles end at IST midnight, so the first one is short, and debits start up to 24h early. Checkout sets no `start_at`, so production monthly UPI may hit the same failure. Both subscriptions are `pending` and their mandates expire 6 Dec, so they can't renew. Test: the owner's new weekly UPI subscription (`sub_U7xS8qokhTlgsx`, 4 Dec) should fail the same way around 10 Dec. Its control is `sub_U8HIf4qZo6xBn7`: the same plan, payer and 11 Dec charge, but with a future `start_at`, which gives an `as_presented` mandate with no weekly cycle. A different UPI app and bank on `/pay-test` rules out the payer's app or bank (HUMAN_TO_DO R1d–R1f).

**2026-11-30:** A second foreign card paid (US Visa credit, `pay_U5dILmoyNM7uB0`, fee again 4.92%). Settlement runs T+2 working days for domestic payments (₹24.99 from the 25 Nov payments settled 27 Nov) and T+7 for international ones. Refunds draw on the unsettled balance, and fees are not returned. So the 5 owed refunds (₹30 + $2) exceed what is left (≈₹173 from the two USD payments, if Razorpay holds none in reserve). Before `finish --apply`, the owner adds about ₹500 of Reserve Balance (Dashboard → Balances), or refunds wait for more payments.

- **Phase 2:** group A on preview (live token plans).
- **Phase 3:** production release, then group B with granted Pro, after group A passes. The test-mode currency-conversion offer (BRL on a USD subscription) is checked in live mode by group A across every card/currency combination testers can reach; Razorpay is asked about the rest before release.

Owner actions are tracked in `HUMAN_TO_DO.md` (repo root).

## User Summary

- Web visitors subscribe to Pro (monthly or annual) in USD with international cards, or in INR with Indian cards or UPI AutoPay. Razorpay renews automatically and Pro follows on every platform through the existing ledger and RevenueCat bridge.
- Pilot (revised 2026-11-23): gateway testers pay token amounts on a login-free page and are refunded; app testers get Pro granted in RevenueCat on production.

## Worker Instructions

### Scope

- In: `providers/razorpay.ts`; provider routing in checkout, sync, webhook and refunds; ledger "provider-billed" mode; Standard Checkout on the web client; confirmation endpoint; CSP; config and release secret list; legal and subprocessor disclosures; tests.
- Out: production release (Phase 3); PayGlocal (T0052, closed 2026-12-01); weekly pilot plans; automatic refunds for foreign-card INR purchases; removing the ledger's unused `merchant` billing mode (Cashfree's; the Cashfree adapter itself was deleted 2026-12-01, archived on branch `archive/cashfree-web-billing`).

### Decisions and dependencies

- Settled: **pilot in two groups** (owner, 2026-11-23): a login-free gateway test on preview with token prices, refunded (Razorpay is its ledger: plans used only by it, notes `purpose: gateway-test`; charges capped at creation with `total_count` 1 or 2; signed expiring links in the URL fragment; preview-only and refused at release), and app testers on production with RevenueCat-granted Pro. Replaces the live friends pilot in the app and the preview test→live key switch. Source: owner; Astra (`_ops/astra/01a2097c-…`).
- Settled: **granted Pro** counts only as a promotional product of the Pro entitlement (`rc_promo_pro_*`) with a finite expiry, from production; no cadence, never renews, no purchase analytics, nothing to manage. Source: RevenueCat docs; Astra.
- Settled: **`billing_entitlements.source` stays as deployed** (CHECK: paddle/apple/google/multiple). `web` and `promotional` are stored as NULL and derived from `subscriptions_json` on read; no table rebuild. Source: deployed schema read 2026-11-23.
- Settled: **Razorpay owns charging and retries.** It charges at each cycle end and retries T+1..T+3, then `halted`. AMD never raises charges for Razorpay rows (ledger `billing: 'provider'`). Source: Razorpay docs and test-mode evidence (T0041); Astra.
- Settled: **coverage comes from each paid invoice's `billing_start`/`billing_end`**, not our `addCadence` chain. Razorpay cycles end at IST midnight: in test, the first cycle ended 19h27m before paid_at + 1 month. Access is the contiguous paid block containing now. Source: Astra; test runs `_ops/razorpay/runs.json`.
- Settled: **first-period classification.** An invoice whose `billing_start` equals the subscription's `start_at` is the first-period payment (`auth`); every other paid invoice is a `charge`. This is stable across replays (verified on two test subscriptions).
- Settled: **silent grace at paid-through.** The renewal is usually being processed, so no customer email at that point. The "payment failed" email goes out only on Razorpay evidence (`pending`/`halted`), once per renewal period. After 24h unpaid, AMD logs an operator warning. Grace stays 7 days, including after `halted`; then `on_hold`; at 30 days, expired and cancelled.
- Settled: **replacing the card.** A new checkout cancels the old subscription only when a fresh Razorpay read says `halted` (a cached status can be stale: a card update reactivates it), and only after a second read confirms it terminal. During `pending` retries the customer uses Razorpay's card-update email link, and checkout is refused with that guidance. A cancel Razorpay refuses is never treated as done unless a fresh read shows the subscription ended. No new mandate opens while any closed row of the account can still be charged (both providers). Source: completion review r20261123102136-yfn F3.
- Settled: **renewal bridge.** Razorpay charges at the cycle boundary, so the paid invoice lands after paid-through. One hour before paid-through, a renewing subscription's RevenueCat period is extended by 1 day; the sync just after paid-through replaces it with the paid period or grace. Cancelled subscriptions are never bridged. Source: review F4.
- Settled: **webhooks acknowledge after the durable wake-up**; the sync runs after the response (`waitUntil`). Refund events route through the payment's ledger row. A lost dispute for a payment that is not ours (per Razorpay's payment→invoice→subscription) is acknowledged; one of ours not yet synced wakes the row and answers 503. Source: review F5, F7.
- Settled: **checkouts close through their own provider.** After a provider switch, an unfinished checkout is never resumed by, or cancelled through, the other provider. Source: review F6.
- Settled: **test↔live key cutover on preview is a guarded procedure, not per-row mode.** One credential set serves every Razorpay row, and after a swap the outgoing mode's subscriptions can no longer be read or cancelled. Before a switch in either direction, the agent runs these steps with the outgoing keys still active, and stops if any check fails:
  1. **Freeze.** Set `NUXT_BILLING_WEB_ENABLED` to `false` for preview (`wrangler.staging.jsonc`, via PR). This gates only new checkouts; syncs and webhooks keep running.
  2. **Drain.** Wait until no preview row is in `checkout` state, at most the 2.5h checkout TTL.
  3. **Close.** Cancel every remaining open Razorpay row, and process or settle any pending refunds.
  4. **Ledger inventory.** No preview Razorpay row may be open (`checkout`, `active`, `grace` or `on_hold`). No closed row with a `provider_ref` may have a non-terminal `mandate_status`. No Razorpay refund may be `pending`.
  5. **Provider inventory.** Listing all subscriptions with the outgoing keys shows none in `created`, `authenticated`, `active`, `pending`, `halted` or `paused`. This also catches rows that are locally expired but whose cancel Razorpay refused, and attempts that were never bound.
  6. **Swap and unfreeze.** Swap the keys, webhook secret and plan IDs, then re-enable checkout.

  At the end of the pilot, the agent disables checkout and leaves the live keys and webhook on preview, so late refunds and disputes (card networks allow about 120 days) still sync. Live pilot subscriptions are cancelled or refunded, never switched back to test keys. A checkout is resumed only after a successful sync, and neither a resumed nor a new checkout is handed out while any closed row (expired or abandoned) can still charge. Per-row mode with two credential sets was rejected as pilot-only machinery; production only ever uses live keys. Source: reviews r20261123102136-yfn F2 and r20261123104430-dpa F1.
- Settled: **create recovery.** The ledger row is written first. Razorpay's `sub_…` is bound after creation; if creation is ambiguous (timeout, or a D1 failure after success), the attempt is recovered by listing subscriptions and matching `notes.amd_id` and the plan. The checkout handle is returned only after the binding is durable.
- Settled: **checkout confirmation** is UX only. It is authenticated, loads the user's row, and verifies the HMAC against the stored `sub_…`. Webhooks plus scheduled sync are sufficient without it.
- Settled: **refunds go only through the operator endpoint**, with `X-Refund-Idempotency` set to the AMD refund id and the original amount reused on retry. Refunds made in the Razorpay dashboard are logged for operator reconciliation and not auto-imported.
- Settled: **INR is for India, enforced as well as Razorpay allows; India gets INR only** (2026-11-27: Razorpay refuses Indian cards on non-INR subscriptions). Razorpay can't restrict INR subscriptions to Indian cards or UPI (support, 2026-11-23). So INR is offered and accepted only when Cloudflare places the visitor's connection in India; production with no country header gets USD only. A +91 mobile and a State are also required. A VPN gets around this; the owner accepts that loss. An INR purchase with a foreign card is recorded (`instrument_country = 'INTL'`) and flagged in the logs for review, with no automatic cancel or refund. Source: owner; Razorpay support.
- Settled: **pilot** uses the real monthly and annual plans. At least one consenting monthly subscriber per payment method stays on through a live renewal; others are refunded.
- Settled: **phone.** Collected in our modal and prefilled read-only, so Razorpay shows no phone pop-up. INR requires a +91 number (a foreign contact breaks Indian-card checkout).
- Settled: **browser verification: runtime** (preview test mode, then the pilot). Developer, 2026-11-23.
- Deferred: **persisting unresolved lost disputes.** A lost dispute whose ownership can't be resolved within about 3.5s answers 503, so Razorpay redelivers. Razorpay retries for about 24h, so the event is lost only if Razorpay's API stays unreachable from us for that whole window. A durable dispute inbox (new table) is the fix if pilot logs show `razorpay_dispute` 503s. Source: review follow-up on F5.
- Settled: **international pricing: local currency in six markets** (owner, 2026-11-23; this replaces the staged plan). Each visitor is charged in their local currency where we price one, with USD offered as the alternative. Everyone else pays USD, and so does anyone whose country is unknown on a deployed Worker.
  - **Markets:** USD; INR for India; EUR for the euro area; GBP for the UK and Crown Dependencies; CAD for Canada; AUD for Australia. Each has round charm prices near the local App Store price.
  - **Tax:** prices include VAT or GST where it applies and say so in one line. There's no breakdown, because EU and UK rules require the total as the headline price.
  - **Rules:** the country→currency map and prices live in `lib/domain/webBilling.ts`. A currency is offered only when both of its Razorpay plans are configured, and checkout refuses any currency the visitor isn't offered.
  - **DCC** stays off. Country-specific price levels come only once data supports a test.
  - **Pilot VAT:** exposure is accepted under K10.
  - **Evidence:** in Stripe's randomised test, local currency gave about 5% more revenue per checkout. Round numbers alone show no reliable effect.
  - Source: Astra; owner.
- Settled: **DCC is off.** Razorpay disabled the currency converter at the account level (support email, 2026-11-23). Standard Checkout follows the account setting, and we pass no DCC option. Customers pay in the currency they chose in All My Days (local or USD), and their bank converts any charge in a currency other than the card's. Live confirmation comes from group A's per-payment currency record in `HUMAN_TO_DO.md`; test mode still offered a conversion (BRL, preselected) on a USD subscription, so Razorpay is asked before the production release. International settlement is T+7 working days, net of the platform fee.
- Open: Razorpay's answers on optional contact (rejected by their banks on 2026-11-23; to be re-raised after about 3 months of volume), all-in pricing (ticket #21996710), reserves, premium cards and Amex/Diners on subscriptions. Owner. They gate Phase 3, not the pilot.
- Prerequisite: test-mode webhook plus preview secrets, then live plans, keys and webhook. Owner, via `HUMAN_TO_DO.md`.

### Owners and contracts

- `server/utils/billing/webLedger.ts` `deriveWebLedger`: the pure transition. Invariants in its header still hold; provider mode adds provider-supplied coverage and no charge actions.
- `server/utils/billing/providers/razorpay.ts`: the only file that knows Razorpay fields.
- `server/utils/billing/webSync.ts`: the single owner of state changes; gateway chosen by `row.provider`.
- `server/utils/billing/webCheckout.ts`: row first, then provider create, bind, return.
- `server/db/repositories/webBilling.ts` `requestWebSync`/`commitWebSync`: a wake-up that arrives during a running sync must survive its commit.
- Scenarios traced:
  1. A webhook arrives mid-sync. The wake-up must not be overwritten.
  2. A create times out but succeeded at Razorpay. The attempt must be recovered by `notes.amd_id`, and no second subscription may be opened for the account.
  3. A duplicate or out-of-order `subscription.charged`. The ledger must stay idempotent, keyed by `pay_` id and kind.
  4. A dispute is lost before its payment reaches D1. Return 5xx so Razorpay redelivers.
  5. A refund POST times out. Retry with the same key and body.
  6. Halted, then a card update. Missed invoices aren't charged; access resumes only with the next paid invoice, and "use a different card" stays available.

### Acceptance criteria

- [ ] A1: Given web billing on with provider razorpay, when a verified user starts checkout, then a ledger row and a bound Razorpay subscription exist and Standard Checkout opens with name, email and phone prefilled.
- [ ] A2: When the first invoice is paid (webhook, confirmation or poll), Pro is granted through the invoice's `billing_end`, exactly once.
- [ ] A3: A paid renewal invoice extends access contiguously; duplicate or reordered webhooks create no extra payments or RevenueCat commands.
- [ ] A4: A failing renewal: silent grace at paid-through; one payment-failed email on `pending`/`halted`; `on_hold` after 7 days; expired and cancelled at 30 days.
- [ ] A5: Cancel stops renewal at Razorpay, and access continues to paid-through.
- [ ] A6: An operator refund is idempotent across retries, and access, RevenueCat and the email follow only Razorpay's confirmation.
- [ ] A7: An ambiguous create is recovered by `notes.amd_id`, and a repeated click resumes the same `sub_`.
- [ ] A8: The webhook rejects bad signatures, ignores unknown subscriptions, and a lost dispute for an unknown payment returns 5xx.
- [ ] A9: A plan whose amount, currency, period or interval disagrees with `WEB_PRICES` blocks checkout.
- ~~A10: The Cashfree path still works when selected (no regression in existing tests).~~ Retired 2026-12-01: Cashfree deleted (code on branch `archive/cashfree-web-billing`).

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A2–A4, A10 | `node --test` ledger cases in `tests/web-billing.test.ts` (provider mode plus the existing Cashfree cases) | **Passed** 2026-11-23: `pnpm test:web-billing` 35/35 after both reviews' fixes (bridge and its boundaries, confirmed and pinned cancel, payment and dispute routing, lingering-mandate guard incl. abandoned rows); `pnpm test:billing` 68/68; `tests/release.test.mjs` 8/8; typecheck and lint clean. |
| Multi-currency | `pnpm test:web-billing` currency tests, plus `_ops/razorpay/adapter-check/currencies.ts` against the test API | **Passed** 2026-11-23: the 8 new test plans (EUR, GBP, CAD, AUD) match `WEB_PRICES`; a test EUR subscription was created and cancel confirmed. |
| A1, A5–A9 | Unit tests with a stubbed Razorpay fetch; adapter checked against the real Razorpay test API (create, snapshot, cancel, refund) | **Passed (adapter level)** 2026-11-23, `_ops/razorpay/adapter-check/check.ts` against the test API: 4 plans match `WEB_PRICES`; create, then recovery by `notes.amd_id` finds exactly that `sub_`; double cancel ok (dead); unknown id gives `null` (bug found and fixed: Razorpay answers 400 "could not be found"); renewed sub gives `auth` + `charge` with IST-midnight intervals and `INTL`; refund POSTed twice with one key gives exactly one refund (`rfnd_U3ZrNYOofRRHcn`), found by receipt. Checkout UI (A1) and webhook delivery (A8) pending preview. |
| A1–A5 | Preview, test mode: subscribe, renew ("Charge this now"), failure to halted, cancel, refund | Pending (owner prerequisites) |
| Pilot | Live friends pilot on preview; outcomes per payment method | Pending (owner approvals) |

### Development plan

1. Ledger provider mode, plus a shared provider error and gateway routing.
2. Razorpay adapter, checkout (create, bind, recover, plan guard), confirmation endpoint, webhook, provider-aware refunds, durable wake-ups.
3. Client: Standard Checkout loader, provider switch, replace-card gating, CSP.
4. Disclosures, config, release secret list.
5. Tests, then the adapter against the Razorpay test API; commit; land to dev; preview test mode once the owner's prerequisites are done.
