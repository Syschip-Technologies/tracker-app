# Ticket T0054 — Comparison pages and search basics

Type: ui
Created: 2026-11-13 14:18

## Status

_As of 2026-12-03._ **Redesigned to the owner's references; claims checked (S1a), two left for the owner.**

- **Pages (11)**, registry `lib/marketing/`: marketing pages, truthful but written to convert (owner, 2026-11-29).
- **Look:** split hero with both app icons and a VS disc; a wide glass table, one shade, each app's icon (`brands.ts`, one tile via `MarketingAppIcon`; Apple Journal a generic symbol we drew, per Apple's trademark rules). Hub: four landing-style sections of cards.
- **Tables:** short answers (tests cap 44 characters), names pinned while scrolling; no notes or source list, one line on the gathered date and non-affiliation (owner, 2026-12-02).
- **Our comparisons:** answer and "Start my story", table (eight reader questions, features only one app has highlighted; no encryption, export or import rows; apps assumed live), FAQ put in All My Days' favour, trial, "Where All My Days is stronger", switching section, FAQ, closing.
- **Pages about other apps:** answer, quick pick, table, one labelled panel.
- **Checked:** 9 page tests; no overflow at 1440, 820 and 360 px.

**Owner (HUMAN_TO_DO S1–S4):** the claim check's two open items, Search Console and Bing, the Cloudflare crawler setting.

**Gap:** revisit after the beta's objections (T0045). Paid search stays gated.

## User Summary

- Someone comparing All My Days with Day One or Apple Journal sees at once what All My Days does differently, can start the 7-day trial from the first screen, and finds a sourced side-by-side table that states the trade-offs where they matter.
- The site header's Compare menu reaches every comparison.
- Search engines can find and index the public pages.

## Worker Instructions

### Scope

- **In (owner, 2026-11-29):**
  - **Search basics:** one sitemap of the indexable public pages; canonical production URLs without UTM parameters; per-page titles, descriptions and social text on the default OG image; auth, recovery, native-launch, token and app routes not indexable; previews excluded; Search Console and Bing verification (owner adds the DNS record).
  - **AI search:** answer-first openings, HTML tables, a visible checked date and sources on every page, Article and BreadcrumbList data, `/llms.txt`, and crawlers allowed on the public site.
  - **Pages:** the `/compare` hub (every page as a card, our comparisons first); All My Days vs Day One, Apple Journal (as an addition) and Journey; Day One vs Apple Journal, Journey and Diarium, with All My Days only in a labelled panel and a disclosure line; Day One alternatives, Apple Journal alternatives and Day One pricing; one guide, a timeline of your life. All are one reusable pattern with content in the repo.
  - A Compare menu in the site header beside Pricing (owner, 2026-11-29), a footer link to Compare and one comparison link on the pricing FAQ.
- **Out:**
  - a blog or CMS, generic "best journaling apps" roundups, programmatic pages, FAQ or SoftwareApplication rich-result markup, years in URLs, blanket caching;
  - a monthly competitor price re-check (declined, owner 2026-11-29);
  - Phase 3 ads until their gates pass.

### Decisions and dependencies

- **Settled (owner, 2026-11-29):** all pages before launch, replacing the 2026-11-13 staging. URLs are `/compare/<slug>` with a `/compare` hub and `/guides/<slug>`, not under a blog. The header gains a Compare menu; on phones the header keeps its one action (owner, 2026-11-11) and Compare stays in the footer and on every comparison page. The owner's voice is in `docs/voice.md`, without a "why I built this" section.
- **Settled — page content (owner, 2026-11-29: marketing pages, truthful, written to convert; structure with Astra):**
  - Our comparisons open with what All My Days does, "Start my story" (7-day trial on the web, no card) and the product. Then a table of short answers whose rows are the reader's questions, All My Days first, the trial again and one short switching section (owner, 2026-11-30: brief and scannable, centred column); the closing repeats the trial with what happens after it. An import-pilot invite on the Day One page is secondary (T0052).
  - Pages about other apps answer their own question (verdict or reason table first), then one labelled All My Days panel after the table, their only pitch.
  - Differences are backed by dated sources: price, privacy, platforms, export and migration.
