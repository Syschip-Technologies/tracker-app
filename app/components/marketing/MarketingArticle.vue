<script setup lang="ts">
import { TRIAL_DURATION_DAYS } from '~~/lib/domain/billing'
import { formatCheckedDate, OURS } from '~~/lib/marketing/apps'
import { contentPageById } from '~~/lib/marketing/pages'
import { SITE_NAME, SITE_ORIGIN, STORY_SCREENSHOT, siteUrl } from '~~/lib/marketing/site'
import type { ContentPage } from '~~/lib/marketing/types'
import { LEGAL_COMPANY } from '~/utils/legal'

// Invariants: one layout for every comparison and guide page (lib/marketing/pages.ts), built for a reader deciding
// (owner, 2026-11-29; structure with Astra). The answer comes first and stands alone when quoted.
// - Our own comparisons open with what All My Days does, the trial ("Start my story", the web and no card beside
//   it) and the product, then the table with All My Days first, the trial again, a worked example and the questions
//   that decide a switch. Each material trade-off sits in the row or section where it affects the choice.
// - Pages about other apps answer their own question: verdict, table, then the one labelled All My Days panel; they
//   have no closing call to action, so the panel is the page's only pitch.
// Every page says who publishes it and the day its facts were checked. Each signup link names this page and its
// placement (lib/domain/publicFunnel.ts).
const props = defineProps<{ page: ContentPage }>()
const page = props.page
const ours = page.kind === 'ours'

const { signupLink } = usePublicFunnel()
const trialNote = `${TRIAL_DURATION_DAYS}-day free trial on the web. No card needed.`
const afterTrial = `${TRIAL_DURATION_DAYS} days free on the web, no card needed. Then Pro is ${OURS.annual} a year or ${OURS.monthly} a month; if you don't buy, everything stays yours to view, search and export.`
const STORY_CAPTION = 'Clara\'s example timeline on the web: memories along the years, beside the chapter she\'s in now.'

const reviewedLabel = formatCheckedDate(page.reviewed)

const DISCLOSURE: Record<ContentPage['kind'], string> = {
  ours: 'Written by All My Days. We\'re not affiliated with the other apps named here; facts about them come from their own pages, listed under Sources.',
  others: 'Written by All My Days, which makes a different kind of journal app. We\'re not affiliated with the apps compared here and earn nothing from them.',
  guide: 'Written by All My Days.'
}

