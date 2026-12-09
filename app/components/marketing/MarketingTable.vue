<script setup lang="ts">
import { TRIAL_DURATION_DAYS } from '~~/lib/domain/billing'
import { BRANDS, brandNamed } from '~~/lib/marketing/brands'
import type { RouteLocationRaw } from 'vue-router'
import type { ContentTable } from '~~/lib/marketing/types'

// Invariants: a real HTML table (search engines and AI answers read it as one), named by its heading, with row and
// column headers, built to be scanned (owner, 2026-11-30; look from the owner's references, 2026-12-02; cells,
// 2026-12-03): a heading, then one glass card on the dark page with each app's glow behind it.
// - Answers are ticks (owner, 2026-12-03): a green tick for yes, a yellow dash for partly (only part of it, or only
//   paid), a grey cross for no, with a few words beside them
//   only where they sell or decide; facts that aren't yes or no (devices, price) are a short title with one line below
//   (TableCell; tests cap both), where an app runs a pill per platform. Screen readers hear "Yes", "Partly" or "No" before the words.
// - No banded rows and one shade for every column (owner, 2026-12-03). Where only one app has the feature (`only`),
//   a small green line under the row's name ("All My Days only", in the column's uppercase) says so (owner, 2026-12-03: not a tinted card or a pill), so the cells
//   stay clean and the difference reads without colour too.
// - A column that names an app shows its icon (MarketingAppIcon, lib/marketing/brands.ts). The column names stay
//   pinned under the fixed nav while the table scrolls past, at every width.
// - A row that recommends All My Days (`ours`, alternatives tables), or our column on a page about other apps, is
//   labelled "Ours" with our mark (owner, 2026-12-03), so the page never passes us off as a neutral pick.
// - With `signup` (our own comparisons), the last row offers the trial under All My Days and, in a matching outline
//   button, a link to each other app's own site, in place of a call to action under the table (owner, 2026-12-03).
//   Outbound links open a new tab and pass no referrer or endorsement.
// - One line under the card says when the details were gathered (`basis`); the table has no notes and the page no
//   source list (owner, 2026-12-02).
// The band is wider than the reading column it sits in. At phone widths each row becomes the question on its own
// line with the answers side by side beneath it; explicit roles keep the table semantics that display changes
// would otherwise drop in some readers.
const props = defineProps<{ table: ContentTable, basis?: string, signup?: RouteLocationRaw }>()
const titleId = useId()
const heads = computed(() => props.table.columns.map(name => ({ name, brand: brandNamed(name) })))
const glows = computed(() => {
  const [first, second] = heads.value.flatMap(head => head.brand ? [head.brand.hue] : [])
  return { '--cmp-columns': `repeat(${props.table.columns.length}, minmax(0, 1fr))`, '--glow-a': first ?? 'var(--lp-primary)', '--glow-b': second ?? first ?? 'var(--lp-amber)' }
})
</script>

