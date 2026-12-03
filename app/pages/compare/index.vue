<script setup lang="ts">
import { formatCheckedDate, OURS } from '~~/lib/marketing/apps'
import { BRANDS } from '~~/lib/marketing/brands'
import { CONTENT_PAGES, contentPageById, HUB } from '~~/lib/marketing/pages'
import { SITE_NAME, SITE_ORIGIN, siteUrl } from '~~/lib/marketing/site'
import type { ContentPage } from '~~/lib/marketing/types'

// Invariants: the comparison hub (lib/marketing/pages.ts, HUB) in the comparison pages' look (owner, 2026-12-03):
// - The opening is short and centred: the title and one line, with no call to action.
// - Every page is one row in its group's glass panel, built to be scanned (owner, 2026-12-03): the apps' icons in a
//   fixed column (MarketingAppIcon, so titles line up), the page's label and its one-line summary, and an arrow.
//   Groups open with centred, accented landing-page headings, our three comparisons first.
// - One line says when the details were gathered and that we aren't affiliated with the apps named; the closing
//   carries the page's only "Start my story".
definePageMeta({ layout: 'landing', ssr: true, colorMode: 'dark', footerTone: 'a' })

const appsOf = (page: ContentPage) => (page.matchup ?? (page.brand ? [page.brand] : [])).map(id => BRANDS[id])
const groups = HUB.groups.map(group => ({
  ...group,
  id: `${group.title} ${group.accent}`.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, ''),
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
      <h1 class="title title-xl hub-title">{{ HUB.title }} <span class="accent">{{ HUB.accent }}</span></h1>
      <p class="hub-answer"><MarketingRich :text="HUB.answer" /></p>
    </header>

    <div class="hub-main tone-a">
      <section v-for="group in groups" :id="group.id" :key="group.id" class="hub-group" :aria-labelledby="`${group.id}-title`">
        <h2 :id="`${group.id}-title`" class="title">{{ group.title }} <span class="accent">{{ group.accent }}</span></h2>
        <ul class="hub-list">
          <li v-for="{ page, apps, tint } in group.pages" :key="page.id">
            <NuxtLink :to="page.path" class="hub-row" :style="tint">
              <span class="hub-apps" aria-hidden="true">
                <MarketingAppIcon v-for="app in apps" :key="app.name" :brand="app" />
                <svg v-if="!apps.length" class="hub-guide" viewBox="0 0 32 32"><path d="M7 16h18" /><circle cx="9" cy="16" r="2.5" /><circle cx="16" cy="16" r="2.5" /><circle cx="23" cy="16" r="2.5" /></svg>
              </span>
              <span class="hub-text">
                <span class="hub-row-title">{{ page.label }}</span>
                <span class="hub-row-summary">{{ page.summary }}</span>
              </span>
              <svg class="hub-go" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" /></svg>
            </NuxtLink>
          </li>
        </ul>
      </section>

      <p class="fine hub-basis">{{ basis }}</p>
    </div>

    <section class="closing tone-b">
      <h2 class="closing-title">{{ HUB.closing.title }}<br><span class="accent">{{ HUB.closing.accent }}</span></h2>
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
  padding: clamp(24px, 4vw, 48px) var(--lp-gutter) 24px;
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

.hub-list {
  max-width: 860px;
  margin: 36px auto 0;
  padding: 0;
  overflow: clip;
  border: 1px solid var(--lp-line-2);
  border-radius: 22px;
  background: color-mix(in srgb, var(--lp-surface) 72%, transparent);
  list-style: none;
}

.hub-list li + li {
  border-top: 1px solid var(--lp-line);
}

/* One row per page: icons in a fixed column so the titles line up, then the label, its line, and the arrow. */
.hub-row {
  display: grid;
  grid-template-columns: 84px minmax(0, 1fr) auto;
  align-items: center;
  gap: 20px;
  padding: 20px clamp(18px, 3vw, 28px);
  transition: background 0.2s;
}

.hub-row:hover {
  background: color-mix(in srgb, var(--tint) 8%, transparent);
}

.hub-apps {
  --icon: 38px;
  display: flex;
  gap: 8px;
}

.hub-guide {
  width: 38px;
  height: 38px;
  padding: 5px;
  border-radius: 24%;
  background: color-mix(in srgb, var(--lp-amber) 16%, var(--lp-surface));
  fill: var(--lp-amber);
  stroke: var(--lp-amber);
  stroke-width: 1.5;
}

.hub-text {
  display: grid;
  gap: 3px;
}

.hub-row-title {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 18px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.hub-row-summary {
  color: var(--lp-t2);
  font-size: 15px;
  line-height: 1.45;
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

.hub-row:hover .hub-go {
  stroke: var(--tint);
  transform: translateX(3px);
}

.hub-basis {
  margin-top: clamp(56px, 7vw, 80px);
  font-size: 12px;
  font-style: italic;
  text-align: right;
}

/* Phones: smaller icons, same columns. */
@media (max-width: 640px) {
  .hub-row {
    grid-template-columns: 70px minmax(0, 1fr) auto;
    gap: 14px;
    padding: 16px;
  }

  .hub-apps {
    --icon: 32px;
    gap: 6px;
  }

  .hub-guide {
    width: 32px;
    height: 32px;
  }
}

.hub-closing-fine {
  max-width: 52ch;
  text-wrap: pretty;
}
</style>
