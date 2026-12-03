<script setup lang="ts">
import { brandNamed } from '~~/lib/marketing/brands'
import type { ContentTable } from '~~/lib/marketing/types'

// Invariants: a real HTML table (search engines and AI answers read it as one), named by its heading, with row and
// column headers, built to be scanned (owner, 2026-11-30; look from the owner's references, 2026-12-02): a heading
// with a small label, then one glass card on the dark page with each app's glow behind it. Every cell is a short
// answer (tests cap the length), so a row reads in one glance; a cell that opens with Yes, No, Not yet or None listed
// gets a mark (a tick, or a muted dash) beside the same word, so the word still carries the answer. A column that
// names an app shows its icon (MarketingAppIcon, lib/marketing/brands.ts); the columns share one shade (owner,
// 2026-12-03). A row whose feature only one app has (`only`) is highlighted in amber and names that app under its
// question, so the difference reads without colour too. The column names stay pinned under the fixed nav while the
// table scrolls past, at every width. One line under the card says
// when the details were gathered (`basis`); the table has no notes and the page no source list (owner, 2026-12-02).
// The band is wider than the reading column it sits in. At phone widths each row becomes the question on its own
// line with the answers side by side beneath it; explicit roles keep the table semantics that display changes
// would otherwise drop in some readers.
const props = defineProps<{ table: ContentTable, basis?: string }>()
const titleId = useId()
const heads = computed(() => props.table.columns.map(name => ({ name, brand: brandNamed(name) })))
const glows = computed(() => {
  const [first, second] = heads.value.flatMap(head => head.brand ? [head.brand.hue] : [])
  return { '--cmp-columns': `repeat(${props.table.columns.length}, minmax(0, 1fr))`, '--glow-a': first ?? 'var(--lp-primary)', '--glow-b': second ?? first ?? 'var(--lp-amber)' }
})
const mark = (cell: string) => /^(?:\*\*)?Yes\b/.test(cell) ? 'yes' : /^(?:\*\*)?(?:No|Not yet|None listed)\b/.test(cell) ? 'no' : null
</script>

<template>
  <figure class="cmp" :style="glows">
    <div class="cmp-head">
      <p class="eyebrow" aria-hidden="true">Side by side</p>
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
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          <tr v-for="row in table.rows" :key="row.label" role="row" :class="{ 'is-only': row.only !== undefined }">
            <th role="rowheader" scope="row">
              {{ row.label }}
              <span v-if="row.only !== undefined" class="cmp-only">Only in {{ table.columns[row.only] }}</span>
            </th>
            <td v-for="(cell, index) in row.cells" :key="index" role="cell" :class="[{ ours: index === table.ours, wins: index === row.only }, mark(cell)]">
              <svg v-if="mark(cell) === 'yes'" class="cmp-mark" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" /></svg>
              <svg v-else-if="mark(cell) === 'no'" class="cmp-mark" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 8h7" /></svg>
              <span><MarketingRich :text="cell" /></span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <figcaption v-if="basis" class="fine cmp-basis">{{ basis }}</figcaption>
  </figure>
</template>

<style scoped>
/* Wider than the reading column: the card takes up to 1080px, centred on the column (container: .article-main). */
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
  margin-top: 10px;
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

.cmp table {
  width: 100%;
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

.cmp thead th.corner {
  color: var(--lp-t2);
  font-family: var(--lp-text);
  font-size: 13px;
  font-weight: 400;
}

.cmp-app {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.cmp-logo {
  --icon: 28px;
}

/* A feature only one app has: the row in amber, a bar at its start, the app named under the question. */
.cmp tr.is-only > * {
  background: color-mix(in srgb, var(--lp-amber) 7%, transparent);
}

.cmp tr.is-only > th {
  box-shadow: inset 3px 0 0 var(--lp-amber);
}

.cmp-only {
  display: block;
  margin-top: 4px;
  color: var(--lp-amber);
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.02em;
}

.cmp td.wins {
  font-weight: 600;
}

.cmp tbody th {
  width: 28%;
  color: var(--lp-t1);
  font-size: 15px;
  font-weight: 500;
}

.cmp td {
  color: var(--lp-t1);
}

.cmp td.ours {
  font-weight: 500;
}

.cmp td > span {
  vertical-align: middle;
}

.cmp td :deep(strong) {
  font-weight: 600;
}

.cmp td.no {
  color: var(--lp-t2);
}

.cmp-mark {
  display: inline-block;
  width: 16px;
  height: 16px;
  margin-right: 8px;
  vertical-align: middle;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.cmp td.yes .cmp-mark {
  color: var(--lp-accent-text);
}

.cmp td.wins.yes .cmp-mark {
  color: var(--lp-amber);
}

.cmp td :deep(a) {
  color: var(--lp-accent-text);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.cmp-basis {
  margin-top: 16px;
  text-align: center;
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

  .cmp tr.is-only {
    box-shadow: inset 3px 0 0 var(--lp-amber);
  }

  .cmp tr.is-only > th {
    box-shadow: none;
  }

  .cmp-only {
    display: inline;
    margin: 0 0 0 8px;
  }

  .cmp tbody th {
    grid-column: 1 / -1;
    width: auto;
    padding: 16px 12px 4px;
    border-bottom: 0;
    color: var(--lp-t2);
    font-size: 13px;
    letter-spacing: 0.04em;
  }

  .cmp td {
    padding: 8px 12px 16px;
    font-size: 15px;
  }

  .cmp-mark {
    width: 14px;
    height: 14px;
    margin-right: 6px;
  }
}
</style>
