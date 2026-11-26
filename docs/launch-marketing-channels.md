# Launch marketing channels

Purpose: Part 2 of the [launch marketing playbook](launch-marketing.md). It covers the channels to run every week, what we don't do, and the tools to build later. Read it when running a channel, pitching a partner, or deciding whether to build a marketing tool.

Run them in this order of priority. Each has a cap and a stop rule.

## A. Creators (the engine)
- **Why:** someone with an audience that already trusts them reaches buyers faster than a new account can. In rough estimates it's about five times more buyers per founder hour than your own videos.
- **Who:** small journaling, reflection and memory-keeping creators (Instagram, YouTube, TikTok) and niche newsletters whose audience already pays for journals or reflection tools. General motivation content doesn't count.
- **Do:**
  1. An agent builds a shortlist of 20, with recent reach, audience country and evidence of link clicks.
  2. The agent drafts a personal pitch for each, and you send them (about 4 hours).
  3. **Offer a revenue share:** 40–50% of net revenue from their buyers' first 12 months, paid monthly after the refund window. Plus early Pro access. Ask for a genuine use of the app, one follow-up post, and rights to reuse the content.
  4. When the first creator agrees, have the referral system built before their link goes live (see Later).
- **Stop or change:** 20 well-matched pitches with no reply means changing the creator profile, not the product.

## B. Workbook-seller bundle (the one new test)
- **Why:** sellers of annual-review and reflection workbooks have buyers who've already shown they pay, and December–January is their peak season.
- **Do:**
  1. An agent lists 10 sellers (Etsy, Gumroad, their own shops) with active annual-review products.
  2. Pitch a bundle: their workbook plus a year of All My Days Pro, sold by them. Offer either codes they buy upfront at a wholesale price, or a revenue share on codes redeemed.
  3. When one agrees, have prepaid Pro codes built (see Later), then send the codes.
- **Stop or change:** no yes from 10 sellers by mid-December means dropping it until next season.

## C. One paid creator test (₹3–5k)
- **Why:** the only spend before proof. The limit is fixed, and the result is measurable.
- **Do:** pick the best audience fit from the shortlist. Buy one genuine-use post plus one tracked follow-up, with its own code.
- **Rules:** ₹4,000 breaks even at about 3 Indian annual sales. Repeat only after 6 unrefunded sales. Stop after 7 days without a sale, and judge final payback after the refund window.

## D. Faceless videos (capped lottery)
- **Why:** cheap to make, but they rarely bring buyers per hour, so they're capped.
- **Do:** at most **4 videos or 10 founder hours** in total, from the demo cuts. Agents write the scripts, captions and per-platform edits.
- **Continue a hook** only if its viewers go on to start trials and finish Life Setup. Views don't count.

## E. Warm network (seed, not revenue)
- **Why:** you expect low conversion there. Its value is testers, testimonials, objections and introductions.
- **Do:** use the WhatsApp communities and LinkedIn to recruit 10–20 testers who've seen the price (Step 1). Ask each for an honest testimonial and an introduction to one creator or community.
- **Remember:** friends' praise doesn't show that strangers will pay.

## F. Listicles and the launch post
- **Why:** low effort; a placement is a bonus, not part of the plan.
- **Do:** pitch the authors of 10 "best journaling apps" articles to add All My Days. Our own comparison pages (playbook Step 3) are the owned half of this channel. Publish the launch post in launch week.

## Not doing
- **Cold paid traffic at scale.** Exception (owner, 2026-11-13): small capped search-ad tests, run one at a time from the ₹50k ceiling, only once web checkout works and the consent-free counters are live, so purchases can be traced ([T0054](../tickets/T0054__comparison-pages-and-search-basics.md)). Google Search comes first; Apple Search Ads waits for a live listing.
  - **Google Ads credit (Play Console offer, seen 2026-11-26):** spend ₹20,000 and Google adds ₹20,000 of credit, for App campaigns (Android or iOS installs). New advertisers only, so the first Google Ads account we open, even for the Search test, claims or forfeits it: open that account from the offer's link and read its deadline first. Use it only for a test that fits the rules above: the ₹20k comes from the ₹50k ceiling, the Play listing is live, and Ads counts purchases, not just installs (Play and RevenueCat or Firebase conversions linked). An install-optimised campaign with no purchase data is the cold traffic we don't buy.
- **A cheap Meta "diagnostic":** cheap Indian clicks can't tell whether overseas buyers will pay.
- **Boosting posts for views.**
- **Celebrity-timeline or prompt SEO, and directory tours:** weak buyer intent.
- **Lifetime deals or AppSumo.**
- **Booths, workshops you run, or one-to-one setups beyond the 5 beta sessions:** too many hours per buyer.
- **Founder-journey press:** it reaches other founders, not buyers.
- **Permanent revenue shares, or equity for promised reach:** equity vests only for proven distribution.

## Later: tools to build when a channel needs them

None of these exist in the code yet. Build each one only when its trigger happens, and write a ticket for that tool alone. **Why wait:** each exists to pay, measure or serve a partner, so before a partner says yes it's code nobody uses. **The risk of waiting too long:** promising a deal before the tool exists. Creator buyers who decline analytics would never be credited, payouts couldn't be computed, and bundle buyers couldn't redeem.

| Tool | Trigger | What to build |
| --- | --- | --- |
| **Creator referral system** | The first creator agrees to a revenue share. Build it before their link goes live. | A first-referral record per account. A first-party cookie set from `/with/<code>` or `?ref=` is saved at signup **regardless of analytics consent**, because it's a business record, not analytics. The first referral wins. A partner table (code, name, share, active dates) replaces per-creator env allowlists and drives `/with/<creator>` landing pages. Add one line to the privacy policy. |
| **Monthly partner report** | The first revenue-share month closes. | Net revenue per partner over each buyer's first 12 months, counted after the refund window: price minus tax, processor fees and refunds. Web payments come from the billing ledger. Store revenue comes from RevenueCat, or the share covers web purchases only. Check TDS, GST and foreign-remittance rules with the accountant before the first payout. |
| **Prepaid Pro codes** | A workbook seller agrees to a bundle. | Codes that each give a year of Pro through RevenueCat, generated in batches. They're redeemable on the web only, because Apple doesn't allow redeeming outside codes inside the iOS app. Sellers who buy upfront get a GST invoice. |
| **Demo account seed** | The demo recording needs a seeded account because a hand-made one isn't enough. | A script that fills an account with a realistic fictional life, using photos we own or have licensed. Run it on preview, not production. |