<template>
  <figure class="cmp" :class="{ many: table.columns.length > 2 }" :style="glows">
    <div class="cmp-head">
      <h2 :id="titleId" class="cmp-title">{{ table.caption }}</h2>
    </div>
    <div class="cmp-card">
      <table role="table" :aria-labelledby="titleId">
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col" class="corner">Criteria</th>
            <th v-for="(head, index) in heads" :key="head.name" role="columnheader" scope="col" :class="{ ours: index === table.ours }">
              <span class="cmp-app">
                <MarketingAppIcon v-if="head.brand" :brand="head.brand" class="cmp-logo" />
                {{ head.name }}
              </span>
              <span v-if="index === table.ours && !signup" class="cmp-ours"><Logo class="cmp-ours-mark" />Ours</span>
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          <tr v-for="row in table.rows" :key="row.label" role="row">
            <th role="rowheader" scope="row">
              {{ row.label }}
              <span v-if="row.ours" class="cmp-ours"><Logo class="cmp-ours-mark" />Ours</span>
              <span v-if="row.only !== undefined" class="cmp-only">
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5l1.6 4.9 4.9 1.6-4.9 1.6L8 14.5l-1.6-4.9L1.5 8l4.9-1.6z" /></svg>
                {{ table.columns[row.only] }} only
              </span>
            </th>
            <td v-for="(cell, index) in row.cells" :key="index" role="cell" :class="[{ ours: index === table.ours }, cell.mark]">
              <div class="cmp-cell" :class="{ 'has-app': cell.app }">
                <MarketingAppIcon v-if="cell.app" :brand="BRANDS[cell.app]" class="cmp-cell-icon" />
                <span v-if="cell.mark" class="cmp-mark" aria-hidden="true">
                  <svg v-if="cell.mark === 'yes'" viewBox="0 0 16 16"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" /></svg>
                  <svg v-else-if="cell.mark === 'partly'" viewBox="0 0 16 16"><path d="M4.5 8h7" /></svg>
                  <svg v-else viewBox="0 0 16 16"><path d="M5 5l6 6M11 5l-6 6" /></svg>
                </span>
                <div class="cmp-text">
                  <span v-if="cell.mark" class="sr-only">{{ { yes: 'Yes', partly: 'Partly', no: 'No' }[cell.mark] }}{{ cell.title ? ', ' : '' }}</span>
                  <span v-if="cell.title" class="cmp-cell-title"><MarketingRich :text="cell.title" /></span>
                  <span v-if="cell.sub" class="cmp-cell-sub"><MarketingRich :text="cell.sub" /></span>
                  <ul v-if="cell.pills" class="cmp-pills">
                    <li v-for="pill in cell.pills" :key="pill">{{ pill }}</li>
                  </ul>
                </div>
              </div>
            </td>
          </tr>
          <tr v-if="signup" role="row" class="cmp-actions">
            <th role="rowheader" scope="row">Try it</th>
            <td v-for="(head, index) in heads" :key="head.name" role="cell">
              <div v-if="index === table.ours" class="cmp-try">
                <NuxtLink :to="signup" class="btn-solid btn-small">Try All My Days free</NuxtLink>
                <span class="cmp-cell-sub">{{ TRIAL_DURATION_DAYS }} days free, no card</span>
              </div>
              <div v-else-if="head.brand?.site" class="cmp-try">
                <a :href="head.brand.site.url" target="_blank" rel="noopener noreferrer nofollow" class="btn-small cmp-out">
                  Visit {{ head.name }}
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 10.5 10.5 5.5M6.5 5.5h4v4" /></svg>
                  <span class="sr-only">(opens in a new tab)</span>
                </a>
                <span class="cmp-cell-sub">{{ head.brand.site.label }}</span>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <figcaption v-if="basis" class="fine cmp-basis">{{ basis }}</figcaption>
  </figure>
</template>

<style scoped>
/* Wider than the reading column: the card takes up to 1080px, centred on the column (container: its .band in MarketingArticle). */
.cmp {
  --cmp-wide: min(1080px, 100cqw);
  position: relative;
  width: var(--cmp-wide);
  margin: clamp(56px, 7vw, 88px) calc((100% - var(--cmp-wide)) / 2) 0;
  scroll-margin-top: 96px;
}

/* Each app's colour glows softly behind its side of the card. */
.cmp::before {
  content: '';
  position: absolute;
  inset: 10% -8% -6%;
  z-index: 0;
  background:
    radial-gradient(42% 60% at 22% 45%, color-mix(in srgb, var(--glow-a) 22%, transparent), transparent 72%),
    radial-gradient(42% 60% at 80% 60%, color-mix(in srgb, var(--glow-b) 18%, transparent), transparent 72%);
  filter: blur(24px);
  pointer-events: none;
}

.cmp > * {
  position: relative;
  z-index: 1;
}

.cmp-head {
  margin-bottom: clamp(20px, 3vw, 28px);
}

.cmp-title {
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: clamp(26px, 3.4vw, 40px);
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1.12;
  text-wrap: balance;
}

/* overflow: clip rounds the corners without creating a scroll container, so the column names can still stick. */
.cmp-card {
  overflow: clip;
  border: 1px solid var(--lp-line-2);
  border-radius: 22px;
  background: color-mix(in srgb, var(--lp-surface) 72%, transparent);
  box-shadow: 0 30px 80px -40px rgba(0, 0, 0, 0.8);
}

