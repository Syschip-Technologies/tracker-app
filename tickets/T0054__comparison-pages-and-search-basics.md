# Ticket T0054 — Comparison pages and search basics

Type: ui
Created: 2026-11-13 14:18

## Status

_As of 2026-11-13._ **Not started; staged by decision (owner, 2026-11-13; Astra consulted).** SEO here is a cheap side channel, not an engine. The base case is about 12 buyers in 6 months, so there's no content pipeline before launch.

- **Phase 1 (before launch):** search basics, plus `/compare` with two pages, Day One and Apple Journal.
  - Start once the tester beta (T0045) has surfaced its top objections and the copy can answer them.
  - Basics can land earlier; they cost agent time only.
- **Phase 2 (decide at the K29 review, about 4 weeks after launch):** continue only on evidence. That means Search Console impressions for comparison searches, page visits, trials or purchases from the pages, or creators using them.
  - Next would be Journey and LifeCharted, then one guide on remembering your life.
- **Phase 3 (gated):** one capped Google Search test, $100–150 in one country. It runs only when web checkout works and the consent-free counters are live.
  - The counters are still pending: the owner must approve the migration and the privacy-policy line (`docs/landing-strategy.md`).

**Decisions needed:** approval of the consent-free counters (before Phase 3).

Research: `_ops/research/2026-11-13-astra-seo-site-paid-strategy.md`, `2026-11-13-competitor-exports.md`. Plan: `docs/launch-marketing.md` Step 3.

## User Summary

- Someone comparing All My Days with Day One or Apple Journal gets an honest, sourced page that says who should pick which. It offers the 7-day trial after the verdict and again at the end.
- Search engines can find and index the public pages.

## Worker Instructions

### Scope

- **In (Phase 1):**
  - **Search basics:**
    - one sitemap of canonical public pages (`/`, `/pricing`, `/terms`, `/privacy`, `/compare/*`);
    - canonical production URLs without UTM parameters;
    - per-page titles, descriptions and social text, reusing the default OG image;
    - a check that auth, recovery, native-launch, token and app routes are not indexable, and that previews stay excluded;
    - Search Console and Bing verification (owner adds the DNS or meta record).
  - **Pages:**
    - `/compare`: a short hub saying who each alternative suits;
    - `/compare/day-one` and `/compare/apple-journal`, built as one reusable page pattern with server-rendered content kept in the repo;
    - a footer link to Compare, and one comparison link beside the matching pricing or FAQ objection.
- **Out:**
  - a header Compare link or dropdown, unless testers go looking for comparisons;
  - `/blog`, a CMS, roundups, programmatic pages, FAQ or SoftwareApplication rich-result markup (FAQ rich results were retired, and app markup needs real ratings);
  - years in URLs;
  - blanket caching (public layouts seed currency from the request country);
  - Phase 2 pages and Phase 3 ads until their gates pass.

### Decisions and dependencies

- **Settled (owner, 2026-11-13):** staged plan as in Status. URLs are `/compare/<competitor>` with a `/compare` hub, not under a blog. The landing header is unchanged.
- **Settled — page content:**
  - Each page opens with a short verdict on who should choose which app.
  - It then covers differences backed by dated sources: price, privacy, platforms, export and migration.
  - The trial CTA ("7 days, no card", price easy to find) sits after the verdict and at the end. An import-pilot invite on the Day One page is secondary (T0052).
- **Settled — fairness:** `docs/launch-marketing.md` Step 3. Name each rival's real strengths and our gaps, notably no end-to-end encryption. No "only we", no implied affiliation, no import claim. Show a visible "reviewed" date.
- **Settled — writing:**
  - Claude drafts in the owner's voice from their writing samples, with a voice guide and a sourced fact sheet per competitor.
  - Gemini 3.8 Flash (Antigravity CLI) supplies alternate headlines and openings, plus a cold-reader check.
  - The owner checks every claim and does a final edit.
- **Settled — Phase 3 rules:**
  - Target ≤$20 per web annual buyer, ≤₹600 in India.
  - Pause after 3× the target spent with no confirmed purchase, judge sign-ups after 14 days or more, and stop at the cap regardless.
  - Use exact-match keywords. Bid on competitor names but never use their trademark in ad text.
  - Apple Search Ads waits for a live listing.
- **Settled (ui, required):** browser verification — runtime (render, links, CTA targets, no console errors) — developer, 2026-11-13. Visual design follows the landing's shared tokens and components.
- **Prerequisite:** the beta's top objections in their own words (T0045, owner), and the owner's writing samples and "why I built this" lines.

### Owners and contracts

- `nuxt.config.ts` `robots` / route rules: indexability. Production indexes by default; previews must stay excluded.
- `app/layouts/landing.vue`: public nav and footer. Footer link only.
- `app/pages/index.vue` and `pricing.vue`: CTA, `TRIAL_DAYS` and price sources; reuse them rather than hard-coding values.
- `app/app.vue`: default OG image.
- `docs/landing-strategy.md`: claims rules (no end-to-end encryption claim; "never only we").

### Acceptance criteria

- [ ] A1: Given production, the sitemap lists exactly the canonical public pages, and every listed page returns 200 with a canonical tag. Private and auth routes are not indexable; previews are not indexable.
- [ ] A2: `/compare`, `/compare/day-one` and `/compare/apple-journal` render server-side. Each has its own title, description, reviewed date and sources. Trial CTAs appear after the verdict and at the end, with tracked CTA placement.
- [ ] A3: The owner has checked every competitor claim against live pages, with the check date recorded.
- [ ] A4: The footer links to Compare, and one relevant objection on pricing or the FAQ links to its comparison.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1 | Fetch `/sitemap.xml`, robots and each listed URL on the preview build and on production after release; inspect canonical and robots headers | Pending |
| A2, A4 | Runtime browser check at 1440 and 390 px: rendered HTML contains content and links, CTAs go to signup with placement, no console errors | Pending |
| A3 | Owner sign-off with dated sources in the page data | Pending |

### Development plan

1. Search basics (can land before the pages): sitemap, canonicals, indexability audit, per-page meta.
2. Comparison page pattern and the `/compare` hub; footer and objection links.
3. Day One and Apple Journal content from the beta objections and fact sheets; owner review.
4. Phase 2 decision at K29; Phase 3 only after its gates pass.
