# Ticket T0053 — Razorpay web subscriptions (USD + INR) and friends pilot

Type: ui+api
Created: 2026-11-23 15:30

## Status

_As of 2026-11-23._ **Phase 1 code complete and committed on `dev` (not pushed).** Tests, typecheck and lint pass; the adapter was checked against Razorpay's test API. **Next: owner prerequisites in `human_to_do.md` (test webhook, approval for preview secrets), then push to preview and run the test-mode checklist.** The owner chose Razorpay as the lead web provider (2026-11-23), with PayGlocal paused (T0052) because it can't renew INR subscriptions. Astra reviewed the plan before coding (session 01a207bd-a951-7011-9127-94302773eccf); the decisions below fold that review in.

- **Phase 1 (this pass):** Razorpay adapter on the existing provider-neutral ledger, checkout, webhook, refunds, legal disclosures and tests. Uses test keys, so no live money.
- **Phase 2:** preview in Razorpay test mode, then the **live friends pilot on preview**: one link, friends sign up, tap Go Pro and pay with real cards. Needs the owner's approvals in `human_to_do.md`.
- **Phase 3:** production release, after the pilot passes and Razorpay answers the open questions.

Owner actions are tracked in `human_to_do.md` (repo root).

## User Summary

- Web visitors subscribe to Pro (monthly or annual) in USD with international cards, or in INR with Indian cards or UPI AutoPay. Razorpay renews automatically and Pro follows on every platform through the existing ledger and RevenueCat bridge.
- The pilot uses the real flow: one shareable preview link, and every attempt is tracked against the friend's account.

## Worker Instructions

### Scope

- In: `providers/razorpay.ts`; provider routing in checkout, sync, webhook and refunds; ledger "provider-billed" mode; Standard Checkout on the web client; confirmation endpoint; CSP; config and release secret list; legal and subprocessor disclosures; tests.
- Out: production release (Phase 3); PayGlocal (T0052, paused); weekly pilot plans; automatic refunds for foreign-card INR purchases; deleting the Cashfree adapter (kept, unused, behind `NUXT_BILLING_WEB_PROVIDER=cashfree`).

### Decisions and dependencies

- Settled: **Razorpay owns charging and retries.** It charges at each cycle end and retries T+1..T+3, then `halted`. AMD never raises charges for Razorpay rows (ledger `billing: 'provider'`). Source: Razorpay docs and test-mode evidence (T0041); Astra.
- Settled: **coverage comes from each paid invoice's `billing_start`/`billing_end`**, not our `addCadence` chain. Razorpay cycles end at IST midnight: in test, the first cycle ended 19h27m before paid_at + 1 month. Access is the contiguous paid block containing now. Source: Astra; test runs `_ops/razorpay/runs.json`.
- Settled: **first-period classification.** An invoice whose `billing_start` equals the subscription's `start_at` is the first-period payment (`auth`); every other paid invoice is a `charge`. This is stable across replays (verified on two test subscriptions).
- Settled: **silent grace at paid-through.** The renewal is usually being processed, so no customer email at that point. The "payment failed" email goes out only on Razorpay evidence (`pending`/`halted`), once per renewal period. After 24h unpaid, AMD logs an operator warning. Grace stays 7 days, including after `halted`; then `on_hold`; at 30 days, expired and cancelled.
- Settled: **replacing the card.** A new checkout cancels the old subscription only when Razorpay has halted it. During `pending` retries the customer uses Razorpay's card-update email link, and checkout is refused with that guidance.
- Settled: **create recovery.** The ledger row is written first. Razorpay's `sub_…` is bound after creation; if creation is ambiguous (timeout, or a D1 failure after success), the attempt is recovered by listing subscriptions and matching `notes.amd_id` and the plan. The checkout handle is returned only after the binding is durable.
- Settled: **checkout confirmation** is UX only. It is authenticated, loads the user's row, and verifies the HMAC against the stored `sub_…`. Webhooks plus scheduled sync are sufficient without it.
- Settled: **refunds go only through the operator endpoint**, with `X-Refund-Idempotency` set to the AMD refund id and the original amount reused on retry. Refunds made in the Razorpay dashboard are logged for operator reconciliation and not auto-imported.
- Settled: **INR paid with a foreign card** (`international: true`): recorded (`instrument_country = 'INTL'`) and flagged in the logs for operator review. No automatic cancel or refund. Source: Astra; the owner can change this.
- Settled: **pilot** uses the real monthly and annual plans. At least one consenting monthly subscriber per payment method stays on through a live renewal; others are refunded.
- Settled: **phone.** Collected in our modal and prefilled read-only, so Razorpay shows no phone pop-up. INR requires a +91 number (a foreign contact breaks Indian-card checkout).
- Settled: **browser verification: runtime** (preview test mode, then the pilot). Developer, 2026-11-23.
- Open: Razorpay's answers on DCC, optional contact, reserves, all-in pricing, premium cards, Amex/Diners on subscriptions. Owner. They gate Phase 3, not the pilot.
- Prerequisite: test-mode webhook plus preview secrets, then live plans, keys and webhook. Owner, via `human_to_do.md`.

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
- [ ] A10: The Cashfree path still works when selected (no regression in existing tests).

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A2–A4, A10 | `node --test` ledger cases in `tests/web-billing.test.ts` (provider mode plus the existing Cashfree cases) | **Passed** 2026-11-23: `pnpm test:web-billing` 26/26 (7 new Razorpay and wake-up cases); `pnpm test:billing` 68/68; `tests/release.test.mjs` 8/8; typecheck and lint clean. |
| A1, A5–A9 | Unit tests with a stubbed Razorpay fetch; adapter checked against the real Razorpay test API (create, snapshot, cancel, refund) | **Passed (adapter level)** 2026-11-23, `_ops/razorpay/adapter-check/check.ts` against the test API: 4 plans match `WEB_PRICES`; create, then recovery by `notes.amd_id` finds exactly that `sub_`; double cancel ok (dead); unknown id gives `null` (bug found and fixed: Razorpay answers 400 "could not be found"); renewed sub gives `auth` + `charge` with IST-midnight intervals and `INTL`; refund POSTed twice with one key gives exactly one refund (`rfnd_U3ZrNYOofRRHcn`), found by receipt. Checkout UI (A1) and webhook delivery (A8) pending preview. |
| A1–A5 | Preview, test mode: subscribe, renew ("Charge this now"), failure to halted, cancel, refund | Pending (owner prerequisites) |
| Pilot | Live friends pilot on preview; outcomes per payment method | Pending (owner approvals) |

### Development plan

1. Ledger provider mode, plus a shared provider error and gateway routing.
2. Razorpay adapter, checkout (create, bind, recover, plan guard), confirmation endpoint, webhook, provider-aware refunds, durable wake-ups.
3. Client: Standard Checkout loader, provider switch, replace-card gating, CSP.
4. Disclosures, config, release secret list.
5. Tests, then the adapter against the Razorpay test API; commit; land to dev; preview test mode once the owner's prerequisites are done.
