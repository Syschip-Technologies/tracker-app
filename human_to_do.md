# Human to-do: Razorpay web billing (T0053)

What I (the agent) need from you, in order. Tick items off as you go and tell me when one is done.

**Where things stand (2026-11-23):** six-currency checkout is on `dev` (PR #107) and preview runs it in Razorpay **test mode** (secrets set, webhook verified). The pilot is now two groups: **A**, a login-free payment gateway test on preview with token prices, all refunded; **B**, app testers on production at launch with Pro granted in RevenueCat. Production is untouched.

Details to fill:
1. name - R
## Now: no code needed from you

- [ ] **Razorpay questions.** These gate the production release (Phase 3), not the pilot. From the call and email of 2026-11-23:
  - **Answered.**
    - DCC: the currency converter is disabled on our account. Standard Checkout follows the account setting, so there's nothing to change in our code. The pilot tester question below confirms it live.
      **In doubt (2026-11-25):** the live account's checkout preferences report `dcc: true`. Not yet seen live: Razorpay's checkout showed only INR to an Indian card (the INR/USD choice was our own page's picker). A foreign card is the live check.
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

## Group A: payment gateway test (preview, real cards, token prices, all refunded)

The page is `/pay-test`. Everyone gets the **same link**; it works for 14 days and admits up to 20 paying testers (you choose both). Each tester enters their name, email and number, and can tick "I'll also test a renewal" (one more charge a week later, on a weekly plan). Each email can pay once. Every payment is refunded. Nothing is created in the app.

- [x] ~~**Turn off the live-mode webhook that points at preview,**~~ (2026-11-24: you confirmed none is enabled) if you created it (Razorpay Dashboard → Live mode → Webhooks → disable). Preview checks webhooks with the test secret, so it would reject every live event and Razorpay would eventually disable it. The gateway test doesn't need a webhook. We create the live webhook for **production** at release.
- [x] **Approve 6 live token plans,** monthly: ₹10, $1, €1, £1, CA$1, A$1. (All six amounts were accepted in test mode.) Reply "approve gateway token plans".
- [x] **Approve the gateway test's secrets on preview.** Done 2026-11-24: 6 live plans created (INR plan_U3we50ww5DFfqa, USD plan_U3we5I94uYScXE, EUR plan_U3we5amofUMr0e, GBP plan_U3we5rOq2p1UWq, CAD plan_U3we66uvSIIWQ2, AUD plan_U3we6NnSojYl1f) and 9 secrets set on preview and in `.env.local`. I set, without printing: `GATEWAY_TEST_RAZORPAY_KEY_ID` / `_SECRET` (your live keys from `.env.local`), `GATEWAY_TEST_LINK_SECRET` (generated), and `GATEWAY_TEST_PLAN_<CURRENCY>` (the 6 plans). I also add the same names to `.env.local` for the refund script. The preview app itself stays in test mode. Reply "approve gateway test secrets".
- [x] **Approve weekly renewal plans.** Done 2026-11-24: 6 live weekly token plans (INR plan_U41ldWgni8qpvV, USD plan_U41ldqOV3uR4lJ, EUR plan_U41le7FGreBhX4, GBP plan_U41leODvn60Wqw, CAD plan_U41ledtBaUqHmO, AUD plan_U41lesU6plCpjZ) and `GATEWAY_TEST_RENEWAL_PLAN_*` set on preview and in `.env.local`. Renewal testers are charged again 7 days later; everyone else stays on the monthly plans.
- [ ] **Make your own first payment** on the shared link (card), before sharing it. For a UPI run too, use a second email address.
- [ ] **Testers:** 6–8 people across US, UK, the euro area (Canada or Australia if you can), other international, Indian credit, Indian debit and UPI. Send them all the same link. Ask a few (ideally one per payment method) to tick the **renewal** box. Their names show in the report.
- [ ] **Ask international testers about the currency:** "Before you paid, did Razorpay show the same currency and amount as our page, or offer to convert it to another currency?" Expected: the same currency and amount. One tester with a euro or pound card should pick **USD** on our page.
- [ ] **Record the checkout currency for every combination we can reach** (this is how group A answers the currency conversion question): for each payment, note the card's country, the currency on our page, and what Razorpay Checkout showed (the same currency, or an offer to convert, and which option was preselected). Combinations: Indian card on INR; UPI on INR; Indian card on USD; a foreign card in its own currency (USD, EUR, GBP, CAD or AUD); a foreign card on a currency that isn't its own (e.g. a UK card on USD, the test-mode BRL case). Anything the testers can't cover moves to the Razorpay question below.
    - 2026-11-25, owner, **test mode**: foreign test card 5104 0600 0000 0008 on USD: checkout offered **TND preselected** (rate "includes currency conversion fee") with **More** for any currency; paid in AUD. The payment record shows only USD $7.99 (`pay_U4U0QSLOTs19fc`, base ₹722.64): the chosen currency and markup are not recorded. Card …5558 on USD: USD only, no offer.
    - 2026-11-25, owner, **test mode** renewal: card …0008, AUD chosen at checkout, then "Charge this now" (`sub_U4U6b1WNxc8Wdu`, cancelled after). First payment and renewal are identical in the API: USD $7.99, base ₹722.64, fee ₹28.19, same token (`pay_U4U7sm2lFILmsP`, `pay_U4UAth6veN0fO3`). Whether the customer was charged AUD is not visible to us: not in the API, and not on the Dashboard's payment pages either (owner checked).
    - 2026-11-25, owner: Indian card (HDFC Mastercard debit) on INR, renewal plan. Our page offered INR and USD (INR preselected); Razorpay's checkout showed **INR only, no conversion offer**; paid in INR, no conversion on the payment (`pay_U4Sz7j8qntL6Jt`, ₹10, Razorpay fee ₹0.29).
- [ ] **When the test ends:** tell me. First I close intake (remove the link secret from preview, or let the link expire), so no new payment can start. Then I run `node scripts/gateway-test.mjs finish --apply`: it cancels every subscription and refunds every payment, but leaves each renewal tester running until their weekly renewal and Razorpay's retries are over (11 days after they paid; it prints the date). It reports done only when Razorpay shows every refund **processed**, so I re-run it until it says "Outstanding: 0" (refunds take a few days). With a 14-day link, the last renewal can be up to 25 days in. Then I export the invite opt-ins with `invites`.

## Group B: app testers (production, at launch)

- [ ] **At launch, grant Pro in RevenueCat** to each app tester: RevenueCat → Customers → the tester → Entitlements → Grant → `pro` → 3 months. Grants must have an end date (lifetime grants are not honoured). I'll give you each tester's RevenueCat customer ID from their account email. The app shows "Complimentary Pro until [date]"; nothing is charged and nothing renews.
- [ ] **Before inviting them,** make one real purchase yourself on production at the real price, then refund it (14-day money-back).

## Later

- [ ] **About 3 months after live sales start:** ask Razorpay to re-raise the optional contact field with their acquiring banks.
- [ ] **Ask Razorpay now: enable recurring card payments in USD, EUR, GBP, CAD and AUD (international recurring for Subscriptions).** Live on 2026-11-25 a $1 USD subscription failed before the card was even checked: `recurring_payment_not_enabled`, source `business` (`pay_U4T7s8YSEKcWAC`). INR recurring works. This blocks every non-INR tester in group A and every non-INR web subscription at launch. Also ask: once enabled, can an **Indian-issued** card pay a USD subscription, or only foreign cards?
- [ ] **Before the production release, ask Razorpay** (moved from group A on 2026-11-24; send it with whatever group A showed in live mode): "In test mode, Standard Checkout offers international cards a currency choice (e.g. BRL with a conversion fee, preselected) on a USD subscription. Our account's currency converter is off. Does live mode behave like the account setting, or like test mode?" Live update: the live key's checkout preferences report `dcc: true`, so ask them to turn the converter off, or confirm what choosing another currency does to a subscription and its renewals.
- [ ] **Production release (Phase 3):** after group A passes. That's a separate approval. It includes creating the 12 live plans at the real prices (you approved them) and the live webhook for production.
