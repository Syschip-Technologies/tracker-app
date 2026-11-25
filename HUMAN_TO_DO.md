# Human to-do: after the D-U-N-S number (Play Store + Apple organisation)

_Written 2026-11-23 for T0046 (K20, K21)._ Tick items as you go and tell me when a part is done. Steps marked **Agent** are mine; everything else is yours, because it needs your accounts, identity or secrets.

**Run Part A and Part B the same day**: both wait on outside verification (days). Part C is only needed before the closed beta track.

## Before you start: have these at hand

- [ ] The D-U-N-S number, and the company's **legal name and address exactly as Dun & Bradstreet lists them**. Our legal pages say `Syschip Technologies Private Limited`, `20th Cross, Kanakapura Road, 1st Stage, Narayana Nagar, Doddakallasandra, Bengaluru 560062`. If D&B's record differs (spelling, "Pvt." vs "Private"), use **D&B's version** everywhere below and tell me.
- [ ] The company's public business phone number (as on D&B or the website).
- [ ] A Google account that will **own** the Play developer account. Use a company-controlled one (for example a dedicated Gmail or Workspace account used only for the business, protected by 2-step verification), not a personal account. Moving an app to another account later is slow.
- [ ] The Gmail addresses signed in to the Android phones you'll test on (yours, plus anyone else testing).
- [ ] A password manager entry ready for the Android upload key (step A5).

---

## Part A: Google Play (the Android beta path)

### A1. Register the organisation developer account (~30 min, then Google verifies for a few days)

1. Open <https://play.google.com/console/signup> and sign in with the owner Google account above.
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
8. Wait for the "identity verified" email. You can do A2 to A5 meanwhile; some buttons stay greyed out until verification ends.

- [x] A1 done (account created; verification submitted)

### A2. Confirm you're exempt from the 12-testers/14-days rule (2 min)

The rule applies only to **personal** accounts created after 13 Nov 2023. Once verified, open Play Console → **Dashboard**. If it shows a task like "Run a closed test with at least 12 testers for 14 days" before production access, tell me; then the account was set up as personal.

- [x] A2 done (no 12/14 requirement shown)

### A3. Create the app record (5 min)

Play Console → **Home** → **Create app**:

