# Landing page strategy

Purpose: positioning, narrative and conversion decisions for the public landing page, with their reasons. Owners: `app/pages/index.vue` (page, copy and section order), `app/app.vue` (site description meta). Read when changing landing copy, section order, CTAs or visuals, or store-listing copy that should match it. Open landing work and copy approval live in [T0044](../tickets/T0044__brand-marketing-surfaces.md).

## Conversion model

- The page has one job: a **qualified free signup**, someone likely to keep using the app. Paid conversion happens in-app after activation, when the user has personal history and can feel the archive compounding. Do not optimise the page for paid.
- The moat is **synthesis over time**. Visitors already have a camera roll, a notes app and a habit tracker; those capture. All My Days is where captured moments become a story. Every section reinforces that one idea.

## Positioning

- **Category:** private life archive. Not a journal app, habit tracker or productivity tool; the category framing does the differentiating.
- **For whom:** people who feel their days pass without leaving a record. The driver is continuity (a life worth remembering), not productivity. Social job: treating one's inner life seriously without broadcasting it.
- **Against what:** scattered tools (notes, camera roll, habit app, social feeds) or doing nothing. Name them on the page; it answers "why not use what I have?" before it forms.
- **Story-led** (owner, 2026-10-21): present a living personal archive and demonstrate a real timeline, then adding today's memory, then rediscovering an older one. Journal is the ongoing value; Habits stays available but in the background. This supersedes the earlier speed-led message ("under 20 seconds") and the resurfacing-first feature order.
- **Promise guardrails** (T0044): do not claim entries automatically become the timeline (they don't); keep AI (Life Setup) out of the brand promise; it may appear only as an opt-in privacy guarantee.
- **Brand line:** the tagline "Keep your days. See your story." is the hero headline (owner, 2026-10-29; replaces "Turn your days into a life story." and the working line "Remember the life you're living"). The owner approves the remaining hero and description copy (T0044 A1/A2).
- **Internal one-liner** for pressure-testing copy: "All My Days turns daily moments into a private visual archive that gets better over time, unlike scattered tools that capture but never synthesise."
- **Tribe line** (self-selects the right visitors): "For people who believe their days are worth remembering."

## Narrative

The page follows one arc; each section has exactly one job and one visual idea. The visitor is the hero ("you are already living a remarkable story"); the app is the guide with a three-step plan: start free, capture one meaningful thing today, watch the archive grow more valuable.

1. **Hero:** the promise must be legible in five seconds; concrete beats poetic. Primary CTA `Start Free`. Show real product visuals, never a labelled placeholder.
2. **Story hub:** fragmented inputs converging into one record; one sentence naming what visitors switch from.
3. **Proof sequence:** timeline (the durable object users build), then capture (dashboard, journal), then resurfacing (the archive gets better with time; the strongest paid-value proof). Habits supports, never leads.
4. **Privacy and ownership:** prominent, before the final CTA. In this category privacy is conversion copy, not legal copy: private by default, export or delete anytime, no ads, no selling, no training on user data, protected temporary media links, opt-in AI. Claims must match [legal-launch.md](legal-launch.md): privacy is server-side, so never imply end-to-end encryption or that operators can never access data.
5. **Final CTA:** "Begin your timeline", with honest urgency (another day passes uncaptured) and a visible path to `/pricing`. Quote prices only from the live plans, never hard-coded copy.

## Objections

| Objection | Counter |
| --- | --- |
| Effort: "Can I keep this up?" | Fast capture and one meaningful first action |
| Trust: "Is my private data safe?" | Privacy guarantees beside feature value, not in the footer |
| Value: "Why pay?" | Compounding archive: timeline, resurfacing, media, exports |
| Fit: "Is this another productivity app?" | Life-archive positioning and emotional continuity |

## Visual direction

- The landing page is dark only (owner, 2026-10-29); it does not follow the visitor's colour mode. Keep the dark cinematic identity: ink surfaces, one blue action colour, noise grain, the slow star canvas, the hub-and-spoke section, sparse dividers, generous spacing and readable line lengths. Avoid generic SaaS grids and stacks of cards.
- Motion supports atmosphere and comprehension only (slow stars, subtle reveals, connector lines implying synthesis). Reveals respect reduced motion; the hero star drift deliberately runs regardless (owner, 2026-10-29). Content must be readable before any client script runs.
- Brand placements follow T0043/T0044: `BrandLockup` on light surfaces, `Logo` plus `BrandWordmark` where the ink changes colour.

## Social proof

Use only real, verifiable proof: actual user counts and testimonials from real users with their consent. Never placeholder or invented numbers or quotes; leave the slot out until real proof exists.

## Experiments and metrics

Prefer bold tests over cosmetic ones: hero promise (story-led line vs. job-led "Turn your days into a private life archive"), privacy before vs. after features, CTA `Start Free` vs. `Begin your timeline`. Judge by signup conversion, first-entry completion, day-7 return, resurfacing engagement and later free-to-paid conversion; events and report definitions are in [lean-analytics.md](lean-analytics.md).
