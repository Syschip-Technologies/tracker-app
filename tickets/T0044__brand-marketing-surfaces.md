# Ticket T0044 — Brand marketing surfaces (landing, store listings, checkout)

Type: ui
Created: 2026-10-14 12:40

## Status

_As of 2026-11-09._
- **A1 in progress** on `agent/T0023` (second PR to `dev`). Strategy: `docs/landing-strategy.md`.
- **Done in this landing:** dark public-site shell (landing, pricing, legal); new hero; pricing rebuilt on T0051's constants; Terms and Privacy merged; dark auth pages; signup links work on any device.
- **Demo:** Clara fixture (`design/landing/`), cleaned Stocksy photos; accounts `rohit85.mm+demo-archive@` and `+demo-beginning@gmail.com` confirmed on preview (credentials in `_ops/demo/accounts.json`). iPhone shots 1–3 and 7 stills captured Nov 5 on `archive-1105` and ingested (status bar covered); desktop recaptured the same day. Native Life Setup (App Store cut) captured Nov 8 on `rehearsal` (`rohit85.mm+r@`), 8 items, ingested as a 10 s excerpt.
- **Film (owner, 2026-11-05):** `design/video/FILM-PLAN.md` approved: "A year ago today", AI narrator from a free service, ~34 s master (replaces "no voice-over"). One master serves web, social and Google Play; the App Store gets a captures-only re-edit. Next: voice auditions, animatic. Music ≤$20, owner picks.
- **Blocks launch:** the hero and four "capture pending" frames wait on those captures.
- **Owner:** confirm regular prices (₹399/₹2,799 assumed); counsel review of the liability cap (K22).
- **Depends on:** T0046 store accounts (Play waits on D-U-N-S, K21); Cashfree dashboard access.
- **App bug seen in that take:** after the first microphone prompt, iOS recording starts paused at 0:00 until Resume.
- **Decisions needed:** copy deck (Checkpoint 1); counter migration and privacy-policy line; store screenshot framing (A3).

## User Summary

- Bring the landing page, the App Store and Play listings and the Cashfree checkout in line with the new brand.
- Replace the speed-first message ("under 20 seconds") with the Story-led positioning (a living personal archive; settled 2026-10-21).

## Worker Instructions

### Scope

- **In:**
  - `pages/index.vue` and `layouts/landing.vue` (hero, header and footer brand, feature copy order);
  - site description meta;
  - App Store and Play listing assets and text;
  - Cashfree hosted checkout branding;
- **Out:**
  - in-app brand surfaces, email, native icons and splash ([T0043](archive/T0043__logo-redesign-and-brand-integration.md));
  - store signing, builds and submission (T0046);
  - pricing and plan copy;
  - legal pages (T0040).

### Decisions and dependencies

- Settled (owner, 2026-10-14):
  - **Brand:** mark F4 and the Varela Round 400 wordmark.
  - **Tagline:** "Keep your days. See your story."
  - **Approved compositions:**
    - social image `export/og-image.png`;
    - Play feature graphic `export/play-feature.png`;
    - store icon `export/store-icon-512.png`;
    - App Store icon `export/app-icon-1024.png`.
- Settled (owner, 2026-10-14): scope is the landing refresh, store listings and checkout branding. The social kit moved to T0048 (not in v1).
- Settled (developer, 2026-10-14): browser verification is **visual**.
- Settled (owner, 2026-10-29): the ticket stays whole (not split). The landing page is **dark only**. The hero headline is the tagline "Keep your days. See your story.", superseding the working hero line below.
- Settled (owner, 2026-10-21; MRR review, Astra consulted): acquisition copy (landing and store listings) is **Story-led**. It presents a living personal archive ("Remember the life you're living" as the working hero line) and demonstrates a real timeline, then adding today's memory, then rediscovering an older one. Journal is the ongoing value; Habits stays available but in the background. First-run Life Setup ([T0049](T0049__first-run-life-setup.md)) is the in-app counterpart. The owner still approves the final hero copy in A1. This supersedes "daily keeping plus My Story" below where they differ.
- Proposed (Astra, 2026-10-14; owner to confirm in A1/A2):
  - App Store subtitle "Journal & life timeline". The tagline is 31 characters, over Apple's 30-character limit.
  - Lead acquisition copy with daily keeping plus My Story.
  - Don't promise that entries automatically become the timeline; they don't.
  - Keep AI (Life Setup) out of the brand promise.