- **Settled — truthful:** `docs/launch-marketing.md` Step 3. No essays on rivals' strengths, but no end-to-end encryption, apps coming soon and no import stay in the table rows or beside switching (test-guarded). No "only we", no implied affiliation, no import claim. Show a visible "reviewed" date.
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
- **Prerequisite:** the owner's writing samples (received 2026-11-29; kept outside the repo). The beta's objections (T0045) were not available when the pages were written; see Status.

### Owners and contracts

- `nuxt.config.ts` `robots` / route rules: indexability. Nothing is indexable by default; production allowlists the public pages; previews stay excluded.
- `lib/marketing/`: the page registry, the competitor fact sheet (`apps.ts`, sources and checked date; sources are kept for checking, not shown), each app's colours and icon (`brands.ts`) and the site identity (`site.ts`, `STORE_LINKS`).
- `app/layouts/landing.vue`: public nav and footer; the Compare menu is `LandingCompareMenu.vue` over `lib/marketing/nav.ts`.
- `app/pages/index.vue` and `pricing.vue`: CTA, `TRIAL_DAYS` and price sources; reuse them rather than hard-coding values.
- `app/app.vue`: default OG image.
- `docs/landing-strategy.md`: claims rules (no end-to-end encryption claim; "never only we").

### Acceptance criteria

- [ ] A1: Given production, the sitemap lists exactly the canonical public pages, and every listed page returns 200 with a canonical tag. Private and auth routes are not indexable; previews are not indexable.
- [x] A2: Every page in the registry renders server-side, with its own title, description, checked date and sources (the guide has none to cite). Trial CTAs appear in the opening, after the table and at the end on our comparisons, and only in the labelled panel on the others, with tracked placement (`hero`, `table`, `panel`, `closing`).
- [ ] A3: The owner has checked every competitor claim against live pages, with the check date recorded.
- [x] A4: The header's Compare menu (desktop and tablet) and the footer link to the comparisons, and the pricing FAQ links to them.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1 | Fetch `/sitemap.xml`, robots and each listed URL on the preview build and on production after release; inspect canonical and robots headers | Local (2026-11-29): all 15 sitemap URLs return 200 with a production canonical; unknown slugs 404; previews send `noindex` and robots `Disallow: /`. Nitro's matcher run on the production rules: only the public pages are indexable (login, app, `/u/`, confirm are not). Production robots let Googlebot and Bingbot fetch `/app` and `/u/` to read their `noindex`; other crawlers are disallowed there. Production fetch pending release. |
| A2, A4 | Runtime browser check at 1440 and 390 px: rendered HTML contains content and links, CTAs go to signup with placement, no console errors | Pass (2026-11-29, slot w1, after the conversion redesign): all 13 public pages return 200 server-side with the intended structure (3 trial CTAs on our comparisons, 1 panel and no closing on the others); no horizontal overflow at 1440, 1024, 820 and 390 px; the nav fits from 721 px up (home-page section links give way at ≤960 px); the Compare menu opens on click and hover, stays open when clicked, closes on Escape (focus returns), outside click and navigation; 0 console errors. `pnpm test:public-funnel` (12 tests, with `tests/marketing-pages.test.ts`) passes. |
| A3 | Owner sign-off with dated sources in the page data | Pending (sources and the checked date are in `lib/marketing/apps.ts`) |

### Development plan

1. Done (2026-11-29): search basics, the page pattern and registry, all eleven pages, footer and pricing links, tests and the runtime check; then the conversion redesign and the header Compare menu (owner, same day).
2. Owner: claim check (A3), Search Console and Bing, Cloudflare crawler setting; production fetch after release (A1).
3. After the beta (T0045): compare its objections with the pages and adjust.
4. Phase 2 review at K29 on Search Console and funnel evidence; Phase 3 only after its gates pass.

**Deferred (latent risk):** previews rely on robots `Disallow: /`, so a preview URL linked somewhere public could still be listed without content. Real exclusion needs access control on previews (a Cloudflare setting; owner decision). Pre-existing, not changed here.
