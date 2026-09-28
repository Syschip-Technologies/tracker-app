<script setup lang="ts">
// JournalCard is auto-imported
import type { DayEntry } from '../../../lib/domain/appData';
import { weekdayIndexUTC } from '~~/lib/domain/weekStart';

type WeekMeta = {
  id: string;
  weekLabel: string;
  days: string[];
  direction: 'ltr' | 'rtl';
};

const props = defineProps<{
  week: WeekMeta;
  getDay: (dateKey: string) => DayEntry | undefined;
  today: string;
  exampleDateKey?: string | null;
}>();
const { weekStartsOn } = useUserPreferences();

const emit = defineEmits<{
  'open-day': [dateKey: string];
  'add-today-entry': [];
  'clear-example': [];
}>();

const MIN_LINES = 2;
// No hard cap requested; we will iterate lines upward until fit or
// until additional lines stop reducing total width.
const MAX_LINES = 60; // safety ceiling to avoid infinite loops
// Slightly higher tolerance to reduce oscillation from sub-pixel rounding
const WIDTH_TOLERANCE = 2;
const GAP_SIZE_PX = 8; // Tailwind gap-2
const MAX_CARD_WIDTH = 640;
const TWO_LINE_TARGET_WIDTH = 156; // target width that comfortably fits two lines
const EMPTY_CARD_TARGET = 64;
const EMPTY_CARD_MIN = 32; // shaved by ~20px to start empties tighter
const getHorizontalPaddingPx = (el: HTMLElement | null) => {
  if (!import.meta.client || !el) return 0;
  try {
    const css = getComputedStyle(el);
    const left = Number.parseFloat(css.paddingLeft || '0') || 0;
    const right = Number.parseFloat(css.paddingRight || '0') || 0;
    return left + right;
  } catch {
    return 0;
  }
};
const MIN_CONTENT_WIDTH = 48;
const HEADER_MIN_WIDTH = 74;
const HEADER_PAD = 24; // px padding used around header text (matches JournalCard/MonthFlow)
const MIN_CARD_WIDTH = Math.max(MIN_CONTENT_WIDTH, HEADER_MIN_WIDTH);
const CARD_TEXT_PADDING = 24;
const TEXT_EDGE_BUFFER = 12;
// Default measurement font; will be replaced at runtime with CSS variable value
const DEFAULT_FONT_SPEC = '14px Outfit, sans-serif';
const DAYS_IN_WEEK = 7; // Always calculate widths as if full week for consistency

const getWeekdayIndex = (dateKey: string) => {
  return weekdayIndexUTC(dateKey, weekStartsOn.value);
};

const getHeaderFontSpec = () => {
  // Use the same font stack as content but at 12px for header label
  if (!import.meta.client) return '12px Outfit, sans-serif';
  try {
    const css = getComputedStyle(document.documentElement).getPropertyValue('--font-sans')?.trim();
    if (css && css.length > 0) {
      return `12px ${css}`;
    }
  } catch { /* ignore */ }
  return '12px Outfit, sans-serif';
};

const headerMinWidthForDate = (dateKey: string): number => {
  // Build label: "D | Wed" to match JournalCard header
  const [yStr = '1970', mStr = '1', dStr = '1'] = dateKey.split('-');
  const y = Number.parseInt(yStr, 10);
  const m = Number.parseInt(mStr, 10);
  const d = Number.parseInt(dStr, 10);
  const date = new Date(y || 1970, (m || 1) - 1, d || 1);
  const weekdayShort = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][date.getDay()] ?? 'Sun';
  const label = `${d ?? 1} | ${weekdayShort}`;
  const ctx = ensureMeasureContext();
  if (!ctx) return HEADER_MIN_WIDTH;
  // Temporarily set header font size for measurement
  const prev = ctx.font;
  ctx.font = getHeaderFontSpec();
  const w = Math.ceil(ctx.measureText(label).width + HEADER_PAD);
  ctx.font = prev;
  return Math.max(HEADER_MIN_WIDTH, w);
};

