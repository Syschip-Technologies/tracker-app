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
  1. Run the tester beta (T0045) with 10–20 people who have seen the price (the warm-network channel recruits them). Screen each one with a few questions; the answers also decide the importer pilot (T0052):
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
  5. **Comparison pages, staged (owner, 2026-11-13; Astra consulted; [T0054](../tickets/T0054__comparison-pages-and-search-basics.md)):** SEO is a cheap side channel here, not an engine (base case about 12 buyers in 6 months), so there's no content pipeline before launch.
     - **Before launch, once the beta's objections are known:** search basics (sitemap, canonical URLs, Search Console) plus `/compare` with two pages only, **Day One** and **Apple Journal**. They're written from real tester objections and double as sales material for creators and conversations.
     - **At the K29 review (about 4 weeks after launch):** continue only on evidence, i.e. Search Console impressions for comparison searches, page visits, the trials and purchases they produced, or creators using them. Next come Journey and LifeCharted, then one guide on remembering your life (journals, timelines and photo archives on the same memories).
     - **Deferred, maybe never:** generic "best journaling apps" roundups (crowded, and pitching existing roundups reaches readers sooner) and "best private diary apps" (privacy is Day One's strongest claim, not ours). No years in URLs; show a reviewed date.
     - **Fair by rule:** current prices with dated sources, each rival's real strengths, and our own gaps, notably no end-to-end encryption, which Day One has by default. No "only we", no implied affiliation, and no import claim until the importer ships ([T0052](../tickets/T0052__day-one-importer-pilot.md)); the Day One page may invite people to an honestly labelled import pilot.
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

1. **Monday, 30 minutes:** an agent fills the Funnel log from the PostHog dashboard and the billing dashboards (Cashfree, RevenueCat). Add your hours and spend.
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
