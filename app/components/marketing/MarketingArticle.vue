<script setup lang="ts">
import { TRIAL_DURATION_DAYS } from '~~/lib/domain/billing'
import { formatCheckedDate, OURS } from '~~/lib/marketing/apps'
import { BRANDS, brandNamed } from '~~/lib/marketing/brands'
import { contentPageById } from '~~/lib/marketing/pages'
import { LANDING_MEDIA_AVAILABLE, SITE_NAME, SITE_ORIGIN, STORY_SCREENSHOT, siteUrl } from '~~/lib/marketing/site'
import type { ContentPage } from '~~/lib/marketing/types'
import { LEGAL_COMPANY } from '~/utils/legal'

// Invariants: one layout for every comparison and guide page (lib/marketing/pages.ts), built for a reader deciding
// (owner, 2026-11-30; look from the owner's references, 2026-12-02):
// - The opening answers (no "checked" line: the date is under the table, owner 2026-12-03). A page about two apps
//   (`matchup`) opens split between their colours, with each app's icon (MarketingAppIcon) centred above its name and a
//   VS disc between them as the title; the disc sits on the split at every width, and icon and name
//   are sized together, with each name on one line. Other pages open on their app's glow.
// - After the opening every part is its own band, as the landing's sections, grounds alternating (owner, 2026-12-03):
//   the table (MarketingTable, a wide glass card with one line under it on when its details were gathered and who we
//   aren't affiliated with; no source list, owner 2026-12-02), each section under a heading smaller than the opening's
//   title, the FAQ, related pages and the closing. Text reads in one centred column, briefly.
// - Our own comparisons offer "Try All My Days free" (the web trial, no card; owner, 2026-12-03: a label that names
//   the product) in the opening, in the table's last row and in the closing, and "Where All My Days is stronger" as
//   a few ticked lines beside the product. No end-to-end encryption is answered in the FAQ (content:
//   lib/marketing/content/ours.ts).
// - Pages about other apps answer their own question; All My Days appears only in the labelled panel, with no
//   closing call to action.
// Each signup link names this page and its placement (lib/domain/publicFunnel.ts).
const props = defineProps<{ page: ContentPage }>()
const page = props.page
const ours = page.kind === 'ours'
const guide = page.kind === 'guide'
// Our comparisons and guides offer the trial in the opening; pages about other apps keep it to their panel.
const offersTrial = ours || guide

const { signupLink } = usePublicFunnel()
const trialNote = `${TRIAL_DURATION_DAYS}-day free trial on the web. No card needed.`
const reviewedLabel = formatCheckedDate(page.reviewed)

const matchup = page.matchup?.map(id => BRANDS[id])
const lead = matchup?.[0] ?? BRANDS[page.brand ?? 'all-my-days']
const second = matchup?.[1] ?? lead
const tones = {
  '--hue-a': lead.hue,
  '--deep-a': lead.deep,
  '--hue-b': second.hue,
  '--deep-b': second.deep,
  '--vs-longest': Math.max(lead.name.length, second.name.length)
}

// The one line under the table: when its details were gathered, and that we aren't affiliated with the apps named.
const named = [
  ...(page.matchup ?? []).map(id => BRANDS[id]),
  ...(page.brand ? [BRANDS[page.brand]] : []),
  ...(page.covers ?? []).map(id => BRANDS[id]),
  ...(page.table?.columns.flatMap(name => brandNamed(name) ?? []) ?? [])
].filter(brand => brand !== BRANDS['all-my-days'])
const companies = [...new Set(named.map(brand => brand.company ?? brand.name))]
const listOr = (items: string[]) => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} or ${items.at(-1)}`
const source = !ours && new Set(named).size === 1 ? `${named[0]!.name} publishes` : 'each app publishes'
const basis = companies.length
  ? `Based on details ${source}, gathered ${reviewedLabel}. All My Days isn't affiliated with ${listOr(companies)}.`
  : undefined

const related = page.related.flatMap(id => contentPageById(id) ?? [])
const inviteHref = page.invite ? `mailto:${LEGAL_COMPANY.email}?subject=${encodeURIComponent(page.invite.subject)}` : ''
const tableId = 'at-a-glance'

