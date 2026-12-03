<script setup lang="ts">
import { formatCheckedDate, OURS } from '~~/lib/marketing/apps'
import { BRANDS } from '~~/lib/marketing/brands'
import { CONTENT_PAGES, contentPageById, HUB } from '~~/lib/marketing/pages'
import { SITE_NAME, SITE_ORIGIN, siteUrl } from '~~/lib/marketing/site'
import type { ContentPage } from '~~/lib/marketing/types'

// Invariants: the comparison hub (lib/marketing/pages.ts, HUB) in the comparison pages' look (owner, 2026-12-03):
// - The opening is short and centred: the title and one line, with no call to action.
// - Each group is its own section, as the landing's chapters (owner, 2026-12-03: less dense): bands alternate tone,
//   each opens with a chapter label, a heading smaller than the opening's title and one line, then a card per page.
// - A card shows the apps it's about face to face (MarketingAppIcon), the page's label, its one-line summary and what
//   reading it gives; our three comparisons come first. A section with one page shows one wide card.
// - One line says when the details were gathered and that we aren't affiliated with the apps named; the closing
//   carries the page's only "Start my story".
definePageMeta({ layout: 'landing', ssr: true, colorMode: 'dark', footerTone: 'a' })

const appsOf = (page: ContentPage) => (page.matchup ?? (page.brand ? [page.brand] : [])).map(id => BRANDS[id])
const groups = HUB.groups.map(group => ({
  ...group,
  id: `${group.title} ${group.accent}`.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, ''),
  pages: group.pages.flatMap(id => contentPageById(id) ?? []).map((page) => {
    const apps = appsOf(page)
    const action = page.kind === 'guide' ? 'Read the guide' : page.matchup ? 'See the comparison' : 'Read the answer'
    return { page, apps, action, tint: { '--tint': apps.at(-1)?.hue ?? 'var(--lp-amber)' } }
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

    <section
      v-for="(group, index) in groups"
      :id="group.id"
      :key="group.id"
      class="hub-section"
      :class="index % 2 ? 'tone-a' : 'tone-b'"
      :aria-labelledby="`${group.id}-title`"
    >
      <p class="chapter"><span>{{ String(index + 1).padStart(2, '0') }}</span>{{ group.label }}</p>
      <h2 :id="`${group.id}-title`" class="title hub-section-title">{{ group.title }} <span class="accent">{{ group.accent }}</span></h2>
      <p class="hub-section-intro">{{ group.intro }}</p>
      <ul class="hub-cards" :class="{ single: group.pages.length === 1 }">
        <li v-for="{ page, apps, action, tint } in group.pages" :key="page.id">
          <NuxtLink :to="page.path" class="hub-card" :style="tint">
            <span class="hub-card-apps" aria-hidden="true">
              <template v-for="(app, position) in apps" :key="app.name">
                <span v-if="position" class="hub-vs">vs</span>
                <MarketingAppIcon :brand="app" />
              </template>
              <svg v-if="!apps.length" class="hub-guide" viewBox="0 0 32 32"><path d="M7 16h18" /><circle cx="9" cy="16" r="2.5" /><circle cx="16" cy="16" r="2.5" /><circle cx="23" cy="16" r="2.5" /></svg>
            </span>
            <span class="hub-card-text">
              <span class="hub-card-title">{{ page.label }}</span>
              <span class="hub-card-summary">{{ page.summary }}</span>
            </span>
            <span class="hub-card-go">{{ action }}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" /></svg></span>
          </NuxtLink>
        </li>
      </ul>
      <p v-if="index === groups.length - 1" class="fine hub-basis">{{ basis }}</p>
    </section>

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

/* Sections in the landing's rhythm, a little tighter: four of them follow one another. */
.hub-section {
  padding: clamp(72px, 9vw, 120px) var(--lp-gutter);
  scroll-margin-top: 72px;
}

/* Smaller than the opening's title, so the page reads as one title and its parts. */
.hub-section-title {
  font-size: clamp(28px, 3.2vw, 40px);
}

.hub-section-intro {
  max-width: 46ch;
  margin: 14px auto 0;
  color: var(--lp-t2);
  font-size: 17px;
  line-height: 1.55;
  text-align: center;
  text-wrap: pretty;
}

.hub-cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 20px;
  max-width: 1080px;
  margin: clamp(36px, 5vw, 52px) auto 0;
  padding: 0;
  list-style: none;
}

/* A card: the apps face to face, the page's label and line, and what reading it gives. */
.hub-card {
  display: flex;
  flex-direction: column;
  gap: 18px;
  height: 100%;
  padding: 26px 24px 22px;
  border: 1px solid var(--lp-line-2);
  border-radius: 22px;
  background:
    radial-gradient(110% 70% at 100% 0%, color-mix(in srgb, var(--tint) 16%, transparent), transparent 65%),
    color-mix(in srgb, var(--lp-surface) 82%, transparent);
  transition: transform 0.25s var(--lp-ease), border-color 0.25s;
}

.hub-card:hover,
.hub-card:focus-visible {
  border-color: color-mix(in srgb, var(--tint) 55%, var(--lp-line-2));
  transform: translateY(-3px);
}

.hub-card-apps {
  --icon: 44px;
  display: flex;
  align-items: center;
  gap: 10px;
}

.hub-vs {
  color: var(--lp-t2);
  font-family: var(--lp-display);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.hub-guide {
  width: 44px;
  height: 44px;
  padding: 6px;
  border-radius: 24%;
  background: color-mix(in srgb, var(--lp-amber) 16%, var(--lp-surface));
  fill: var(--lp-amber);
  stroke: var(--lp-amber);
  stroke-width: 1.5;
}

.hub-card-text {
  display: grid;
  flex: 1;
  align-content: start;
  gap: 8px;
}

.hub-card-title {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 20px;
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.25;
}

.hub-card-summary {
  color: var(--lp-t2);
  font-size: 15px;
  line-height: 1.5;
}

.hub-card-go {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--lp-accent-text);
  font-size: 14px;
  font-weight: 600;
}

.hub-card-go svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform 0.2s;
}

.hub-card:hover .hub-card-go svg {
  transform: translateX(3px);
}

/* One page in a section: one wide card, laid out in a row. */
.hub-cards.single {
  grid-template-columns: minmax(0, 760px);
  justify-content: center;
}

.hub-cards.single .hub-card {
  flex-direction: row;
  align-items: center;
  gap: 24px;
}

.hub-basis {
  max-width: 1080px;
  margin: clamp(48px, 6vw, 72px) auto 0;
  font-size: 12px;
  font-style: italic;
  text-align: right;
}

/* Narrower screens: one card per row, in a readable column. */
@media (max-width: 900px) {
  .hub-cards {
    grid-template-columns: minmax(0, 560px);
    justify-content: center;
    gap: 16px;
  }
}

@media (max-width: 640px) {
  .hub-card {
    padding: 22px 20px 20px;
  }

  .hub-cards.single .hub-card {
    flex-direction: column;
    align-items: stretch;
    gap: 18px;
  }

  .hub-basis {
    text-align: center;
  }
}

.hub-closing-fine {
  max-width: 52ch;
  text-wrap: pretty;
}
</style>
