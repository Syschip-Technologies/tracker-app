<script setup lang="ts">
import { TRIAL_DURATION_DAYS } from '~~/lib/domain/billing'
import { BRANDS } from '~~/lib/marketing/brands'
import { contentPageById } from '~~/lib/marketing/pages'
import { LANDING_MEDIA_AVAILABLE, STORY_SCREENSHOT } from '~~/lib/marketing/site'
import type { ContentPage } from '~~/lib/marketing/types'

// Invariants: the one place All My Days speaks on a page about other apps (owner, 2026-11-29), labelled "From All My
// Days" and apart from the comparison; on guides it is the offer where the reader would otherwise start by hand.
// - In the look of "Where All My Days is stronger", built to be scanned and to convert (owner, 2026-12-03): a label, a
//   short heading, three ticked lines of a few words (`points`, or one short `text` on guides), one button and the
//   product beside them over our glow. No bordered card: it is its own band on comparison pages.
// - It opens with a small branded label (our mark, "From All My Days") so it reads as ours at a glance. The trial link
//   counts as the 'panel' placement, with one fine line on the trial under it. Our own comparisons follow (`compare`):
//   the word "Compare", then one outline button each with both apps' icons, "All My Days vs <app>", secondary to the
//   trial.
const props = defineProps<{ page: ContentPage }>()
const { signupLink } = usePublicFunnel()
const fine = `${TRIAL_DURATION_DAYS} days free, no card needed.`
const compare = (props.page.panel?.compare ?? []).flatMap(id => contentPageById(id) ?? [])
  .map(page => ({ path: page.path, apps: (page.matchup ?? ['all-my-days']).map(id => BRANDS[id]) }))
</script>

<template>
  <aside v-if="page.panel" class="panel" :aria-labelledby="`${page.id}-panel`">
    <div class="panel-body">
      <p class="panel-badge"><Logo class="panel-badge-mark" />From All My Days</p>
      <h2 :id="`${page.id}-panel`" class="panel-title">{{ page.panel.title }}</h2>
      <ul v-if="page.panel.points" class="panel-points">
        <li v-for="point in page.panel.points" :key="point">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" /></svg>
          <span><MarketingRich :text="point" /></span>
        </li>
      </ul>
      <p v-else-if="page.panel.text" class="panel-text"><MarketingRich :text="page.panel.text" /></p>
      <div class="panel-actions">
        <NuxtLink :to="signupLink(page.id, 'panel')" class="btn-solid">Try All My Days free</NuxtLink>
        <p class="fine panel-fine">{{ fine }}</p>
      </div>
      <nav v-if="compare.length" class="panel-compare" aria-label="Compare All My Days">
        <span class="panel-compare-label">Compare</span>
        <div class="panel-compare-links">
          <NuxtLink v-for="item in compare" :key="item.path" :to="item.path" class="panel-chip">
            <template v-for="(app, index) in item.apps" :key="app.name">
              <span v-if="index" class="panel-chip-vs">vs</span>
              <span class="panel-chip-app"><MarketingAppIcon :brand="app" />{{ app.name }}</span>
            </template>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" /></svg>
          </NuxtLink>
        </div>
      </nav>
    </div>
    <figure v-if="LANDING_MEDIA_AVAILABLE" class="panel-figure">
      <img
        :src="STORY_SCREENSHOT.src"
        :alt="STORY_SCREENSHOT.alt"
        :width="STORY_SCREENSHOT.width"
        :height="STORY_SCREENSHOT.height"
        loading="lazy"
        decoding="async"
      >
    </figure>
  </aside>
</template>

<style scoped>
/* Words and product side by side when there is room (a container query: the panel sits in bands and columns of
   different widths); the product drops below the words when narrow. Our colour glows behind both. */
.panel {
  position: relative;
  container-type: inline-size;
  display: grid;
  gap: clamp(28px, 4vw, 48px);
  max-width: 1080px;
  margin: clamp(48px, 6vw, 72px) auto 0;
}

.panel::before {
  content: '';
  position: absolute;
  inset: -16% -8%;
  z-index: 0;
  background:
    radial-gradient(40% 55% at 12% 20%, color-mix(in srgb, var(--lp-primary) 24%, transparent), transparent 70%),
    radial-gradient(40% 55% at 88% 85%, color-mix(in srgb, var(--lp-amber) 12%, transparent), transparent 70%);
  filter: blur(30px);
  pointer-events: none;
}

.panel > * {
  position: relative;
  z-index: 1;
}

@container (min-width: 720px) {
  .panel {
    grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
    align-items: center;
  }
}

/* Ours at a glance: our mark and name in a small pill of our colour, in the tables' uppercase label style. */
.panel-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px 8px 12px;
  border: 1px solid color-mix(in srgb, var(--lp-primary) 40%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--lp-primary) 12%, transparent);
  color: var(--lp-accent-text);
  font-family: var(--lp-display);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.12em;
  line-height: 1.4;
  text-transform: uppercase;
}

.panel-badge-mark {
  height: 16px;
  width: auto;
}

.panel-title {
  margin-top: 16px;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: clamp(28px, 3.4vw, 40px);
  font-weight: 600;
  letter-spacing: -0.025em;
  line-height: 1.1;
  text-wrap: balance;
}

/* One ticked line each, as "Where All My Days is stronger". */
.panel-points {
  display: grid;
  gap: 12px;
  margin: 24px 0 0;
  padding: 0;
  list-style: none;
}

.panel-points li {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  color: var(--lp-t1);
  font-size: 17px;
  line-height: 1.45;
}

.panel-points svg {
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

.panel-text {
  max-width: 52ch;
  margin-top: 18px;
  color: var(--lp-t1);
  font-size: 17px;
  line-height: 1.6;
}

.panel-actions {
  display: grid;
  width: fit-content;
  max-width: 100%;
  justify-items: start;
  gap: 12px;
  margin-top: 28px;
}

.panel-fine {
  justify-self: stretch;
  text-align: center;
}

/* Our own comparisons: quiet chips after the button, each with the other app's icon, as in the Compare menu. */
.panel-compare {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-top: 22px;
  padding-top: 18px;
  border-top: 1px solid var(--lp-line);
}

.panel-compare-label {
  flex-basis: 100%;
  color: var(--lp-t2);
  font-family: var(--lp-display);
  font-size: 14px;
  font-weight: 500;
}

.panel-compare-links {
  display: grid;
  justify-items: start;
  gap: 10px;
  min-width: 0;
  max-width: 100%;
}

/* One outline button per comparison: both apps' icons and names, a quiet "vs" between. */
.panel-chip {
  --icon: 22px;
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 6px 14px 6px 7px;
  border: 1px solid var(--lp-line-2);
  border-radius: 999px;
  background: color-mix(in srgb, var(--lp-surface) 70%, transparent);
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 14px;
  font-weight: 500;
  transition: border-color 0.2s;
}

.panel-chip-app {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  white-space: nowrap;
}

.panel-chip-vs {
  color: var(--lp-t2);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.panel-chip:hover,
.panel-chip:focus-visible {
  border-color: color-mix(in srgb, var(--lp-accent-text) 55%, var(--lp-line-2));
}

.panel-chip svg {
  width: 13px;
  height: 13px;
  fill: none;
  stroke: var(--lp-t2);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform 0.2s;
}

.panel-chip:hover svg {
  transform: translateX(2px);
}

.panel-figure img {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 14px;
  mask-image: linear-gradient(to bottom, #000 78%, transparent);
}
</style>
