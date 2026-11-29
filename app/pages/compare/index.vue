<script setup lang="ts">
import { TRIAL_DURATION_DAYS } from '~~/lib/domain/billing'
import { formatCheckedDate } from '~~/lib/marketing/apps'
import { contentPageById, HUB } from '~~/lib/marketing/pages'
import { SITE_NAME, SITE_ORIGIN, siteUrl } from '~~/lib/marketing/site'

// The comparison hub (lib/marketing/pages.ts, HUB): quick answers that point each reader to the right app, ours or
// not, then every comparison and guide by group.
definePageMeta({ layout: 'landing', ssr: true, colorMode: 'dark' })

const groups = HUB.groups.map(group => ({
  ...group,
  id: group.title.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, ''),
  pages: group.pages.flatMap(id => contentPageById(id) ?? [])
}))
const trialNote = `${TRIAL_DURATION_DAYS} days of Pro free. No card needed.`
const { signupLink } = usePublicFunnel()

usePublicPageSeo({
  path: HUB.path,
  title: HUB.seoTitle,
  description: HUB.description,
  jsonLd: [
    {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      'name': `${HUB.title}. ${HUB.accent}`,
      'description': HUB.description,
      'url': siteUrl(HUB.path),
      'dateModified': HUB.reviewed,
      'publisher': { '@type': 'Organization', 'name': SITE_NAME, 'url': `${SITE_ORIGIN}/` },
      'hasPart': groups.flatMap(group => group.pages).map(page => ({ '@type': 'Article', 'headline': page.seoTitle, 'url': siteUrl(page.path) }))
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
        <h1 class="title title-xl title-left">{{ HUB.title }}. <span class="accent">{{ HUB.accent }}</span></h1>
        <p v-for="text in HUB.answer" :key="text" class="lede lede-left hub-lede">{{ text }}</p>
        <p class="hub-meta">
          Facts checked <time :datetime="HUB.reviewed">{{ formatCheckedDate(HUB.reviewed) }}</time>. The short answers
          summarise the comparisons below; each one lists its sources. Written by All My Days.
        </p>
      </div>
    </header>

    <div class="hub-main tone-b">
      <div class="wrap">
        <section aria-labelledby="quick">
          <h2 id="quick" class="hub-h2">The short answers</h2>
          <ul class="quick">
            <li v-for="item in HUB.quickAnswers" :key="item.q">
              <NuxtLink :to="item.to">
                <span class="quick-q">{{ item.q }}</span>
                <span class="quick-a">{{ item.a }}</span>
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
      </div>
    </div>

    <section class="closing tone-a">
      <h2 class="closing-title">{{ HUB.closing.title }} <span class="accent">{{ HUB.closing.accent }}</span></h2>
      <p class="fine">{{ trialNote }}</p>
      <div class="closing-actions">
        <NuxtLink :to="signupLink(HUB.id, 'closing')" class="btn-solid">Start your free trial</NuxtLink>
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

.hub-meta {
  max-width: 72ch;
  margin-top: 28px;
  color: var(--lp-t3);
  font-size: 14px;
  line-height: 1.5;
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

/* Quick answers: a list of question and answer, each the way into the page that explains it. */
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
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 24px;
  padding: 18px 0;
}

.quick-q {
  color: var(--lp-t2);
}

.quick-a {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-weight: 500;
  transition: color 0.2s;
}

.quick a:hover .quick-a {
  color: var(--lp-accent-text);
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