// Structured data names what the page is (an article by All My Days, dated) and where it sits.
const url = siteUrl(page.path)
const organization = { '@type': 'Organization', 'name': SITE_NAME, 'url': `${SITE_ORIGIN}/`, 'logo': `${SITE_ORIGIN}/icon-512.png` }
const crumbs = [
  { name: SITE_NAME, item: `${SITE_ORIGIN}/` },
  ...(page.path.startsWith('/compare/') ? [{ name: 'Compare', item: siteUrl('/compare') }] : []),
  { name: page.label, item: url }
]
usePublicPageSeo({
  path: page.path,
  title: page.seoTitle,
  description: page.description,
  ogType: 'article',
  jsonLd: [
    {
      '@context': 'https://schema.org',
      '@type': 'Article',
      'headline': page.seoTitle,
      'description': page.description,
      'url': url,
      'mainEntityOfPage': url,
      'datePublished': page.reviewed,
      'dateModified': page.reviewed,
      ...(LANDING_MEDIA_AVAILABLE ? { image: siteUrl(STORY_SCREENSHOT.src) } : {}),
      'author': organization,
      'publisher': organization
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      'itemListElement': crumbs.map((crumb, index) => ({ '@type': 'ListItem', 'position': index + 1, ...crumb }))
    }
  ]
})
</script>