const slotKeys = computed<string[]>(() => {
  const base = Array.from({ length: 7 }, (_, i) => `__ghost_${i}`);
  // If week has a slots array (from weeksByMonth), prefer it
  const anyWeek: any = props.week as any;
  if (Array.isArray(anyWeek.slots) && anyWeek.slots.length === 7) {
    for (let i = 0; i < 7; i++) {
      const v = anyWeek.slots[i];
      if (v) base[i] = v;
    }
    return base;
  }
  // Fallback: map days to weekday indices
  for (const dk of props.week.days) {
    const idx = getWeekdayIndex(dk);
    base[idx] = dk;
  }
  return base;
});

// Only show ghost placeholders for the first week of the month; never for the last week
const isFirstWeekOfMonth = computed(() => {
  const days = props.week.days || [];
  return days.some((dk) => {
    const [, , dStr = '0'] = dk.split('-');
    return Number.parseInt(dStr, 10) === 1;
  });
});

const isLastWeekOfMonth = computed(() => {
  const days = props.week.days || [];
  if (days.length === 0) return false;
  const first = days[0];
  if (!first) return false;
  const [yStr = '1970', mStr = '1'] = first.split('-');
  const y = Number.parseInt(yStr, 10);
  const m = Number.parseInt(mStr, 10);
  const lastDay = new Date(y || 1970, (m || 1), 0).getDate();
  return days.some((dk) => {
    const d = parseInt(dk.split('-')[2] || '0', 10);
    return d === lastDay;
  });
});

const isActiveWeek = computed(() => props.week.days?.includes(props.today) ?? false);

const showGhosts = computed(() => isFirstWeekOfMonth.value && !isLastWeekOfMonth.value);

const lineCount = ref<number>(MIN_LINES);
let resizeTimeout: number | null = null;
const rowRef = ref<HTMLDivElement | null>(null);
const containerRef = ref<HTMLDivElement | null>(null);
const baseWidth = ref<number>(TWO_LINE_TARGET_WIDTH);
const emptyWidth = ref<number>(EMPTY_CARD_TARGET);
const maxWidth = ref<number>(MAX_CARD_WIDTH);
const calculatedWidths = ref<Record<string, number>>({});
let resizeObserver: ResizeObserver | null = null;

let measuring = false;
let queuedMeasurement = false;
let queuedReset = false;

const isEntryEmpty = (entry?: DayEntry | null) => {
  if (!entry) return true;
  const text = entry.text?.trim() ?? '';
  const journal = entry.journalEntry?.trim() ?? '';
  const habits = entry.completedHabits?.length ?? 0;
  return text.length === 0 && journal.length === 0 && habits === 0;
};

let measureCanvas: HTMLCanvasElement | null = null;
let measureContext: CanvasRenderingContext2D | null = null;
let spaceWidth = 4;

const getMeasureFontSpec = () => {
  if (!import.meta.client) {
    return DEFAULT_FONT_SPEC;
  }
  try {
    const css = getComputedStyle(document.documentElement).getPropertyValue('--font-sans')?.trim();
    if (css && css.length > 0) {
      // --font-sans contains the entire family stack
      return `14px ${css}`;
    }
  } catch {
    // ignore
  }
  return DEFAULT_FONT_SPEC;
};

const ensureMeasureContext = () => {
  if (!import.meta.client) {
    return null;
  }

  if (!measureCanvas) {
    measureCanvas = document.createElement('canvas');
  }

  if (!measureContext && measureCanvas) {
    measureContext = measureCanvas.getContext('2d');
    if (measureContext) {
      measureContext.font = getMeasureFontSpec();
      spaceWidth = measureContext.measureText(' ').width || 4;
    }
  }

  return measureContext;
};

const calculateLinesForWidth = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number) => {
  const trimmed = text.trim();
  if (!trimmed) {
    return 1;
  }

  if (maxWidth <= 0) {
    return Number.POSITIVE_INFINITY;
  }

  const words = trimmed.split(/\s+/);
  let lines = 1;
  let currentWidth = 0;

  for (const word of words) {
    if (!word) {
      continue;
    }

    const wordWidth = ctx.measureText(word).width;

    if (wordWidth > maxWidth) {
      return Number.POSITIVE_INFINITY;
    }

    if (currentWidth === 0) {
      currentWidth = wordWidth;
      continue;
    }

    if (currentWidth + spaceWidth + wordWidth <= maxWidth) {
      currentWidth += spaceWidth + wordWidth;
    } else {
      lines++;
      currentWidth = wordWidth;
    }
  }

  return lines;
};

