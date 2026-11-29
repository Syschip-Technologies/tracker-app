<script setup lang="ts">
import { TRIAL_DURATION_DAYS } from '~~/lib/domain/billing'
import { formatCheckedDate, OURS } from '~~/lib/marketing/apps'
import { CONTENT_PAGES, contentPageById, HUB } from '~~/lib/marketing/pages'
import { SITE_NAME, SITE_ORIGIN, siteUrl } from '~~/lib/marketing/site'

// The comparison hub (lib/marketing/pages.ts, HUB): our three comparisons first, with the trial; then the questions
// readers arrive with, each a link to the page that answers it; then every other page by group.
definePageMeta({ layout: 'landing', ssr: true, colorMode: 'dark' })

const featured = HUB.featured.flatMap(id => contentPageById(id) ?? [])
const groups = HUB.groups.map(group => ({
  ...group,
  id: group.title.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, ''),
  pages: group.pages.flatMap(id => contentPageById(id) ?? [])
}))
const trialNote = `${TRIAL_DURATION_DAYS}-day free trial on the web. No card needed.`
const afterTrial = `${TRIAL_DURATION_DAYS} days free on the web, no card needed. Then Pro is ${OURS.annual} a year or ${OURS.monthly} a month; if you don't buy, everything stays yours to view, search and export.`
const { signupLink } = usePublicFunnel()

usePublicPageSeo({
  path: HUB.path,
  title: HUB.seoTitle,
  description: HUB.description,
  jsonLd: [
    {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      'name': `${HUB.title} ${HUB.accent}`,
      'description': HUB.description,
      'url': siteUrl(HUB.path),
      'dateModified': HUB.reviewed,
      'publisher': { '@type': 'Organization', 'name': SITE_NAME, 'url': `${SITE_ORIGIN}/` },
      'hasPart': CONTENT_PAGES.map(page => ({ '@type': 'Article', 'headline': page.seoTitle, 'url': siteUrl(page.path) }))
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      'itemListElement': [
        { '@type': 'ListItem', 'position': 1, 'name': SITE_NAME, 'item': `${SITE_ORIGIN}/` },
        { '@type': 'ListItem', 'position': 2, 'name': 'Compare', 'item': siteUrl(HUB.path) }
      ]
    }
  ]
})
</script>

<template>
  <main>
    <header class="hub-head tone-a">
      <div class="wrap">
        <p class="chapter hub-chapter"><span>{{ HUB.kicker }}</span>Journal apps</p>
        <h1 class="title title-xl title-left">{{ HUB.title }} <span class="accent">{{ HUB.accent }}</span></h1>
        <p v-for="text in HUB.answer" :key="text" class="lede lede-left hub-lede">{{ text }}</p>
        <div class="hub-cta">
          <NuxtLink :to="signupLink(HUB.id, 'hero')" class="btn-solid">Start my story</NuxtLink>
          <p class="fine">{{ trialNote }}</p>
        </div>
      </div>
    </header>

    <div class="hub-main tone-b">
      <div class="wrap">
        <section aria-labelledby="ours">
          <h2 id="ours" class="hub-h2">All My Days compared</h2>
          <ul class="hub-featured">
            <li v-for="page in featured" :key="page.id">
              <NuxtLink :to="page.path" class="hub-card hub-card-featured">
                <span class="hub-card-title">{{ page.label }}</span>
                <span class="hub-card-text">{{ page.summary }}</span>
                <span class="hub-card-more" aria-hidden="true">See the comparison</span>
              </NuxtLink>
            </li>
          </ul>
        </section>

        <section class="hub-group" aria-labelledby="questions">
          <h2 id="questions" class="hub-h2">Start from your question</h2>
          <ul class="quick">
            <li v-for="item in HUB.questions" :key="item.q">
              <NuxtLink :to="item.to">
                <span class="quick-q">{{ item.q }}</span>
                <span class="quick-a" aria-hidden="true">→</span>
              </NuxtLink>
            </li>
          </ul>
        </section>

        <section v-for="group in groups" :id="group.id" :key="group.id" class="hub-group" :aria-labelledby="`${group.id}-title`">
          <h2 :id="`${group.id}-title`" class="hub-h2">{{ group.title }}</h2>
          <ul class="hub-list">
            <li v-for="page in group.pages" :key="page.id">
              <NuxtLink :to="page.path" class="hub-card">
                <span class="hub-card-title">{{ page.label }}</span>
                <span class="hub-card-text">{{ page.summary }}</span>
              </NuxtLink>
            </li>
          </ul>
        </section>

        <p class="hub-meta">
          Facts checked <time :datetime="HUB.reviewed">{{ formatCheckedDate(HUB.reviewed) }}</time>; each comparison
          lists its sources. Written by All My Days, which isn't affiliated with the other apps named here.
        </p>
      </div>
    </div>

    <section class="closing tone-a">
      <h2 class="closing-title">{{ HUB.closing.title }} <span class="accent">{{ HUB.closing.accent }}</span></h2>
      <p class="fine hub-closing-fine">{{ afterTrial }}</p>
      <div class="closing-actions">
        <NuxtLink :to="signupLink(HUB.id, 'closing')" class="btn-solid">Start my story</NuxtLink>
        <NuxtLink to="/" class="btn-quiet">See how it works</NuxtLink>
      </div>
    </section>
  </main>
