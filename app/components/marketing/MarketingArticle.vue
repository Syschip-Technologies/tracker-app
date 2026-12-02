<script setup lang="ts">
import { TRIAL_DURATION_DAYS } from '~~/lib/domain/billing'
import { formatCheckedDate, OURS } from '~~/lib/marketing/apps'
import { BRANDS, brandNamed } from '~~/lib/marketing/brands'
import { contentPageById } from '~~/lib/marketing/pages'
import { SITE_NAME, SITE_ORIGIN, STORY_SCREENSHOT, siteUrl } from '~~/lib/marketing/site'
import type { ContentPage } from '~~/lib/marketing/types'
import { LEGAL_COMPANY } from '~/utils/legal'

// Invariants: one layout for every comparison and guide page (lib/marketing/pages.ts), built for a reader deciding
// (owner, 2026-11-30; look from the owner's references, 2026-12-02):
// - The opening says who checked the page and when, then answers. A page about two apps (`matchup`) opens split
//   between their colours, with both names and a VS disc between them as the title; the disc sits on the split at
//   every width, and the names are sized to stay on one line each. Other pages open on their app's glow.
// - The table follows as a wide glass band (MarketingTable), with one line under it on when its details were
//   gathered and who we aren't affiliated with; the page lists no sources (owner, 2026-12-02).
// - Everything else reads in one centred column, briefly: short sections and short answers.
// - Our own comparisons offer "Start my story" (the web trial, no card) in the opening and after the table, then show
//   the product in "Where All My Days is stronger". Where it runs and the missing import stay in their table rows;
//   no end-to-end encryption is answered in the FAQ (content: lib/marketing/content/ours.ts).
// - Pages about other apps answer their own question; All My Days appears only in the labelled panel, with no
//   closing call to action.
// Each signup link names this page and its placement (lib/domain/publicFunnel.ts).
const props = defineProps<{ page: ContentPage }>()
const page = props.page
const ours = page.kind === 'ours'

