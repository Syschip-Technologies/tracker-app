<script setup lang="ts">
	import type { DayEntry } from '~~/lib/domain/appData';
	import { weekdayIndexUTC } from '~~/lib/domain/weekStart';

	type CardItem = { kind: 'card'; dateKey: string; width: number; lines: number };
	type DividerItem = { kind: 'divider'; width: number; lines: number };
	type Item = CardItem | DividerItem;

const props = defineProps<{
  days: string[];
  getDay: (dateKey: string) => DayEntry | undefined;
  today: string;
  gap?: number; // px gap between cards
  baseLines?: number;
  maxLines?: number;
  exampleDateKey?: string | null;
}>();

const emit = defineEmits<{
  'open-day': [dateKey: string];
  'add-today-entry': [];
  'clear-example': [];
}>();

const GAP = computed(() => props.gap ?? 8);
const BASE_LINES = computed(() => Math.max(1, props.baseLines ?? 3));
const MAX_LINES = computed(() => Math.max(BASE_LINES.value, props.maxLines ?? 5));

const MAX_CARD_WIDTH = 640;
const CARD_TEXT_PADDING = 24; // horizontal text area padding inside card
const TEXT_EDGE_BUFFER = 12;  // small buffer for edges
const HEADER_PAD = 24;
const DIVIDER_WIDTH = 10; // visual separator spacing budget (includes line + side padding)

// preference: whether to show week dividers in Month Flow
const { showMonthFlowWeekSeparator, weekStartsOn } = useUserPreferences();

const containerRef = ref<HTMLDivElement | null>(null);
let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let spaceWidth = 4;
let resizeObserver: ResizeObserver | null = null;

const getSansFontStack = () => {
  if (!import.meta.client) return 'Outfit, sans-serif';
  try {
    const css = getComputedStyle(document.documentElement).getPropertyValue('--font-sans')?.trim();
    if (css && css.length > 0) {
      return css;
    }
  } catch {
    // ignore
  }
  return 'Outfit, sans-serif';
};

const getTextFontSpec = () => `14px ${getSansFontStack()}`;
const getHeaderFontSpec = () => `12px ${getSansFontStack()}`;

function ensureCtx(fontSpec: string, trackSpace = false) {
  if (!import.meta.client) return null;
  if (!canvas) canvas = document.createElement('canvas');
  if (!ctx) ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.font = fontSpec;
  if (trackSpace) {
    spaceWidth = ctx.measureText(' ').width || 4;
  }
  return ctx;
}

function measureLines(text: string, available: number): number {
  const t = text.trim();
  if (!t) return 1;
  const mctx = ensureCtx(getTextFontSpec(), true);
  if (!mctx || available <= 0) return Number.POSITIVE_INFINITY;
  const words = t.split(/\s+/);
  let lines = 1;
  let current = 0;
  for (const w of words) {
    if (!w) continue;
    const ww = mctx.measureText(w).width;
    if (ww > available) return Number.POSITIVE_INFINITY; // longest word does not fit
    if (current === 0) current = ww;
    else if (current + spaceWidth + ww <= available) current += spaceWidth + ww;
    else { lines++; current = ww; }
  }
  return lines;
}

function headerMinWidth(dateKey: string, showWeekday = true): number {
  const [y = 1970, m = 1, d = 1] = dateKey.split('-').map(n => parseInt(n, 10));
  const date = new Date(y, (m || 1) - 1, d || 1);
  const weekdayShort = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][date.getDay()] ?? 'Sun';
  const label = showWeekday ? `${d} | ${weekdayShort}` : String(d);
  const hctx = ensureCtx(getHeaderFontSpec());
  if (!hctx) return 64; // tighter fallback for empty cards
  const w = hctx.measureText(label).width + HEADER_PAD;
  return Math.max(74, Math.ceil(w));
}

function minWidthForLines(text: string, lines: number): number {
  const t = text.trim();
  // For empty content, defer to header minimum width only
  if (!t) return 0;
  const mctx = ensureCtx(getTextFontSpec(), true);
  if (!mctx) return 64;
  // binary search width where measured lines <= lines
  // allow contraction below previous card min width as long as 3-line fit is preserved
  let left = 32;
  let right = MAX_CARD_WIDTH;
  let best = MAX_CARD_WIDTH;
  while (left <= right) {
    const mid = (left + right) >> 1;
    const available = Math.max(0, mid - CARD_TEXT_PADDING - TEXT_EDGE_BUFFER);
    const need = measureLines(t, available);
    if (need <= lines) { best = mid; right = mid - 1; }
    else left = mid + 1;
  }
  return best;
}