- Prerequisite: store listing access (T0046, KIM K21; owner: human) for A3/A4. A1 and A2 can proceed meanwhile.
- Prerequisite: Cashfree dashboard access (owner: human) for A5.
- Landing positioning, narrative, proof, demo and measurement: `docs/landing-strategy.md` (rewritten 2026-10-29; it supersedes the June T0023 proposals).
- Settled (owner, 2026-10-29; Astra consulted twice; conversion strategy session):
  - **Offer on the page:** the 7-day trial, no card (T0051). CTAs "Start your free trial"; trial line beside each CTA from `TRIAL_DURATION_DAYS`; the archive promise in the commitment section; prices only on `/pricing`.
  - **Structure:** hero → timeline proof → compressed scattered-tools section → start in minutes (Life Setup) → keep today → rediscover → commitment (privacy, trial, FAQ) → final CTA. Same order at 390px.
  - **Scattered-tools section:** compressed, after the first proof, visually distinctive with small visual chips per tool, a converging chip row on phones.
  - **AI (revised later on 2026-10-29):** the Life Setup demonstration is shown as "speak or type, review before adding" without naming AI on the page; the required disclosure is made at the step in the app and in the web policies. Astra advised disclosing it; owner decided against.
  - **Days into the story:** copy may say "save the moments that matter / save it to your story" on the assumption that T0050 ships before go-live; if it slips, change that copy before launch.
  - **Phones (pending until the apps are in the stores):** on phone widths the primary CTA becomes the platform's store badge, with web signup as a quieter "or continue on the web" link; minimal change (store URLs in one constant, platform picked after mount). Until then the hero says the apps are coming soon.
  - **Photos:** agents source licensed images (no identifiable people) with a provenance manifest; the owner supplies stock images only for gaps the agent lists.
  - **Measurement:** consent-free aggregate counts from existing server requests (no browser beacon, no cookies), chosen over a landing consent banner (reasoning in `docs/landing-strategy.md`); PostHog stays consent-gated. The migration and privacy-policy reconciliation need owner approval.