const related = page.related.flatMap(id => contentPageById(id) ?? [])
const correctionHref = `mailto:${LEGAL_COMPANY.email}?subject=${encodeURIComponent(`Correction: ${page.label}`)}`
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
  <main class="article" :class="`article-${page.kind}`">
    <header class="article-head tone-a">
      <div class="wrap" :class="{ 'head-split': ours }">
        <div class="head-text">
          <p class="chapter article-chapter">
            <span>{{ page.kicker }}</span>
            <NuxtLink :to="page.kind === 'guide' ? '/compare#guides' : '/compare'">{{ page.kind === 'guide' ? 'All guides' : 'All comparisons' }}</NuxtLink>
          </p>
          <h1 class="title title-left article-title">{{ page.title }} <span class="accent">{{ page.accent }}</span></h1>
          <div class="article-answer">
            <p v-for="text in page.answer" :key="text"><MarketingRich :text="text" /></p>
          </div>
          <div v-if="ours" class="head-cta">
            <div class="cta-actions">
              <NuxtLink :to="signupLink(page.id, 'hero')" class="btn-solid">Start my story</NuxtLink>
              <a v-if="page.table" :href="`#${tableId}`" class="btn-quiet">Compare features and prices</a>
            </div>
            <p class="fine">{{ trialNote }}</p>
          </div>
          <p class="article-meta">
            Facts checked <time :datetime="page.reviewed">{{ reviewedLabel }}</time>. {{ DISCLOSURE[page.kind] }}
          </p>
        </div>
        <figure v-if="ours" class="head-figure">
          <LandingLaptop>
            <img :src="STORY_SCREENSHOT.src" :alt="STORY_SCREENSHOT.alt" :width="STORY_SCREENSHOT.width" :height="STORY_SCREENSHOT.height" fetchpriority="high" decoding="async">
          </LandingLaptop>
          <figcaption class="fine">{{ page.heroCaption ?? STORY_CAPTION }}</figcaption>
        </figure>
      </div>
    </header>

    <div class="article-main tone-b">
      <div class="wrap">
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
          <MarketingTable :id="tableId" :table="page.table" />
          <div v-if="ours" class="article-cta">
            <div class="cta-actions">
              <NuxtLink :to="signupLink(page.id, 'table')" class="btn-solid">Start my story</NuxtLink>
              <NuxtLink to="/pricing" class="btn-quiet">See pricing</NuxtLink>
            </div>
            <p class="fine">{{ trialNote }}</p>
          </div>
        </template>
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
          </section>
          <MarketingTable v-if="page.table?.after === section.id" :id="tableId" :table="page.table" />
          <MarketingExample v-if="page.example?.after === section.id" id="example" :example="page.example" />
          <figure v-if="page.figure?.after === section.id" class="article-figure">
            <LandingLaptop>
              <img :src="STORY_SCREENSHOT.src" :alt="STORY_SCREENSHOT.alt" :width="STORY_SCREENSHOT.width" :height="STORY_SCREENSHOT.height" loading="lazy" decoding="async">
            </LandingLaptop>
            <figcaption class="fine">{{ page.figure.caption }}</figcaption>
          </figure>
          <MarketingPanel v-if="page.panel?.after === section.id" :page="page" />
        </template>

        <aside v-if="page.invite" class="article-invite" aria-labelledby="invite-title">
          <p id="invite-title" class="invite-title">{{ page.invite.title }}</p>
          <p><MarketingRich :text="page.invite.text" /></p>
          <a :href="inviteHref" class="btn-quiet invite-action">{{ page.invite.label }}</a>
        </aside>
      </div>
    </div>

    <section class="chapter-section article-faq tone-a" aria-labelledby="faq">
      <div class="wrap faq">
        <h2 id="faq" class="title title-left">Questions, <span class="accent">answered.</span></h2>
        <div class="faq-list">
          <details v-for="item in page.faqs" :key="item.q">
            <summary>{{ item.q }}</summary>
            <p><MarketingRich :text="item.a" /></p>
          </details>
        </div>
      </div>
    </section>

    <section class="article-refs tone-b">
      <div class="wrap refs-grid">
        <div v-if="page.sources.length" class="refs-block">
          <h2 class="refs-title">Sources</h2>
          <ol class="refs-list">
            <li v-for="source in page.sources" :key="source.url">
              <a :href="source.url" target="_blank" rel="noopener noreferrer">{{ source.label }}</a>
            </li>
          </ol>
          <p class="fine">
            Checked <time :datetime="page.reviewed">{{ reviewedLabel }}</time>. Apps change; if something here is out of
            date, <a :href="correctionHref" class="refs-inline">tell us</a> and we'll fix it.
          </p>
        </div>
        <nav class="refs-block" aria-labelledby="related">
          <h2 id="related" class="refs-title">Related</h2>
          <ul class="refs-related">
            <li v-for="item in related" :key="item.id">
              <NuxtLink :to="item.path">{{ item.label }}</NuxtLink>
              <span>{{ item.summary }}</span>
            </li>
            <li>
              <NuxtLink to="/compare">All comparisons and guides</NuxtLink>
            </li>
          </ul>
        </nav>
      </div>
    </section>

    <section v-if="page.closing" class="closing tone-a">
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
/* Long-form type follows LegalDocument (a ~68-character measure, 17px/1.7 body); verdicts, tables and the product
   figure use the full width. Links inside text are underlined in the accent tone. */