<template>
  <main class="article" :class="`article-${page.kind}`" :style="tones">
    <header class="article-head" :class="{ 'is-matchup': matchup }">
      <h1 v-if="matchup" class="vs-title">
        <span class="vs-name"><MarketingAppIcon :brand="matchup[0]!" class="vs-icon" />{{ matchup[0]!.name }}</span>
        <span class="vs-disc"><span> vs </span></span>
        <span class="vs-name"><MarketingAppIcon :brand="matchup[1]!" class="vs-icon" />{{ matchup[1]!.name }}</span>
      </h1>
      <h1 v-else class="title article-title">{{ page.title }} <span class="accent">{{ page.accent }}</span></h1>
      <div class="article-answer">
        <p v-for="text in page.answer" :key="text"><MarketingRich :text="text" /></p>
      </div>
      <div v-if="page.table || offersTrial" class="head-cta">
        <div class="cta-actions">
          <a v-if="guide && page.example" href="#example" class="btn-glass">See an example</a>
          <a v-else-if="page.table" :href="`#${tableId}`" class="btn-glass">See the comparison</a>
          <NuxtLink v-if="offersTrial" :to="signupLink(page.id, 'hero')" class="btn-solid">{{ page.action ?? 'Try All My Days free' }}</NuxtLink>
        </div>
        <p v-if="offersTrial" class="fine">{{ trialNote }}</p>
      </div>
    </header>

    <!-- Every part after the opening is its own band, as the landing's sections (owner, 2026-12-03). -->
    <div class="bands">
      <div v-if="page.example?.after === 'opening'" class="band">
        <div class="col"><MarketingExample id="example" :example="page.example" /></div>
      </div>

      <div v-if="page.verdict" class="band">
        <section class="col" aria-labelledby="verdict">
          <h2 id="verdict" class="title band-title">{{ page.verdict.title }}</h2>
          <div class="verdict-grid">
            <div v-for="pick in page.verdict.picks" :key="pick.name" class="verdict-card">
              <h3 class="verdict-name">{{ pick.name }}</h3>
              <ul class="verdict-points">
                <li v-for="point in pick.points" :key="point">
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" /></svg>
                  <span><MarketingRich :text="point" /></span>
                </li>
              </ul>
            </div>
          </div>
        </section>
      </div>

      <div v-if="page.table && !page.table.after" class="band">
        <MarketingTable :id="tableId" :table="page.table" :basis="basis" :signup="ours ? signupLink(page.id, 'table') : undefined" />
      </div>

      <div v-if="page.strengths" class="band">
        <section class="strengths" aria-labelledby="strengths">
          <div class="strengths-text">
            <h2 id="strengths" class="strengths-title">Where All My Days is stronger</h2>
            <ul class="strengths-list">
              <li v-for="text in page.strengths" :key="text">
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" /></svg>
                <span><MarketingRich :text="text" /></span>
              </li>
            </ul>
          </div>
          <figure v-if="LANDING_MEDIA_AVAILABLE" class="strengths-figure">
            <img :src="STORY_SCREENSHOT.src" :alt="STORY_SCREENSHOT.alt" :width="STORY_SCREENSHOT.width" :height="STORY_SCREENSHOT.height" loading="lazy" decoding="async">
          </figure>
        </section>
      </div>

      <div v-if="page.example?.after === 'table'" class="band">
        <div class="col"><MarketingExample id="example" :example="page.example" /></div>
      </div>
      <div v-if="page.panel?.after === 'table'" class="band">
        <MarketingPanel :page="page" />
      </div>

      <template v-for="section in page.sections" :key="section.id">
        <section :id="section.id" class="band article-section" :aria-labelledby="`${section.id}-title`">
          <div class="col">
            <h2 :id="`${section.id}-title`" class="title band-title">{{ section.title }}</h2>
            <div class="section-body">
              <template v-for="(block, index) in section.blocks" :key="index">
                <p v-if="'p' in block"><MarketingRich :text="block.p" /></p>
                <ul v-else-if="'list' in block" class="article-list">
                  <li v-for="item in block.list" :key="item"><MarketingRich :text="item" /></li>
                </ul>
                <ul v-else-if="'ticks' in block" class="article-ticks">
                  <li v-for="item in block.ticks" :key="item">
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" /></svg>
                    <span><MarketingRich :text="item" /></span>
                  </li>
                </ul>
                <div v-else-if="'chips' in block" class="article-chips">
                  <p v-if="block.label" class="chips-label">{{ block.label }}</p>
                  <ul>
                    <li v-for="item in block.chips" :key="item">{{ item }}</li>
                  </ul>
                </div>
                <ol v-else class="article-steps">
                  <li v-for="step in block.steps" :key="step.title">
                    <p class="step-title">{{ step.title }}</p>
                    <p><MarketingRich :text="step.text" /></p>
                  </li>
                </ol>
              </template>
              <p v-if="page.invite?.after === section.id" class="article-invite">
                <MarketingRich :text="page.invite.text" />
                <a :href="inviteHref" class="invite-action">{{ page.invite.label }}</a>
              </p>
            </div>
            <MarketingTable v-if="page.table?.after === section.id" :id="tableId" :table="page.table" :basis="basis" />
            <MarketingExample v-if="page.example?.after === section.id" id="example" :example="page.example" />
            <figure v-if="LANDING_MEDIA_AVAILABLE && page.figure?.after === section.id" class="article-figure">
              <LandingLaptop>
                <img :src="STORY_SCREENSHOT.src" :alt="STORY_SCREENSHOT.alt" :width="STORY_SCREENSHOT.width" :height="STORY_SCREENSHOT.height" loading="lazy" decoding="async">
              </LandingLaptop>
              <figcaption class="fine">{{ page.figure.caption }}</figcaption>
            </figure>
          </div>
        </section>
        <div v-if="page.panel?.after === section.id" class="band">
          <MarketingPanel :page="page" />
        </div>
      </template>

      <section class="band" aria-labelledby="faq">
        <div class="col">
          <h2 id="faq" class="title band-title">Questions, <span class="accent">answered.</span></h2>
          <div class="faq-list">
            <details v-for="item in page.faqs" :key="item.q">
              <summary>{{ item.q }}</summary>
              <p><MarketingRich :text="item.a" /></p>
            </details>
          </div>
        </div>
      </section>

      <nav class="band article-related" aria-labelledby="related">
        <div class="col">
          <h2 id="related" class="related-title">Related</h2>
          <ul class="related-list">
            <li v-for="item in related" :key="item.id">
              <NuxtLink :to="item.path">{{ item.label }}</NuxtLink>
              <span>{{ item.summary }}</span>
            </li>
          </ul>
          <NuxtLink to="/compare" class="btn-outline related-all">All comparisons and guides</NuxtLink>
        </div>
      </nav>

      <section v-if="page.closing" class="band closing">
        <h2 class="closing-title">{{ page.closing.title }}<br><span class="accent">{{ page.closing.accent }}</span></h2>
        <p class="fine closing-fine">{{ OURS.afterTrial }}</p>
        <div class="closing-actions">
          <NuxtLink :to="signupLink(page.id, 'closing')" class="btn-solid">Try All My Days free</NuxtLink>
          <NuxtLink to="/" class="btn-quiet">See how it works</NuxtLink>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
