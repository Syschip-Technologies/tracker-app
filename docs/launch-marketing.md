# Launch marketing playbook

Purpose: the founder's working plan for selling All My Days from launch to launch + 30 days. Read it when preparing or running launch marketing, choosing a channel, or spending money on acquisition.

Owners:
- prices: `lib/domain/webBilling.ts` and the store products (T0034);
- acquisition tracking codes: `NUXT_PUBLIC_ANALYTICS_SOURCES`, `_MEDIA` and `_CAMPAIGNS` in `nuxt.config.ts`, defined in `docs/lean-analytics.md`.

Settled by the owner on 2026-10-22, with Astra consulted (three rounds). Reassess at day 30.

## Goal and rules

- **Goal: cash collected**, with a short-term bias. $3k MRR is a stretch goal; its odds are judged at about 2–5% within three months, with no existing audience.
- **Founder time:** 5–7 hours a week. Founder time is the scarcest resource, so agents do research, drafts and production.
- **Money** (₹10–20k): spend nothing until a channel produces purchases we can trace to it. The one exception is the paid creator test below. Release later money ₹2–3k at a time, and only while the traced cost per purchase leaves clear margin after fees, refunds and a service reserve.
- **A channel succeeds on purchases, not views.** A view, signup or "this is cool" proves nothing.

## The offer

- **Prices unchanged:** $49.99/year or $7.99/month (India ₹1,999/₹299). Show the annual plan first and keep monthly plainly available. No launch discount: $39.99 would need 25% more buyers just to collect the same cash.
- **No lifetime pass, gift codes or prepaid year at launch.** Revisit after day 30, using purchase data.
- **The product side is in tickets:**
  - [T0049](../tickets/T0049__first-run-life-setup.md): first-run Life Setup, the Pro offer at the reveal, and annual savings;
  - [T0050](../tickets/T0050__save-journal-moment-to-story.md): save a journal moment to My Story.

## Positioning and the demo

- **Angle:** "A journal for remembering your life beyond today's entry." My Story leads, Journal is the ongoing reason to stay, and Habits stays in the background. Landing and store copy follow T0044.
- **Don't lead on "AI builds your timeline":** LifeCharted and Lifecharts already do that for free (25–30 items). What sets us apart is that the story keeps growing from your days.
- **One demo, three moments, shown truthfully:**
  1. Build the starting story with Life Setup.
  2. Save something ordinary from today.
  3. Rediscover an older memory.
- **Hooks to test** (one per video or pitch):
  - "I remembered my jobs. I'd forgotten the people."
  - "My life in 60 seconds, from a 5-minute ramble."
  - "I started keeping one memory a day. Here's month one."
- **Never claim:**
  - that entries become the timeline automatically (saving to the Story is a deliberate action);
  - "anonymous" or "not logged" AI;
  - provider names.

## Assets to prepare (agents draft, the founder approves)

1. **One screen recording of the demo** on a real-looking account, about 90 seconds. Cut it into three hook versions of 20–40 seconds each.
2. **Screenshot kit:** the reveal, the Story timeline, a journal day and resurfacing. These are reused for store listings (T0044).
3. **Creator kit:**
   - a one-page brief: what the app is, the three moments, the price, the tracked link, and what we're asking for;
   - the raw demo clip;
   - three suggested hooks.
4. **Launch email or message:** short, with the price shown, sent to warm contacts and testers.
5. **Comparison pages:** two honest pages, "Day One alternative" and "All My Days vs LifeCharted". Agents draft them; the founder fact-checks every claim against the competitors' live pages.

## Channels, in priority order

### 1. Borrowed audiences (the engine)
- **Who:** small journaling, reflection and memory-keeping creators (Instagram, YouTube, TikTok); sellers of annual-review, autobiography or prompt workbooks; niche newsletters. Their audience must already pay for journals or reflection tools; general motivation content doesn't count.
- **Agent work:**
  - build a shortlist of 20, with recent reach, audience country and evidence of link clicks;
  - draft a personalised pitch for each.
- **Founder work:** about 4 hours to send the pitches and handle replies.
- **Ask:** a genuine use of the app, plus one follow-up post, ideally with rights to reuse it. Unpaid pitches offer early Pro access; workbook sellers get a co-branded "turn your workbook into your story" angle.
- **Listicles:** pitch the authors of 10 existing "best journaling apps" articles to be added. Low effort; a placement is a bonus, not part of the plan.