.article-head {
  padding: clamp(132px, 16vw, 176px) var(--lp-gutter) clamp(48px, 6vw, 72px);
}

/* Our own comparisons: the answer and the trial beside the product on wide screens; on narrow ones the action comes
   before the capture. */
.head-split {
  display: grid;
  gap: clamp(40px, 5vw, 64px);
}

@media (min-width: 1024px) {
  .head-split {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
    align-items: center;
  }

  .head-split .article-title {
    font-size: clamp(36px, 3.8vw, 52px);
  }
}

.head-figure {
  min-width: 0;
}

.head-figure img {
  display: block;
  width: 100%;
  height: auto;
}

.head-figure figcaption {
  margin-top: 16px;
  text-align: center;
}

.head-cta {
  display: grid;
  gap: 10px;
  margin-top: 32px;
}

.cta-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.article-chapter {
  flex-wrap: wrap;
  justify-content: flex-start;
}

.article-chapter a {
  color: var(--lp-t2);
  transition: color 0.2s;
}

.article-chapter a:hover {
  color: var(--lp-t1);
}

.article-answer {
  max-width: 64ch;
  margin-top: 28px;
  color: var(--lp-t1);
  font-size: clamp(18px, 1.5vw, 20px);
  line-height: 1.6;
  text-wrap: pretty;
}

.article-answer p + p {
  margin-top: 14px;
  color: var(--lp-t2);
}

.article-meta {
  max-width: 72ch;
  margin-top: 28px;
  color: var(--lp-t3);
  font-size: 14px;
  line-height: 1.5;
}

.article-main {
  padding: clamp(56px, 7vw, 96px) var(--lp-gutter) clamp(96px, 12vw, 140px);
  color: var(--lp-t2);
  font-size: 17px;
  line-height: 1.7;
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
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
  gap: 16px;
  margin-top: 24px;
}

.verdict-card {
  padding: clamp(22px, 3vw, 28px);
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
  font-size: 16px;
  line-height: 1.6;
}

.article-cta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 20px;
  margin-top: 28px;
}

.article-section {
  max-width: 68ch;
  margin-top: clamp(56px, 7vw, 80px);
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
  top: 0.72em;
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
.refs-inline {
  color: var(--lp-accent-text);
  text-decoration: underline;
  text-decoration-color: color-mix(in srgb, var(--lp-accent-text) 40%, transparent);
  text-underline-offset: 3px;
}

.article-figure {
  max-width: 860px;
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

.article-invite {
  max-width: 68ch;
  margin-top: clamp(56px, 7vw, 80px);
  padding: 24px 28px;
  border: 1px solid var(--lp-line-2);
  border-radius: 20px;
}

.invite-title {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 18px;
  font-weight: 500;
}

.article-invite p + p {
  margin-top: 8px;
}

.invite-action {
  margin: 8px 0 0 -18px;
}

.article-refs {
  padding: clamp(64px, 8vw, 104px) var(--lp-gutter);
}

.refs-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
  gap: clamp(40px, 6vw, 80px);
}

.refs-title {
  color: var(--lp-t2);
  font-family: var(--lp-display);
  font-size: 12px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
}

.refs-list,
.refs-related {
  display: grid;
  gap: 12px;
  margin: 18px 0 0;
  padding: 0;
  list-style: none;
  font-size: 15px;
  line-height: 1.5;
}

.refs-list a,
.refs-related a {
  color: var(--lp-t1);
  transition: color 0.2s;
}

.refs-list a:hover,
.refs-related a:hover {
  color: var(--lp-accent-text);
}

.refs-related span {
  display: block;
  color: var(--lp-t2);
}

.refs-block > .fine {
  margin-top: 18px;
  line-height: 1.5;
}
.closing-fine {
  max-width: 52ch;
  text-wrap: pretty;
}
.example-opening {
  margin-top: 0;
}
</style>
