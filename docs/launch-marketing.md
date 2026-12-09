# Launch marketing playbook

Purpose: the founder's step-by-step setup for selling All My Days from now to launch + 30 days. Read it when preparing or running launch marketing, choosing a channel, or spending money on acquisition.

Owners:
- prices: `lib/domain/webBilling.ts` and the store products (T0034);
- the trial: T0051;
- acquisition codes: `NUXT_PUBLIC_ANALYTICS_SOURCES`, `_MEDIA` and `_CAMPAIGNS` in `nuxt.config.ts`, defined in `docs/lean-analytics.md`.

Settled by the owner on 2026-10-22, revised on 2026-10-27; Astra consulted both times. Reassess at day 30.

**How to use it:** do Part 1 once, before launch. Then run Part 2 ([launch-marketing-channels.md](launch-marketing-channels.md)) every week. Each step says **why**, **what to do**, and **when it's done**.

## The rules

| Rule | Why |
| --- | --- |
| **Judge on net cash collected**, not views, signups or MRR. | Cash is what can be compared with your other projects. Praise and views are cheap and don't show that anyone will pay. |
| **Founder time: 10–15 hours a week.** Agents do research, drafts, edits and the weekly numbers; you decide, send, approve and fix what testers hit. | Your time is the scarcest resource; the extra hours over the first plan go to creator outreach and tester fixes. |
| **Money: a ₹50k ceiling**, released ₹2–3k at a time, and only to a channel whose traced purchases already cover its cost. One paid creator test (₹3–5k) is the only spend before proof. | Small tranches cap the loss of any single mistake. |
| **Thresholds are warning signs, not verdicts.** | Numbers like 2 purchases from 200 visitors are too small to prove anything either way. |
| **Other projects stay frozen** for this window (Pollinate, PickMyPhone); other outreach gets at most 2–3 hours a week. | Splitting a 10–15 hour week makes every channel too thin to read. |

**Expectations:** $3K a month by July is possible but less likely than not. A good result is $1K or more a month from a channel you can repeat.

**Cash per sale** (annual plan, $49.99, after about 7% card and FX fees, before EU VAT):

| Sale | You keep | Sales a month for $3K cash |
| --- | --- | --- |
| Direct | about $46 | about 65 |
| Through a creator on a 50% share | about $23 | about 130 |

Cash isn't MRR: $3K MRR means about 720 active annual subscribers.

## The offer

| What | Why |
| --- | --- |
| **A 7-day free trial of Pro, no card needed,** for every new account on web, iOS and Android. There's no permanent free plan (T0051). | No card means less friction for cold creator traffic, and billing stays as it is. Seven days keeps the decision close to the day-0 Life Setup reveal, and gives completed trial results by the day-14 checkpoint. |
| **During the trial:** everything in Pro, with 2 GB of storage. One reminder email about 24 hours before it ends. | The whole story gets saved, so there's more to lose by not buying. The storage limit caps the cost of throwaway accounts. |
| **After the trial, without a purchase, the account becomes an archive:** everything stays viewable, searchable, exportable and deletable, but nothing can be added or edited. | It's honest (nothing is held hostage or deleted), and the user's own timeline keeps showing them what Pro protects. |
| **Pro at $49.99 a year or $7.99 a month** (India ₹1,999/₹299). Annual is shown first; monthly stays plainly available. | Annual collects a year of cash on day one. |
| **Buying stays possible at any time during the trial,** including at the Life Setup reveal, and it charges that day. | Across subscription apps about half of paid conversions happen on install day; the trial shouldn't make people wait. |
| **No launch discount, lifetime deal or Apple Search Ads.** | $39.99 needs 25% more buyers just to collect the same cash. A lifetime deal is a promise you can't take back. Search Ads cost about $50–200 per paying user. |

## The message

- **Lead with:** "A journal for remembering your life beyond today's entry", and "your story keeps growing". "From your days" waits for Save to My Story (T0050, post-v1; owner, 2026-11-11). My Story draws people in, Journal is why they stay, Habits stays in the background. Landing and store copy follow T0044.
- **Don't lead with "AI builds your timeline":** LifeCharted and Lifecharts already do that free (25–30 items).
- **The demo, three moments, shown truthfully:** build the starting story with Life Setup; save something ordinary from today; rediscover an older memory.
- **Hooks to test, one per video or pitch:**
  - "I remembered my jobs. I'd forgotten the people."
  - "My life in 60 seconds, from a 5-minute ramble."
  - "I started keeping one memory a day. Here's month one."
- **Never claim:**
  - that journal days become Story items (Save to My Story, T0050, is post-v1 and will be a deliberate action, never automatic);
  - "anonymous" or "not logged" AI;
  - provider names;
  - a bigger or smaller timeline than a competitor's. Comparison pages compare the whole product.

## Part 1 — Setup, once before launch