/* Fixed layout: the apps' columns share the width equally, whatever their answers hold (pills wrap). */
.cmp table {
  width: 100%;
  table-layout: fixed;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 16px;
  line-height: 1.4;
}

.cmp th,
.cmp td {
  padding: 17px clamp(16px, 2vw, 24px);
  border-bottom: 1px solid var(--lp-line);
  text-align: left;
  vertical-align: middle;
}

.cmp tbody tr:last-child > * {
  border-bottom: 0;
}

/* Pinned under the fixed nav (74px), opaque so rows pass beneath it. */
.cmp thead th {
  position: sticky;
  top: 74px;
  z-index: 1;
  padding-block: 18px;
  border-bottom-color: var(--lp-line-2);
  background: var(--lp-surface);
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 17px;
  font-weight: 600;
}

/* The criteria column: small uppercase labels, as the landing's section labels, set off by a vertical rule. */
.cmp thead th.corner,
.cmp tbody th {
  border-right: 1px solid var(--lp-line-2);
  font-family: var(--lp-display);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.1em;
  line-height: 1.5;
  text-transform: uppercase;
}

.cmp thead th.corner {
  width: 26%;
  color: var(--lp-t2);
}

.cmp-app {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.cmp-logo {
  --icon: 28px;
}

/* Each label sits on the first line of its row's answers (15.5px type with a 20px mark). */
.cmp tbody th {
  padding-top: 20px;
  color: color-mix(in srgb, var(--lp-t1) 78%, transparent);
}

.cmp tbody th,
.cmp td {
  vertical-align: top;
}

.cmp-cell {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.cmp-text {
  display: grid;
  align-content: center;
  gap: 2px;
  min-width: 0;
  min-height: 22px;
}

.cmp-cell-title {
  color: var(--lp-t1);
  font-size: 15.5px;
  font-weight: 600;
  line-height: 1.35;
}

.cmp-cell-sub {
  color: var(--lp-t2);
  font-size: 13.5px;
  line-height: 1.4;
}

/* An app to consider: its icon before its name, on the name's line. */
.cmp-cell-icon {
  --icon: 24px;
  margin-top: -1px;
}

/* A yes: a green tick on a green disc. A no: a grey cross, its words muted. Words beside a mark are a note, lighter
   than a fact's title, and muted outside our column. */
.cmp-mark {
  display: inline-grid;
  flex-shrink: 0;
  place-items: center;
  width: 20px;
  height: 20px;
  margin-top: 1px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--lp-green) 16%, transparent);
  color: var(--lp-green);
}

