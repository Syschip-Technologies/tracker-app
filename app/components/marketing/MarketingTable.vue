<script setup lang="ts">
import type { ContentTable } from '~~/lib/marketing/types'

// Invariants: a real HTML table (search engines and AI answers read it as one), captioned, with row and column
// headers. Rows are questions and each cell opens with its answer in bold, so it reads at a glance. All My Days'
// column (`ours`, our own comparisons) is marked by its header and a faint tint, never by dimming the other app:
// both columns keep the same text contrast. At phone widths each row stacks into a block whose cells carry their
// column name; explicit roles keep the table semantics that display:block would otherwise drop in some readers.
defineProps<{ table: ContentTable }>()
</script>

<template>
  <figure class="cmp">
    <table role="table" :class="{ 'has-ours': table.ours !== undefined }">
      <caption>{{ table.caption }}</caption>
      <thead role="rowgroup">
        <tr role="row">
          <th role="columnheader" scope="col"><span class="sr-only">Compared</span></th>
          <th v-for="(column, index) in table.columns" :key="column" role="columnheader" scope="col" :class="{ ours: index === table.ours }">{{ column }}</th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        <tr v-for="row in table.rows" :key="row.label" role="row">
          <th role="rowheader" scope="row">{{ row.label }}</th>
          <td v-for="(cell, index) in row.cells" :key="index" role="cell" :data-label="table.columns[index]" :class="{ ours: index === table.ours }">
            <MarketingRich :text="cell" />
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
  scroll-margin-top: 104px;
}

.cmp table {
  width: 100%;
  border-collapse: collapse;
  font-size: 15px;
  line-height: 1.5;
}

.cmp caption {
  padding-bottom: 18px;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: clamp(20px, 2.2vw, 24px);
  font-weight: 500;
  text-align: left;
}

.cmp th,
.cmp td {
  padding: 14px 16px 14px 0;
  border-bottom: 1px solid var(--lp-line);
  text-align: left;
  vertical-align: top;
}

.cmp thead th {
  padding-top: 0;
  border-bottom-color: var(--lp-line-2);
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 15px;
  font-weight: 500;
}

.cmp tbody th {
  width: 18%;
  color: var(--lp-t1);
  font-weight: 600;
}

.cmp td {
  color: var(--lp-t2);
}

.cmp td :deep(strong) {
  color: var(--lp-t1);
  font-weight: 600;
}

/* With an ours column every value cell takes the same inset, so text never meets the tinted column's edge. */
.cmp .has-ours td,
.cmp .has-ours thead th:not(:first-child) {
  padding-left: 16px;
}

.cmp th.ours,
.cmp td.ours {
  background: color-mix(in srgb, var(--lp-primary) 7%, transparent);
}

.cmp .has-ours thead th {
  padding-top: 12px;
}

.cmp thead th.ours {
  border-radius: 14px 14px 0 0;
  color: var(--lp-accent-text);
}

.cmp td :deep(a) {
  color: var(--lp-accent-text);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.cmp figcaption {
  margin-top: 14px;
}

@media (max-width: 720px) {
  .cmp table,
  .cmp tbody,
  .cmp tr,
  .cmp th,
  .cmp td {
    display: block;
  }

  .cmp thead {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .cmp tbody tr {
    padding: 18px 0 10px;
    border-bottom: 1px solid var(--lp-line);
  }

  .cmp tbody th {
    width: auto;
    padding: 0 0 8px;
    border: 0;
  }

  .cmp td {
    padding: 0 0 10px;
    border: 0;
  }

  .cmp .has-ours td {
    padding-inline: 12px;
  }

  .cmp td.ours {
    margin-bottom: 10px;
    padding: 10px 12px;
    border-radius: 12px;
  }

  .cmp td.ours::before {
    color: var(--lp-accent-text);
  }

  .cmp td::before {
    content: attr(data-label);
    display: block;
    color: var(--lp-t3);
    font-family: var(--lp-display);
    font-size: 12px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }
}
</style>