### Step 1. Prove strangers can start and pay
- **Why:** traffic into a broken first run or checkout is wasted money, and a missing purchase can't be told apart from a missing buyer.
- **Do:**
  1. Run the tester beta (T0045) with 10–20 people who have seen the price (the warm-network channel recruits them). Screen each one with a few questions; the answers also decide the importer pilot (T0063):
     - Do you keep a journal now? In which app (or on paper), and for how long?
     - Roughly how many entries and photos are in it?
     - Have you switched journal apps before, or tried to? What made you leave, or stopped you?
     - Would you need your old entries in All My Days before paying for it? What would you refuse to lose?
  2. Watch at least 5 complete Life Setup unaided, and confirm a real purchase on web, iOS and Android.
  3. Write down every objection in their own words.
- **Done when:** strangers finish Life Setup without help, purchases and refunds work on every channel, and the top three objections are fixed or answered in the copy.

### Step 2. Set up funnel tracking
- **Why:** each funnel (creators, workbook bundle, paid test, videos, warm network, search and listicles) must show its own trial starts and purchases, or you can't tell which one to feed.
- **Do:**
  1. **One code per placement:** `?utm_source=<creator-or-site>&utm_medium=<creator|bundle|paid|video|warm|listicle>&utm_campaign=launch-2026`. Before the link goes out, add each new value to the analytics allowlists (ask an agent; it's a production config change). Unlisted values are recorded as `other`.
  2. **One PostHog dashboard, "Launch funnels"** (an agent builds it): `public_entry_viewed` → `signup_completed` (the trial starts here) → `life_setup_committed` → `billing_verified_purchase` (marked `in_trial` when bought during the trial), plus `account_trial_ended` for trials that end unpaid, broken down by source and medium. Add refunds (`billing_refunded_or_revoked`).
  3. **One sheet, "Funnel log":** a row per placement per week, with date, funnel, placement, code, ₹ spent, founder hours, visits, trials, Life Setups, purchases, refunds and net cash.
- **Done when:** a test visit with a code shows up under that code on the dashboard.
- **Know the limit:** PostHog only counts visitors who accept analytics, so funnel numbers undercount. Purchases are counted in full from the billing records.

### Step 3. Make the assets
- **Why:** one good recording feeds every channel. Agents draft, you approve.
- **Do:**
  1. **Demo recording:** a faceless screen recording of the three moments, about 90 seconds, on a realistic account, then three 20–40 second cuts, one per hook. AI-assisted edits and captions.
  2. **Screenshot kit:** the reveal, the Story timeline, a journal day, a rediscovered memory. Reused for the store listings (T0044).
  3. **Creator kit:** a one-page brief (what it is, the three moments, the trial and price, their tracked link, what we ask), the raw demo clip and the three hooks.
  4. **Launch message:** short, with the trial and price shown, for warm contacts and testers.
  5. **Comparison pages and guides, all before launch (owner, 2026-11-29, replacing the 2026-11-13 staging; [T0054](../tickets/T0054__comparison-pages-and-search-basics.md)):** search basics (sitemap, canonical URLs, an index allowlist, llms.txt, Search Console) plus pages picked for searches with real volume and weak results. The registry is `lib/marketing/pages.ts`; the voice is `docs/voice.md`.
     - **Marketing pages, truthful, written to convert (owner, 2026-11-29; structure with Astra), and brief (owner, 2026-11-30, with Sol):** each page answers the reader's decision first, in a format they can scan. Look from the owner's references (2026-12-02): a two-app page opens split between the apps' colours with both names, each beside its app icon, and a VS disc as the title (no checked line; 2026-12-03); the table is a wide glass card of ticks and crosses with a few words where they sell or decide (capped in tests) in rows for what a reader choosing a journal looks for, a small tag on a feature only one app has, no banded rows, one shade for every column, a last row with the trial beside a link to the other app's site, column names pinned while scrolling, and one line under it on when the details were gathered (no notes, no source list); the rest reads in one centred column of short sections and FAQ answers. Apple Journal shows a generic journal symbol we drew: Apple's trademark guidelines allow its icons and the Apple logo only under licence (2026-12-03).
     - **All My Days compared:** Day One, Apple Journal and Journey. The opening answers with what All My Days does and offers the trial ("Try All My Days free", web, no card); then the table with All My Days first and the trial in its last row, "Where All My Days is stronger" as ticked lines beside the product, and one short switching section; each part is its own landing-style band (2026-12-03). On Apple Journal we're an addition, not a replacement.
     - **Other apps compared, without us in the comparison:** Day One vs Apple Journal, Journey and Diarium (answer, quick pick, table in our comparisons' criteria and order, paid plans like for like, at most two short sections); Day One alternatives (a table by reason for leaving); Apple Journal on Android or Windows; Is Day One free? All My Days appears in one labelled panel after the table, the page's one pitch, and on the two alternatives pages also in the table as an option labelled as ours (owner, 2026-12-03: Apple Journal alternatives as the first column, without the encryption row; Day One alternatives as one reason row, its missing import stated in the row) (panel: a branded label, three ticked lines, the trial and "All My Days vs <app>" buttons; 2026-12-03), with a line saying who publishes the page.
     - **Guide:** how to make a timeline of your life, in the owner's voice, built for searchers who want to make one now (2026-12-03): a two-sentence answer with "Make my timeline free" and "See an example", the filled-in example, five one-line steps, what to include as ticked lines with prompt chips, a ticks table (paper, spreadsheet, app), the panel and four short answers.
     - **The hub** opens with one short line and no button, then four sections in the landing's rhythm (chapter label, a heading smaller than the opening's, one line), each a set of cards (the apps face to face, title, one line, what reading it gives), our three comparisons first (2026-12-03). The site header has a Compare menu beside Pricing.
     - **Not built:** generic "best journaling apps" roundups (crowded) and "best private diary apps" (privacy is Day One's strongest claim, not ours); a monthly price re-check (declined, owner 2026-11-29). No years in URLs; every page shows the day its facts were checked.
     - **Truthful by rule:** current prices with dated sources, nothing misleading by omission at the point of decision (no end-to-end encryption in our comparisons' FAQ, no import beside switching; the panels on other apps' pages carry no trade-off lines, owner 2026-12-03; `tests/marketing-pages.test.ts`). The comparison pages launch with the iPhone and Android apps, so they speak of all three (owner, 2026-12-03). No "only we", no implied affiliation, and no import claim until the importer ships ([T0063](../tickets/T0063__day-one-importer-pilot.md)); the Day One page invites people to tell us they'd use an importer.
     - Agents draft them; you check every claim against the competitors' live pages.
- **Done when:** all five are approved.

### Step 4. Store and site hygiene (about 4 hours, time-boxed)
- **Why:** cheap, and it keeps working, but none of it alone brings buyers.
- **Do:**
  1. Store keywords around journal, diary, life timeline, memory and memories, plus the screenshot kit.
  2. Submit the Apple featuring nomination in App Store Connect.
  3. Prepare one launch post where the rules allow it: Show HN with a hands-on example and a candid build write-up, or one moderator-approved community demo. No subreddit tour; many journaling subreddits ban promotion.
- **Done when:** the listings are live and the nomination is sent.

## Part 2 — Channels, run every week

The channel steps, the not-doing list and the tools to build later are in [launch-marketing-channels.md](launch-marketing-channels.md).

## The weekly routine (about 1 hour)

1. **Monday, 30 minutes:** an agent fills the Funnel log from the PostHog dashboard and the billing dashboards (Razorpay, RevenueCat). Add your hours and spend.
2. **Read three numbers per funnel:** trials started, purchases, net cash per founder hour.
3. **Decide:** feed the best funnel, fix the leakiest step (Step 1 problems first), and stop anything past its cap.

## Calendar

Dates assume launch around 3 December. Shift the later weeks if launch moves.

| Week | Work |
| --- | --- |
| Oct 27–Nov 2 | Lock the offer and the trial (T0051). Agents shortlist 20 creators, 10 workbook sellers and 10 listicle authors. Recruit testers. |
| Nov 3–9 | Record the demo after the first-run screens are final; cut the three hooks; draft the creator kit. Set up funnel tracking (Step 2). |
| Nov 10–16 | Send creator and workbook pitches. Draft the store keywords. |
| Nov 17–23 | Tester beta (T0045): objections, signs of people coming back, testimonials. |
| Nov 24–30 | Write the Day One and Apple Journal comparison pages from the beta's objections (T0054). Final screenshots. Book the paid creator test for launch week. Write the launch message. Confirm purchases and refunds on every channel. |
| Launch week | Warm-network launch, creator demo, launch post, Apple nomination. |
| Launch + 14 days | Checkpoint 1. |
| Dec 24–30 | "Keep your 2027 memories" push, using only the assets that worked; workbook bundles at their peak. |
| Launch + 30 days | Checkpoint 2. |

## Checkpoints

At each one, diagnose **product, payment and acquisition separately**, so one problem isn't mistaken for another.

- **Day 14 (warning signs):**
  - trials start but few finish Life Setup → a first-run problem;
  - Life Setups finish but few buy → an offer or trial problem: check the trial-end screen and the reminder first. A 14-day trial is the next thing to test, not a discount;
  - purchases fail or are refunded → a payment problem;
  - few visits → an acquisition problem: change the creator profile, not the product.
- **Day 30:**
  - keep paying for a channel only if its traced purchases cover its cost and placements repeat;
  - aim for 10 buyers outside personal contacts; fewer means distribution is still unproven;
  - compare net cash per founder hour with your other projects. If this loses, cut back to the hygiene steps plus whatever channel is proven.