</template>

<style scoped>
.hub-head {
  padding: clamp(132px, 16vw, 176px) var(--lp-gutter) clamp(48px, 6vw, 72px);
}

.hub-chapter {
  justify-content: flex-start;
}

.hub-lede {
  max-width: 62ch;
}

.hub-cta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 20px;
  margin-top: 32px;
}

.hub-meta {
  max-width: 72ch;
  margin-top: clamp(56px, 7vw, 80px);
  color: var(--lp-t3);
  font-size: 14px;
  line-height: 1.5;
}

.hub-closing-fine {
  max-width: 52ch;
  text-wrap: pretty;
}

.hub-main {
  padding: clamp(56px, 7vw, 96px) var(--lp-gutter) clamp(96px, 12vw, 140px);
}

.hub-h2 {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: clamp(22px, 2.4vw, 26px);
  font-weight: 500;
  letter-spacing: -0.01em;
}

.hub-group {
  margin-top: clamp(56px, 7vw, 80px);
  scroll-margin-top: 104px;
}

/* Questions: a list, each one link to the page that answers it, with the arrow held at the end of the row. */
.quick {
  max-width: 820px;
  margin: 20px 0 0;
  padding: 0;
  border-top: 1px solid var(--lp-line);
  list-style: none;
}

.quick li {
  border-bottom: 1px solid var(--lp-line);
}

.quick a {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 18px 0;
}

.quick-q {
  min-width: 0;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 18px;
  transition: color 0.2s;
}

.quick-a {
  flex-shrink: 0;
  color: var(--lp-t2);
  transition: color 0.2s;
}

.quick a:hover .quick-q {
  color: var(--lp-accent-text);
}

.quick a:hover .quick-a {
  color: var(--lp-accent-text);
}

.hub-featured {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
  gap: 16px;
  margin: 20px 0 0;
  padding: 0;
  list-style: none;
}

.hub-card-featured {
  padding: 26px 28px;
  background:
    radial-gradient(100% 70% at 0% 0%, rgba(59, 130, 246, 0.12), transparent 65%),
    var(--lp-surface);
}

.hub-card-more {
  margin-top: auto;
  padding-top: 10px;
  color: var(--lp-accent-text);
  font-family: var(--lp-display);
  font-size: 14px;
}

.hub-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
  gap: 16px;
  margin: 20px 0 0;
  padding: 0;
  list-style: none;
}

.hub-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  height: 100%;
  padding: 22px 24px;
  border: 1px solid var(--lp-line-2);
  border-radius: 20px;
  background: var(--lp-surface);
  transition: border-color 0.2s;
}

.hub-card:hover {
  border-color: color-mix(in srgb, var(--lp-primary) 60%, transparent);
}

.hub-card-title {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 18px;
  font-weight: 500;
}

.hub-card-text {
  color: var(--lp-t2);
  font-size: 15px;
  line-height: 1.5;
}
</style>