/* One centred column (--col) carries the reading text; the table and "Where All My Days is stronger" break out of
   it to a wider band, centred on it (container units, measured on each .band). */
.article {
  --col: 760px;
}

.col {
  width: 100%;
  max-width: var(--col);
  margin-inline: auto;
}

/* The opening. Without a matchup: the page's app glows from the top. */
.article-head {
  position: relative;
  isolation: isolate;
  overflow: clip;
  padding: clamp(120px, 14vw, 168px) var(--lp-gutter) clamp(80px, 10vw, 120px);
  background:
    radial-gradient(70% 60% at 50% 0%, color-mix(in srgb, var(--hue-a) 24%, transparent), transparent 70%),
    var(--lp-bg);
  text-align: center;
}

/* With a matchup: the right side is the second app's dark tone with its glow; the first app's half is the title's
   ::before, so the split always passes through the VS disc. ::after lights the first half and fades the foot into
   the page. */
.is-matchup {
  background:
    radial-gradient(60% 80% at 92% 100%, color-mix(in srgb, var(--hue-b) 30%, transparent), transparent 70%),
    color-mix(in srgb, var(--deep-b) 24%, #0b0b0e);
  color: #fff;
}

.is-matchup::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background:
    linear-gradient(to top, var(--lp-bg), transparent 140px),
    radial-gradient(48% 70% at 6% 0%, color-mix(in srgb, var(--hue-a) 42%, transparent), transparent 70%);
  pointer-events: none;
}

.article-title {
  font-size: clamp(34px, 4.6vw, 56px);
  text-wrap: balance;
}

/* The title on one line, the promise under it. */
.article-title .accent {
  display: block;
}

/* Each icon sits above its single-line name; the disc stays on the split between both columns. */
.vs-title {
  position: relative;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: clamp(14px, 2vw, 28px);
  color: #fff;
  font-family: var(--lp-display);
  font-size: clamp(36px, calc((min(100vw, 1240px) - 2 * var(--lp-gutter) - 56px) / (var(--vs-longest) * 1.04 + 2.74)), 88px);
  font-weight: 600;
  letter-spacing: -0.035em;
  line-height: 1.05;
}

.vs-title::before {
  --slant: 16vh;
  content: '';
  position: absolute;
  inset: -100vh calc(50% - var(--slant)) -100vh -100vw;
  z-index: -2;
  background: linear-gradient(160deg, color-mix(in srgb, var(--hue-a) 55%, var(--deep-a)), var(--deep-a) 45%);
  clip-path: polygon(0 0, 100% 0, calc(100% - 2 * var(--slant)) 100%, 0 100%);
}

.vs-name {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 0.24em;
  white-space: nowrap;
}

.vs-icon {
  --icon: 0.7em;
}

.vs-name:first-child {
  justify-self: end;
}

.vs-name:last-child {
  justify-self: start;
}

.vs-disc {
  display: grid;
  place-items: center;
  width: 0.86em;
  aspect-ratio: 1;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, #f59a5f, #e0631f 72%);
  color: #1c0d04;
  box-shadow: 0 0 0 0.09em rgba(240, 138, 75, 0.24), 0 0.12em 0.5em rgba(207, 79, 20, 0.45);
}

.vs-disc span {
  font-size: 0.3em;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.article-answer {
  max-width: 60ch;
  margin: 28px auto 0;
  color: var(--lp-t1);
  font-size: clamp(18px, 1.5vw, 20px);
  line-height: 1.6;
  text-wrap: pretty;
}

.is-matchup .article-answer {
  color: rgba(255, 255, 255, 0.9);
}

.article-answer p + p {
  margin-top: 12px;
  color: var(--lp-t2);
}

.head-cta {
  display: grid;
  justify-items: center;
  gap: 12px;
  margin-top: 36px;
}

.is-matchup .head-cta .fine {
  color: rgba(255, 255, 255, 0.72);
}

.cta-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 10px;
}

/* The secondary action on the opening: glass over either colour. */
.btn-glass {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 12px 24px;
  border: 1px solid rgba(255, 255, 255, 0.26);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  font-family: var(--lp-display);
  font-size: 16px;
  font-weight: 500;
  white-space: nowrap;
  transition: background 0.2s, border-color 0.2s;
}

.btn-glass:hover {
  border-color: rgba(255, 255, 255, 0.4);
  background: rgba(255, 255, 255, 0.14);
}