- Settled (owner, 2026-11-03; Astra consulted): the capture plan keeps owner time to one iPhone session. The session records four sequences (timeline scroll and one memory opened; Life Setup on the empty account, input to review to timeline; a journal day; the anniversary card), anniversary first, with a native screenshot at each stop. Agents cut from it: one promo video of about 28 s (timeline 0–5 s, Life Setup 5–15 s with edited waits disclosed, journal, rediscovery; no habits; never implying the short input built the mature archive), exported as the App Store preview (15–30 s, Apple's dimensions) and as a compressed landing clip for the timeline section; later the playbook's creator walkthrough and hook cuts from the raw sequences. Landing: hero desktop web still with the iPhone crop on phones; Begin, journal and rediscover as iPhone stills (frames adapt to portrait UI, never cropping it). Four store screenshots: timeline, Life Setup review, journal, rediscovery. "Save to My Story" is shown only if T0050 is in the capture build. Android/Play capture is decided when the Play listing unblocks (K21); it needs a fresh seed. Astra advised a separate Life Setup clip in Begin; not taken, since the promo video on the same page already shows it.
- Settled (owner, 2026-11-03; Astra consulted twice; supersedes the FFmpeg-and-owner-voice plan from earlier that day): the promo is a professional, ad-like **launch film**, never a plain screen recording. Remotion (isolated package, outside the app's dependencies) over real captures: iPhone footage in a device frame, restrained camera moves, kinetic type in brand fonts, enlarged real UI elements captured from the same account by Playwright (editorial graphics beside their source, never a fictitious phone UI or unsupported interaction), music, no voice-over. About 30 s: 0–3 s timeline reveal and one emotional line; 3–12 s speak or type, review, first memories (shortened waits disclosed); 12–19 s a journal moment; 19–24 s the anniversary card; 24–30 s narrow privacy line ("We don't sell your data"; never "only you can read it" or encryption claims) and the trial CTA. 16:9 and 9:16 at 1080p, 15–20 s single-hook social cuts; landing gets a separate compressed encode. Separate cuts: **App Store** 25–28 s, iPhone recordings only (cuts, fades, captions, music; no frame, zooms, rebuilt layers or desktop), 886×1920, owner uploads from their Mac; **Play** later from Android footage, without promotional CTAs. No owner voice-over; creators get the clean raw sequences and a music-free version. Music budget $20 or less: agents shortlist instrumentals (Pixabay, free; AudioJungle Music Standard, one paid track; covers web and YouTube use of one end product, not broadcast-style paid ads, which would need an upgrade), the owner picks by ear, provenance kept. Capture device iPhone 12 (6.1"); store screenshots are composited into the branded frame at the required 6.9"/6.5" size. Render at 1080p, 30 fps, one worker, with the dev server stopped.
- Settled (owner, 2026-11-03; Astra consulted on the prep plan): Nov 8 is a footage swap into an approved edit. Two throwaway rehearsal identities (`rehearsal-empty` for the native Life Setup test, `rehearsal-archive` seeded with the fixture via the seeder's `--login`) keep the final accounts untouched; the final archive is seeded on 7 Nov (New York) and nothing opens its Home before recording, because Home picks and freezes the day's card and penalises recently shown items. The Remotion project lives in `design/video/` (own pnpm lockfile, excluded from app lint and typecheck; footage and renders in `_ops/video/`, outside Git). Every shot has a capture-day source and a rehearsal stand-in; `render.mjs --final` refuses stand-ins. Web captures come from the deployed preview (a production build; the dev server adds dev-only controls), scrolls as real frame-by-frame recordings. Owner kit: `design/video/capture/CAPTURE-KIT.md`. Owner: native test this week, music pick, animatic approval, Nov 8 session.
- Settled (owner, 2026-11-04, Astra consulted): the film's Life Setup shot is the browser phone shell (`?mobileShell=1`, 390 @3x) on `beginning`, typed by `design/video/capture/life-setup-capture.mjs` with the month-explicit script (the native test showed year-only dates leave phases undated; K34); it records Chrome screencast frames, refuses to add a draft with warnings (one retry was needed: an extra undated phase) and discards it. The App Store cut keeps a native Life Setup beat (`appStoreLifeSetup`, optional owner shot on `rehearsal-empty`, now Pro). Browser captures remain stand-ins everywhere else.
- Settled (owner, 2026-11-05): the Nov 4 window passed without the phone session, so the archive moved to a fresh account `archive-1105` seeded for Thu Nov 5 (journal offsets shifted a day to keep the same dates; the Thursday soup night moved to Wed 28 Oct, off the protected 1-week date). The old `archive` account is unused.
- Settled (owner, 2026-11-05): the film's Life Setup shows the Record path, not typing: `life-setup-capture.mjs --record` plays a synthetic narration of the same script into Chrome's fake microphone, so the app records and processes real audio (clean 9/9 draft on `rehearsal-empty`, not added, account still empty). Cut 8.6 s; the typed take stays as a fallback.
- Settled (owner, 2026-11-04): capture moved to Nov 4, to finish the phone work before the rough-cut feedback. The fixture's recent journal offsets were retimed for a Wednesday capture (Halloween stays Sat 31 Oct, Sunday dinner on a Sunday). The agent seeded both final accounts and opened archive Home on the capture day itself (the card is the 1-year one, so the phone sees the same frozen card); the native test on `rehearsal-empty` runs first in the same session. Missing the NY day means a fresh archive account.
- Settled (developer, 2026-10-29): two fictional demo accounts on preview, both on paid Pro through the development override (no trial chrome in captures): an empty one for recording Life Setup, an established archive. The seeder replays a fixture through normal APIs (dry-run by default, preview by default, manifest of created IDs). The internal TestFlight build uses preview, so capture needs no production step; a production App Review account (T0046) is a later, separately approved replay.
- Dependency: T0050 (save a journal moment to My Story) is not required; the "Save to My Story" moment appears on the page only once it ships.
- **Checkpoints (human):**
  1. Copy deck: approved by owner delegation on 2026-10-29 and implemented with placeholders (hero, sections, FAQ, description meta). Fixture and photos follow the agreed demo plan.
  2. Numbered native shot list on seeded preview accounts (agent prepares and rehearses) → owner captures in TestFlight.
  3. Finished page with 390/768/1440 evidence and claim checks → owner signs off. Measurement migration and privacy-policy line are approved separately.
- Known in-app copy issue for a separate ticket: the first-run step "You review before anything is saved" (`app/pages/app/welcome.vue`) is broader than true; capture text is stored through the ingestion API before the commit.

### Demo persona and photo set (owner brief, 2026-11-02)

Real people, from one model-released paid stock set the owner buys and clears. The events adapt to what the set contains; nothing below is a hard requirement.

**Chosen set (owner, 2026-11-02):** `design/landing/photos/persona1/` (root checkout), one Stocksy family series of the woman in the in-app example cards ("Joseph ❤️ Clara"), so the persona is **Clara**, US (Florida), and the demo archive continues the examples' story. The files there are watermarked comps up to 1200 px. Stocksy could not supply the originals and licensed the owner to remove the watermark (owner, 2026-11-02), so cleaned versions (16 px credit strip trimmed) are in `persona1-clean/`, with the method in `persona1-clean/method/dewm3.py`; the eight in-app example images in `public/examples/` were replaced with cleaned versions on 2026-11-03. Prefer licensed full-resolution files if Stocksy later supplies them, especially for anything shown above about 1200 px. The hospital photo is left out of marketing.

- **Persona:** one person in their mid-to-late twenties; the life spans school to now in **3 phases** (for example studies, first job and city, life together now).
- **Archive size:** **9–12 Story items**, readable in two screens of the timeline:
  - 3 items with the same people from the set (ideally a graduation, a trip and a home gathering, within about three years);
  - 5–7 with scene or object photos (places, food, a pet, keys, a ticket);
  - 1–2 milestones without a photo.
- **Recency:** the trip sits exactly one year before capture day, so it is the "one year ago" card.
- **Around it:** about two weeks of short journal entries, two or three with a photo; two habits.

**What to look for in the set (keep in mind):**
- The same 1–3 people across two or three situations. Search for "series" or "same model" and stay with one photographer or agency.
- Per situation: one landscape frame that also crops to 4:5, one or two candids, and one detail shot without faces (diploma, boarding pass, keys, cake).
- Candid and warm like the in-app example cards; natural light; little posing; no heavy filters.
- Ages about 24–32 and ordinary places; a trip destination recognisable from its scenery.
- Avoid: visible brands, logos, readable signs or school names; drinking as the focus; children's faces.
- At least 2000 px on the long edge.
- A missing situation is fine: that memory takes a scene photo or becomes a milestone.

### Owners and contracts

- **Landing:** `app/pages/index.vue` (the T0023 redesign on `agent/T0023` renders its own header and footer with `layout: false`; on `dev` the older page still says "built for speed… under 20 seconds") and `app/layouts/landing.vue` (live-text brand name next to `Logo`). For brand placements, use `BrandLockup` (light surfaces; served from `public/brand/lockup-horizontal.svg`) or `Logo` plus `BrandWordmark` where the ink must change colour, for example in dark mode. Both come from T0043, and `pnpm brand:assets` regenerates their files.
- **Meta:** `app/app.vue` `useSeoMeta` `description`. T0043 owns `og:image`.
- **Brand assets:** `design/brand/`.
  - New compositions (store screenshots frame) are added to `gen_kit.py` and rendered by `build_assets.py` (`pnpm brand:assets`), not hand-made, so they stay reproducible.
  - Rule from T0043: never put the full-colour mark on the brand blue. Use a pale sky tint or white.
- **Checkout:** the Cashfree dashboard (logo, brand colour `#155DFC`, display name, statement descriptor `ALLMYDAYS`), per Keep-in-mind K12 and T0041.

### Acceptance criteria

- [ ] A1: **Landing page.**
  - Header and footer use the lockup; the hero carries the tagline.
  - Copy is Story-led (living personal archive; Habits in the background) per the 2026-10-21 decision, instead of speed, following the 2026-10-29 structure; trial wording, no Free plan anywhere.
  - Every placeholder is replaced by real captures of the demo account; 390px reads fully (Sign in reachable, nothing clipped); initial mobile transfer about 1 MB excluding deferred video.
  - Dark only (owner, 2026-10-29); the page holds whatever the visitor's colour mode.
  - Copy drafts are approved by the owner before landing.
- [ ] A2: The site description meta matches the new positioning and is owner-approved.
- [ ] A3: **App Store listing.**
  - Icon `app-icon-1024.png`;
  - subtitle and description;
  - screenshots in a branded frame generated from `gen_kit.py`, at the sizes the store listings require (T0046).
- [ ] A4: **Play listing.** Icon `store-icon-512.png`, feature graphic `play-feature.png`, short and full description, and screenshots.
- [ ] A5: **Cashfree hosted checkout** shows the logo, brand colour, display name and statement descriptor. K12 is resolved in `tickets/README.md`.

  Each is generated from the masters into `design/brand/export/`.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1, A2 | Visual mode: Playwright screenshots of the landing page at 390, 768 and 1440 wide (dark only) → `_ops/artifacts/t0044/`; transfer size; claim checks against code and the playbook's never-claim list. Meta-tag check | Pending |
| A3, A4 | Store console previews (human), screenshots of each listing page | Pending |
| A5 | A sandbox checkout screenshot showing the branding | Pending |

### Development plan

1. A1–A2: after root `dev` lands and w2 syncs: prep pack → Checkpoint 1 → seeder (`scripts/demo-seed.mjs`, fixture in `design/landing/`), dev Pro route, capture script → seed preview + rehearse → Checkpoint 2 (TestFlight capture) → page implementation and consent-free counters → visual check → Checkpoint 3. Timing follows the playbook calendar (demo recording Nov 3–9, final screenshots Nov 24–30).
2. A3–A4: once store listing access exists (T0046).
3. A5: with the owner in the Cashfree dashboard.