const measureContentWidth = (text: string, lines: number) => {
  const trimmed = text.trim();
  if (!trimmed) {
    return MIN_CARD_WIDTH;
  }

  const ctx = ensureMeasureContext();
  if (!ctx) {
    return Math.max(MIN_CARD_WIDTH, Math.min(TWO_LINE_TARGET_WIDTH, MAX_CARD_WIDTH));
  }

  // Match runtime font during measurement to avoid jitter
  ctx.font = getMeasureFontSpec();

  let left = MIN_CARD_WIDTH;
  let right = MAX_CARD_WIDTH;
  let best = MAX_CARD_WIDTH;

  while (left <= right) {
    const mid = Math.floor((left + right) / 2);
    const available = Math.max(0, mid - CARD_TEXT_PADDING - TEXT_EDGE_BUFFER);
    const neededLines = calculateLinesForWidth(ctx, trimmed, available);

    if (neededLines <= lines) {
      best = mid;
      right = mid - 1;
    } else {
      left = mid + 1;
    }
  }

  return Math.max(MIN_CARD_WIDTH, Math.min(best, MAX_CARD_WIDTH));
};

type CardMeta = {
  kind: 'ghost' | 'empty' | 'content';
  min: number;
  max: number;
};

const computeTightWidths = (lines: number, availableForCards: number) => {
  const keys = slotKeys.value;
  const widthMap: Record<string, number> = {};
  const meta: Record<string, CardMeta> = {};
  let totalWidth = 0;

  let emptyWidthCandidate = Math.min(
    EMPTY_CARD_TARGET,
    Math.floor(availableForCards / DAYS_IN_WEEK)
  );
  emptyWidthCandidate = Math.max(EMPTY_CARD_MIN, emptyWidthCandidate);

  for (const key of keys) {
    if (String(key).startsWith('__ghost_')) {
      if (showGhosts.value) {
        // Treat ghost as empty card with the same min/expansion behavior
        const headerMin = HEADER_MIN_WIDTH;
        const emptyMin = Math.max(headerMin, EMPTY_CARD_MIN);
        widthMap[key] = emptyMin;
        meta[key] = { kind: 'empty', min: headerMin, max: MAX_CARD_WIDTH };
        totalWidth += emptyMin;
      } else {
        widthMap[key] = 0;
        meta[key] = { kind: 'empty', min: 0, max: 0 };
      }
      continue;
    }

    const entry = props.getDay(key);
    const headerMin = headerMinWidthForDate(key);
    if (!entry || isEntryEmpty(entry)) {
      // Start empty cards from the minimum possible width (headerMin or shaved EMPTY_CARD_MIN)
      const emptyWidthValue = Math.max(headerMin, EMPTY_CARD_MIN);
      widthMap[key] = emptyWidthValue;
      meta[key] = { kind: 'empty', min: headerMin, max: MAX_CARD_WIDTH };
      totalWidth += emptyWidthValue;
      continue;
    }

    const measuredWidth = Math.max(MIN_CARD_WIDTH, measureContentWidth(entry.text ?? '', lines));
    widthMap[key] = measuredWidth;
    // Content may shrink down to header minimum; expansion capped by MAX_CARD_WIDTH
    meta[key] = { kind: 'content', min: headerMin, max: MAX_CARD_WIDTH };
    totalWidth += measuredWidth;
  }

  return {
    widthMap,
    meta,
    totalWidth,
    emptyWidth: Math.max(HEADER_MIN_WIDTH, emptyWidthCandidate)
  };
};

