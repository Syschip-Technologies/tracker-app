## Notes for the agent

<!-- Yours. Agents read these before related work and never rewrite them. -->

- (2026-11-26, from your T0053 notes) Blockers:
  - international Recurring payments need to be enabled the Razorpay side
- (2026-11-26, from chat) A4 needs a couple of days on your side.
- A subscription error was reported but I got an email from Razorpay saying that that might be a temporary error. Let's watch for renewals on INR and USD separately and ensure that they go through. 


Proposed long-term changes (not the current release)
- Consider making the whole app more voice-centric, with the today page being modified to just take voice input and then fill the relevant fields automatically. UI further optimized for easy daily logging, with visual UI updated automatically for user interaction. 
- In the habit dropdown add a separate "Add Reminder" link that opens Settings Notifications for that habit. 

<!-- todo:begin -->
<!-- Sorted by `./agent todo` (also run by `./agent commit`). Tick boxes anywhere; add a box under any `### Track` heading; never sort by hand. Box: `ID text · needs IDs · when trigger` (a YYYY-MM-DD trigger moves it to Do now that day). ⏳ = outside party, 🤖 = agent, unmarked = you. -->
<!-- tracks: Razorpay | Apple | Play account | BillDesk | Android build | Play billing | Play listing | Launch | Search pages -->

## ▶ Do now (6)

### Razorpay
- [ ] R1c Watch renewals go through, INR and USD separately (domestic and international) · needs ~~R1w~~
- [ ] R6b Before I run the refunds: if Balances shows less than the refunds owed, add Reserve Balance (about ₹500) · 5 min · needs ~~R6~~

### Android build
- [ ] A6f Re-check items 8–9 of the same list (upload and slow video); say "android live on w2" · 10 min

### Launch
- [ ] R7 Ask Razorpay about currency conversion (DCC), with group A's results (where: R7) · needs ~~R5~~ · unblocks R8
- [ ] Q1b Choose the beta cut-off date (I suggest 14 days after the invites) and write it under Notes · unblocks R10
- [ ] Q1c About 7–14 days into the beta: send testers the two-question check-in, once (5 min to make; where: Q1, "Check-in")

## ⏳ Waiting on others (4)

### Razorpay
- [ ] 🤖 R1f Agent: read the UPI cycle test results and report the cause · needs ~~R1d~~ · when 2026-12-12

### Apple
- [ ] ⏳ B2w Apple approves (days to weeks; answer their calls and emails promptly) · needs ~~B2~~ · unblocks B3

### BillDesk
- [ ] ⏳ A4bw BillDesk verified (can take weeks; gates Play sales outside India after the production release) · needs ~~A4b~~

### Launch
- [ ] 🤖 T0035 Agent: production bring-up (production serves the app, including `/delete-account`) · unblocks C2w, C4, T0046p, R9

## 🔒 Blocked (14)

### Apple
- [ ] B3 Agreements, bank and tax as the company; check the seller name; tell me "Apple converted" · 20 min · needs B2w

### Play listing
- [ ] 🤖 C2w Agent: Target audience saved and Data safety submitted (Play blocks the submit until production serves `/delete-account`) · needs ~~C2~~, T0035
- [ ] C4 Create the reviewer account on production and say "grant reviewer Pro" (before the first closed-testing review) · needs T0035, ~~C4a~~

### Launch
- [ ] 🤖 T0046p Agent: production-backed signed builds, Android and iPhone · needs T0035 · unblocks Q2
- [ ] R8 Approve the Razorpay production release (Phase 3) · needs ~~R2~~, R7 · unblocks R9, R11
- [ ] Q2 10-minute check of the production builds, Android and iPhone · needs T0046p · unblocks R10
- [ ] R9 One real purchase on production at the real price, then refund it · needs R8, T0035 · unblocks R10
- [ ] R10 Invite the app testers and grant each Pro in RevenueCat · needs ~~Q1a~~, Q1b, Q2, R9 · unblocks Q3
- [ ] Q3 The same 10-minute check on the release builds, then release · needs R10 · when the beta fixes are in · unblocks S6w
- [ ] R11 Ask Razorpay to re-raise the optional contact field · needs R8 · when about 3 months after live sales start

### Search pages
- [ ] 🤖 T0054 Agent: search and comparison pages on production · needs ~~S1~~, ~~S5~~, S6w · unblocks S3
- [ ] ⏳ S6w Both apps live in the App Store and Google Play (the comparison pages say "iPhone, Android and the web") · needs Q3 · unblocks T0054
- [ ] S3 Submit the sitemap in Search Console and Bing Webmaster Tools · needs ~~S2~~, T0054 · unblocks S3w
- [ ] ⏳ S3w Search Console shows the sitemap as "Success" (a few days) · needs S3

## ✓ Done (49)

### Razorpay
- [x] R1d UPI cycle test: pay the control link with your usual UPI (Google Pay, HDFC) by Sun 6 Dec · 3 min · when 2026-12-05
- [x] R1e UPI cycle test: someone on a different UPI app and bank (not Google Pay, not HDFC) pays ₹10 on the `/pay-test` link by Sun 6 Dec, renewal box ticked · 5 min · when 2026-12-05
- [x] R2 Email Razorpay the four open questions (reserves, all-in pricing, premium cards, Amex/Diners), quoting #21996710 · gates the production release
- [x] R1 Ask Razorpay to enable international recurring payments (USD, EUR, GBP, CAD, AUD)
- [x] ⏳ R1w Razorpay confirms it's enabled · needs ~~R1~~
- [x] R3 Make your own first payment on the shared link
- [x] R4 Send the link to 6–8 testers · needs ~~R3~~, ~~R1w~~
- [x] R5 Collect each tester's currency answer and record the checkout currency · needs ~~R4~~
- [x] R6 Tell me when the test ends; I close intake and refund everything · needs ~~R5~~

### Apple
- [x] B1 Apple's D-U-N-S lookup finds the company
- [x] B2 Submit the conversion request (case number under Notes) · needs ~~B1~~