- App name: `All My Days`
- Default language: **English (United States)**
- App or game: **App**
- Free or paid: **Free** (subscriptions are in-app; this is the right choice and can't be changed to paid later)
- Tick both declarations → **Create app**.

The package name is set by the first upload in A6. It will be `co.allmydays.app` and can never change.

- [x] A3 done

### A4. Set up the merchant account, so the app can sell subscriptions (10 min, then bank verification)

Play Console → **Settings** (left menu, account level) → **Payments profile** → **Set up a merchant account** (if offered). Add the company bank account for payouts. Google may make small test deposits to verify it, which takes a few days.

Public merchant profile (shared by every app on this developer account): keep "Use legal business info" ticked; website `https://allmydays.co`; customer support email `support@allmydays.co`; statement name `ALLMYDAYS`.

**BillDesk verification (start now, it can take weeks):** RBI cross-border rules mean an Indian merchant cannot sell to users outside India until BillDesk verifies it; Indian sales and licence-tester purchases are unaffected. Start it from the banner under **Settings → Payments profile**; BillDesk emails the payments profile's primary contact from onboarding@billdesk.com. It may ask for company documents, a live video call and location checks. For "Link of Google Play App Listing" enter `https://play.google.com/store/apps/details?id=co.allmydays.app` (the address is fixed by the package name but shows "not found" until the production release); if BillDesk rejects it for that reason, resubmit after release. Source: support.google.com/paymentscenter/answer/7421525.

- [ ] A4 done (BillDesk: submitted / verified)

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

- [ ] A5 done

### A6. First upload to Internal testing (20 min)

1. **Agent:** I prepare a preview-backed bundle in slot w2 (`MOBILE_BUILD_NUMBER=2 pnpm mobile:sync:preview android`) and tell you when it's ready. Say "prepare the Play build".
2. **You** sign it (the only step that needs the key):

   ```bash
   cd ~/projects/tracker-app/_slots/w2/android
   set -a; . ~/.secrets/android/upload-signing.env; set +a
   ./gradlew bundleRelease
   ```

   The file is `android/app/build/outputs/bundle/release/app-release.aab`. From Windows it's at `\\wsl$\<distro>\home\myuser\projects\tracker-app\_slots\w2\android\app\build\outputs\bundle\release\`.
3. Play Console → **All My Days** → **Test and release** → **Testing** → **Internal testing**.
4. **Testers** tab → **Create email list** → name it `Core testers` → add the test phones' Gmail addresses → **Save**. Tick the list → **Save**.
5. **Releases** tab → **Create new release**.
   - If asked about app signing: **Choose signing key** → **Use Google-generated key** (recommended) → **Save**.
   - **Upload** `app-release.aab`.
   - Release name: leave the default. Release notes: `First internal build.`
   - **Next** → **Save and publish** (or **Start rollout**).
   - If Play blocks the rollout, it lists the missing items under **Publishing overview** / **Dashboard**. Fill the ones it names from Part C, and tell me if any is unclear.
6. On the **Testers** tab, copy the **Join on Android** link. Open it on each test phone, signed in with a listed Gmail → **Accept** → **Download it on Google Play**.
   - First, **uninstall any sideloaded All My Days build** from that phone; a differently signed copy blocks the Play install.
   - The first internal release can take up to a few hours to appear.

- [ ] A6 done (app installed on a phone from Play)

### A7. Licence testers: free test purchases (3 min)

Play Console → **Settings** (account level) → **License testing** → add the same Gmail addresses → License response **RESPOND_NORMALLY** → **Save changes**. These accounts then see "test card, always approves" at checkout and are never charged, and subscriptions renew every few minutes.

- [ ] A7 done

### A8. Create the subscription (15 min; needs A6, because Play enables subscriptions only after an upload)

Play Console → app → **Monetise with Play** → **Products** → **Subscriptions** → **Create subscription**:

- Product ID: `pro_subscription` (exactly this, permanent). Name: `All My Days Pro` → **Create**.
- **Add base plan**:
  - Base plan ID `monthly`, **Auto-renewing**, billing period **1 month**; keep the default grace period and account hold.
  - **Set prices** → select all countries → set **USD 7.99** → let Play convert the rest → then edit **India** to **₹299** → **Save** → **Activate**.
- **Add base plan** again: ID `annual`, **Auto-renewing**, **1 year**, **USD 49.99**, India **₹1,999** → **Save** → **Activate**.
- Add **no offers** (no trials at launch).

- [ ] A8 done

### A9. Service account so RevenueCat can see Play purchases (25 min)

1. Open <https://console.cloud.google.com>, signed in as the Play owner account, and pick the **Firebase project used for push** from the project picker. A new project also works.
2. **APIs & Services** → **Library**: enable each of **Google Play Android Developer API**, **Google Play Developer Reporting API**, **Cloud Pub/Sub API**, **Cloud Resource Manager API** and **Identity and Access Management (IAM) API**.
3. **IAM & Admin** → **Service accounts** → **Create service account**:
   - Name: `revenuecat-play` → **Create and continue**.
   - Roles: add **Pub/Sub Editor** and **Monitoring Viewer** → **Done**.
4. Open the new account's ⋮ menu → **Manage keys** → **Add key** → **Create new key** → **JSON** → **Create**. A `.json` file downloads.
   - It's a secret: don't put it in the repo or chat. You upload it straight to RevenueCat in A10, then keep it in `~/.secrets/android/` or delete it.
5. In Play Console → **Users and permissions** (account level) → **Invite new users**:
   - Email: the `client_email` value inside that JSON (looks like `revenuecat-play@<project>.iam.gserviceaccount.com`).
   - **App permissions** → **Add app** → All My Days.
   - **Account permissions**: tick exactly these four: **View app information and download bulk reports (read-only)**; **View financial data, orders and cancellation survey responses**; **Manage orders and subscriptions**; **Manage store presence**.
   - **Invite user**.

- [ ] A9 done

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
   - set the preview Worker variable `NUXT_BILLING_GOOGLE_ENABLED=true`.

- [ ] A10 done (sent me the `goog_` key and said "approve Play billing on preview")

### A11. The closer-to-production Android check (45 min, together)

**Agent** prepares build 3 with Play Billing on. You sign it (A6 step 2), upload it to Internal testing and update the app from Play on the phone. Then we run through:

- Install and update from Play; the app opens portrait-only, with no notch overlap.
- Sign in with Google (returns to the app), with Apple, and with email; still signed in after closing and reopening the app.
- **Buy Monthly** as a licence tester → Pro unlocks, and the same account shows Pro on the web.
- Let it renew (a few minutes in test) → **Cancel** in Play's subscription manager → the app shows the end date → it expires → Free again.
- **Restore purchases** on a second phone or after reinstalling.
- Settings → Plan → **Manage subscription** opens Play's page.
- Photo upload, reminders (allow notifications when asked; check a reminder arrives with the app closed), journal saves offline then sync.
- Account deletion with an active Play subscription shows the "cancel in Google Play" notice.

- [ ] A11 done

---

## Part B: Apple organisation membership (so the App Store seller is the company)

### B1. Check Apple can see the D-U-N-S number (5 min; wait 2 business days after D&B issues it)

Open <https://developer.apple.com/enroll/duns-lookup/>. Enter the legal entity name and headquarters address exactly as D&B lists them, plus your work contact details. It should find your number.

- If it doesn't, or shows wrong details, use Apple's link there to email D&B for a correction, then try again after their fix.

- [ ] B1 done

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

- [ ] B2 done (request submitted; note the case number here: ________)

### B3. After Apple approves (20 min)

1. App Store Connect → **Business** (Agreements, Tax and Banking): accept any new agreements it shows.
2. **Paid Apps agreement, bank and tax** (T0046 item 1): if you haven't done these yet, do them **now, as the company**, so payouts and tax forms are in Syschip's name. If Apple's reply says the conversion will take more than about two weeks, tell me first; iOS subscription testing waits on this agreement, so we may decide to proceed differently.
3. App Store Connect → All My Days → **App Information**: check the seller now shows the company name.
4. Tell me "Apple converted". **Agent:** I close K20, and check the listing text and legal pages. The legal pages already name the company.

- [ ] B3 done

---

## Part C: Play listing and policy forms (before the closed beta track; internal testing needs few or none)

**Agent** drafts all text and form answers from `docs/legal-launch.md` (it already maps our data to Play's Data safety categories) and `docs/landing-strategy.md`; you paste them in and press Submit. Say "draft the Play forms" when A3 is done.

Play Console → app → **Grow users** → **Store presence** → **Main store listing**, then **Policy and programs** → **App content**:

- [ ] **Store listing:**
  - icon 512×512;
  - feature graphic 1024×500;
  - at least 2 phone screenshots;
  - short description (≤80 characters);
  - full description.
- [ ] **Privacy policy:** `https://allmydays.co/privacy`
- [ ] **App access:** "All or some functionality is restricted" → **Add sign-in details**:
  - Name: `Reviewer account`; username: `review@allmydays.co` (a Purelymail alias to your mailbox); password: a new unique one from your password manager. Record it in `_ops/demo/accounts.json` yourself; never paste it into chat.
  - Create this account in the **production** app (or allmydays.co) with **email and password**, not Google, shortly before the first closed-testing submission, so its 7-day trial is live during review. Then tell the agent, which approves it for sandbox purchases (needs your OK). See T0046 item 6 for what happens when the trial ends.
  - Instructions field: the agent drafts it (sign in with email and password; 7-day trial; Pro is a Google Play subscription).
  - Not needed for internal testing: that track is not reviewed, and its builds use the preview backend.
- [ ] **Ads:** No ads.
- [ ] **Content rating:** questionnaire (I'll give the answers).
- [ ] **Target audience:** 18 and over.
- [ ] **Data safety:** from my draft. Data is collected but not "shared", and deletion is available in the app and on the web.
- [ ] **Account deletion URL:** `https://allmydays.co/delete-account`
- [ ] **Health apps**, **financial features**, **government apps** declarations: from my draft (all "no" unless I flag otherwise).

---

## What this does not unblock (still needed before the real beta)

The beta runs on **production**, so the internal tests above use **preview** and are not the release. Still open: billing products and policy (T0034), production bring-up (T0035), production-backed signed builds and the external TestFlight review (T0046), the release gate (T0047), and GitHub Pro plus branch protection (K24).