const rows = ref<Item[][]>([]);
const measuring = ref(false);
// cache for minWidthForLines per (dateKey, lines)
const widthCache = new Map<string, Map<number, number>>();

function widthForLines(dateKey: string, text: string, lines: number): number {
  const hmin = headerMinWidth(dateKey, true);
  let cacheForKey = widthCache.get(dateKey);
  if (!cacheForKey) { cacheForKey = new Map(); widthCache.set(dateKey, cacheForKey); }
  if (!cacheForKey.has(lines)) {
    const mw = Math.max(hmin, minWidthForLines(text, lines));
    cacheForKey.set(lines, mw);
  }
  return cacheForKey.get(lines)!;
}

	function recomputeTightRow(items: Item[], targetWidth: number, gap: number, base: number, maxL: number, textsByKey: Record<string, string>) {
	  if (items.length === 0) return items;
	  const totalGaps = (items.length - 1) * gap;
	  const budget = Math.max(0, targetWidth - totalGaps);

	  // initialize all to base lines
	  const lines = items.map((it) => (it.kind === 'card' ? base : 0));
	  let widths = items.map((it, i) => it.kind === 'card'
	    ? widthForLines(it.dateKey, textsByKey[it.dateKey] ?? '', lines[i] ?? base)
	    : it.width);

  const sum = () => widths.reduce((a, b) => a + b, 0);
  let current = sum();

  // If too wide, increase lines where it reduces width the most (greedy)
	  while (current > budget + 0.5) {
	    let bestIdx = -1;
	    let bestDelta = 0; // amount we could reduce by adding one line
	    for (let i = 0; i < items.length; i++) {
	      const item = items[i];
	      if (!item || item.kind !== 'card') continue;
	      const currentLines = lines[i] ?? 0;
	      if (currentLines >= maxL) continue;
	      const wNow = widths[i] ?? 0;
	      const wNext = widthForLines(item.dateKey, textsByKey[item.dateKey] ?? '', currentLines + 1);
	      const delta = wNow - wNext; // positive means reduction
	      if (delta > bestDelta + 0.25) { bestDelta = delta; bestIdx = i; }
	    }
	    if (bestIdx === -1 || bestDelta <= 0.25) break; // cannot reduce meaningfully
	    lines[bestIdx] = (lines[bestIdx] ?? 0) + 1;
	    const bestItem = items[bestIdx];
	    if (bestItem && bestItem.kind === 'card') {
	      widths[bestIdx] = widthForLines(bestItem.dateKey, textsByKey[bestItem.dateKey] ?? '', lines[bestIdx] ?? base);
	    }
	    current = sum();
	  }

  // If under budget, scale widths proportionally to fill while respecting
  // per-card caps (20% by default) and MAX_CARD_WIDTH. This mirrors the
  // weekflow approach and avoids giving large amounts to a single card.
  if (current < budget - 0.5) {
    const scaled = scaleRowWidthsToFill(widths, items, textsByKey, budget);
    widths = scaled;
  }

	  // Write back
	  for (let i = 0; i < items.length; i++) {
	    const item = items[i];
	    if (!item) continue;
	    item.width = widths[i] ?? item.width;
	    item.lines = lines[i] ?? item.lines;
	  }
	  return items;
	}

function shouldInsertDivider(row: Item[], nextDateKey: string): boolean {
  if (!showMonthFlowWeekSeparator.value) return false;
  if (row.length === 0) return false;
  if (weekdayIndexUTC(nextDateKey, weekStartsOn.value) !== 0) return false;
  // Ensure last item isn't already a divider
  const last = row[row.length - 1];
  if (!last || last.kind === 'divider') return false;
  return true;
}