/* The landing's sections: each part a band, the grounds alternating. Counted from the end, so the last band is
   always the second ground and the footer (footerTone 'a') follows it, whichever parts a page has. */
.bands {
  color: var(--lp-t2);
  font-size: 17px;
  line-height: 1.7;
}

.band {
  container-type: inline-size;
  padding: clamp(72px, 9vw, 120px) var(--lp-gutter);
  background: var(--lp-bg);
  scroll-margin-top: 40px;
}

.band:nth-last-child(odd) {
  background: var(--lp-bg-2);
}

.band > :first-child,
.band .col > :first-child {
  margin-top: 0;
}

/* The closing keeps the landing's taller ground. */
.band.closing {
  padding-block: clamp(120px, 16vw, 200px);
}

/* A part's heading: the landing's, smaller than the opening's title, in the headings' colour (the band's text is
   the body's muted colour). */
.band-title,
.closing-title {
  color: var(--lp-t1);
}

.band-title {
  font-size: clamp(28px, 3.2vw, 40px);
}

.band-title + * {
  margin-top: clamp(28px, 4vw, 40px);
}

.verdict-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: 16px;
}

.verdict-card {
  padding: clamp(20px, 3vw, 26px);
  border: 1px solid var(--lp-line-2);
  border-radius: 20px;
  background: var(--lp-surface);
}

.verdict-name {
  color: var(--lp-accent-text);
  font-family: var(--lp-display);
  font-size: 18px;
  font-weight: 500;
}

/* Ticked lines, as "Where All My Days is stronger" and the panel. */
.verdict-points {
  display: grid;
  gap: 10px;
  margin: 14px 0 0;
  padding: 0;
  list-style: none;
}

.verdict-points li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  color: var(--lp-t1);
  font-size: 16px;
  line-height: 1.5;
}

.verdict-points svg {
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  margin-top: 2px;
  padding: 3px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--lp-green) 18%, transparent);
  fill: none;
  stroke: var(--lp-green);
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* "Where All My Days is stronger": the words, then the product fading into the page, over both apps' glows. */
.strengths {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 4fr) minmax(0, 7fr);
  align-items: center;
  gap: clamp(32px, 5vw, 64px);
  max-width: 1080px;
  margin-inline: auto;
}

.strengths::before {
  content: '';
  position: absolute;
  inset: -20% -10%;
  z-index: 0;
  background:
    radial-gradient(40% 55% at 10% 15%, color-mix(in srgb, var(--hue-a) 26%, transparent), transparent 70%),
    radial-gradient(40% 55% at 90% 90%, color-mix(in srgb, var(--hue-b) 22%, transparent), transparent 70%);
  filter: blur(30px);
  pointer-events: none;
}

.strengths > * {
  position: relative;
  z-index: 1;
}

.strengths-title {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: clamp(30px, 4vw, 48px);
  font-weight: 600;
  letter-spacing: -0.025em;
  line-height: 1.08;
  text-wrap: balance;
}

/* What All My Days does that the other app doesn't, one ticked line each (owner, 2026-12-03: no text blocks). */
.strengths-list {
  display: grid;
  gap: 14px;
  margin: 28px 0 0;
  padding: 0;
  list-style: none;
}

.strengths-list li {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  color: var(--lp-t2);
  font-size: 17px;
  font-weight: 400;
  line-height: 1.6;
}

.strengths-list :deep(strong) {
  color: var(--lp-t1);
  font-weight: 600;
}

.strengths-list svg {
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  padding: 4px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--lp-green) 18%, transparent);
  fill: none;
  stroke: var(--lp-green);
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.strengths-figure img {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 14px;
  mask-image: linear-gradient(to bottom, #000 78%, transparent);
}

@media (max-width: 860px) {
  .strengths {
    grid-template-columns: minmax(0, 1fr);
  }
}

.section-body > * + * {
  margin-top: 14px;
}

.article-section .article-figure,
.article-section :deep(.cmp) {
  margin-top: clamp(40px, 5vw, 56px);
}

.article-list {
  display: grid;
  gap: 10px;
  padding: 0;
  list-style: none;
}

.article-list li {
  position: relative;
  padding-left: 20px;
}

.article-list li::before {
  content: '';
  position: absolute;
  top: 0.68em;
  left: 2px;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--lp-accent-text);
}

