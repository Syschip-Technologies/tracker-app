# Human to-do: Razorpay web billing (T0053)

What I (the agent) need from you, in order. Tick items off as you go and tell me when one is done.

**Where things stand (2026-11-23):** the Razorpay build is merged to `dev` (PR #103) and running on preview. Preview's upgrade button says "not available" until the steps below are done. Production is untouched.

## Now: no code needed from you

- [ ] **Razorpay questions.** These gate the production release (Phase 3), not the pilot. From the call and email of 2026-11-23:
  - **Answered.**
    - DCC: the currency converter is disabled on our account. Standard Checkout follows the account setting, so there's nothing to change in our code. The pilot tester question below confirms it live.
    - INR to Indian instruments only: not possible. We handle it on our side (INR only for visitors in India; foreign cards flagged).
    - International settlement: T+7 working days, net of the platform fee.
  - **With Razorpay.**
    - Optional contact field: **rejected** by their banking partners (2026-11-23). Razorpay will re-raise it once we have transaction history. We keep collecting the mobile number in our own form.
    - Pricing negotiation: ticket #21996710.
  - **Still to ask** (one email, quoting #21996710):
    1. **Reserves:** what rolling reserve (percentage and days) applies to our international payments?
    2. **All-in pricing**, for the pricing ticket: international subscription fee, FX markup, Superior plan fee, and the INR card and UPI AutoPay fees.
    3. **Premium cards:** which are excluded (`premium: 0`), and can we enable them?
    4. **Amex and Diners:** once approved, do they work on Subscriptions, including recurring renewals, for domestic and international cards?

## Before preview testing (test mode, no real money)

- [x] **Create a test-mode webhook** in the Razorpay Dashboard. Switch to **Test mode**, then Account & Settings → Webhooks → Add new webhook:
  - URL: `https://preview.allmydays.co/api/billing/webhooks/razorpay`
  - Secret: any long random string you choose
  - Events: `subscription.authenticated`, `subscription.activated`, `subscription.charged`, `subscription.pending`, `subscription.halted`, `subscription.cancelled`, `subscription.completed`, `subscription.updated`, `subscription.paused`, `subscription.resumed`, `refund.processed`, `refund.failed`, `payment.dispute.created`, `payment.dispute.lost`
  - Then add the secret to `.env.local` as `RAZORPAY_TEST_WEBHOOK_SECRET=...`
- [x] **Approve me setting the preview (staging) secrets for test mode.** I'll set them from `.env.local` without printing anything: the test keys as `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and the 12 `RAZORPAY_PLAN_*` test plan IDs (USD, INR, EUR, GBP, CAD and AUD, monthly and annual; all 12 already exist in test mode and match our prices). Reply "approve preview test secrets".

## Before the live friends pilot (real money, on preview)

- [x] **Approve creating 12 live plans** at the real prices (VAT or GST included where it applies). Reply "approve live plans".

  | Currency | Monthly | Annual |
  | --- | --- | --- |
  | USD | $7.99 | $49.99 |
  | INR | ₹299 | ₹1,999 |
  | EUR | €8.99 | €54.99 |
  | GBP | £7.99 | £49.99 |
  | CAD | CA$10.99 | CA$69.99 |
  | AUD | A$12.99 | A$79.99 |
  
- [x] **Confirm the struck-through "regular" prices** on the pricing page for the new currencies. They must be the prices that really apply after launch. I set them in roughly the same ratio as USD ($9.99/$69.99):
  - **EUR:** €10.99/€76.99
  - **GBP:** £9.99/£69.99
  - **CAD:** CA$13.99/CA$97.99
  - **AUD:** A$15.99/A$109.99

  Change any of them in `lib/domain/webBilling.ts` (`WEB_REGULAR_PRICES`), or tell me.
- [ ] **Create a live-mode webhook**, the same as the test one but in **Live mode**, with the same URL and events and a new secret. Add the secret to `.env.local` as `RAZORPAY_LIVE_WEBHOOK_SECRET=...`
- [ ] **Approve switching preview to live keys** for the pilot, with live keys, the live webhook secret and the live plan IDs. Reply "approve preview live pilot". Preview holds one set of Razorpay keys, so it can't serve test and live subscriptions at once. Your approval covers the whole guarded switch (T0053, "test↔live key cutover"), with the test keys still active throughout:
  1. I pause new checkouts on preview.
  2. I wait up to 2.5 hours for in-flight checkouts to settle.
  3. I close the remaining test subscriptions.
  4. I confirm in both our ledger and Razorpay that nothing in test mode can still charge.
  5. I swap the keys, then turn checkout back on.

  If any check fails, I stop and tell you.
- [ ] **Don't switch preview back to test keys after the pilot.** Live subscriptions would keep charging with nothing syncing them. At the end of the pilot I turn checkout off and cancel or refund the remaining pilot subscriptions. The live keys and webhook stay on preview so that late refunds and disputes (up to about 120 days) still sync.
- [ ] **Pilot cohort:** 6–8 friends across US, UK, the euro area (and Canada or Australia if you can), other international, Indian credit, Indian debit and UPI. At least one monthly subscriber per payment method keeps the subscription through the first live renewal; others are refunded. Each one pays in their own currency automatically.
- [ ] **Ask international testers about the currency.** Each tester notes which currency and amount they picked in All My Days, then answers: "Did Razorpay's checkout show that same currency and amount, or did it offer a different currency before you paid?" Expected: the same currency and amount, with no other currency offered. If Razorpay offers a different currency, DCC is still on for subscriptions; tell me and I'll take it back to Razorpay. One tester with a euro or pound card should pick **USD** in All My Days, to check that Razorpay doesn't then offer to convert it. The card statement isn't evidence: banks convert foreign-currency charges themselves.
- [ ] **Share the link** `https://preview.allmydays.co/pricing`. Friends sign up, then choose Pro → Subscribe. Preview access is "sandbox" Pro: it unlocks Pro on preview only.

## Later

- [ ] **About 3 months after live sales start:** ask Razorpay to re-raise the optional contact field with their acquiring banks.
- [ ] **Production release (Phase 3):** after the pilot passes and Razorpay has answered. That's a separate approval.
