# Landing page strategy

Purpose: positioning, narrative, proof and measurement decisions for the public landing page, with their reasons. Owners: `app/pages/index.vue` (page, copy and section order), `app/app.vue` (site description meta), `TRIAL_DURATION_DAYS` in `lib/domain/billing.ts` (trial wording). Read when changing landing copy, section order, CTAs, visuals or demo assets, or store-listing copy that should match it. Open landing work, checkpoints and copy approval live in [T0044](../tickets/T0044__brand-marketing-surfaces.md).

Launch channels and the demo recording follow the launch marketing playbook (`launch-marketing.md`).

## Conversion model

- The page has one job: **start a free trial** (7 days of Pro, no card, T0051) with someone likely to keep using the app. Purchase happens in-app, closest at the Life Setup reveal and before the trial ends. There is no permanent free plan; after an unpaid trial the account becomes a read-only archive, nothing is deleted.
- The bet is not a unique feature (competitors such as Lifely, LifeCharted and Day One market timelines, spoken onboarding and resurfacing) but an appealing **combination of life chapters, everyday journaling and rediscovery, with an approachable first session**. Never claim "only we" or a timeline-size comparison.

## Positioning (owner + Astra, 2026-10-29)

- **Best-fit first segment (hypothesis to validate):** people entering a new chapter (move, graduation, new job, relationship, milestone birthday), roughly 28–40, who keep photos and occasional notes but no coherent record. Their alternatives: Photos plus Notes, an occasional journal, albums, or doing nothing. Established Day One users are a harder first audience.
- **Value themes, in order:** see your life as chapters and moments on one private timeline; keep today in a light journal; rediscover memories over time. Story draws people in, Journal is why they stay, Habits stays in the background.
- **Headline:** the tagline "Keep your days. See your story." (owner, 2026-10-29; reconfirmed after Astra's tagline review, which ranked "Your memories. One timeline." as the clearest challenger to test if comprehension suffers).
- **Subhead** (owner, 2026-10-29: name the breadth, not just journaling; two lines; the same text is the site description): "Memories, photos, journal and habits, together and private, with your life's best moments on one timeline."
- "A private home for your memories" is supporting language. "One place on the internet that's yours" is too ambiguous for the subhead (reads as a website or social profile).
- **AI:** the onboarding demonstration shows Life Setup as "speak or type a few memories, review before adding" without naming AI (owner, 2026-10-29: the required AI disclosure is made at the step itself in the app, and the web policies carry it; Astra advised disclosing it on the page). Never lead with "AI builds your timeline", never name the provider or claim "anonymous" AI.
- **Days into the story:** "save the moments that matter" and "save it to your story" rely on T0050 (Save to My Story), which the owner expects before go-live (2026-10-29). If T0050 slips past launch, change that copy first. Never claim entries join the timeline automatically; saving is a deliberate action.

## Narrative

The same order on desktop and at 390px; each section has one job and one visual idea. The three demo moments match the launch playbook.

1. **Hero:** headline, subhead, "Start your free trial", visible Sign in, a static real timeline capture (a phone capture on phones).
2. **Timeline proof:** phases, memories, dates and photos; a short muted clip over a poster still.
3. **One home:** after the first product proof; scattered fragments of a life against the same moments kept on a story spine (see Visual direction). No vendor logos, no implied imports.
4. **Start in minutes (moment 1):** the Life Setup reveal, a short ramble becoming a first timeline, in a user-started recording with captions and disclosed edited waits.
5. **Keep today (moment 2):** one capture section (short ordinary entry, one photo, mood/energy) and "Save to My Story" turning that day into a memory (T0050); habits as a supporting line.
6. **Rediscover (moment 3):** one emotionally specific anniversary card, readable.
7. **Commitment:** privacy guarantees, export and delete, the trial and the archive promise, a compact FAQ (privacy, trial and price and what happens after, platforms, leaving, AI optional).
8. **Final CTA:** "Start your free trial" plus a path to `/pricing`.

Rules: beside every CTA, "{N} days of Pro free. No card needed." from `TRIAL_DURATION_DAYS`; prices only on `/pricing` (annual first). Privacy claims must match [legal-launch.md](legal-launch.md): privacy is server-side, so never imply end-to-end encryption or that operators can never access data. Until the store listings are live the hero says the apps are coming soon (no inert buttons).

**Phones and the native apps (pending until the apps are in the stores; owner, 2026-10-29):** on phone widths the primary CTA becomes the store badges for the visitor's platform (App Store or Google Play), and web signup stays available as a quieter "or continue on the web" link. Reason: on a phone the native app is where the habit forms (notifications, the home screen, capture on the go), so it should be the default path. Change as little as possible: store URLs in one constant, platform chosen after mount (hydration-safe; both badges render server-side), nothing else in the page structure changes.

## Pricing page (owner, 2026-10-30)

- **One plan, Pro, entered through the trial.** No decoy tiers and no trial-versus-Pro columns: a single plan card (price, CTA and three highlights), then an "Everything included" catalogue of features with icons, one row per landing value theme (your story, keep today, rediscover, everywhere and yours), then the trial as a three-step line (today: all of Pro, no card, 2 GB; a reminder email a day before it ends; after 7 days: Pro, or the archive with nothing charged or deleted), a short FAQ and the closing CTA.
- Monthly is the first tab, yearly the default (owner, 2026-10-30). Prices show as deals: monthly as the launch price beside the struck-through regular price ($9.99, which must be the real post-launch price), yearly beside twelve months at today's monthly price, each with its saving. Prices come from `WEB_PRICES` in the currency web checkout will charge (INR in India, USD elsewhere, from Cloudflare's country header).
- The primary CTA is "Start your free trial"; "Upgrade" in the app is secondary, for people already trying it. "Practically unlimited" is allowed (owner, 2026-10-30): item counts are safety caps, raised on request for paying users; media is stated as 20 GB to start, more on request. Cross-device sync on web, iPhone and Android may be promised (the apps are assumed live by launch).