function buildRows() {
  const node = containerRef.value;
  const width = node?.clientWidth ?? 0;
  const containerWidth = Math.max(0, width);
  const out: Item[][] = [];
  let row: Item[] = [];
  let used = 0;

  const base = BASE_LINES.value;
  const maxL = MAX_LINES.value;

	  const textsByKey: Record<string, string> = {};
	  for (let i = 0; i < props.days.length; i++) {
	    const dateKey = props.days[i];
	    if (!dateKey) continue;
	    const entry = props.getDay(dateKey);
	    const text = (entry?.text ?? '').trim();
	    textsByKey[dateKey] = text;
	    const hmin = headerMinWidth(dateKey, true);

    const minW = Math.max(hmin, minWidthForLines(text, base));
    const insertDivider = shouldInsertDivider(row, dateKey);
    const need = (row.length === 0 ? 0 : GAP.value)
      + (insertDivider ? (DIVIDER_WIDTH + GAP.value) : 0)
      + minW;

    if (used + need <= containerWidth || row.length === 0) {
      if (insertDivider) {
        // account: if row not empty, one gap precedes divider
        const gapBeforeDivider = row.length === 0 ? 0 : GAP.value;
        row.push({ kind: 'divider', width: DIVIDER_WIDTH, lines: 0 });
        used += gapBeforeDivider + DIVIDER_WIDTH;
      }
      // add the card; one gap before it always now (divider or previous card exists)
      const gapBeforeCard = row.length === 0 ? 0 : GAP.value;
      row.push({ kind: 'card', dateKey, width: minW, lines: base });
      used += gapBeforeCard + minW;
    } else {
      // Try to force-fit into this row by allowing more lines (up to max)
      const gapForCard = row.length === 0 ? 0 : GAP.value;
      const leftover = Math.max(0, containerWidth - used - gapForCard);
      let forced: Item | null = null;
      if (leftover > 0) {
        for (let l = base + 1; l <= maxL; l++) {
          const w = Math.max(hmin, minWidthForLines(text, l));
          if (w <= leftover) { forced = { kind: 'card', dateKey, width: w, lines: l }; break; }
        }
      }
      if (forced) {
        // Try to include divider if enabled and space allows
        const canInsertDivider = shouldInsertDivider(row, dateKey);
        if (canInsertDivider) {
          const extraForDivider = DIVIDER_WIDTH + GAP.value; // divider width + extra gap after divider
          if (forced.width + extraForDivider <= leftover) {
            // Insert divider then card
            const gapBeforeDivider = row.length === 0 ? 0 : GAP.value;
            row.push({ kind: 'divider', width: DIVIDER_WIDTH, lines: 0 });
            used += gapBeforeDivider + DIVIDER_WIDTH;

            const gapBeforeCard = row.length === 0 ? 0 : GAP.value;
            row.push(forced);
            used += gapBeforeCard + forced.width;
          } else {
            // Not enough space for divider; add just the card
            row.push(forced);
            used += gapForCard + forced.width;
          }
        } else {
          row.push(forced);
          used += gapForCard + forced.width;
        }
      } else {
        // Close current row, start new with this card
        out.push(row);
        row = [{ kind: 'card', dateKey, width: minW, lines: base }];
        used = minW;
        continue;
      }
      // Row is complete with forced-fit card; close it and reset
      out.push(row);
      row = [];
      used = 0;
    }
  }

  if (row.length > 0) out.push(row);

  // Append divider at end of rows that end on week-end when the next row starts a new week.
	  if (showMonthFlowWeekSeparator.value) {
	    for (let r = 0; r < out.length - 1; r++) {
	      const current = out[r];
	      const next = out[r + 1];
	      if (!current || !next) continue;
	      const lastCardIdx = [...current].reverse().findIndex(it => it.kind === 'card');
	      const lastIdx = lastCardIdx === -1 ? -1 : (current.length - 1 - lastCardIdx);
	      const firstNextCard = next.find(it => it.kind === 'card');
	      if (lastIdx >= 0 && firstNextCard?.dateKey) {
	        const lastCard = current[lastIdx];
	        const endsWeek = lastCard?.kind === 'card'
	          && weekdayIndexUTC(lastCard.dateKey, weekStartsOn.value) === 6;
	        const startsWeek = weekdayIndexUTC(firstNextCard.dateKey, weekStartsOn.value) === 0;
	        if (endsWeek && startsWeek) {
	          const alreadyDivider = current[current.length - 1]?.kind === 'divider';
	          if (!alreadyDivider) {
	            current.push({ kind: 'divider', width: DIVIDER_WIDTH, lines: 0 });
	          }
	        }
	      }
	    }
	  }

	  // Recompute each non-final row for a tight fit across the whole row width
	  for (let r = 0; r < out.length; r++) {
	    const rowItems = out[r];
	    if (!rowItems || rowItems.length === 0) continue;
	    if (r === out.length - 1) continue; // keep last row natural
	    recomputeTightRow(rowItems, containerWidth, GAP.value, base, maxL, textsByKey);
	  }

  rows.value = out;
}