const scaleWidthsToFill = (
  tightWidths: Record<string, number>,
  meta: Record<string, CardMeta>,
  availableForCards: number,
  containerWidth: number
) => {
  // Visible cards in this row
  const keys = slotKeys.value.filter(k => !String(k).startsWith('__ghost_') || showGhosts.value);
  const n = keys.length;
  if (n === 0) return {};

  const canonicalAvailable = Math.max(0, containerWidth - (DAYS_IN_WEEK - 1) * GAP_SIZE_PX);
  const base7 = Math.floor(canonicalAvailable / DAYS_IN_WEEK);

  const contents = keys.filter(k => meta[k]?.kind === 'content');
  const empties = keys.filter(k => meta[k]?.kind !== 'content');

  const isShortLastWeek = isLastWeekOfMonth.value && n < DAYS_IN_WEEK;
  // Also treat the current (active) week with future days missing (< 7 visible)
  // as a short week that should NOT expand to fill the row. Keep content tight
  // and allocate the remaining space to virtual empties.
  const isShortActiveWeek = isActiveWeek.value && n < DAYS_IN_WEEK;

  // If all content fits within base7: keep equal base widths
  const allContentFitsBase = contents.every(k => (tightWidths[k] ?? MIN_CARD_WIDTH) <= base7);

  if (isShortLastWeek || isShortActiveWeek) {
    if (allContentFitsBase) {
      const eq: Record<string, number> = {};
      for (const k of keys) eq[k] = base7;
      return eq;
    }

    // Build 7-slot virtual layout (include ghost slots) and shrink empties (visible + virtual) to satisfy content
    type Slot = { id: string | null; kind: 'content' | 'empty'; min: number; width: number };
    const slots: Slot[] = [];
    // Visible content
    for (const k of contents) {
      const minW = Math.max(meta[k]?.min ?? MIN_CARD_WIDTH, tightWidths[k] ?? MIN_CARD_WIDTH);
      slots.push({ id: k, kind: 'content', min: minW, width: minW });
    }
    // Visible empties start at base7
    for (const k of empties) {
      const minW = meta[k]?.min ?? MIN_CARD_WIDTH;
      slots.push({ id: k, kind: 'empty', min: minW, width: base7 });
    }
    // Virtual empties for missing days (never rendered)
    const missing = DAYS_IN_WEEK - n;
    for (let i = 0; i < missing; i++) {
      const minW = Math.max(HEADER_MIN_WIDTH, EMPTY_CARD_MIN);
      slots.push({ id: null, kind: 'empty', min: minW, width: base7 });
    }

    // Now shrink empties equally until total equals canonicalAvailable
    const sum = slots.reduce((s, s0) => s + s0.width, 0);
    let need = sum - canonicalAvailable;
    let guard = 0;
    while (need > 0 && guard < 50000) {
      guard++;
      let changed = false;
      for (const s of slots) {
        if (need <= 0) break;
        if (s.kind !== 'empty') continue;
        if (s.width > s.min) {
          s.width -= 1;
          need -= 1;
          changed = true;
        }
      }
      if (!changed) break;
    }
    // Map back only visible cards
    const out: Record<string, number> = {};
    for (const s of slots) if (s.id) out[s.id] = Math.max(s.min, Math.floor(s.width));
    return out;
  }

  // Non-last rows (or last rows with 7 days): equal base if content fits, else proportional fill to exactly target width
  if (allContentFitsBase) {
    const eq: Record<string, number> = {};
    for (const k of keys) eq[k] = base7;
    return eq;
  }

  // Proportional fill across visible cards to fill availableForCards exactly
  const minMap: Record<string, number> = {};
  for (const k of keys) minMap[k] = Math.max(meta[k]?.min ?? MIN_CARD_WIDTH, tightWidths[k] ?? MIN_CARD_WIDTH);
  const sumMin = keys.reduce((s, k) => s + (minMap[k] ?? 0), 0);
  if (sumMin >= availableForCards) {
    return minMap;
  }
  const desired: { k: string; want: number; max: number }[] = keys.map(k => ({
    k,
    want: ((minMap[k] ?? 0) * availableForCards) / sumMin,
    max: meta[k]?.max ?? MAX_CARD_WIDTH
  }));
  const out: Record<string, number> = {};
  let acc = 0;
  const residuals: { k: string; frac: number }[] = [];
  for (const { k, want, max } of desired) {
    const clipped = Math.min(want, max);
    const base = Math.floor(clipped);
    out[k] = base;
    acc += base;
    residuals.push({ k, frac: clipped - base });
  }
  let remainder = availableForCards - acc;
  residuals.sort((a, b) => b.frac - a.frac);
  let idx = 0;
  while (remainder > 0 && idx < residuals.length) {
    const entry = residuals[idx];
    if (!entry) break;
    const k = entry.k;
    const current = out[k] ?? 0;
    if (current < (meta[k]?.max ?? MAX_CARD_WIDTH)) {
      out[k] = current + 1;
      remainder -= 1;
    }
    idx++;
    if (idx >= residuals.length && remainder > 0) idx = 0;
  }
  return out;
};