- **Social proof:** only real, verifiable proof (consented testimonials, actual counts); leave the slot out until it exists. An optional signed founder note shows accountability, not customer validation.
- **Product proof:** real UI of a fictional demo account, captioned "Example account with fictional entries". Phone captures come from the current iOS TestFlight build (owner, 2026-10-29); desktop captures are real web captures of the same account, never composited from phone UI. Browser `?mobileShell=1` captures are rehearsals only.
- **Assets:** a small reusable set: hero still, 10–15 s timeline clip, 20–30 s Life Setup clip, journal still, resurfacing still, optional habit still. Stills AVIF/WebP at 250 KB or less; clips MP4 H.264 (WebM if smaller), no audio, poster, 2–4 MB, deferred below the fold, pause control. Initial mobile transfer about 1 MB excluding deferred video. The same capture session feeds the playbook's demo recording and the store screenshot kit.
- **Demo data:** one fictional person in two accounts, both on paid Pro so trial chrome never shows: an empty account for recording Life Setup from a prepared ramble, and an established archive (about 24–36 Story items over several years, three habits with realistic misses and one milestone, 8–12 weeks of journal, entries dated exactly one year and six months before the capture day). Ordinary concrete moments over glamour; consistent chronology. Seed everything before Today is first opened on the capture day, because the daily resurfacing card freezes once chosen.
- **Photos:** licensed (Pexels first, then Unsplash) through provider-approved downloads; ordinary, coherent scenes; no identifiable people, prominent brands or artwork, or sensitive captions (implied endorsement is prohibited). A manifest records asset ID, creator, source URL, download date, licence evidence and edits.

## Visual direction

- Dark only (owner, 2026-10-29), forced regardless of the visitor's colour mode.
- **Direction (owner brief, 2026-10-29; Apple, Lemmino, Epic History TV):** minimal, sleek and premium; elegance through simplicity; nothing distracts from the product. The page reads like a documentary of one life: numbered chapters (I–V) with a hairline, large two-tone headlines (the second phrase in a softer, upright accent blue; owner, 2026-10-29), short ledes, then the product large. Lists and hairlines instead of cards; no tag pills, icon grids or floating decoration; cards only where the product itself is a card.
- **System:** Outfit for display, Source Sans 3 for text; the brand name is always `Logo` plus `BrandWordmark` (outlined Varela Round), never live text. One accent (blue) for actions. Sections alternate the two dark tones. The hero backdrop is a life-in-weeks dot grid with seeded-random horizontal runs, vertical runs and single days in equal measure, lighting day by day, kept off the hero copy (replaced the star canvas; owner, 2026-10-29). Scene rows split into equal halves so alternating scenes mirror; privacy is one prominent shield mark and a large statement over a strip of five short pledges.
- **One home section:** the same four moments twice. Left, scattered across other apps, each fragment in that app's own look (camera roll slightly out of focus, a message bubble, a Notes page, a photo-memory notification, a run summary): different faces, colours, corners, angles and date formats, no shared alignment. Right, two phases and four memory cards on a miniature My Story timeline drawn like the app, titles and dates only. An accent arrow between the halves (pointing down when stacked); the labels carry a several-apps icon and the All My Days mark. Each fragment shares a photo or a name with exactly one card. No generic icons, no connector lines.
- Motion supports atmosphere and comprehension only. Reveals respect reduced motion; the hero backdrop motion deliberately runs regardless (owner, 2026-10-29) and uses only opacity and transform. Content must be readable before any client script runs.
- At 390px: no forced full-height hero, Sign in reachable, no sticky CTA unless observation shows people lose the next action, nothing clipped (follow `docs/DESIGN.md` fitting order).
- Brand placements follow T0043: `BrandLockup` on light surfaces, `Logo` plus `BrandWordmark` where the ink changes colour.

## Measurement and learning

- **Consent-free counts from requests the server already receives** (no browser beacon; Astra 2026-10-29): daily aggregate counters of landing and pricing document requests by page version and source class (the initial request's referrer host, plus the allowlisted acquisition codes from [lean-analytics.md](lean-analytics.md)), and completed signups by CTA placement and version, carried in the URL (`/login?from=…&v=…`) through email confirmation and the OAuth return. No cookies, device storage, IP, user agent or per-visitor IDs; counting never blocks navigation or signup. Pending owner approval of the migration and of the privacy-policy reconciliation (the policy says analytics are off until Accept).
- These counts compare exposure-level conversion between versions; they never join to people. Signup to activation and purchase stay in the consented in-app pipeline. Never divide counts by consented cohorts.
- **Why consent-free rather than a landing consent banner** (decided 2026-10-29): a banner would put PostHog on the landing page only for visitors who accept, typically well under all of them, and those who accept differ from those who don't. Its funnel would cover a biased minority while adding a choice to the first screen, worst on phones. The consent-free counts cover every visitor and every completed signup at no cost to conversion. What they can't do (link a landing version to a later purchase) launch traffic couldn't measure reliably anyway; per-channel purchase attribution comes from the in-app consented pipeline and the playbook's referral codes. Revisit only if per-person landing funnels become necessary at higher traffic.
- Learn first from two small rounds of moderated sessions with recruited target users. Then, once traffic allows, one test at a time: a satisfying beginning versus a mature archive; chapter-building versus rediscovery as the supporting promise.
