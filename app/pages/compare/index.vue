<script setup lang="ts">
import { formatCheckedDate, OURS } from '~~/lib/marketing/apps'
import { BRANDS } from '~~/lib/marketing/brands'
import { CONTENT_PAGES, contentPageById, HUB } from '~~/lib/marketing/pages'
import { SITE_NAME, SITE_ORIGIN, siteUrl } from '~~/lib/marketing/site'
import type { ContentPage } from '~~/lib/marketing/types'

// Invariants: the comparison hub (lib/marketing/pages.ts, HUB) in the comparison pages' look (owner, 2026-12-03):
// - The opening is short and centred: who checked it and when, the title and one line, with no call to action.
// - Every page is one glass card, in groups that each open with a small label and a heading, our three comparisons
//   first. A card shows its apps' icons (Apple Journal only as a colour, lib/marketing/brands.ts), the page's label
//   and summary, lit by the other app's colour.
// - One line says when the details were gathered and that we aren't affiliated with the apps named; the closing
//   carries the page's only "Start my story".
definePageMeta({ layout: 'landing', ssr: true, colorMode: 'dark' })

const appsOf = (page: ContentPage) => (page.matchup ?? (page.brand ? [page.brand] : [])).map(id => BRANDS[id])
const groups = HUB.groups.map(group => ({
  ...group,
  id: group.title.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, ''),
  pages: group.pages.flatMap(id => contentPageById(id) ?? []).map((page) => {
    const apps = appsOf(page)
    return { page, apps, tint: { '--tint': apps.at(-1)?.hue ?? 'var(--lp-amber)' } }
  })
}))
const reviewedLabel = formatCheckedDate(HUB.reviewed)
const companies = [...new Set(CONTENT_PAGES.flatMap(page => [...appsOf(page), ...(page.covers ?? []).map(id => BRANDS[id])])
  .filter(brand => brand !== BRANDS['all-my-days'])
  .map(brand => brand.company ?? brand.name))]
const basis = `Based on details each app publishes, gathered ${reviewedLabel}. All My Days isn't affiliated with ${companies.slice(0, -1).join(', ')} or ${companies.at(-1)}.`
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
    <header class="hub-head">
      <p class="head-pill">
        <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="3.5" width="11" height="10" rx="2" /><path d="M2.5 7h11M5.5 2v3M10.5 2v3" /></svg>
        Checked <time :datetime="HUB.reviewed">{{ reviewedLabel }}</time> by All My Days
      </p>
      <h1 class="title hub-title">{{ HUB.title }} <span class="accent">{{ HUB.accent }}</span></h1>
      <p class="hub-answer"><MarketingRich :text="HUB.answer" /></p>
    </header>

    <div class="hub-main tone-a">
      <section v-for="group in groups" :id="group.id" :key="group.id" class="hub-group" :aria-labelledby="`${group.id}-title`">
        <p class="eyebrow" aria-hidden="true">{{ group.eyebrow }}</p>
        <h2 :id="`${group.id}-title`" class="hub-h2">{{ group.title }}</h2>
        <ul class="hub-cards">
          <li v-for="{ page, apps, tint } in group.pages" :key="page.id">
            <NuxtLink :to="page.path" class="hub-card" :style="tint">
              <span class="hub-card-top">
                <span class="hub-apps" aria-hidden="true">
                  <template v-for="app in apps" :key="app.name">
                    <img v-if="app.logo" :src="app.logo" alt="" width="32" height="32" class="hub-app">
                    <span v-else class="hub-app hub-app-plain" :style="{ '--app': app.hue }" />
                  </template>
                  <svg v-if="!apps.length" class="hub-app hub-app-guide" viewBox="0 0 32 32"><path d="M7 16h18" /><circle cx="9" cy="16" r="2.5" /><circle cx="16" cy="16" r="2.5" /><circle cx="23" cy="16" r="2.5" /></svg>
                </span>
                <svg class="hub-go" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" /></svg>
              </span>
              <span class="hub-card-title">{{ page.label }}</span>
              <span class="hub-card-text">{{ page.summary }}</span>
            </NuxtLink>
          </li>
        </ul>
      </section>

      <p class="fine hub-basis">{{ basis }}</p>
    </div>

    <section class="closing tone-b">
      <h2 class="closing-title">{{ HUB.closing.title }} <span class="accent">{{ HUB.closing.accent }}</span></h2>
      <p class="fine hub-closing-fine">{{ OURS.afterTrial }}</p>
      <div class="closing-actions">
        <NuxtLink :to="signupLink(HUB.id, 'closing')" class="btn-solid">Start my story</NuxtLink>
        <NuxtLink to="/" class="btn-quiet">See how it works</NuxtLink>
      </div>
    </section>
  </main>