const { signupLink } = usePublicFunnel()
const trialNote = `${TRIAL_DURATION_DAYS}-day free trial on the web. No card needed.`
const afterTrial = `${TRIAL_DURATION_DAYS} days free on the web, no card needed. Then Pro is ${OURS.annual} a year or ${OURS.monthly} a month; if you don't buy, everything stays yours to view, search and export.`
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
      'image': siteUrl(STORY_SCREENSHOT.src),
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
      <p class="head-pill">
        <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="3.5" width="11" height="10" rx="2" /><path d="M2.5 7h11M5.5 2v3M10.5 2v3" /></svg>
        Checked <time :datetime="page.reviewed">{{ reviewedLabel }}</time> by All My Days
      </p>
      <h1 v-if="matchup" class="vs-title">
        <span class="vs-name">{{ matchup[0]!.name }}</span>
        <span class="vs-disc"><span> vs </span></span>
        <span class="vs-name">{{ matchup[1]!.name }}</span>
      </h1>
      <h1 v-else class="title article-title">{{ page.title }} <span class="accent">{{ page.accent }}</span></h1>
      <div class="article-answer">
        <p v-for="text in page.answer" :key="text"><MarketingRich :text="text" /></p>
      </div>
      <div v-if="page.table || ours" class="head-cta">
        <div class="cta-actions">
          <a v-if="page.table" :href="`#${tableId}`" class="btn-glass">See the comparison</a>
          <NuxtLink v-if="ours" :to="signupLink(page.id, 'hero')" class="btn-solid">Start my story</NuxtLink>
        </div>
        <p v-if="ours" class="fine">{{ trialNote }}</p>
      </div>
    </header>

    <div class="article-main tone-a">
      <div class="col">
        <MarketingExample v-if="page.example?.after === 'opening'" id="example" class="example-opening" :example="page.example" />
        <section v-if="page.verdict" class="article-verdict" aria-labelledby="verdict">
          <h2 id="verdict" class="article-h2">{{ page.verdict.title }}</h2>
          <div class="verdict-grid">
            <div v-for="pick in page.verdict.picks" :key="pick.name" class="verdict-card">
              <h3 class="verdict-name">{{ pick.name }}</h3>
              <ul class="article-list">
                <li v-for="point in pick.points" :key="point"><MarketingRich :text="point" /></li>
              </ul>
            </div>
          </div>
        </section>

        <template v-if="page.table && !page.table.after">
          <MarketingTable :id="tableId" :table="page.table" :basis="basis" />
          <div v-if="ours" class="article-cta">
            <div class="cta-actions">
              <NuxtLink :to="signupLink(page.id, 'table')" class="btn-solid">Start my story</NuxtLink>
              <NuxtLink to="/pricing" class="btn-quiet">See pricing</NuxtLink>
            </div>
            <p class="fine">{{ trialNote }}</p>
          </div>
        </template>

        <section v-if="page.strengths" class="strengths" aria-labelledby="strengths">
          <div class="strengths-text">
            <p class="eyebrow" aria-hidden="true">The difference</p>
            <h2 id="strengths" class="strengths-title">Where All My Days is stronger</h2>
            <p v-for="text in page.strengths" :key="text"><MarketingRich :text="text" /></p>
          </div>
          <figure class="strengths-figure">
            <img :src="STORY_SCREENSHOT.src" :alt="STORY_SCREENSHOT.alt" :width="STORY_SCREENSHOT.width" :height="STORY_SCREENSHOT.height" loading="lazy" decoding="async">
          </figure>
        </section>

        <MarketingExample v-if="page.example?.after === 'table'" id="example" :example="page.example" />
        <MarketingPanel v-if="page.panel?.after === 'table'" :page="page" />

        <template v-for="section in page.sections" :key="section.id">
          <section :id="section.id" class="article-section">
            <h2 class="article-h2">{{ section.title }}</h2>
            <template v-for="(block, index) in section.blocks" :key="index">
              <p v-if="'p' in block"><MarketingRich :text="block.p" /></p>
              <ul v-else-if="'list' in block" class="article-list">
                <li v-for="item in block.list" :key="item"><MarketingRich :text="item" /></li>
              </ul>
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
          </section>
          <MarketingTable v-if="page.table?.after === section.id" :id="tableId" :table="page.table" :basis="basis" />
          <MarketingExample v-if="page.example?.after === section.id" id="example" :example="page.example" />
          <figure v-if="page.figure?.after === section.id" class="article-figure">
            <LandingLaptop>
              <img :src="STORY_SCREENSHOT.src" :alt="STORY_SCREENSHOT.alt" :width="STORY_SCREENSHOT.width" :height="STORY_SCREENSHOT.height" loading="lazy" decoding="async">
            </LandingLaptop>
            <figcaption class="fine">{{ page.figure.caption }}</figcaption>
          </figure>
          <MarketingPanel v-if="page.panel?.after === section.id" :page="page" />
        </template>
      </div>
    </div>

    <section class="article-faq tone-b" aria-labelledby="faq">
      <div class="col">
        <h2 id="faq" class="article-h2 faq-title">Questions, <span class="accent">answered.</span></h2>
        <div class="faq-list">
          <details v-for="item in page.faqs" :key="item.q">
            <summary>{{ item.q }}</summary>
            <p><MarketingRich :text="item.a" /></p>
          </details>
        </div>
      </div>
    </section>

    <nav class="article-related tone-a" aria-labelledby="related">
      <div class="col">
        <h2 id="related" class="related-title">Related</h2>
        <ul class="related-list">
          <li v-for="item in related" :key="item.id">
            <NuxtLink :to="item.path">{{ item.label }}</NuxtLink>
            <span>{{ item.summary }}</span>
          </li>
        </ul>
        <NuxtLink to="/compare" class="related-all">All comparisons and guides</NuxtLink>
      </div>
    </nav>

    <section v-if="page.closing" class="closing tone-b">
      <h2 class="closing-title">{{ page.closing.title }} <span class="accent">{{ page.closing.accent }}</span></h2>
      <p class="fine closing-fine">{{ afterTrial }}</p>
      <div class="closing-actions">
        <NuxtLink :to="signupLink(page.id, 'closing')" class="btn-solid">Start my story</NuxtLink>
        <NuxtLink to="/" class="btn-quiet">See how it works</NuxtLink>
      </div>
    </section>
  </main>
</template>

<style scoped>
/* One centred column (--col) carries the reading text; the table and "Where All My Days is stronger" break out of
   it to a wider band, centred on it (container units, measured on .article-main). */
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

.head-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 14px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.07);
  color: rgba(255, 255, 255, 0.86);
  font-size: 13px;
}

.head-pill svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: var(--lp-amber);
  stroke-width: 1.5;
  stroke-linecap: round;
}