.cmp-mark svg {
  width: 13px;
  height: 13px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.cmp td.partly .cmp-mark {
  background: color-mix(in srgb, var(--lp-yellow) 16%, transparent);
  color: var(--lp-yellow);
}

.cmp td.no .cmp-mark {
  background: var(--lp-line);
  /* The muted text colour, not the faintest: the cross alone answers the cell, so it keeps 3:1 or more. */
  color: var(--lp-t2);
}

.cmp td.yes .cmp-cell-title,
.cmp td.partly .cmp-cell-title,
.cmp td.no .cmp-cell-title {
  font-weight: 500;
}

.cmp td.no .cmp-cell-title,
.cmp td.partly:not(.ours) .cmp-cell-title,
.cmp td.yes:not(.ours) .cmp-cell-title {
  color: var(--lp-t2);
}

/* A row that recommends All My Days on a page about other apps: labelled as ours, in our colour, with our mark. */
.cmp-ours {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  color: var(--lp-accent-text);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.4;
}

.cmp-ours-mark {
  width: auto;
  height: 13px;
}

/* Only one app has it: a small green line, with a spark, under the row's name. */
.cmp-only {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 6px;
  color: var(--lp-green);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.4;
}

.cmp-only svg {
  flex-shrink: 0;
  width: 11px;
  height: 11px;
  fill: currentColor;
}

.cmp-text :deep(a) {
  color: var(--lp-accent-text);
  text-decoration: underline;
  text-underline-offset: 3px;
}

/* The last row on our comparisons: the trial under All My Days, the other app's own site under it. */
.cmp-actions > * {
  vertical-align: middle;
}

.cmp-try {
  display: grid;
  width: fit-content;
  max-width: 100%;
  justify-items: start;
  gap: 8px;
}

.cmp-try > .cmp-cell-sub {
  justify-self: stretch;
  text-align: center;
}

/* The other app's site: an outline button the size of ours, so the row reads as a pair. */
.cmp td .cmp-out {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 1px solid var(--lp-line-2);
  border-radius: 999px;
  background: color-mix(in srgb, var(--lp-surface) 60%, transparent);
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-weight: 500;
  text-decoration: none;
  white-space: nowrap;
  transition: border-color 0.2s, color 0.2s;
}

.cmp td .cmp-out:hover {
  border-color: color-mix(in srgb, var(--glow-b) 60%, var(--lp-line-2));
}

/* Where an app runs: a pill per platform, ours in our colour. */
.cmp-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.cmp-pills li {
  padding: 2px 9px;
  border: 1px solid var(--lp-line-2);
  border-radius: 999px;
  color: var(--lp-t2);
  font-size: 12.5px;
  line-height: 1.5;
}

.cmp td.ours .cmp-pills li {
  border-color: color-mix(in srgb, var(--lp-primary) 45%, transparent);
  background: color-mix(in srgb, var(--lp-primary) 12%, transparent);
  color: var(--lp-t1);
}

.cmp-out svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.cmp-basis.fine {
  margin-top: 16px;
  color: var(--lp-t3);
  text-align: right;
}

/* Three or more columns on narrower screens: each name sits under its icon and may wrap, so every column's name shows
   whole whatever the width. */
@media (max-width: 960px) {
  .cmp.many thead th {
    padding-inline: 10px;
  }

  .cmp.many .cmp-app {
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    font-size: 14px;
    line-height: 1.2;
    overflow-wrap: break-word;
  }
}

/* Phones: the question on its own line, then the answers side by side under the pinned column names. */
@media (max-width: 640px) {
  .cmp table,
  .cmp thead,
  .cmp tbody {
    display: block;
  }

  .cmp thead {
    position: sticky;
    top: 74px;
    z-index: 1;
    background: var(--lp-surface);
  }

  .cmp tr {
    display: grid;
    grid-template-columns: var(--cmp-columns);
  }

  .cmp thead th {
    position: static;
    padding: 14px 12px;
    font-size: 15px;
  }

  .cmp thead th.corner {
    display: none;
  }

  .cmp-app {
    gap: 8px;
  }

  .cmp-logo {
    --icon: 22px;
  }

  .cmp tbody th {
    grid-column: 1 / -1;
    width: auto;
    padding: 16px 12px 4px;
    border-right: 0;
    border-bottom: 0;
    color: var(--lp-t2);
    font-size: 11.5px;
  }

  .cmp td {
    padding: 8px 12px 16px;
  }

  .cmp-only,
  .cmp-ours {
    display: inline-flex;
    margin: 0 0 0 8px;
  }

  .cmp.many td {
    padding-inline: 8px;
  }

  .cmp.many .cmp-cell-title {
    font-size: 14px;
  }

  .cmp.many thead th {
    padding-inline: 6px;
  }

  .cmp.many .cmp-app {
    font-size: 12px;
  }

  /* Three or more columns on a phone: a mark sits above its words, so a qualifier never runs into the next column. */
  .cmp.many .cmp-cell,
  .cmp .cmp-cell.has-app {
    flex-direction: column;
    gap: 4px;
  }

  /* Narrow cells: a long word may wrap rather than run into the next column. */
  .cmp-text {
    overflow-wrap: break-word;
  }

  /* The last row's two buttons share a narrow row: their labels wrap inside their cells. */
  .cmp-try .btn-small,
  .cmp td .cmp-out {
    max-width: 100%;
    padding-inline: 12px;
    text-align: center;
    white-space: normal;
  }

  .cmp-cell {
    gap: 8px;
  }

  .cmp-mark {
    width: 18px;
    height: 18px;
  }

}
</style>