// Scale helper for month rows (shares logic with weekflow's scaling idea)
	function scaleRowWidthsToFill(
	  widths: number[],
	  items: Item[],
	  textsByKey: Record<string, string>,
	  budget: number
	) {
	  const total = widths.reduce((a, b) => a + b, 0);
	  if (total <= 0) return widths;

	  const maxCap = widths.map((w, i) => {
	    const item = items[i];
	    return item?.kind === 'card' ? Math.max(w, Math.min(MAX_CARD_WIDTH, Math.round(w * 1.2))) : w;
	  });
	  const scaled: number[] = [];
	  let roundedTotal = 0;

  for (let i = 0; i < widths.length; i++) {
    const orig = widths[i] ?? 0;
    const cap = maxCap[i] ?? MAX_CARD_WIDTH;
    // factor proportional to original
    const v = Math.max(orig, Math.min(cap, Math.round((orig / total) * budget)));
    scaled[i] = v;
    roundedTotal += v;
  }

  // Fix rounding diffs by nudging up/down respecting caps
  let diff = budget - roundedTotal;
  let guard = 0;
  const idxs = items.map((_, i) => i);
  while (diff !== 0 && guard < 500) {
    guard++;
    const direction = diff > 0 ? 1 : -1;
    const order = direction > 0 ? idxs : [...idxs].reverse();
    let changed = false;
	    for (const i of order) {
	      if (direction > 0) {
	        const cap = maxCap[i] ?? MAX_CARD_WIDTH;
	        if ((scaled[i] ?? 0) < cap) {
	          scaled[i] = (scaled[i] ?? 0) + 1;
	          diff -= 1;
	          changed = true;
	        }
	      } else {
	        const item = items[i];
	        const minW = item?.kind === 'card'
	          ? Math.max(headerMinWidth(item.dateKey, true), minWidthForLines(textsByKey[item.dateKey] ?? '', 1))
	          : (widths[i] ?? 0);
	        if ((scaled[i] ?? 0) > minW) {
	          scaled[i] = (scaled[i] ?? 0) - 1;
	          diff += 1;
	          changed = true;
	        }
      }
      if (diff === 0) break;
    }
    if (!changed) break;
  }

  return scaled;
}

function scheduleBuild() {
  if (measuring.value) return;
  measuring.value = true;
  requestAnimationFrame(() => {
    buildRows();
    measuring.value = false;
  });
}

onMounted(() => {
  scheduleBuild();
  if ('ResizeObserver' in window) {
    resizeObserver = new ResizeObserver(() => scheduleBuild());
    if (containerRef.value) resizeObserver.observe(containerRef.value);
  }
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  resizeObserver = null;
});

watch(() => props.days.slice(), () => scheduleBuild());
watch(() => props.getDay, () => scheduleBuild());
watch(() => props.exampleDateKey, () => scheduleBuild());
watch(() => showMonthFlowWeekSeparator.value, () => scheduleBuild());
</script>

<template>
  <div ref="containerRef" class="w-full space-y-2">
    <div
      v-for="(row, rIdx) in rows"
      :key="rIdx"
      class="flex flex-nowrap items-stretch"
      :style="{ columnGap: GAP + 'px' }"
    >
	      <template v-for="(item, iIdx) in row" :key="item.kind === 'divider' ? `div-${rIdx}-${iIdx}` : item.dateKey">
        <div
          v-if="item.kind === 'divider'"
          class="flex-shrink-0 flex items-center"
          :style="{ width: Math.round(item.width) + 'px' }"
          aria-hidden="true"
        >
          <div class="mx-auto" style="width:2.5px; height:70%; background-color: var(--ui-color-neutral-600);"/>
        </div>
	        <JournalCard
	          v-else
	          class="flex-shrink-0"
	          :date-key="item.dateKey"
	          :entry="getDay(item.dateKey)"
	          :is-today="item.dateKey === today"
	          :show-weekday="true"
	          :max-lines="item.lines"
	          :calculated-width="Math.round(item.width)"
	          :example="item.dateKey === props.exampleDateKey"
	          :example-guide-align="iIdx >= row.length - 2 && iIdx > 1 ? 'end' : iIdx >= 2 ? 'center' : 'start'"
	          @click="emit('open-day', item.dateKey)"
	          @add-today-entry="emit('add-today-entry')"
	          @clear-example="emit('clear-example')"
	        />
      </template>
    </div>
  </div>
</template>