const ensureRowFits = async (reset: boolean) => {
  if (!import.meta.client) {
    return;
  }

  if (measuring) {
    return;
  }

  measuring = true;
  try {
    await nextTick();

    const row = rowRef.value ?? containerRef.value;
    if (!row) {
      calculatedWidths.value = {};
      return;
    }

    const rawRowWidth = row.clientWidth ?? row.getBoundingClientRect().width ?? 0;
    const containerWidth = Math.max(0, rawRowWidth - getHorizontalPaddingPx(rowRef.value));
    const renderedCount = showGhosts.value ? DAYS_IN_WEEK : Math.max(0, props.week.days.length);
    const totalGap = Math.max(0, (Math.max(0, renderedCount - 1)) * GAP_SIZE_PX);
    const availableForCards = Math.max(0, containerWidth - totalGap);

    if (availableForCards <= 0) {
      const fallback: Record<string, number> = {};
      for (const key of slotKeys.value) {
        fallback[key] = MIN_CARD_WIDTH;
      }
      calculatedWidths.value = fallback;
      emptyWidth.value = MIN_CARD_WIDTH;
      baseWidth.value = MIN_CARD_WIDTH;
      maxWidth.value = MAX_CARD_WIDTH;
      return;
    }

    let lines = reset ? MIN_LINES : Math.max(MIN_LINES, lineCount.value);
    let tight = computeTightWidths(lines, availableForCards);

    while (tight.totalWidth > availableForCards + WIDTH_TOLERANCE && lines < MAX_LINES) {
      lines += 1;
      tight = computeTightWidths(lines, availableForCards);
    }

    lineCount.value = lines;

    // Always scale to fit/fill exactly the available width.
    const finalWidths = scaleWidthsToFill(tight.widthMap, tight.meta, availableForCards, containerWidth);

    calculatedWidths.value = finalWidths;
    emptyWidth.value = tight.emptyWidth;
    baseWidth.value = Math.max(MIN_CARD_WIDTH, Math.floor(availableForCards / DAYS_IN_WEEK));
    maxWidth.value = MAX_CARD_WIDTH;

    lastKnownWidth = row.getBoundingClientRect().width;
  } finally {
    measuring = false;
  }
};

const scheduleMeasurement = (reset: boolean) => {
  if (!import.meta.client) {
    return;
  }

  queuedReset = queuedReset || reset;

  if (queuedMeasurement) {
    return;
  }

  queuedMeasurement = true;

  const runner = async () => {
    queuedMeasurement = false;
    const useReset = queuedReset;
    queuedReset = false;
    await ensureRowFits(useReset);
  };

  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(() => {
      void runner();
    });
  } else {
    window.setTimeout(() => {
      void runner();
    }, 16);
  }
};

const contentSignature = () =>
  `${props.exampleDateKey ?? ''}::${props.week.days.map((dateKey) => {
    const entry = props.getDay(dateKey);
    if (!entry) return dateKey;
    return [
      dateKey,
      entry.text ?? '',
      entry.journalEntry ?? '',
      entry.color ?? 'neutral',
      entry.completedHabits?.join(',') ?? ''
    ].join('|');
  }).join('||')}`;

watch(
  () => props.week.days.slice(),
  () => {
    scheduleMeasurement(true);
  }
);

watch(
  () => contentSignature(),
  () => {
    scheduleMeasurement(true);
  }
);

let lastKnownWidth = 0;

