<script setup lang="ts">
import type { DayEntry } from '~/lib/domain/appData';

type Item = { dateKey: string; width: number; lines: number };

const props = defineProps<{
  days: string[];
  getDay: (dateKey: string) => DayEntry | undefined;
  today: string;
  gap?: number; // px gap between cards
  baseLines?: number;
  maxLines?: number;
}>();

const emit = defineEmits<{
  'open-day': [dateKey: string]
}>();

const GAP = computed(() => props.gap ?? 8);
const BASE_LINES = computed(() => Math.max(1, props.baseLines ?? 3));
const MAX_LINES = computed(() => Math.max(BASE_LINES.value, props.maxLines ?? 5));

const MIN_CARD_WIDTH = 140;
const MAX_CARD_WIDTH = 640;
const CARD_TEXT_PADDING = 24; // horizontal text area padding inside card
const TEXT_EDGE_BUFFER = 12;  // small buffer for edges
const WIDTH_TOLERANCE = 2;
const HEADER_PAD = 24;

const containerRef = ref<HTMLDivElement | null>(null);
let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let spaceWidth = 4;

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
  const [y, m, d] = dateKey.split('-').map(n => parseInt(n, 10));
  const date = new Date(y, (m ?? 1) - 1, d ?? 1);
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

const isEntryEmpty = (entry?: DayEntry | null) => {
  if (!entry) return true;
  const text = entry.text?.trim() ?? '';
  const diary = entry.diaryEntry?.trim() ?? '';
  const habits = entry.completedHabits?.length ?? 0;
  return text.length === 0 && diary.length === 0 && habits === 0;
};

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
  let lines = items.map(() => base);
  let widths = items.map((it, i) => widthForLines(it.dateKey, textsByKey[it.dateKey] || '', lines[i]));

  const sum = () => widths.reduce((a, b) => a + b, 0);
  let current = sum();

  // If too wide, increase lines where it reduces width the most (greedy)
  while (current > budget + 0.5) {
    let bestIdx = -1;
    let bestDelta = 0; // amount we could reduce by adding one line
    for (let i = 0; i < items.length; i++) {
      if (lines[i] >= maxL) continue;
      const wNow = widths[i];
      const wNext = widthForLines(items[i].dateKey, textsByKey[items[i].dateKey] || '', lines[i] + 1);
      const delta = wNow - wNext; // positive means reduction
      if (delta > bestDelta + 0.25) { bestDelta = delta; bestIdx = i; }
    }
    if (bestIdx === -1 || bestDelta <= 0.25) break; // cannot reduce meaningfully
    lines[bestIdx] += 1;
    widths[bestIdx] = widthForLines(items[bestIdx].dateKey, textsByKey[items[bestIdx].dateKey] || '', lines[bestIdx]);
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
    items[i].width = widths[i];
    items[i].lines = lines[i];
  }
  return items;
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
    const entry = props.getDay(dateKey);
    const text = (entry?.text ?? '').trim();
    textsByKey[dateKey] = text;
    const hmin = headerMinWidth(dateKey, true);

    const minW = Math.max(hmin, minWidthForLines(text, base));
    const need = (row.length === 0 ? 0 : GAP.value) + minW;

    if (used + need <= containerWidth || row.length === 0) {
      row.push({ dateKey, width: minW, lines: base });
      used += need;
    } else {
      // Try to force-fit into this row by allowing more lines (up to max)
      const gapForCard = row.length === 0 ? 0 : GAP.value;
      const leftover = Math.max(0, containerWidth - used - gapForCard);
      let forced: Item | null = null;
      if (leftover > 0) {
        for (let l = base + 1; l <= maxL; l++) {
          const w = Math.max(hmin, minWidthForLines(text, l));
          if (w <= leftover) { forced = { dateKey, width: w, lines: l }; break; }
        }
      }
      if (forced) {
        row.push(forced);
      } else {
        // Close current row, start new with this card
        out.push(row);
        row = [{ dateKey, width: minW, lines: base }];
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

  // Recompute each non-final row for a tight fit across the whole row width
  for (let r = 0; r < out.length; r++) {
    if (out[r].length === 0) continue;
    if (r === out.length - 1) continue; // keep last row natural
    recomputeTightRow(out[r], containerWidth, GAP.value, base, maxL, textsByKey);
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

  const maxCap = widths.map(w => Math.max(w, Math.min(MAX_CARD_WIDTH, Math.round(w * 1.2))));
  const scaled: number[] = [];
  let roundedTotal = 0;

  for (let i = 0; i < widths.length; i++) {
    const orig = widths[i];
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
        if (scaled[i] < maxCap[i]) {
          scaled[i] += 1;
          diff -= 1;
          changed = true;
        }
      } else {
        const minW = Math.max(headerMinWidth(items[i].dateKey, true), minWidthForLines(textsByKey[items[i].dateKey] || '', 1));
        if (scaled[i] > minW) {
          scaled[i] -= 1;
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
    const ro = new ResizeObserver(() => scheduleBuild());
    if (containerRef.value) ro.observe(containerRef.value);
  }
});

watch(() => props.days.slice(), () => scheduleBuild());
watch(() => props.getDay, () => scheduleBuild());
</script>

<template>
  <div ref="containerRef" class="w-full space-y-2">
    <div
      v-for="(row, rIdx) in rows"
      :key="rIdx"
      class="flex flex-nowrap items-stretch"
      :style="{ columnGap: GAP + 'px' }"
    >
      <DiaryCard
        v-for="item in row"
        :key="item.dateKey"
        class="flex-shrink-0"
        :date-key="item.dateKey"
        :entry="getDay(item.dateKey)"
        :is-today="item.dateKey === today"
        :show-weekday="true"
        :max-lines="item.lines"
        :calculated-width="Math.round(item.width)"
        @click="emit('open-day', item.dateKey)"
      />
    </div>
  </div>
</template>