### Play account
- [x] A1 Register the organisation developer account
- [x] ⏳ A1w Google's "identity verified" email · needs ~~A1~~
- [x] A2 Confirm there's no 12-testers/14-days rule · needs ~~A1w~~
- [x] A3 Create the app record · needs ~~A1w~~
- [x] A4a Set up the merchant account and public merchant profile · needs ~~A3~~
- [x] A4e Add the bank account for India payouts (where: A4a) · needs ~~A4a~~
- [x] ⏳ A4ew Bank account verified (Google's test deposits; gates payouts only) · needs ~~A4e~~
- [x] A4c Optional: enrol for the 15% service fee (enrolled 2026-11-26; see A4c in Details)

### BillDesk
- [x] A4b Start BillDesk verification from the Payments profile banner · needs ~~A4a~~

### Android build
- [x] A5 Create the upload key
- [x] A6 Say "prepare the Play build"
- [x] 🤖 A6w Agent: bundle ready · needs ~~A6~~
- [x] A6b Sign it and publish it to Internal testing · needs ~~A5~~, ~~A6w~~
- [x] A6c App installed on a phone from Play · needs ~~A6b~~
- [x] A6d Android test, part 1 (where: A6 step 7) · needs ~~A6c~~
- [x] A6e Re-check the agent's fixes for your live-build notes, items 1–7 (where: A6 step 7, "Fixes for your notes") · needs ~~A6d~~
- [x] A7 Add licence testers

### Play billing
- [x] A9 Create the service account for RevenueCat
- [x] A8 Create the subscription · needs ~~A6b~~, ~~A4a~~
- [x] A10 Connect Play to RevenueCat · needs ~~A9~~, ~~A8~~
- [x] ⏳ A10w RevenueCat accepts the credentials (up to 36 h) · needs ~~A10~~
- [x] A10b Send me the `goog_` key and say "approve Play billing on preview" · needs ~~A10w~~
- [x] A10c Preview purchase webhook: secret and RevenueCat webhook (where: A10 step 6) · needs ~~A10b~~
- [x] 🤖 A11w Agent: build 3 with Play Billing and the T0061 fixes, automated tests passed · needs ~~A10c~~
- [x] A11 Android test, part 2: update and billing · needs ~~A11w~~, ~~A7~~
- [x] A11b Only if part 2 found bugs: one fix build, re-check just those items · needs ~~A11~~

### Play listing
- [x] C4a Decide T0046 item 6 in chat: how the reviewer account keeps Pro. I recommend a 1-year Pro grant in RevenueCat (the same mechanism as R10), renewed each year
- [x] C3 Choose how to make the phone screenshots, in chat
- [x] 🤖 C0 Agent: fill every form with a settled answer (Data safety and store listing saved as drafts)
- [x] C1 Answer the four questions under C1, in chat
- [x] 🤖 C1w Agent: content rating, Health and Free pricing saved · needs ~~C1~~
- [x] C2 Add the reviewer's sign-in details

### Launch
- [x] Q1a Create the beta feedback Google Form and send me its pre-filled link (where: Q1) · 5 min

### Search pages
- [x] S5 Approve the Privacy Policy change that ships with the comparison pages (where: S5) · 5 min
- [x] S1 Read the claim check's "Needs you" list and the pages' voice; write the date under Notes (where: S1) · 10 min · needs ~~S1a~~
- [x] S2 Verify allmydays.co in Google Search Console (DNS record in Cloudflare) · 5 min
- [x] S4 Check Cloudflare isn't blocking AI crawlers on allmydays.co (read only; tell me what you find)
- [x] 🤖 S1a Agent: check every competitor claim on the comparison pages against its source and report what it can't confirm (where: S1)

<!-- todo:end -->

---

## Details: Razorpay web billing (T0053)

**Where things stand (2026-11-23):** six-currency checkout is on `dev` (PR #107) and preview runs it in Razorpay **test mode** (secrets set, webhook verified). The pilot is now two groups: **A**, a login-free payment gateway test on preview with token prices, all refunded; **B**, app testers on production at launch with Pro granted in RevenueCat. Production is untouched.

### R1. Enable international recurring payments

Ask Razorpay to enable recurring card payments in USD, EUR, GBP, CAD and AUD (international recurring for Subscriptions). Live on 2026-11-25 a $1 USD subscription failed before the card was even checked: `recurring_payment_not_enabled`, source `business` (`pay_U4T7s8YSEKcWAC`). INR recurring works. This blocks every non-INR tester in group A and every non-INR web subscription at launch. Also ask: once enabled, can an **Indian-issued** card pay a USD subscription, or only foreign cards?

### R1d–R1f. UPI renewal cycle test (before asking Razorpay)

Both weekly UPI renewals failed with `duplicate_request` ("already processed for the current cycle"). The theory: Razorpay attempts the renewal inside the first week, which already had its one allowed UPI debit (see T0053). Three subscriptions test it, all ₹10 and refunded at the end with `finish`:

- **Test 1, weekly mandate (already paid, `sub_U7xS8qokhTlgsx`, 4 Dec):** renews Fri 11 Dec 00:00 IST. If the theory holds, it fails around 10 Dec.
- **R1d, control (`sub_U8HIf4qZo6xBn7`, link https://rzp.io/rzp/4mIQy5P, payable until Sun 6 Dec 23:59 IST):** same plan, same ₹10 at signup and the same 11 Dec charge, but its delayed start makes it an "as presented" mandate with no weekly cycle. Pay with the same UPI ID as Test 1. If the theory holds, its 11 Dec charge succeeds while Test 1 fails. Your UPI app may show the mandate as "As presented"; that is expected. Two ₹10 debits in total: now and 11 Dec.
- **R1e, different app and bank:** the second payer opens the `/pay-test` link (sent in chat on 5 Dec, expires 7 Dec 12:40 IST; ask the agent for a new one if needed), enters a +91 number, pays ₹10 with UPI, and ticks the renewal box. Their renewal comes about 7 days later. If it fails the same way, the cause is not Google Pay or HDFC. Done 5 Dec with Amazon Pay on an SBM account (`sub_U8HMfDPVyyBTDY`, renews Sat 12 Dec 00:00 IST). The control was also paid 5 Dec (its ₹10 upfront; status `authenticated`); Google Pay shows its mandate as "As presented" (owner, 5 Dec).

Results: Test 1 fails and R1d succeeds → the theory holds, and a delayed start is a candidate fix. Both succeed → the theory is wrong. Both fail → something else.

### R2. Razorpay questions

These gate the production release (Phase 3), not the pilot. From the call and email of 2026-11-23:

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

### R3–R6. Group A: payment gateway test (preview, real cards, token prices, all refunded)

The page is `/pay-test`. Everyone gets the **same link**; it works for 14 days and admits up to 20 paying testers (you choose both). Each tester enters their name, email and number, and can tick "I'll also test a renewal" (one more charge a week later, on a weekly plan). Each email can pay once. Every payment is refunded. Nothing is created in the app.

**R3.** Make your own first payment on the shared link (card), before sharing it. For a UPI run too, use a second email address.

**R4.** Testers: 6–8 people across US, UK, the euro area (Canada or Australia if you can), other international, Indian credit, Indian debit and UPI. Send them all the same link. Ask a few (ideally one per payment method) to tick the **renewal** box. Their names show in the report.

**R5.** Currency checks:

- Ask international testers: "Before you paid, did Razorpay show the same currency and amount as our page, or offer to convert it to another currency?" Expected: the same currency and amount. One tester with a euro or pound card should pick **USD** on our page.
- Record the checkout currency for every combination we can reach (this is how group A answers the currency conversion question): for each payment, note the card's country, the currency on our page, and what Razorpay Checkout showed (the same currency, or an offer to convert, and which option was preselected). Combinations: Indian card on INR; UPI on INR; Indian card on USD; a foreign card in its own currency (USD, EUR, GBP, CAD or AUD); a foreign card on a currency that isn't its own (e.g. a UK card on USD, the test-mode BRL case). Anything the testers can't cover moves to R7.
  - 2026-11-25, owner, **test mode**: foreign test card 5104 0600 0000 0008 on USD: checkout offered **TND preselected** (rate "includes currency conversion fee") with **More** for any currency; paid in AUD. The payment record shows only USD $7.99 (`pay_U4U0QSLOTs19fc`, base ₹722.64): the chosen currency and markup are not recorded. Card …5558 on USD: USD only, no offer.
  - 2026-11-25, owner, **test mode** renewal: card …0008, AUD chosen at checkout, then "Charge this now" (`sub_U4U6b1WNxc8Wdu`, cancelled after). First payment and renewal are identical in the API: USD $7.99, base ₹722.64, fee ₹28.19, same token (`pay_U4U7sm2lFILmsP`, `pay_U4UAth6veN0fO3`). Whether the customer was charged AUD is not visible to us: not in the API, and not on the Dashboard's payment pages either (owner checked).
  - 2026-11-25, owner: Indian card (HDFC Mastercard debit) on INR, renewal plan. Our page offered INR and USD (INR preselected); Razorpay's checkout showed **INR only, no conversion offer**; paid in INR, no conversion on the payment (`pay_U4Sz7j8qntL6Jt`, ₹10, Razorpay fee ₹0.29).

**R6.** When the test ends, tell me. First I close intake (remove the link secret from preview, or let the link expire), so no new payment can start. Then I run `node scripts/gateway-test.mjs finish --apply`: it cancels every subscription and refunds every payment, but leaves each renewal tester running until their weekly renewal and Razorpay's retries are over (11 days after they paid; it prints the date). It reports done only when Razorpay shows every refund **processed**, so I re-run it until it says "Outstanding: 0" (refunds take a few days). With a 14-day link, the last renewal can be up to 25 days in. Then I export the invite opt-ins with `invites`.

### R7. Currency conversion question (before the production release)

Moved from group A on 2026-11-24; send it with whatever group A showed in live mode: "In test mode, Standard Checkout offers international cards a currency choice (e.g. BRL with a conversion fee, preselected) on a USD subscription. Our account's currency converter is off. Does live mode behave like the account setting, or like test mode?" Live update: the live key's checkout preferences report `dcc: true`, so ask them to turn the converter off, or confirm what choosing another currency does to a subscription and its renewals.

### R8. Production release (Phase 3)

After group A passes. That's a separate approval. It includes creating the 12 live plans at the real prices (you approved them) and the live webhook for production.

### R9–R10. Group B: app testers (production, at launch)

**R9.** Before inviting them, make one real purchase yourself on production at the real price, then refund it (14-day money-back).

**R10.** At launch, grant Pro in RevenueCat to each app tester: RevenueCat → Customers → the tester → Entitlements → Grant → `pro` → 3 months. Grants must have an end date (lifetime grants are not honoured). I'll give you each tester's RevenueCat customer ID from their account email. The app shows "Complimentary Pro until [date]"; nothing is charged and nothing renews.

### R11. Contact field

About 3 months after live sales start, ask Razorpay to re-raise the optional contact field with their acquiring banks.

### Done (record)

- Test-mode webhook created in the Razorpay Dashboard (Test mode → Account & Settings → Webhooks): URL `https://preview.allmydays.co/api/billing/webhooks/razorpay`; events `subscription.authenticated`, `subscription.activated`, `subscription.charged`, `subscription.pending`, `subscription.halted`, `subscription.cancelled`, `subscription.completed`, `subscription.updated`, `subscription.paused`, `subscription.resumed`, `refund.processed`, `refund.failed`, `payment.dispute.created`, `payment.dispute.lost`; secret in `.env.local` as `RAZORPAY_TEST_WEBHOOK_SECRET`.
- Preview (staging) test-mode secrets approved and set from `.env.local`: `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and the 12 `RAZORPAY_PLAN_*` test plan IDs (USD, INR, EUR, GBP, CAD and AUD, monthly and annual).
- Live-mode webhook pointing at preview: none enabled (you confirmed 2026-11-24). The live webhook for **production** is created at release.
- 6 live monthly token plans approved and created (2026-11-24): INR plan_U3we50ww5DFfqa, USD plan_U3we5I94uYScXE, EUR plan_U3we5amofUMr0e, GBP plan_U3we5rOq2p1UWq, CAD plan_U3we66uvSIIWQ2, AUD plan_U3we6NnSojYl1f.
- Gateway test secrets set on preview and in `.env.local` (2026-11-24), without printing: `GATEWAY_TEST_RAZORPAY_KEY_ID` / `_SECRET` (your live keys), `GATEWAY_TEST_LINK_SECRET` (generated), `GATEWAY_TEST_PLAN_<CURRENCY>` (the 6 plans). The preview app itself stays in test mode.
- 6 live weekly renewal plans (2026-11-24): INR plan_U41ldWgni8qpvV, USD plan_U41ldqOV3uR4lJ, EUR plan_U41le7FGreBhX4, GBP plan_U41leODvn60Wqw, CAD plan_U41ledtBaUqHmO, AUD plan_U41lesU6plCpjZ; `GATEWAY_TEST_RENEWAL_PLAN_*` set on preview and in `.env.local`. Renewal testers are charged again 7 days later; everyone else stays on the monthly plans.

---

## Details: Google Play (T0046, K21)

Steps marked **Agent** are mine; everything else is yours, because it needs your accounts, identity or secrets.

### A1. Register the organisation developer account (done; Google verifies for a few days)

1. Open <https://play.google.com/console/signup> and sign in with the owner Google account (company-controlled, 2-step verification).
2. Choose **An organisation or business**.
3. **Payments profile:** create a new **organisation** payments profile. Enter the D-U-N-S number; Google takes the organisation name and address from it. Check both against the D&B record before continuing.
4. Fill in the account details:
   - **Developer name** (shown on Play, changeable later): `All My Days`.
   - **Organisation phone:** the public business number.
   - **Organisation website:** `https://allmydays.co`.
   - **Contact name / email / phone:** you. Private; Google uses them to reach you.
   - **Developer email** (public on Play): `support@allmydays.co`.
   - **Developer phone** (public on Play): a business number you're happy to publish.
   - **Trader status:** **Yes, I'm a trader** (we sell subscriptions). In the EU/UK Play then shows the company's name, address, email and phone.
5. Enter each one-time code Google sends to the contact and developer email addresses and phone numbers.
6. Pay the one-time US$25 registration fee.
7. Google then verifies the organisation. If it asks for documents, upload an official company document (for example the Certificate of Incorporation). If it asks you to **verify the website**, it opens Google Search Console. Choose the **DNS record** method; the record goes in Cloudflare DNS for `allmydays.co`. You can add it yourself, or send me the record and approve me adding it.
8. Wait for the "identity verified" email. Some buttons stay greyed out until verification ends.

### A2. Confirm you're exempt from the 12-testers/14-days rule (done)

The rule applies only to **personal** accounts created after 13 Nov 2023. Once verified, open Play Console → **Dashboard**. If it shows a task like "Run a closed test with at least 12 testers for 14 days" before production access, tell me; then the account was set up as personal.

### A3. Create the app record (done)

Play Console → **Home** → **Create app**: app name `All My Days`; default language **English (United States)**; **App**; **Free** (subscriptions are in-app; this can't be changed to paid later); tick both declarations → **Create app**. The package name is set by the first upload in A6. It will be `co.allmydays.app` and can never change.

### A4a. Set up the merchant account (10 min, then bank verification)

Play Console → **Settings** (left menu, account level) → **Payments profile** → **Set up a merchant account** (if offered). Add the company bank account for payouts. Google may make small test deposits to verify it, which takes a few days. Per Google's help (support.google.com/googleplay/android-developer/answer/13628312), the merchant account is what lets the app sell; the bank verification is for payouts.

Public merchant profile (shared by every app on this developer account): keep "Use legal business info" ticked; website `https://allmydays.co`; customer support email `support@allmydays.co`; statement name `ALLMYDAYS`.

The Payments profile lists two payments accounts. Both show "Issue with account" until BillDesk verifies (A4b). **Cross border** pays out through BillDesk, so it needs nothing here. **India only** pays Indian sales to your bank and has no bank account yet: Payments profile → arrow at the end of the **India only** row → **How you get paid** → **Add payment method**. Payouts start once earnings pass ₹100.

### A4b. BillDesk verification (start as soon as the banner appears; it can take weeks)

RBI cross-border rules mean an Indian merchant cannot sell to users outside India until BillDesk verifies it; Indian sales and licence-tester purchases are unaffected. Start it from the banner under **Settings → Payments profile**; BillDesk emails the payments profile's primary contact from onboarding@billdesk.com. It may ask for company documents, a live video call and location checks. For "Link of Google Play App Listing" enter `https://play.google.com/store/apps/details?id=co.allmydays.app` (the address is fixed by the package name but shows "not found" until the production release); if BillDesk rejects it for that reason, resubmit after release. Source: support.google.com/paymentscenter/answer/7421525.

### A5. Create the upload key (10 min; secrets stay with you)

This key signs what you upload. Google keeps the real app-signing key (Play App Signing), so losing this one is recoverable through Play support, but slowly. **Never commit it, never paste it into chat.**

In a WSL terminal:

```bash
mkdir -p ~/.secrets/android && chmod 700 ~/.secrets/android
keytool -genkeypair -v -keystore ~/.secrets/android/allmydays-upload.jks \
  -alias upload -keyalg RSA -keysize 4096 -validity 10000
```

- If `keytool` isn't found, use the one in Android Studio's JDK: `"$JAVA_HOME/bin/keytool"`, or `~/android-studio/jbr/bin/keytool`.
- For name and organisation, enter `Syschip Technologies Private Limited` and Bengaluru, Karnataka, `IN`.
- Note: organizational unit: blank, city name: using the old Bangalore name 
- Choose a strong password and save it in your password manager.

Then create the file the build reads. Open it in an editor (`nano ~/.secrets/android/upload-signing.env`) and type:

```bash
ANDROID_KEYSTORE_PATH=/home/myuser/.secrets/android/allmydays-upload.jks
ANDROID_KEYSTORE_PASSWORD=<your keystore password>
ANDROID_KEY_ALIAS=upload
ANDROID_KEY_PASSWORD=<same password unless you set a separate key password>
```

```bash
chmod 600 ~/.secrets/android/upload-signing.env
```

Back up both files (the `.jks` and its passwords) in your password manager or another safe place outside this PC.

### A6. First upload to Internal testing (20 min)

1. **Agent:** I prepare a preview-backed bundle in slot w2 (`MOBILE_BUILD_NUMBER=2 pnpm mobile:sync:preview android`) and tell you when it's ready. Say "prepare the Play build".
2. **You** sign it (the only step that needs the key):

   ```bash
   cd ~/projects/tracker-app/_slots/w2/android
   export JAVA_HOME=~/.local/android-dev/jdk-21
   set -a; . ~/.secrets/android/upload-signing.env; set +a
   ./gradlew bundleRelease
   ```

   The file is `android/app/build/outputs/bundle/release/app-release.aab`. From Windows, paste this into the file picker's name box: `\\wsl.localhost\Ubuntu-22.04\home\myuser\projects\tracker-app\_slots\w2\android\app\build\outputs\bundle\release\app-release.aab`.
3. Play Console → **All My Days** → **Test and release** → **Testing** → **Internal testing**.
4. **Testers** tab → **Create email list** → name it `Core testers` → add **only your own Gmail** → **Save**. Tick the list → **Save**.
   - Internal testing reaches only the addresses on this list. Beta testers don't join here: they get the production builds at launch (track 9).
5. **Releases** tab → **Create new release**.
   - Play App Signing is already on (the page says "Releases are signed by Google Play"), so Play doesn't ask about keys.
   - **Upload** → pick `app-release.aab` (path in step 2). Wait for the upload to finish processing.
   - Release name: leave the default (`2 (1.0.0)`). Release notes: keep the `<en-US>` and `</en-US>` lines and replace only the line between them with `First internal build.`
   - **Next** → **Preview and confirm**. Warnings (for example about debug symbols or a deobfuscation file) are fine for internal testing; an error blocks the release, so tell me what it says.
   - **Save and publish**.
   - If Play blocks the rollout, it lists the missing items under **Publishing overview** / **Dashboard**. Fill the ones it names from track 7, and tell me if any is unclear.
6. Open the internal-test link on your phone: <https://play.google.com/apps/internaltest/4701024227924359107> (also under **Testers** tab → **How testers join your test** → **Copy link**; it stays the same for later builds). Sign in to the Play Store with that Gmail → **Accept** → **Download it on Google Play**.
   - First, **uninstall any sideloaded All My Days build** from that phone; a differently signed copy blocks the Play install.
   - The first internal release can take up to a few hours to appear.
   - Until the store listing is complete and reviewed, Play shows testers a temporary app name. That's expected.
   3. **Android test, part 1 (12 min).** It checks only what can break in an app installed from Play; the screens shared with iOS and the web are already tested, and billing waits for part 2 (A11). Keep this order: it fits the other checks into the wait for the reminder.
	   1. **User notes** live build, not play build:
	      Is The play build: really necessary when this live build works well? could We offloaded to beta testing. 
	   2. ~~**Open and sign in (1 min).**~~ Open the app from its icon. The icon and splash look right, the app stays portrait, and nothing sits under the status bar or notch. Sign in with Google: the browser returns you to the app. Skip the sign-in if you already did it on this build.
	   3. ~~**Set a reminder (1 min).** Open a habit you haven't ticked today → **Reminder** → set it for **6 minutes from now** → tap **Allow notifications** when it appears → save. Leave the habit unticked. Use a habit, not the daily check-in: the check-in is skipped if you've had Today open in the last 10 minutes.~~
	   4. **~~Photo and video (2 min)~~.** Journal → today's entry → add media → choose one photo and one short video together in the system picker. Both upload, and the video plays.
	   5. **~~Offline journal (2 min)~~.** With today's entry open, turn on airplane mode → type a line you'll recognise. The keyboard doesn't cover it → turn airplane mode off with the entry still open → it saves → Android **Back** closes the entry, not the app.
	   6. ~~**Reminder with the app closed.** Before the reminder time, swipe the app away in Recents. The notification arrives with the app's icon (not a grey square). Tapping it opens that habit, and you're still signed in.~~
	   7. ~~**New-user voice (4 min).** Every new tester starts with Life Setup, and only a brand-new account sees it.~~
		  - ~~Sign out → **Sign up** with email, using a new alias such as `yourname+amd1@gmail.com` → confirm from the email.~~
		  - ~~Back in the app, sign in with that email. This also checks email sign-in.~~
		  - ~~In Life Setup, tap the microphone → **Allow** → speak for 5 seconds → stop → play it back. You don't need to finish Life Setup.~~
   - Left out on purpose: Apple sign-in (it returns to the app the same way as Google), export (it opens the website), and Play extras such as Play Protect or backup (the app doesn't depend on them).
   - If something fails, tell me what failed and where. I fix it with the fast loop below, the fix goes into build 3, and in part 2 you re-check only that item.
   - **Fixes for your notes (agent, 2026-11-27 and 2026-11-30; T0061).** Say "android live on w2", then re-check only these:
     1. ~~Auth: a deep-blue background behind darker cards, slightly tighter on the phone.~~
     2. ~~Time: in Settings → Notifications and habit create/edit, hour and minute work as before, with a separate **AM | PM** switch beside them (replaces the phone's own time picker).~~
     3. ~~Reminder permission: turning a reminder on (habit create/edit, or a switch or new reminder in Settings → Notifications) asks to allow notifications if this phone hasn't yet. Deny it once: the reminder still saves and tells you to use system settings. If the phone already allows notifications but your account's delivery is off, it never turns on by itself: tap **Allow notifications** (habit) or **Enable** (Settings → Notifications). To see the prompt again, turn the app's notifications off in Android settings first.~~
     4. ~~Adding media: no full-screen spinner. Android now opens its standard file chooser, which may look different from before; if picking feels worse, tell me and I'll switch to the Photo Picker (needs a new live build).~~
     5. ~~Video: while it loads, a pause button with a spinning ring; no play-button or black flash at the start. Judge smoothness and upload speed on Play build 3, not the live build: the live build streams every video through your PC.~~
     6. ~~Journal list: a day with a photo and a video shows the photo; a video-only day shows a play mark. A newly added video takes its preview from a quarter of the way in, skipping black frames; videos already uploaded keep their old preview.~~
     7. ~~"Failed to fetch": the dev-only error overlay, for a sign-up count that failed when the sign-in popup closed. The popup no longer sends it, so nothing shows; Play and web releases never showed the overlay.~~
     8. Adding media in a journal day: while it uploads there is one spinner (in the progress card) with **Cancel**, and **Add** is greyed out. **Retry** after a failure works. If only the last step failed, Retry finishes it without uploading the file again. With no connection, the items say they'll continue when you're back online, and they do so by themselves. The drawer stays usable while uploading: swiping, tabs and writing all work. Closing, changing the day or switching tabs asks **Stop uploading?** (**Keep uploading** or **Stop and leave**); anything already added stays.
     9. Video on a slow connection: when it stalls, it pauses once while the ring fills, until enough has loaded to play to the end without stopping again (no more stop-start). The live build streams through your PC, so it shows this well; Play build 3 shows real speed.

**Fixing what you find (fast loop).** Don't upload a build for each fix:
- Plug the phone into the PC with USB debugging on, and say "android live on w2". The agent runs `./agent mobile w2 android-live`: a debug copy that loads w2's dev server, so code changes show on the phone within seconds (hot reload).
- It can't test Play billing or the Play install, and it's signed with a different key: switching between it and the Play copy means uninstalling first, which signs you out.
- When the fixes look right, say "prepare the Play build" for the next build number and repeat steps 2 and 5. Internal testing has no review, so later builds usually reach you within minutes; update from Play.

### A7. Licence testers: free test purchases (3 min)

Play Console → **Settings** (account level) → **License testing** → add the same Gmail addresses → License response **RESPOND_NORMALLY** → **Save changes**. These accounts then see "test card, always approves" at checkout and are never charged, and subscriptions renew every few minutes.

### A8. Create the subscription (15 min; Play enables subscriptions only after the first upload)

Play Console → app → **Monetise with Play** → **Products** → **Subscriptions** → **Create subscription**:

- Product ID: `pro_subscription` (exactly this, permanent). Name: `All My Days Pro` → **Create**.
- **Add base plan**:
  - Base plan ID `monthly`, **Auto-renewing**, billing period **1 month**; keep the default grace period and account hold.
  - **Set prices** → select all countries → set **USD 7.99** → let Play convert the rest → then edit **India** to **₹299** → **Save** → **Activate**.
- **Add base plan** again: ID `annual`, **Auto-renewing**, **1 year**, **USD 49.99**, India **₹1,999** → **Save** → **Activate**.
- Add **no offers** (no trials at launch).

### A9. Service account so RevenueCat can see Play purchases (25 min)

1. Open <https://console.cloud.google.com>, signed in as the Play owner account, and pick the **Firebase project used for push** from the project picker. A new project also works.
2. **APIs & Services** → **Library**: enable each of **Google Play Android Developer API**, **Google Play Developer Reporting API**, **Cloud Pub/Sub API**, **Cloud Resource Manager API** and **Identity and Access Management (IAM) API**.
3. **IAM & Admin** → **Service accounts** → **Create service account**:
   - Name: `revenuecat-play` → **Create and continue**.
   - Roles: add **Pub/Sub Editor** (`roles/pubsub.editor`; not "Pub/Sub Lite Editor", which RevenueCat rejects) and **Monitoring Viewer** → **Done**.
4. Open the new account's ⋮ menu → **Manage keys** → **Add key** → **Create new key** → **JSON** → **Create**. A `.json` file downloads.
   - It's a secret: don't put it in the repo or chat. You upload it straight to RevenueCat in A10, then keep it in `~/.secrets/android/` or delete it.
5. In Play Console → **Users and permissions** (account level) → **Invite new users**:
   - Email: the `client_email` value inside that JSON (looks like `revenuecat-play@<project>.iam.gserviceaccount.com`).
   - **App permissions** → **Add app** → All My Days.
   - **Account permissions**: tick exactly these four: **View app information and download bulk reports (read-only)**; **View financial data, orders and cancellation survey responses**; **Manage orders and subscriptions**; **Manage store presence**.
   - **Invite user**.

### A10. Connect Play to RevenueCat (15 min, then up to 36 h for validation)

1. Open <https://app.revenuecat.com/projects/0c00a94e/apps> → **+ New app** / **Add app** → **Google Play Store**.
   - App name `All My Days (Play Store)`, package `co.allmydays.app`.
   - Upload the JSON from A9 into **Service Account Credentials JSON** → **Save**.
   - It may show "invalid credentials" for up to 36 hours; that's normal.
2. On the same app page, find **Google developer notifications** → **Connect to Google**, and let it create or choose a Pub/Sub topic. Copy the **topic name** it shows.
3. Play Console → app → **Monetise with Play** → **Monetisation setup** → **Real-time developer notifications**:
   - Paste the topic name.
   - Notification content: **Subscriptions, voided purchases and all one-time products**.
   - **Send test notification** (RevenueCat should show it received) → **Save changes**.
4. Copy the app's **Public API key** (starts `goog_`). It's public by design, so paste it to me.
5. **Agent** (with your "approve" in chat):
   - import `pro_subscription:monthly` and `pro_subscription:annual` into RevenueCat;
   - attach them to entitlement `pro` and the `default` offering's Monthly/Yearly packages;
   - put the `goog_` key in the preview mobile build inputs;
   - set the preview Worker variables `NUXT_BILLING_GOOGLE_ENABLED=true` and `NUXT_PUBLIC_BILLING_REVENUECAT_ANDROID_KEY` (the same `goog_` key: the server offers Play checkout only when it has the key).

6. **Preview purchase webhook (you; the secret never goes to chat).** Renewals, cancellations and expiries reach preview's server through this webhook. Without it, the app still updates Pro while it's open, but a change made while it's closed waits until the next refresh.
   - From the root checkout, run `openssl rand -hex 32` and save the output in your password manager as "RevenueCat preview webhook". Don't screenshot or paste it anywhere else.
   - Run `pnpm exec wrangler versions secret put REVENUECAT_WEBHOOK_AUTH_SECRET -c wrangler.staging.jsonc` and paste it. This only uploads a version; send me the version ID it prints. I check its settings, then you run `pnpm exec wrangler versions deploy <id>@100 -c wrangler.staging.jsonc -y`.
   - Never add or edit preview secrets in the Cloudflare dashboard: it deploys the newest *uploaded* version, whatever its settings (2026-12-01, that put preview on production's database for 12 minutes). If `wrangler` refuses with "the latest version of your Worker isn't currently deployed", stop and tell me; that refusal is the warning.
   - RevenueCat → **Integrations** → **Webhooks** → **Add new webhook**:
     - name `Preview (sandbox)`;
     - URL `https://preview.allmydays.co/api/billing/webhooks/revenuecat`;
     - Authorization header value `Bearer <the secret>`;
     - Environment **Sandbox only**;
     - all apps and all events.
   - **Save** → **Send test event**. It should show success (200).
- 
### A11. Android test, part 2: update and billing (15 min)

**Agent** first builds build 3 with Play Billing on, runs the automated tests, checks that preview offers Play checkout and that `pnpm release:config --live preview` passes (needs A10 step 6). You sign it (A6 step 2) and upload it (A6 step 5). Use a Gmail from the licence-tester list (A7), so purchases are free and renew every 5 minutes. Steps 5 and 6 are mostly waiting.

Notes: the "Manage Google Play" button goes to a web browser link instead of the Google Play app. Is that expected behavior? If we can go to the Play Store app, that might be better UX. 
There is a major regression in step 6, where the app is showing the free trial plan instead of the existing Pro subscription that has been cancelled. Diagnose that and fix it. 
The rest of the steps behave as expected. 

1. **Update (1 min).** Update the app from Play; don't uninstall it. You're still signed in.
2. **Buy (2 min).** Settings → Plan → **Get Pro**. Monthly and Annual both show prices → **Monthly** → pay with **Test card, always approves**. If the Play sheet shows your real card instead, close it without paying: that Google account isn't on the Core Testers list, so it would be charged and preview wouldn't grant Pro. Plan shows Pro, with "Subscribed via google · Renews …". Note the time.
3. **Deletion notice (30 s).** Settings → **Delete account**: it tells you to cancel in Google Play first. Back out without deleting.
4. **Reinstall (3 min).** Uninstall, install again from the Play link and sign in to the same account.
   - Pro comes back on its own. If it doesn't, tap **Get Pro** → **Restore purchases**, and tell me which one worked.
   - Part 1's offline journal line is there, which shows it reached the server.
5. **Renewal and cancel (about 5 min after buying).**
   - Play Store → profile picture → **Payments & subscriptions** → **Subscriptions**: it has renewed.
   - In the app: Plan → **Manage Google Play**: it opens the Play Store app on this subscription → **Cancel subscription**.
   - Back in the app, Plan shows "Access until …". If it still says "Renews", wait a minute, then close and reopen Plan (it re-reads on open); tell me if that was needed.
6. **Expiry (at the end of the paid period: 5 min for Monthly, 30 min for Annual).** Reopen Plan (if it hasn't changed, close and reopen it once more, and tell me). It shows **Pro ended** with the date, never the free trial: buying Pro uses up the trial. The journal is still readable but read-only, with **Get Pro** offered.

If something fails: I fix it with the fast loop (A6), all the fixes go into one build, and you re-check only the items that failed.

---

## Details: Apple organisation membership (T0046, K20)

So the App Store lists the company as the seller.

### B1. Check Apple can see the D-U-N-S number (5 min)

Open <https://developer.apple.com/enroll/duns-lookup/>. Enter the legal entity name and headquarters address exactly as D&B lists them, plus your work contact details. It should find your number.

- Our legal pages say `Syschip Technologies Private Limited`, `20th Cross, Kanakapura Road, 1st Stage, Narayana Nagar, Doddakallasandra, Bengaluru 560062`. If D&B's record differs (spelling, "Pvt." vs "Private"), use **D&B's version** here and in B2, and tell me.
- If it doesn't find the number, or shows wrong details, use Apple's link there to email D&B for a correction, then try again after their fix.

### B2. Ask Apple to convert the membership (15 min; Apple's review takes days to weeks)

1. Sign in at <https://developer.apple.com/account> as the **Account Holder** (the Apple ID that owns the current individual membership).
2. Open <https://developer.apple.com/contact/request/migrate-individual-account>. You must be a founder or co-founder with authority to sign for the company.
3. Enter:
   - legal entity name (D&B's spelling; Apple doesn't accept trade names like "All My Days" here);
   - the D-U-N-S number;
   - website `https://allmydays.co`;
   - a work email (preferably `@allmydays.co`) and phone.
4. Apple may email or **phone you** to verify, and may ask for company documents. Answer promptly; the request stalls otherwise.
5. The app record, bundle IDs, keys, certificates and TestFlight stay as they are.

### B3. After Apple approves (20 min)

1. App Store Connect → **Business** (Agreements, Tax and Banking): accept any new agreements it shows.
2. **Paid Apps agreement, bank and tax** (T0046 item 1): if you haven't done these yet, do them **now, as the company**, so payouts and tax forms are in Syschip's name. If Apple's reply says the conversion will take more than about two weeks, tell me first; iOS subscription testing waits on this agreement, so we may decide to proceed differently.
3. App Store Connect → All My Days → **App Information**: check the seller now shows the company name.
4. Tell me "Apple converted". **Agent:** I close K20, and check the listing text and legal pages. The legal pages already name the company.

---

## Details: Play listing and policy forms (T0046)

Play Console → All My Days → **Policy and programmes** → **App content**, and **Grow users** → **Store presence**. Saved forms wait in **Publishing overview**; nothing goes to Google until someone sends changes for review.

**Done (2026-11-26):** privacy policy and Ads (you); Advertising ID "no", Government apps "no", Financial features "none", trader status "yes" with Terms URL `https://allmydays.co/terms`, category **Lifestyle**, contact email `support@allmydays.co` and website (agent). **Saved as drafts:** Data safety (matches `docs/legal-launch.md`, deletion URL `https://allmydays.co/delete-account`) and the default store listing (name, short and full description, icon, feature graphic).

### C1. Four questions (answered 2026-11-26)

Result: listing copy approved; **Free**; Health "no health features" (if Health Connect or Fitbit data is added later, see K37 in `tickets/README.md`); content rating Everyone, PEGI 3, USK 0 and 3+ elsewhere, Brazil 14+ because of in-app purchases. Life Setup's AI drafts were declared as online content (no violence, sex, language or drugs), which didn't change the ratings. All of these can be changed later: retake the rating questionnaire or edit the declarations in App content; only Free can't go back to Paid.

1. **Listing copy:** read the short and full description in **Store listings** → **Default store listing** and approve or edit them. They follow the landing page's approved lines.
2. **Content rating:** Play's first step makes you tick "I agree to the IARC Terms of Use". OK for me to tick it and submit? My answers: category "All other app types"; no violence, sexual content, bad language, drugs or gambling; users can't talk to each other or share content; digital purchases yes; contact email `support@allmydays.co`.
3. **Health apps:** I suggest "My app does not have any health features". Google's categories describe apps built for fitness, sleep or mental health; ours is a journal with optional habits and a mood tag. The cautious alternative is to tick "Activity and fitness".
4. **Price:** the app record is set to **Paid**, but subscriptions are sold inside a free app (A3). OK to switch it to **Free**? Once free, an app can never become paid again.

### C2. Reviewer sign-in details (5 min, any time)

App content → **Sign-in details** → **Yes** → **Add details**:
- Name `Reviewer account`; username `review@allmydays.co` (a Purelymail alias to your mailbox); password: a new unique one from your password manager. Record it in `_ops/demo/accounts.json` yourself; never paste it into chat.
- Any other information: `Sign in with the email and password fields (not Google or Apple). This account has Pro, so every feature is available without a purchase. Subscriptions are sold through Google Play.`
- **Save**, then say "sign-in details saved"; I fill Target audience (18 and over) and submit Data safety.

The account only has to work when a review happens (closed testing, not internal testing), so saving the details now is fine; C4 creates it.

### C3. Phone screenshots

Play needs 2–8 phone screenshots (9:16, PNG or JPEG) before the first review, and none exist for Android yet (T0044). Options: (a) capture them on the Android phone from the Play internal-testing build with a freshly seeded demo account (recommended; needs A6); (b) reuse the iPhone stills from T0044's capture day (fast, but they show iOS); (c) browser captures in the app's mobile layout (rehearsal quality). Play also lists 7- and 10-inch tablet screenshots; check at submission whether it insists on them.

### C4. Reviewer account (before the first closed-testing review)

Create `review@allmydays.co` in the **production** app or on allmydays.co with **email and password** (the C2 password), not Google. Play says reviewers can't use free trials, so the account needs Pro that outlasts its 7-day trial (T0046 item 6, decided in C4a). With the recommended option: once the account exists, say "grant reviewer Pro" and I give you its RevenueCat customer ID; then RevenueCat → Customers → that customer → Entitlements → Grant → `pro` → **1 year** (a grant needs an end date; lifetime grants are not honoured). Before it ends, grant another year; the app shows "Complimentary Pro until [date]". Also needed before that review: production must serve `https://allmydays.co/delete-account` (Play got a 404 on 2026-11-26; it ships with T0035).
H: recommendation accepted. 

---

## Details: testing plan (Q1–Q3, agreed 2026-11-26)

One Android test pass by you, split in two so nothing is tested twice: part 1 on build 2 (A6 step 7), part 2 with billing on build 3 (A11). Then the beta, then release. Your own user testing has passed and iOS testing is mostly done, so later builds get a 10-minute check, not another full pass. Before any build reaches you, the agent runs the automated tests, so your checks only look for problems on the phone itself.

**Q1.** One place for beta bug reports and a cut-off date after which only blockers get fixed. Without both, the beta doesn't end. Chosen 2026-12-02: a floating **Feedback** button in the app (web and phones) opens one Google Form; WhatsApp only for announcements, if at all.

Create the form in your Google account (about 5 minutes):
1. New form, titled "All My Days feedback". Questions, in this order:
   - **What's this about?** Multiple choice: Something's broken / Idea / I love this. Required.
   - **Tell us more.** Paragraph. Required.
   - **Your name (optional, if you'd like a reply).** Short answer.
   - **App version**, **Platform**, **Screen**: three short-answer questions, not required. The app fills them in; testers can ignore them.
2. **Settings → Responses:** turn off "Collect email addresses" and "Limit to 1 response", so nobody needs a Google sign-in and people can send as many as they like.
   **Settings → Presentation:** confirmation message "Thanks! Anything else? Tap Feedback in the app again." and turn on **Show link to submit another response**. One report per response keeps each issue its own row; people send as many as they like.
   Then click **Publish** (top right) and, under **Responders** (Manage), choose **Anyone with the link**. Without this, testers who aren't signed in to your Google account see an access prompt instead of the form.
3. **⋮ → Get pre-filled link:** type `VERSION`, `PLATFORM` and `SCREEN` (capitals) in the last three answers, click **Get link**, copy it and send it to me in chat.
4. Optional: **Responses → Link to Sheets**, so reports arrive as rows.

Before turning the button on, I open your link signed out, check the three context answers fill in, and send two test responses (mark them TEST; delete them afterwards). Then I put the link in the app (web shows the button after the next deploy; phones from the next build). The Privacy Policy already lists Google Forms. When you fill Apple App Privacy (after B3), also tick **User Content → Customer support** (not linked to the user); Play's Data safety already covers it.

**Check-in (Q1c), a second small form, sent once** by WhatsApp or email about 7–14 days after testers get access (Sol, 2026-12-02; the Feedback form stays as it is, since a rating on every report would be repeated and coloured by whatever just broke). Same settings as above (no email collection, Anyone with the link); both questions optional:
1. "Imagine you could keep a copy of everything you've saved. How would you feel if you could no longer use All My Days?" Very disappointed / Somewhat disappointed / Not disappointed / I haven't used it enough to say.
2. "What's the main reason for your answer? One recent example is enough." Short answer.
If pricing is the decision you need then, replace question 1 with: "When your free beta access ends, what would you most likely do at these prices?" Subscribe monthly at [price] / Subscribe annually at [price] / Use only the read-only archive / Stop using the app / Unsure. Testers with free Pro lose nothing by saying yes, so weigh real purchases after their grant ends more. Read the reasons and count answers; ignore percentage targets at this size.

**Q2 and Q3. The 10-minute check**, on each production build (Android from Play, iPhone from TestFlight). It checks the production setup (servers, keys, store products), the only thing that differs from the builds you already tested:
1. Install or update; it opens without errors.
2. Sign in (one method is enough).
3. Add an entry with a photo.
4. Buy Monthly (free for licence testers on Android and in TestFlight) → Pro unlocks; then **Restore purchases**. iPhone purchases need B3's agreements.

## Details: search and comparison pages (T0054)

**What's there:** `/compare` (the hub) and ten pages: All My Days vs Day One, Apple Journal and Journey; Day One vs Apple Journal, Journey and Diarium; Day One alternatives; Apple Journal on Android or Windows; Is Day One free?; and a guide, `/guides/life-timeline`. Each lists its sources at the bottom and says "Facts checked 29 November 2026".

**S1a.** The agent reads each source page live and checks every statement about Day One, Apple Journal, Journey and Diarium (table cells, quick picks, sections, FAQ answers), fixes what it can confirm is wrong, and writes the report to `_ops/claim-check/T0054-<date>.md`: what it fixed, each confirmed claim in the source's own words, and a short "Needs you" list.

**S1.** Open the latest report in `_ops/claim-check/` and answer only its "Needs you" items (tell me in chat or under Notes). Then read the pages once for voice: these speak for you. Write "S1 checked on `<date>`" under Notes.

**S2.** Search Console → Add property → **Domain** → `allmydays.co`. It gives a TXT record: add it in Cloudflare → allmydays.co → DNS → Records, then press Verify. Bing: Webmaster Tools → Import from Google Search Console (no second record).

**S3.** Once this work is on production: Search Console → Sitemaps → submit `https://allmydays.co/sitemap.xml`. Bing → Sitemaps → the same URL. The ⏳ box is Google reading it.

**S4.** The pages let AI crawlers read the public site (so ChatGPT, Perplexity, Claude and Google's AI answers can cite them); the API stays closed to every crawler, and the app and private links are closed to all but Google and Bing, which only read them to see they must stay out of search. Cloudflare can override this at the edge. In Cloudflare → allmydays.co → **AI Crawl Control** (or Security → Bots), check whether "Block AI bots" is on, and whether Cloudflare manages robots.txt for the domain. Don't change anything: tell me what you see. If you'd rather keep AI *training* crawlers out (search and answer crawlers still allowed), say so and I'll change robots.txt.

**S5.** The comparison and guide pages are counted like the home and pricing pages (daily totals, no cookies, no identifiers), so the Privacy Policy's "Visit and sign-up totals" paragraph now says so: it counts arrivals from outside the site on the first page people land on (home, pricing, comparison or guide), with its version, and for sign-ups the page and button used. Read that paragraph on `/privacy` in the branch and say "S5 approved". The agent sets the policy's effective date to the day it ships.

**S6w.** The pages describe All My Days as running on iPhone, Android and the web (owner, 2026-12-03), so they go to production only once both store listings are live (after Q3).

## Not covered here (still needed before the real beta)

The beta runs on **production**, so the internal tests above use **preview** and are not the release. Still open: billing products and policy (T0034), production bring-up (T0035), production-backed signed builds and the external TestFlight review (T0046), the release gate (T0047), and GitHub Pro plus branch protection (K24).