### 2. Paid creator test (one, ₹3–5k)
- **Pick the creator** with the best audience fit from the shortlist above.
- **Track it:** a dedicated link with its own campaign code (see Tracking).
- **Break-even:** at about ₹1,500 net per Indian annual sale, ₹4,000 needs 3 sales.
- **Repeat only after 6 unrefunded sales.** Stop after 7 days with no sale, and judge final payback after the refund window.

### 3. Founder videos (capped lottery)
- **Cap:** at most 12 videos or 20 founder hours across the three hooks. Agents write the scripts, captions and cuts for each platform; the founder films.
- **Continue a hook** only if it repeatedly brings people who finish Life Setup. Views alone don't count.

### 4. Warm network (seed, not revenue)
- Use the WhatsApp communities and LinkedIn to recruit **10–20 testers who have seen the price**. Ask each for an honest testimonial, and for an introduction to one creator or community.
- Friends' praise is not evidence that people will pay.

### 5. Hygiene bundle (time-boxed, about 4 hours total)
- **Store listings:** keywords around journal, diary, life timeline, memory and memories, plus the screenshot kit.
- **Apple featuring nomination** in App Store Connect.
- **One launch post** where the rules allow it: Show HN (with a hands-on example and a candid write-up of how it's built), or one demo approved by a community's moderators. No subreddit tour: many journaling subreddits ban promotion.

### Not doing (and why)
- **Apple Search Ads and cold paid traffic:** each install costs about $2–4, so each payer would cost $50–200.
- **Boosting posts for views.**
- **Celebrity-timeline or prompt SEO, and directory tours:** weak buyer intent.
- **A free AI tool for anonymous visitors:** running costs before any proven traffic.
- **Lifetime deals or AppSumo.**
- **Booths, workshops the founder runs, and one-to-one setups beyond 5 test sessions:** too many hours per payer.
- **Press about the founder's own journey:** it attracts other founders, not buyers.

## Tracking

- **Give every placement its own campaign code,** tagged on the link with UTM source, medium and campaign. Add each code to the analytics allowlists before the link goes out; codes that aren't on the list are recorded as `other`.
- **Weekly scoreboard, one row per channel:**
  - qualified visits;
  - signups;
  - Life Setup finished;
  - purchases;
  - refunds;
  - cash collected net of fees;
  - founder hours.

  An agent builds it every Monday from PostHog and the billing data.
- **Purchases are the verified billing events, not the client's purchase intent** (`docs/lean-analytics.md`).

## Calendar

Dates assume launch around 3 December. Shift the later weeks if launch moves.

| Week | Work |
| --- | --- |
| Oct 22–28 | Lock the offer. Agents shortlist 20 creators and 10 listicle authors. Recruit testers from the warm network. |
| Oct 29–Nov 4 | Record the demo; cut the three hooks. Draft the creator kit. |
| Nov 5–11 | Send pitches. Draft the comparison pages and the store keyword set. |
| Nov 12–18 | Tester beta (per T0045): collect objections, signs of people coming back, and testimonials. |
| Nov 19–25 | Final screenshots. Book the paid creator placement for launch week. Write the launch message. |
| Nov 26–Dec 2 | Confirm purchases and refunds work on every channel. Set up the tracking codes. |
| Launch week | Warm-network launch, creator demo, the launch post, the Apple nomination. |
| Launch + 14 days | Checkpoint 1 (below). |
| Dec 24–30 | "Keep your 2027 memories" campaign, using only the assets that worked. |
| Launch + 30 days | Checkpoint 2: decide January's effort and whether to test lifetime, a prepaid year or gifting. |

## Checkpoints

- **Day 14:**
  - fewer than 2 purchases from 200 qualified visitors means fix the offer or onboarding before adding traffic;
  - no creator replies after 20 well-matched pitches means change the creator profile, not the product.
- **Day 30:**
  - keep paying for distribution only if its contribution is positive and placements repeat;
  - aim for 10 buyers outside personal contacts; fewer means distribution is still unproven;
  - compare cash per founder hour against the founder's other projects. If this loses, cut it back to the hygiene bundle plus whatever channel is proven.
