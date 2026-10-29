# Ticket T0044 — Brand marketing surfaces (landing, store listings, checkout)

Type: ui
Created: 2026-10-14 12:40

## Status

_As of 2026-10-29._
- **A1 in progress** on `agent/T0023` (redesigned landing page, synced with `dev`): dark only, hero headline is the tagline. Still open in A1: lockup in header and footer, real screenshots in the feature rows, owner approval of the remaining copy. A2–A5 not started. It applies the brand approved in [T0043](archive/T0043__logo-redesign-and-brand-integration.md) to surfaces outside the app.
- **Brand inputs:**
  - mark F4;
  - Varela Round 400 wordmark (outlined);
  - tagline "Keep your days. See your story.";
  - assets in `design/brand/final/` and `design/brand/export/`.
- **Timing (owner, 2026-10-14):** stage 5 of T0045, after the production beta. Social work moved to T0048 (not in v1). **Screenshots (owner, 2026-10-29):** app coding is complete, so landing and store screenshots come from the current iOS TestFlight build rather than waiting for the beta to end; recapture only screens the beta visibly changes.
- **Depends on other work:**
  - Store listings need the store accounts and listing setup (T0046; Play waits on the D-U-N-S number, KIM K21).
  - Checkout branding needs Cashfree dashboard access (human).
- **Decisions needed:** remaining landing copy (hero body, description meta; owner approves). The June proposals under Decisions. Store screenshot set and framing (A3).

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
- Landing positioning, narrative and guardrails: `docs/landing-strategy.md` (consolidated 2026-10-29 from the June T0023 strategy notes, reconciled with the 2026-10-21 decision).
- Proposed (June T0023 strategy; owner to accept or drop in A1):
  - Replace the four feature-row placeholders (`preview:` in `app/pages/index.vue`) with real screenshots of the post-beta app.
  - Add "Pricing" to the landing nav; add a live-price signal and "Compare plans" beside the final CTA.
  - Add the tribe line under the hero and one Story-hub sentence naming the scattered tools visitors switch from.
  - Add social proof only once real (user count, consented testimonial in the privacy section).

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
  - Copy is Story-led (living personal archive; Habits in the background) per the 2026-10-21 decision, instead of speed.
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
| A1, A2 | Visual mode: Playwright screenshots of the landing page at 390 and 1440 wide (dark only) → `_ops/artifacts/t0044/`. Meta-tag check | Pending |
| A3, A4 | Store console previews (human), screenshots of each listing page | Pending |
| A5 | A sandbox checkout screenshot showing the branding | Pending |

### Development plan

1. A1–A2: landing copy draft → owner approval → implementation → visual check.
2. A3–A4: once store listing access exists (T0046).
3. A5: with the owner in the Cashfree dashboard.
