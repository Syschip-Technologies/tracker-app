# Ticket T0054 — Comparison pages and search basics

Type: ui
Created: 2026-11-13 14:18

## Status

_As of 2026-11-29._ **Built and runtime-checked; the owner's claim check and Search Console remain.** The owner moved everything before launch (2026-11-29).

- **Pages (11):** the `/compare` hub; All My Days vs Day One, Apple Journal and Journey; Day One vs Apple Journal, Journey and Diarium; Day One and Apple Journal alternatives; Is Day One free?; a life-timeline guide. Registry: `lib/marketing/`.
- **Search and AI:** sitemap, canonicals, an index allowlist (sign-in, app and capability links now noindex), per-page meta, structured data, `/llms.txt`.
- **AI crawlers, training ones included, may read the public site:** a reversal of earlier advice, for the owner to confirm.
- **Checked:** render at 1440 and 390 px with no console errors; tracked CTAs; tests pass. Gemini cold read and the completion review (7 findings) are fixed.

**Owner (HUMAN_TO_DO S1–S4):** claim check (A3), Search Console and Bing, the Cloudflare crawler setting.

**Gap:** the beta's objections (T0045) weren't available; revisit the pages after the beta.

Phase 3 (paid search test) is unchanged and gated.

## User Summary

- Someone comparing All My Days with Day One or Apple Journal gets an honest, sourced page that says who should pick which. It offers the 7-day trial after the verdict and again at the end.
- Search engines can find and index the public pages.

## Worker Instructions

### Scope

- **In (owner, 2026-11-29):**
  - **Search basics:** one sitemap of the indexable public pages; canonical production URLs without UTM parameters; per-page titles, descriptions and social text on the default OG image; auth, recovery, native-launch, token and app routes not indexable; previews excluded; Search Console and Bing verification (owner adds the DNS record).
  - **AI search:** answer-first openings, HTML tables, a visible checked date and sources on every page, Article and BreadcrumbList data, `/llms.txt`, and crawlers allowed on the public site.
  - **Pages:** the `/compare` hub (quick answers that recommend rivals honestly); All My Days vs Day One, Apple Journal (as an addition) and Journey; Day One vs Apple Journal, Journey and Diarium, with All My Days only in a labelled panel and a disclosure line; Day One alternatives, Apple Journal alternatives and Day One pricing; one guide, a timeline of your life. All are one reusable pattern with content in the repo.
  - A footer link to Compare and one comparison link on the pricing FAQ.
- **Out:**
  - a header Compare link, a blog or CMS, generic "best journaling apps" roundups, programmatic pages, FAQ or SoftwareApplication rich-result markup, years in URLs, blanket caching;
  - a monthly competitor price re-check (declined, owner 2026-11-29);
  - Phase 3 ads until their gates pass.

### Decisions and dependencies

- **Settled (owner, 2026-11-29):** all pages before launch, replacing the 2026-11-13 staging. URLs are `/compare/<slug>` with a `/compare` hub and `/guides/<slug>`, not under a blog. The landing header is unchanged. The owner's voice is in `docs/voice.md`, without a "why I built this" section.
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
- **Prerequisite:** the owner's writing samples (received 2026-11-29; kept outside the repo). The beta's objections (T0045) were not available when the pages were written; see Status.

### Owners and contracts

- `nuxt.config.ts` `robots` / route rules: indexability. Nothing is indexable by default; production allowlists the public pages; previews stay excluded.
- `lib/marketing/`: the page registry, the competitor fact sheet (`apps.ts`, sources and checked date) and the site identity (`site.ts`, `STORE_LINKS`).
- `app/layouts/landing.vue`: public nav and footer. Footer link only.
- `app/pages/index.vue` and `pricing.vue`: CTA, `TRIAL_DAYS` and price sources; reuse them rather than hard-coding values.
- `app/app.vue`: default OG image.
- `docs/landing-strategy.md`: claims rules (no end-to-end encryption claim; "never only we").

### Acceptance criteria

- [ ] A1: Given production, the sitemap lists exactly the canonical public pages, and every listed page returns 200 with a canonical tag. Private and auth routes are not indexable; previews are not indexable.
- [x] A2: Every page in the registry renders server-side, with its own title, description, checked date and sources (the guide has none to cite). Trial CTAs appear after the verdict on our comparisons, in the labelled panel on the others, and at the end, with tracked placement.
- [ ] A3: The owner has checked every competitor claim against live pages, with the check date recorded.
- [x] A4: The footer links to Compare, and the pricing FAQ links to the comparisons.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1 | Fetch `/sitemap.xml`, robots and each listed URL on the preview build and on production after release; inspect canonical and robots headers | Local (2026-11-29): all 15 sitemap URLs return 200 with a production canonical; unknown slugs 404; previews send `noindex` and robots `Disallow: /`. Nitro's matcher run on the production rules: only the public pages are indexable (login, app, `/u/`, confirm are not). Production robots let Googlebot and Bingbot fetch `/app` and `/u/` to read their `noindex`; other crawlers are disallowed there. Production fetch pending release. |
| A2, A4 | Runtime browser check at 1440 and 390 px: rendered HTML contains content and links, CTAs go to signup with placement, no console errors | Pass (2026-11-29, slot w1): every page renders with no horizontal overflow and no console errors or warnings; CTAs carry the entry and `verdict`/`panel`/`closing`; client navigation keeps the entry and updates title, canonical and JSON-LD. `pnpm test:public-funnel` (with `tests/marketing-pages.test.ts`) passes. |
| A3 | Owner sign-off with dated sources in the page data | Pending (sources and the checked date are in `lib/marketing/apps.ts`) |

### Development plan

1. Done (2026-11-29): search basics, the page pattern and registry, all eleven pages, footer and pricing links, tests and the runtime check.
2. Owner: claim check (A3), Search Console and Bing, Cloudflare crawler setting; production fetch after release (A1).
3. After the beta (T0045): compare its objections with the pages and adjust.
4. Phase 2 review at K29 on Search Console and funnel evidence; Phase 3 only after its gates pass.

**Deferred (latent risk):** previews rely on robots `Disallow: /`, so a preview URL linked somewhere public could still be listed without content. Real exclusion needs access control on previews (a Cloudflare setting; owner decision). Pre-existing, not changed here.