onMounted(() => {
  scheduleMeasurement(true);
  // Re-measure once fonts are loaded to ensure canvas metrics match applied fonts
  try {
    const fonts: any = (document as any).fonts;
    if (fonts && typeof fonts.ready?.then === 'function') {
      fonts.ready.then(() => {
        // Update measure context font and re-run layout
        if (measureContext) {
          try { measureContext.font = getMeasureFontSpec(); } catch { /* ignore */ }
        }
        scheduleMeasurement(true);
      });
    }
  } catch { /* ignore */ }
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) {
        scheduleMeasurement(false);
        return;
      }
      const width = entry.contentRect.width;
      const diff = Math.abs(width - lastKnownWidth);
      const reset = diff > WIDTH_TOLERANCE; // reset on both shrink and expand
      if (!reset) return; // ignore height-only changes to avoid jitter loops
      lastKnownWidth = width;
      if (resizeTimeout !== null) window.clearTimeout(resizeTimeout);
      resizeTimeout = window.setTimeout(() => {
        scheduleMeasurement(true);
        resizeTimeout = null;
      }, 80);
    });
    // Prefer observing the exact element we measure (rowRef)
    const target = rowRef.value ?? containerRef.value;
    if (target) {
      resizeObserver.observe(target);
      lastKnownWidth = target.getBoundingClientRect().width;
    }
  }
  // Fallback: also listen to window resize to re-measure when layout shifts (e.g., sidebar toggle)
  const onWindowResize = () => {
    if (resizeTimeout !== null) window.clearTimeout(resizeTimeout);
    resizeTimeout = window.setTimeout(() => {
      scheduleMeasurement(true);
      resizeTimeout = null;
    }, 80);
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', onWindowResize);
  }
  // Save remover on instance
  (onWindowResize as any)._attached = true;
  // Store a reference for cleanup
  (rowRef as any)._onWindowResize = onWindowResize;
});

onBeforeUnmount(() => {
  const target = containerRef.value ?? rowRef.value;
  if (resizeObserver && target) {
    resizeObserver.unobserve(target);
  }
  resizeObserver?.disconnect();
  resizeObserver = null;
  const handler = (rowRef as any)._onWindowResize;
  if (handler && typeof window !== 'undefined') {
    window.removeEventListener('resize', handler);
  }
  if (resizeTimeout !== null) {
    window.clearTimeout(resizeTimeout);
    resizeTimeout = null;
  }
});

const handleClick = (dateKey: string) => {
  emit('open-day', dateKey);
};
</script>

<template>
  <div ref="containerRef" class="grid grid-cols-[3.5rem_auto] -ml-4">
    <div class="flex w-8 flex-shrink-0 items-center justify-center">
      <span class="text-[11px] uppercase tracking-wide text-muted">{{ props.week.weekLabel }}</span>
    </div>
    <div
      ref="rowRef"
      class="flex w-full min-w-0 flex-nowrap items-stretch space-x-2"
    >
      <template v-for="(key, index) in slotKeys" :key="key">
        <JournalCard
          v-if="!String(key).startsWith('__ghost_')"
          class="flex-shrink-0"
          :date-key="key"
          :entry="props.getDay(key)"
          :is-today="key === props.today"
          :show-weekday="true"
          :base-width="baseWidth"
          :empty-width="emptyWidth"
          :max-width="maxWidth"
          :calculated-width="calculatedWidths[key]"
          :max-lines="lineCount"
          :example="key === props.exampleDateKey"
          :example-guide-align="index >= 5 ? 'end' : index >= 2 ? 'center' : 'start'"
          @click="handleClick(key)"
          @add-today-entry="emit('add-today-entry')"
          @clear-example="emit('clear-example')"
        />
        <div
          v-else-if="showGhosts"
          :style="{ width: (calculatedWidths[key] || EMPTY_CARD_MIN) + 'px', minHeight: '80px', borderColor: 'var(--ui-ghost-outline)' }"
          class="flex-shrink-0 box-border rounded-md border border-dashed bg-default/10"
          aria-hidden="true"
        />
      </template>
    </div>
  </div>
</template>