/* Ticked lines, as "Where All My Days is stronger", for what a reader should include or check. */
.article-ticks {
  display: grid;
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.article-ticks li {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  color: var(--lp-t1);
  line-height: 1.5;
}

.article-ticks svg {
  flex-shrink: 0;
  width: 22px;
  height: 22px;
  margin-top: 2px;
  padding: 4px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--lp-green) 18%, transparent);
  fill: none;
  stroke: var(--lp-green);
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* Prompts as chips: read at a glance, picked by eye, set apart from what comes before by a rule and their label. */
.section-body > .article-chips {
  margin-top: clamp(32px, 4vw, 40px);
  padding-top: clamp(24px, 3vw, 32px);
  border-top: 1px solid var(--lp-line);
}

.chips-label {
  color: var(--lp-t2);
  font-family: var(--lp-display);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.article-chips ul {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin: 16px 0 0;
  padding: 0;
  list-style: none;
}

.article-chips li {
  padding: 7px 14px;
  border: 1px solid var(--lp-line-2);
  border-radius: 999px;
  background: color-mix(in srgb, var(--lp-surface) 70%, transparent);
  color: var(--lp-t1);
  font-size: 15px;
  line-height: 1.4;
}

.article-steps {
  display: grid;
  gap: 22px;
  padding: 0;
  list-style: none;
  counter-reset: step;
}

.article-steps li {
  position: relative;
  padding-left: 48px;
  counter-increment: step;
}

.article-steps li::before {
  content: counter(step);
  position: absolute;
  top: 0;
  left: 0;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 1px solid var(--lp-line-2);
  border-radius: 50%;
  color: var(--lp-accent-text);
  font-family: var(--lp-display);
  font-size: 14px;
  line-height: 1;
}

.step-title {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 18px;
  font-weight: 500;
  line-height: 1.6;
}

.bands :deep(strong) {
  color: var(--lp-t1);
  font-weight: 600;
}

.bands :deep(p a),
.bands :deep(li a),
.article-answer :deep(a),
.invite-action {
  color: var(--lp-accent-text);
  text-decoration: underline;
  text-decoration-color: color-mix(in srgb, var(--lp-accent-text) 40%, transparent);
  text-underline-offset: 3px;
}

.is-matchup .article-answer :deep(a) {
  color: #fff;
}

.article-invite {
  text-align: center;
}

.invite-action {
  margin-left: 6px;
}

.article-figure {
  margin-top: clamp(48px, 6vw, 72px);
}

.article-figure figcaption {
  margin-top: 18px;
  text-align: center;
}

.article-figure img {
  display: block;
  width: 100%;
  height: auto;
}

.faq-list {
  max-width: 680px;
  margin-inline: auto;
}

.article-related {
  padding-block: clamp(56px, 7vw, 88px);
}

.related-title {
  color: var(--lp-t2);
  font-family: var(--lp-display);
  font-size: 12px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
}

.related-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
  gap: 18px clamp(32px, 5vw, 56px);
  margin: 18px 0 0;
  padding: 0;
  list-style: none;
  font-size: 16px;
  line-height: 1.5;
}

.related-list a {
  color: var(--lp-t1);
  transition: color 0.2s;
}

.related-list a:hover {
  color: var(--lp-accent-text);
}

.related-list span {
  display: block;
  color: var(--lp-t2);
}

.related-all.btn-outline {
  display: block;
  width: fit-content;
  max-width: 100%;
  margin: 40px auto 0;
  text-align: center;
  white-space: normal;
}

.related-all.btn-outline,
.related-all.btn-outline:hover {
  background: transparent;
}

.closing-fine {
  max-width: 52ch;
  text-wrap: pretty;
}

/* Phones: the names stack with the disc between them, and the split turns flat through the disc. */
@media (max-width: 640px) {
  .vs-title {
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
    gap: 12px;
    font-size: clamp(30px, calc((100vw - 2 * var(--lp-gutter)) / (var(--vs-longest) * 0.54 + 0.94)), 56px);
  }

  .vs-name:first-child,
  .vs-name:last-child {
    justify-self: center;
  }

  .vs-title::before {
    inset: -100vh -100vw 50% -100vw;
    clip-path: none;
  }
}
</style>