.article-title {
  margin-top: 24px;
  font-size: clamp(34px, 4.6vw, 56px);
  text-wrap: balance;
}

/* The title on one line, the promise under it. */
.article-title .accent {
  display: block;
}

/* Both names on one line each, the disc exactly between them; the type is sized so the longer name fits. */
.vs-title {
  position: relative;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: clamp(14px, 2vw, 28px);
  margin-top: 28px;
  color: #fff;
  font-family: var(--lp-display);
  font-size: clamp(40px, calc((min(100vw, 1240px) - 2 * var(--lp-gutter) - 56px) / (var(--vs-longest) * 1.04 + 0.86)), 112px);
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
  white-space: nowrap;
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
  background: radial-gradient(circle at 35% 30%, #f08a4b, #cf4f14 72%);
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

.article-main {
  container-type: inline-size;
  padding: clamp(56px, 7vw, 96px) var(--lp-gutter) clamp(80px, 10vw, 120px);
  color: var(--lp-t2);
  font-size: 17px;
  line-height: 1.7;
}

.article-main .col > :first-child {
  margin-top: 0;
}

.article-h2 {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: clamp(22px, 2.4vw, 26px);
  font-weight: 500;
  letter-spacing: -0.01em;
  line-height: 1.25;
  text-wrap: balance;
}

.verdict-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: 16px;
  margin-top: 20px;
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

.verdict-card .article-list {
  margin-top: 12px;
  color: var(--lp-t1);
  font-size: 16px;
  line-height: 1.5;
}

.article-cta {
  display: grid;
  justify-items: center;
  gap: 10px;
  margin-top: 32px;
  text-align: center;
}

/* "Where All My Days is stronger": the words, then the product fading into the page, over both apps' glows. */
.strengths {
  --wide: min(1080px, 100cqw);
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
  align-items: center;
  gap: clamp(32px, 5vw, 64px);
  width: var(--wide);
  margin: clamp(96px, 12vw, 144px) calc((100% - var(--wide)) / 2) 0;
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
  margin-top: 12px;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: clamp(30px, 4vw, 48px);
  font-weight: 600;
  letter-spacing: -0.025em;
  line-height: 1.08;
  text-wrap: balance;
}

.strengths-text p:not(.eyebrow) {
  margin-top: 18px;
  font-size: 18px;
  line-height: 1.6;
  text-wrap: pretty;
}

.strengths-text h2 + p {
  color: var(--lp-t1);
}

.strengths-figure img {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 1;
  border-radius: 18px;
  object-fit: cover;
  object-position: 0 0;
  mask-image: radial-gradient(130% 120% at 0% 0%, #000 52%, transparent 82%);
}

@media (max-width: 860px) {
  .strengths {
    grid-template-columns: minmax(0, 1fr);
  }
}

.article-section {
  margin-top: clamp(48px, 6vw, 72px);
  scroll-margin-top: 104px;
}

.article-section > * + * {
  margin-top: 14px;
}

.article-section .article-h2 + * {
  margin-top: 16px;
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

.article-main :deep(strong) {
  color: var(--lp-t1);
  font-weight: 600;
}

.article-main :deep(p a),
.article-main :deep(li a),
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

.article-faq {
  padding: clamp(72px, 9vw, 112px) var(--lp-gutter);
}

.faq-title {
  font-size: clamp(26px, 3vw, 34px);
}

.article-faq .faq-list {
  margin-top: 24px;
}

.article-related {
  padding: clamp(56px, 7vw, 88px) var(--lp-gutter);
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
  font-size: 15px;
  line-height: 1.5;
}

.related-list a,
.related-all {
  color: var(--lp-t1);
  transition: color 0.2s;
}

.related-list a:hover,
.related-all:hover {
  color: var(--lp-accent-text);
}

.related-list span {
  display: block;
  color: var(--lp-t2);
}

.related-all {
  display: inline-block;
  margin-top: 22px;
  font-size: 15px;
}

.closing-fine {
  max-width: 52ch;
  text-wrap: pretty;
}

.example-opening {
  margin-top: 0;
}

/* Phones: the names stack with the disc between them, and the split turns flat through the disc. */
@media (max-width: 640px) {
  .vs-title {
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
    gap: 12px;
    font-size: clamp(34px, calc((100vw - 2 * var(--lp-gutter)) / (var(--vs-longest) * 0.54)), 64px);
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
