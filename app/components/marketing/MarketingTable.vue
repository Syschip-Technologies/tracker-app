<script setup lang="ts">
import type { ContentTable } from '~~/lib/marketing/types'

// Invariants: a real HTML table (search engines and AI answers read it as one), captioned, with row and column
// headers, built to be scanned (owner, 2026-11-30): every cell is a short answer (tests cap the length), so a row
// reads in one glance; detail belongs in the sections and sources, never in a cell. A cell that opens with Yes, No
// or Not yet gets a mark (a tick, or a muted dash) beside the same word, so the word still carries the answer.
// The column names stay pinned under the fixed nav while the table scrolls past, at every width. All My Days'
// column (`ours`) is marked by its name and a faint tint, never by dimming the other app. At phone widths each row
// becomes the question on its own line with the answers side by side beneath it; explicit roles keep the table
// semantics that display changes would otherwise drop in some readers.
const props = defineProps<{ table: ContentTable }>()
const columns = computed(() => `repeat(${props.table.columns.length}, minmax(0, 1fr))`)
const mark = (cell: string) => /^(?:\*\*)?Yes\b/.test(cell) ? 'yes' : /^(?:\*\*)?(?:No|Not yet)\b/.test(cell) ? 'no' : null
</script>

<template>
  <figure class="cmp" :style="{ '--cmp-columns': columns }">
    <table role="table" :class="{ 'has-ours': table.ours !== undefined }">
      <caption>{{ table.caption }}</caption>
      <thead role="rowgroup">
        <tr role="row">
          <th role="columnheader" scope="col" class="corner"><span class="sr-only">Compared</span></th>
          <th v-for="(column, index) in table.columns" :key="column" role="columnheader" scope="col" :class="{ ours: index === table.ours }">{{ column }}</th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        <tr v-for="row in table.rows" :key="row.label" role="row">
          <th role="rowheader" scope="row">{{ row.label }}</th>
          <td v-for="(cell, index) in row.cells" :key="index" role="cell" :class="[{ ours: index === table.ours }, mark(cell)]">
            <svg v-if="mark(cell) === 'yes'" class="cmp-mark" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" /></svg>
            <svg v-else-if="mark(cell) === 'no'" class="cmp-mark" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 8h7" /></svg>
            <span><MarketingRich :text="cell" /></span>
          </td>
        </tr>
      </tbody>
    </table>
    <figcaption v-if="table.note" class="fine"><MarketingRich :text="table.note" /></figcaption>
  </figure>
</template>

<style scoped>
.cmp {
  margin-top: clamp(48px, 6vw, 72px);
  scroll-margin-top: 96px;
}

.cmp table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 16px;
  line-height: 1.4;
}

.cmp caption {
  padding-bottom: 20px;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: clamp(22px, 2.4vw, 26px);
  font-weight: 500;
  letter-spacing: -0.01em;
  text-align: left;
}

.cmp th,
.cmp td {
  padding: 15px 16px;
  border-bottom: 1px solid var(--lp-line);
  text-align: left;
  vertical-align: middle;
}

/* Pinned under the fixed nav (74px), on the page's own background so rows pass beneath it. */
.cmp thead th {
  position: sticky;
  top: 74px;
  z-index: 1;
  padding-block: 14px;
  border-bottom-color: var(--lp-line-2);
  background: var(--lp-bg-2);
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 16px;
  font-weight: 500;
}

.cmp tbody th {
  width: 26%;
  padding-left: 0;
  color: var(--lp-t2);
  font-size: 15px;
  font-weight: 400;
}

.cmp td {
  color: var(--lp-t1);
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

/* All My Days' column: its name in the accent, a faint tint down the column, rounded at the top. */
.cmp th.ours,
.cmp td.ours {
  background: color-mix(in srgb, var(--lp-primary) 8%, var(--lp-bg-2));
}

.cmp thead th.ours {
  border-radius: 14px 14px 0 0;
  color: var(--lp-accent-text);
}

.cmp td.ours {
  font-weight: 500;
}

.cmp td :deep(a) {
  color: var(--lp-accent-text);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.cmp figcaption {
  margin-top: 14px;
}

/* Phones: the question on its own line, then the answers side by side under the pinned column names. */
@media (max-width: 640px) {
  .cmp table,
  .cmp caption,
  .cmp thead,
  .cmp tbody {
    display: block;
  }

  .cmp thead {
    position: sticky;
    top: 74px;
    z-index: 1;
    background: var(--lp-bg-2);
  }

  .cmp tr {
    display: grid;
    grid-template-columns: var(--cmp-columns);
  }

  .cmp thead th {
    position: static;
    padding: 12px 10px;
    font-size: 14px;
  }

  .cmp thead th.corner {
    display: none;
  }

  .cmp tbody th {
    grid-column: 1 / -1;
    width: auto;
    padding: 16px 0 6px;
    border-bottom: 0;
    font-size: 13px;
    letter-spacing: 0.04em;
  }

  .cmp td {
    padding: 10px 10px 14px;
    font-size: 15px;
  }

  .cmp-mark {
    width: 14px;
    height: 14px;
    margin-right: 6px;
  }
}
</style>