</template>

<style scoped>
/* The opening: our colour glowing from the top, as on a comparison without a matchup. */
.hub-head {
  padding: clamp(120px, 14vw, 168px) var(--lp-gutter) clamp(64px, 8vw, 96px);
  background:
    radial-gradient(70% 60% at 50% 0%, color-mix(in srgb, var(--lp-primary) 24%, transparent), transparent 70%),
    var(--lp-bg);
  text-align: center;
}

.hub-title {
  margin-top: 24px;
  font-size: clamp(34px, 4.6vw, 56px);
  text-wrap: balance;
}

.hub-title .accent {
  display: block;
}

.hub-answer {
  max-width: 52ch;
  margin: 24px auto 0;
  color: var(--lp-t2);
  font-size: clamp(17px, 1.4vw, 19px);
  line-height: 1.6;
  text-wrap: pretty;
}

.hub-main {
  --wide: 1080px;
  padding: clamp(24px, 4vw, 48px) var(--lp-gutter) clamp(96px, 12vw, 140px);
}

.hub-group,
.hub-basis {
  max-width: var(--wide);
  margin-inline: auto;
}

.hub-group + .hub-group {
  margin-top: clamp(64px, 8vw, 96px);
}

.hub-group {
  scroll-margin-top: 104px;
}

.hub-h2 {
  margin-top: 10px;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: clamp(24px, 3vw, 34px);
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1.15;
}

.hub-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
  gap: 16px;
  margin: clamp(20px, 3vw, 28px) 0 0;
  padding: 0;
  list-style: none;
}

/* One glass card per page, lit from its corner by the other app's colour. */
.hub-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  height: 100%;
  padding: 24px 26px 26px;
  border: 1px solid var(--lp-line-2);
  border-radius: 22px;
  background:
    radial-gradient(90% 70% at 0% 0%, color-mix(in srgb, var(--tint) 14%, transparent), transparent 70%),
    color-mix(in srgb, var(--lp-surface) 72%, transparent);
  transition: border-color 0.2s;
}

.hub-card:hover {
  border-color: color-mix(in srgb, var(--tint) 55%, transparent);
}

.hub-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

/* The apps' icons, overlapping when a page sets two side by side. */
.hub-apps {
  display: flex;
}

.hub-app {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  box-shadow: 0 0 0 2px var(--lp-surface);
}

.hub-app + .hub-app {
  margin-left: -6px;
}

.hub-app-plain {
  background: radial-gradient(circle at 35% 30%, var(--app), color-mix(in srgb, var(--app) 55%, #000));
}

.hub-app-guide {
  padding: 4px;
  background: color-mix(in srgb, var(--lp-amber) 16%, var(--lp-surface));
  fill: var(--lp-amber);
  stroke: var(--lp-amber);
  stroke-width: 1.5;
}

.hub-go {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: var(--lp-t2);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: stroke 0.2s, transform 0.2s;
}

.hub-card:hover .hub-go {
  stroke: var(--tint);
  transform: translateX(3px);
}

.hub-card-title {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 19px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.hub-card-text {
  color: var(--lp-t2);
  font-size: 15px;
  line-height: 1.5;
}

.hub-basis {
  margin-top: clamp(56px, 7vw, 80px);
  text-align: center;
}

.hub-closing-fine {
  max-width: 52ch;
  text-wrap: pretty;
}
</style>
