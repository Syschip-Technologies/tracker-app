<script setup lang="ts">
import HabitDayModal from '~/components/habits/HabitDayModal.vue';
import HabitChartModal from '~/components/habits/HabitChartModal.vue';
import type { Habit, HabitEntry } from '~~/lib/domain/habits';
import { getHabitDayTileState, type HabitTileState, getHabitPeriodStackState } from '~~/lib/domain/habitProgress';
import { formatTimePartsSmart, formatTimeSecondsSmart, formatTimeUnitShort, formatTimeValueShort } from '~~/lib/domain/timeDisplay';
import { todayKey as makeTodayKey } from '~/utils/dates';

definePageMeta({ appView: 'habits' });

const { habitsShowTotalStreak, habitsShowProgressRings, habitsTileStyle, habitsInfoHeight } = useUserPreferences();

const habitInfoPaddingClass = computed(() => {
  if (habitsInfoHeight.value === 'short') return 'py-3';
  if (habitsInfoHeight.value === 'tall') return 'py-7';
  return 'py-5';
});

const habitInfoTitleGapClass = computed(() => {
  if (habitsInfoHeight.value === 'short') return 'gap-1';
  if (habitsInfoHeight.value === 'tall') return 'gap-3';
  return 'gap-2';
});

const { removeHabit } = useHabitsManager();
const habitsApi = useHabitsApi();
const { items: habits, loading: habitsLoading } = habitsApi;
const { map: entriesMap, byDate, fetchEntries, loading: entriesLoading } = useHabitEntries();
const { openEdit: openEditHabit } = useAddHabit();

const normalizeDirection = (dir: any): 'at-least' | 'at-most' => {
  const d = String(dir || '').toLowerCase().replace(/_/g, '-').trim();
  if (['at-most', 'most', 'max', 'maximum', '<='].includes(d)) return 'at-most';
  return 'at-least';
};

const formatCadenceSlash = (interval: number, unit: string) => {
  const n = Number.isFinite(interval) && interval > 0 ? Math.trunc(interval) : 1;
  const base = unit === 'week' ? 'week' : unit === 'month' ? 'month' : 'day';
  if (n === 1) {
    return `/ ${base}`;
  }
  return `/ ${n} ${base}s`;
};

const formatGoalDirectionToken = (dir: any) => (normalizeDirection(dir) === 'at-most' ? 'At most' : 'At least');

const formatBooleanToken = (cfg: any, dir: any) => {
  if (!cfg) return '';
  const interval = Number(cfg.interval || 1);
  const unit = String(cfg.unit || 'day');
  const cadence = formatCadenceSlash(interval, unit);

  const count = Number(cfg.count || 0);
  if (!count) return '';
  const dirText = formatGoalDirectionToken(dir);
  return `${dirText} ${count}× ${cadence}`;
};

const formatMeasuredToken = (cfg: any, dir: any) => {
  if (!cfg) return '';
  const interval = Number(cfg.cadenceInterval || 1);
  const unit = String(cfg.cadenceUnit || 'day');
  const cadence = formatCadenceSlash(interval, unit);
  const dirText = formatGoalDirectionToken(dir);

  if (cfg.category === 'count') {
    const goal = Number(cfg.everyCount || 0);
    if (!goal) return '';
    const singular = (cfg.countLabelSingular || 'unit').trim();
    const plural = (cfg.countLabelPlural || 'units').trim();
    const label = goal === 1 ? singular : plural;
    return `${dirText} ${goal} ${label} ${cadence}`;
  }

  if (cfg.category === 'time') {
    if (cfg.goalValue != null && (cfg.goalUnit || cfg.unit)) {
      return `${dirText} ${formatTimeValueShort(cfg.goalValue, (cfg.goalUnit || cfg.unit))} ${cadence}`;
    }
    if (cfg.goalParts) {
      return `${dirText} ${formatTimePartsSmart(cfg.goalParts, cfg.timeFormat)} ${cadence}`;
    }
    return `${dirText} time ${cadence}`;
  }

  if (cfg.goalValue != null && (cfg.goalUnit || cfg.unit)) {
    return `${dirText} ${cfg.goalValue} ${(cfg.goalUnit || cfg.unit)} ${cadence}`;
  }

  return `${dirText} ${cfg.category} ${cadence}`;
};

const joinSubtitleParts = (...parts: Array<string | null | undefined>) =>
  parts
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .join(' · ');

const monthFormatter = new Intl.DateTimeFormat(undefined, { month: 'short' });

const ordinalSuffix = (day: number) => {
  const v = day % 100;
  if (v >= 11 && v <= 13) return 'th';
  switch (day % 10) {
    case 1:
      return 'st';
    case 2:
      return 'nd';
    case 3:
      return 'rd';
    default:
      return 'th';
  }
};

const formatRangeLabel = (startKey: string, endKey: string): string => {
  const start = keyToDate(startKey);
  const end = keyToDate(endKey);
  const sameMonth = start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth();
  if (sameMonth) {
    return `${start.getDate()}–${end.getDate()} ${monthFormatter.format(start)}`;
  }
  return `${start.getDate()} ${monthFormatter.format(start)}–${end.getDate()} ${monthFormatter.format(end)}`;
};

const formatDayLabel = (dateKey: string): string => {
  const d = keyToDate(dateKey);
  const day = d.getDate();
  return `${day}${ordinalSuffix(day)} ${monthFormatter.format(d)}`;
};

const formatNumberCompact = (value: number): string => {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
};

const formatMeasuredScalar = (m: any, scalar: number): string => {
  if (!m) return formatNumberCompact(scalar);
  if (m.category === 'time') {
    const fmt = String(m.timeFormat ?? '').toLowerCase();
    if (fmt === 'minutes' || fmt === 'hours') {
      const unit = m.unit || (fmt === 'minutes' ? 'min' : 'hr');
      const denom = fmt === 'minutes' ? 60 : 3600;
      const v = scalar / denom;
      return formatTimeValueShort(v, unit);
    }
    return formatTimeSecondsSmart(scalar, fmt);
  }

  if (m.category === 'count') {
    const singular = m.countLabelSingular || 'time';
    const plural = m.countLabelPlural || 'times';
    const v = Math.round(scalar);
    const label = v === 1 ? singular : plural;
    return `${v} ${label}`;
  }

  const unit = m.goalUnit || m.unit || '';
  const unitPart = unit ? ` ${unit}` : '';
  return `${formatNumberCompact(scalar)}${unitPart}`;
};

const formatMeasuredProgress = (m: any, actual: number, required: number): string => {
  if (!m) return `${formatNumberCompact(actual)}/${formatNumberCompact(required)}`;

  if (m.category === 'time') {
    const fmt = String(m.timeFormat ?? '').toLowerCase();
    if (fmt === 'minutes' || fmt === 'hours') {
      const unit = formatTimeUnitShort(m.unit || (fmt === 'minutes' ? 'min' : 'hr'));
      const denom = fmt === 'minutes' ? 60 : 3600;
      const a = actual / denom;
      const r = required / denom;
      return `${formatNumberCompact(a)}/${formatNumberCompact(r)} ${unit}`;
    }
    // parts-based formats: keep the "h m s" labels per value.
    return `${formatMeasuredScalar(m, actual)} / ${formatMeasuredScalar(m, required)}`;
  }

  if (m.category === 'count') {
    const a = Math.round(actual);
    const r = Math.round(required);
    const singular = m.countLabelSingular || 'time';
    const plural = m.countLabelPlural || 'times';
    const label = r === 1 ? singular : plural;
    return `${a}/${r} ${label}`;
  }

  const unit = m.goalUnit || m.unit || '';
  const unitPart = unit ? ` ${unit}` : '';
  return `${formatNumberCompact(actual)}/${formatNumberCompact(required)}${unitPart}`;
};

const formatProgressText = (cfg: any, actual: number, required: number | null): string => {
  if (!cfg) return '';
  if (cfg.trackingMode === 'boolean' && cfg.boolean) {
    const goal = required ?? (cfg.boolean.count || 1);
    const actualInt = Math.round(actual);
    const goalInt = Math.round(goal);
    const label = goalInt === 1 ? 'time' : 'times';
    const prefix = cfg.boolean.oncePerDay ? 'Done ' : '';
    return `${prefix}${actualInt}/${goalInt} ${label}`;
  }
  if (cfg.trackingMode === 'measured' && cfg.measured) {
    const m = cfg.measured;
    if (required == null) return formatMeasuredScalar(m, actual);
    return formatMeasuredProgress(m, actual, required);
  }
  return '';
};

const toKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const keyToDate = (key: string) => {
  const [y, m, day] = key.split('-').map((p) => Number.parseInt(p, 10));
  return new Date(y, (m || 1) - 1, day || 1);
};

const todayKey = computed<string>(() => makeTodayKey());

const DAY_WIDTH_PX = 36; // tile width (px)
const DAY_GAP_PX = 20; // horizontal gap between days (px), matches Tailwind gap-3
const TILE_SLOT_PX = DAY_WIDTH_PX + DAY_GAP_PX; // total per-day slot

const timelineRef = ref<HTMLElement | null>(null);
const visibleCount = useState<number>('habits.timeline.visibleCount', () => 0);
const windowStart = useState<number>('habits.timeline.windowStart', () => 0);
const userAdjustedWindow = useState<boolean>('habits.timeline.userAdjustedWindow', () => false);
const timelineInitialised = useState<boolean>('habits.timeline.initialised', () => false);

const earliestStartDate = computed<string | null>(() => {
  const list = habits.value ?? [];
  if (!list.length) return null;
  const initial = list[0].startDate ?? todayKey.value;
  return list.reduce((min, habit) => {
    const candidate = habit.startDate ?? todayKey.value;
    return candidate < min ? candidate : min;
  }, initial);
});

const allDays = computed<string[]>(() => {
  const list: string[] = [];
  const today = keyToDate(todayKey.value);
  let start: Date;
  // Minimum window: allow scrolling back a generous history so that
  // whole windows (for different viewport widths) can be formed while
  // still covering the lookback range.
  const MIN_BACK_DAYS = 360;
  const fallbackStart = new Date(today);
  fallbackStart.setDate(fallbackStart.getDate() - (MIN_BACK_DAYS - 1));

  if (earliestStartDate.value) {
    const earliest = keyToDate(earliestStartDate.value);
    start = earliest < fallbackStart ? earliest : fallbackStart;
  } else {
    start = fallbackStart;
  }

  // Ensure start is not after today
  if (start > today) start = new Date(today);

  const cursor = new Date(start);
  while (cursor <= today) {
    list.push(toKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return list;
});

// Map habitId -> list of entries across all dates. This powers
// multi-day window aggregation for the grouped bands in the UI.
const entriesByHabit = computed<Record<string, HabitEntry[]>>(() => {
  const out: Record<string, HabitEntry[]> = {};
  const by = byDate.value || {};
  for (const dateKey of Object.keys(by)) {
    const perDay = by[dateKey] || {};
    for (const habitId of Object.keys(perDay)) {
      (out[habitId] ||= []).push(perDay[habitId] as HabitEntry);
    }
  }
  return out;
});

const clampedVisibleCount = computed(() => {
  const DEFAULT_WINDOW_DAYS = 14;
  const total = allDays.value.length;
  if (!total) return 0;
  const base = visibleCount.value || Math.min(DEFAULT_WINDOW_DAYS, total);
  return Math.min(base, total);
});

// Index (into allDays) of the earliest date that should be included
// in the scrolling window logic. This is the oldest of:
// - 30 days ago
// - the earliest habit start date
// - the earliest day that has any logged habit entry.
const earliestLimitIndex = computed(() => {
  const days = allDays.value;
  const total = days.length;
  if (!total) return 0;

  const today = keyToDate(todayKey.value);
  const thirtyAgo = new Date(today);
  thirtyAgo.setDate(thirtyAgo.getDate() - 30);
  const thirtyKey = toKey(thirtyAgo);

  const loggedDates = Object.keys(byDate.value || {});
  let earliestLogged: string | null = null;
  if (loggedDates.length) {
    earliestLogged = loggedDates.reduce((min, d) => (d < min ? d : min), loggedDates[0]);
  }

  const earliestHabitStart = earliestStartDate.value;

  let limitKey = thirtyKey;
  if (earliestHabitStart && earliestHabitStart < limitKey) {
    limitKey = earliestHabitStart;
  }
  if (earliestLogged && earliestLogged < limitKey) {
    limitKey = earliestLogged;
  }

  const limitIdx = days.findIndex((d) => d >= limitKey);
  return limitIdx === -1 ? 0 : limitIdx;
});

const earliestAllowedStartIndex = computed(() => {
  const days = allDays.value;
  const total = days.length;
  if (!total) return 0;

  const count = clampedVisibleCount.value || Math.min(14, total);
  if (!count) return 0;

  const limitIdx = earliestLimitIndex.value;
  const todayIdxVal = todayIndex.value === -1 ? total - 1 : todayIndex.value;

  // Start index for the last window (the one that ends on today).
  const pinnedStart = Math.max(0, todayIdxVal - (count - 1));

  // If the limiting date is already inside the pinned window, that
  // window is also the earliest one we need to show.
  if (limitIdx >= pinnedStart) {
    return pinnedStart;
  }

  // Otherwise, step left from the pinned window in full window widths
  // until the earliest window still contains the limiting date. In
  // index terms there is at most one integer n such that the window
  // [pinnedStart - n*count, pinnedStart - n*count + count - 1] contains
  // limitIdx; it is:
  let n = Math.ceil((pinnedStart - limitIdx) / count);
  if (n < 0) n = 0;

  let earliestStart = pinnedStart - n * count;
  if (earliestStart < 0) earliestStart = 0;

  return earliestStart;
});

const maxOffset = computed(() => {
  const total = allDays.value.length;
  const count = clampedVisibleCount.value;
  if (!total || !count || total <= count) return 0;
  return total - count;
});

const visibleDays = computed<string[]>(() => {
  const total = allDays.value.length;
  const count = clampedVisibleCount.value;
  if (!total || !count) return [];

  const maxStart = Math.max(0, total - count);
  const start = Math.min(Math.max(0, windowStart.value), maxStart);
  const end = start + count;
  return allDays.value.slice(start, end);
});

type MonthSpan = {
  start: number;
  end: number;
  label: string;
  size: number;
};

const monthSpans = computed<MonthSpan[]>(() => {
  const days = visibleDays.value;
  if (!days.length) return [];

  const spans: MonthSpan[] = [];
  let currentKey: string | null = null;
  let currentStart = 0;

  const makeKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}`;
  const pushSpan = (key: string, start: number, end: number) => {
    const [yStr, mStr] = key.split('-');
    const year = Number.parseInt(yStr, 10);
    const month = Number.parseInt(mStr, 10);
    const labelDate = new Date(Number.isFinite(year) ? year : new Date().getFullYear(), Number.isFinite(month) ? month : 0, 1);
    spans.push({
      start,
      end,
      size: end - start + 1,
      label: monthFormatter.format(labelDate)
    });
  };

  for (let i = 0; i < days.length; i++) {
    const dayKey = days[i];
    if (!dayKey) continue;
    const date = keyToDate(dayKey);
    const key = makeKey(date);
    if (currentKey == null) {
      currentKey = key;
      currentStart = i;
      continue;
    }

    if (key === currentKey) continue;

    pushSpan(currentKey, currentStart, i - 1);
    currentKey = key;
    currentStart = i;
  }

  if (currentKey != null) {
    pushSpan(currentKey, currentStart, days.length - 1);
  }

  return spans;
});

const monthBoundaries = computed<number[]>(() => {
  if (!monthSpans.value.length) return [];
  return monthSpans.value.slice(1).map((span) => span.start);
});

const isMonthBoundaryAt = (index: number) => {
  if (index <= 0) return false;
  const days = visibleDays.value;
  const prevMonth = keyToDate(days[index - 1]).getMonth();
  const currMonth = keyToDate(days[index]).getMonth();
  return prevMonth !== currMonth;
};

const todayIndex = computed(() => allDays.value.indexOf(todayKey.value));

const weekdayIndexForKey = (key: string) => {
  const d = keyToDate(key);
  // 0 = Sunday, 1 = Monday, ...
  return d.getDay();
};

const isWeekBoundaryAt = (index: number) => {
  const days = visibleDays.value;
  if (index <= 0 || index >= days.length) return false;
  const prev = days[index - 1];
  const curr = days[index];
  if (!prev || !curr) return false;
  const prevDay = weekdayIndexForKey(prev);
  const currDay = weekdayIndexForKey(curr);
  return prevDay === 0 && currDay === 1;
};

const windowIncludesToday = computed(() => {
  const idx = todayIndex.value;
  if (idx === -1) return false;
  const count = clampedVisibleCount.value;
  if (!count) return false;
  const start = Math.min(
    Math.max(0, windowStart.value),
    Math.max(0, allDays.value.length - count)
  );
  const end = start + count - 1;
  return idx >= start && idx <= end;
});

// Discrete window start positions (expressed in start indices) that the
// pager and scrollbar should snap to. Each step represents a full
// "window" of days in the header row.
const windowStarts = computed<number[]>(() => {
  const total = allDays.value.length;
  const count = clampedVisibleCount.value;
  if (!total || !count) return [];

  const min = sliderMin.value;
  const max = sliderMax.value;
  if (max < min) return [];

  const starts: number[] = [];
  let start = min;

  while (start <= max && starts.length < 512) {
    starts.push(start);
    if (start === max) break;
    const next = Math.min(max, start + count);
    if (next === start) break;
    start = next;
  }

  return starts;
});

// Slider range: expressed directly in day indices so we preserve
// continuity even when the viewport (and thus visibleCount) changes.
const sliderMin = computed(() => earliestAllowedStartIndex.value);
const sliderMax = computed(() => {
  const total = allDays.value.length;
  const count = clampedVisibleCount.value;
  if (!total || !count) return sliderMin.value;

  const todayIdxVal = todayIndex.value === -1 ? total - 1 : todayIndex.value;
  const maxStartByRange = Math.max(0, total - count);
  const maxStartByToday = Math.max(0, todayIdxVal - (count - 1));
  const pinnedStart = Math.min(maxStartByRange, maxStartByToday);
  return Math.max(sliderMin.value, pinnedStart);
});

const sliderValue = computed({
  get() {
    const min = sliderMin.value;
    const max = sliderMax.value;
    if (max <= min) return min;
    const count = clampedVisibleCount.value || 1;
    const clampedStart = Math.min(Math.max(windowStart.value, min), max);
    const offset = clampedStart - min;
    const snapped = min + Math.round(offset / count) * count;
    return Math.min(Math.max(snapped, min), max);
  },
  set(v: number) {
    const min = sliderMin.value;
    const max = sliderMax.value;
    const count = clampedVisibleCount.value || 1;
    if (Number.isNaN(v)) return;
    let next = v;
    if (next < min) next = min;
    if (next > max) next = max;
    const offset = next - min;
    const snapped = min + Math.round(offset / count) * count;
    const clamped = Math.min(Math.max(snapped, min), max);
    windowStart.value = clamped;
    userAdjustedWindow.value = true;
  }
});

const canPageLeft = computed(() => windowStart.value > sliderMin.value);
const canPageRight = computed(() => windowStart.value < sliderMax.value);

const timelineMeasured = useState<boolean>('habits.timeline.measured', () => false);
const firstLoadComplete = useState<boolean>('habits.ui.firstLoadComplete', () => false);
const entriesPrimedForHabits = computed(() => {
  const list = habits.value ?? [];
  if (!list.length) return true;
  const m = entriesMap.value || {};
  return list.every((habit) => Object.prototype.hasOwnProperty.call(m, habit.id));
});

const loading = computed(() => {
  const noHabits = habits.value.length === 0;
  const isFirstLoad = !firstLoadComplete.value;

  // Initial load while we have no habits yet.
  if (isFirstLoad && habitsLoading.value && noHabits) {
    return true;
  }

  // Keep the skeleton visible until we have entry lists for every habit.
  // This prevents a first-frame flash of "empty" rows in default colors.
  if (isFirstLoad && !noHabits && !entriesPrimedForHabits.value) {
    return true;
  }

  // Keep the skeleton visible until the timeline has a measured width.
  // This prevents repeated layout shifts while the header snaps to its
  // computed day window.
  if (isFirstLoad && !noHabits && !timelineMeasured.value) {
    return true;
  }

  return false;
});
const modalOpen = ref(false);
const modalHabit = ref<any | null>(null);
const modalDate = ref<string | null>(null);
const chartOpen = ref(false);
const chartHabit = ref<Habit | null>(null);
const deletingId = ref<string | null>(null);

const deleteConfirmOpen = ref(false);
const deleteConfirmHabit = ref<Habit | null>(null);

const confirmDeleting = computed(() => {
  const id = deleteConfirmHabit.value?.id;
  return !!id && deletingId.value === id;
});

const ensureWindowPinnedToToday = () => {
  const total = allDays.value.length;
  const count = clampedVisibleCount.value;
  if (!total || !count) return;

  // Snap to the rightmost window that still includes today within the
  // allowed scroll range.
  windowStart.value = sliderMax.value;
};

let lastMeasuredWidth = 0;
let resizeObserver: ResizeObserver | null = null;

const recomputeVisibleCount = (containerWidth: number, options: { force?: boolean } = {}) => {
  if (containerWidth > 0) timelineMeasured.value = true;
  if (!containerWidth) {
    // Degenerate case: fall back to a reasonable trailing window.
    const total = allDays.value.length;
    if (!total) {
      visibleCount.value = 0;
      return;
    }
    visibleCount.value = Math.min(total, 14);
    ensureWindowPinnedToToday();
    return;
  }
  lastMeasuredWidth = containerWidth;

  const total = allDays.value.length;
  if (!total) {
    visibleCount.value = 0;
    windowStart.value = 0;
    return;
  }

  // Capture the previous window so we can find the new window that
  // overlaps with it the most when the viewport/sidebar width changes.
  const prevCount = clampedVisibleCount.value || 0;
  const prevStart = windowStart.value;
  const prevEnd = prevCount ? prevStart + prevCount - 1 : -1;

  // Max number of day slots that keeps gap at or below DAY_GAP_PX.
  const rawCount = Math.floor((containerWidth + DAY_GAP_PX) / TILE_SLOT_PX);
  const nextCount = Math.min(Math.max(rawCount, 1), total);

  if (!options.force && nextCount === visibleCount.value) {
    return;
  }

  visibleCount.value = nextCount;

  const count = clampedVisibleCount.value;
  const starts = windowStarts.value;

  if (!count || !starts.length) {
    ensureWindowPinnedToToday();
    return;
  }

  // If we don't have a meaningful previous window, just pin to today.
  if (!Number.isFinite(prevStart) || !prevCount || prevEnd < 0) {
    windowStart.value = starts[starts.length - 1];
    return;
  }

  // Choose the new window with the highest overlap with the previous
  // one. If there is a tie, prefer the window that includes today.
  let bestStart = starts[0];
  let bestOverlap = -1;
  const todayIdxVal = todayIndex.value;

  for (const start of starts) {
    const end = Math.min(start + count - 1, total - 1);
    const overlapStart = Math.max(prevStart, start);
    const overlapEnd = Math.min(prevEnd, end);
    const overlap = overlapEnd >= overlapStart ? (overlapEnd - overlapStart + 1) : 0;

    const bestEnd = Math.min(bestStart + count - 1, total - 1);
    const bestOverlapStart = Math.max(prevStart, bestStart);
    const bestOverlapEnd = Math.min(prevEnd, bestEnd);
    const bestCurrentOverlap = bestOverlapEnd >= bestOverlapStart ? (bestOverlapEnd - bestOverlapStart + 1) : 0;

    const windowIncludesTodayNow = todayIdxVal >= start && todayIdxVal <= end;
    const windowIncludesTodayBest = todayIdxVal >= bestStart && todayIdxVal <= bestEnd;

    if (overlap > bestOverlap || (overlap === bestOverlap && !windowIncludesTodayBest && windowIncludesTodayNow)) {
      bestOverlap = overlap;
      bestStart = start;
    } else if (bestOverlap < bestCurrentOverlap) {
      // Keep track of the real overlap for the current best window.
      bestOverlap = bestCurrentOverlap;
    }
  }

  if (bestOverlap <= 0) {
    // Fall back to the window that pins to today.
    windowStart.value = starts[starts.length - 1];
  } else {
    windowStart.value = bestStart;
  }
};

const syncEntriesForWindow = async () => {
  const ids = (habits.value || []).map((h) => h.id);
  const days = allDays.value;
  const total = days.length;
  const count = clampedVisibleCount.value;
  if (!ids.length || !total || !count) return;

  // Fetch a buffer around the current window so paging feels instant.
  const BUFFER_WINDOWS = 2;
  const startIdx = Math.max(0, windowStart.value - BUFFER_WINDOWS * count);
  const endIdx = Math.min(total - 1, windowStart.value + (BUFFER_WINDOWS + 1) * count - 1);

  const from = days[startIdx];
  const to = days[endIdx];
  if (!from || !to) return;

  await fetchEntries(ids, { from, to });
};

onMounted(async () => {
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      recomputeVisibleCount(entry.contentRect.width);
    });
  }

  await nextTick();
  const el = timelineRef.value;
  if (el) {
    const width = el.getBoundingClientRect().width;
    if (resizeObserver) {
      resizeObserver.observe(el);
    }
    recomputeVisibleCount(width, { force: true });
  } else {
    timelineMeasured.value = true;
    recomputeVisibleCount(0, { force: true });
  }

  // After measuring layout, refresh habits/entries.
  const hasCachedHabits = habits.value.length > 0;
  const refreshPromise = habitsApi.refresh({ silent: hasCachedHabits });
  if (!hasCachedHabits) {
    await refreshPromise;
  } else {
    void refreshPromise;
  }

  // Kick off entries fetch; on first load this is what should keep the
  // skeleton visible, but on view switches we want instant rendering.
  void syncEntriesForWindow();
});

let entriesSyncTimer: ReturnType<typeof setTimeout> | null = null;
watch(
  () => [windowStart.value, clampedVisibleCount.value, habits.value.length] as const,
  () => {
    if (entriesSyncTimer) clearTimeout(entriesSyncTimer);
    // Slight debounce so rapid left/right paging doesn't spam the API.
    entriesSyncTimer = setTimeout(() => {
      void syncEntriesForWindow();
    }, 60);
  },
  { flush: 'post' }
);

watch(loading, async (isLoading, wasLoading) => {
  if (isLoading || !wasLoading) return;
  await nextTick();
  const el = timelineRef.value;
  if (!el) {
    timelineMeasured.value = true;
    return;
  }
  const width = el.getBoundingClientRect().width;
  recomputeVisibleCount(width, { force: true });
}, { flush: 'post' });

watch(
  () => [habitsLoading.value, habits.value.length, entriesPrimedForHabits.value, timelineMeasured.value] as const,
  ([isHabitsLoading, habitCount, primed, measured]) => {
    if (firstLoadComplete.value) return;
    if (isHabitsLoading) return;
    if (!measured) return;
    if (habitCount === 0) {
      firstLoadComplete.value = true;
      return;
    }
    if (primed) {
      firstLoadComplete.value = true;
    }
  },
  { immediate: true }
);

onBeforeMount(() => {
  // For a fresh session (full reload / first visit), pin the window so
  // that the header row includes today. When navigating away and back
  // within the same session, preserve the previous windowStart instead.
  if (timelineInitialised.value) return;
  ensureWindowPinnedToToday();
  timelineInitialised.value = true;
});

watch(
  () => allDays.value.slice(),
  async () => {
    await syncEntriesForWindow();
    if (timelineRef.value) {
      recomputeVisibleCount(
        timelineRef.value.getBoundingClientRect().width,
        { force: true }
      );
    }
  }
);

onBeforeUnmount(() => {
  if (resizeObserver && timelineRef.value) {
    resizeObserver.unobserve(timelineRef.value);
  }
  resizeObserver?.disconnect();
  resizeObserver = null;
});

const tileStateFor = (habit: Habit, date: string): HabitTileState => {
  const entry = byDate.value[date]?.[habit.id];
  return getHabitDayTileState(habit, entry, date, todayKey.value);
};

const formatHabitDayTooltip = (habit: Habit, date: string): string | null => {
  const config = habit.currentConfig;
  if (!config) return null;

  const entry = byDate.value[date]?.[habit.id];
  const labelDate = formatDayLabel(date);
  const hasReport = entry != null && (entry.valueCount != null || entry.valueNumber != null || entry.valueParts != null);
  const isPast = date < todayKey.value;
  const missedIsNotDone = habit.missedEntryMode === 'not-done';

  // Once-per-day boolean habits use done / not done / unreported tooltips.
  if (config.trackingMode === 'boolean' && config.boolean?.oncePerDay) {
    if (!hasReport) {
      if (isPast && missedIsNotDone) return `Not done on ${labelDate}`;
      return `Unreported on ${labelDate}`;
    }
    return (entry.valueCount ?? 0) > 0 ? `Done on ${labelDate}` : `Not done on ${labelDate}`;
  }

  // For missing entries that should be treated as neutral (or days that are not
  // yet in the past), prefer an explicit unreported tooltip rather than showing
  // "0 / goal".
  if (!hasReport && (!isPast || !missedIsNotDone)) {
    return `Unreported on ${labelDate}`;
  }

  // For single-day cadence, show progress vs goal (when available).
  if (!usesMultiDayCadence(habit)) {
    const state = getHabitDayTileState(habit, entry, date, todayKey.value);
    const actual = (() => {
      if (config.trackingMode === 'boolean' && config.boolean) return entry?.valueCount ?? 0;
      if (config.trackingMode === 'measured' && config.measured) {
        const m = config.measured;
        if (m.category === 'count') return entry?.valueCount ?? 0;
        if (m.category === 'time') {
          const fmt = String(m.timeFormat ?? '').toLowerCase();
          if (fmt === 'minutes' || fmt === 'hours') return (entry?.valueNumber ?? 0) * (fmt === 'minutes' ? 60 : 3600);
          const parts = entry?.valueParts || {};
          const hh = (parts as any).hh ?? 0;
          const mm = (parts as any).mm ?? 0;
          const ss = (parts as any).ss ?? 0;
          return hh * 3600 + mm * 60 + ss;
        }
        return entry?.valueNumber ?? 0;
      }
      return 0;
    })();

    const required = (() => {
      if (config.trackingMode === 'boolean' && config.boolean) return config.boolean.count || 1;
      if (config.trackingMode === 'measured' && config.measured) {
        const m = config.measured;
        if (m.category === 'time') {
          const fmt = String(m.timeFormat ?? '').toLowerCase();
          if (fmt === 'minutes') return (m.goalValue ?? 0) * 60;
          if (fmt === 'hours') return (m.goalValue ?? 0) * 3600;
          if (m.goalParts) {
            const hh = m.goalParts.hh ?? 0;
            const mm = m.goalParts.mm ?? 0;
            const ss = m.goalParts.ss ?? 0;
            return hh * 3600 + mm * 60 + ss;
          }
          return null;
        }
        if (m.category === 'count') return m.everyCount ?? null;
        return m.goalValue ?? null;
      }
      return null;
    })();

    const progress = formatProgressText(config, actual, required);
    if (progress) return `${progress} on ${labelDate}`;
    // Fallback to original wording if goal isn't well-defined.
    if (state && config.trackingMode === 'boolean') {
      const count = entry?.valueCount ?? 0;
      const timesLabel = count === 1 ? 'time' : 'times';
      return `${count} ${timesLabel} on ${labelDate}`;
    }
  }

  if (config.trackingMode === 'boolean' && config.boolean) {
    const count = entry?.valueCount ?? 0;
    const timesLabel = count === 1 ? 'time' : 'times';
      return `${count} ${timesLabel} on ${labelDate}`;
    }

  if (config.trackingMode === 'measured' && config.measured) {
    const m = config.measured;

    if (m.category === 'time') {
      const fmt = (m.timeFormat || '').toLowerCase();
      let valueText: string;

      if (fmt === 'minutes' || fmt === 'hours') {
        const unit = m.unit || (fmt === 'minutes' ? 'min' : 'hr');
        const v = entry?.valueNumber ?? 0;
        valueText = formatTimeValueShort(v, unit);
      } else {
        const parts = entry?.valueParts || {};
        valueText = formatTimePartsSmart(parts, fmt);
      }

      return `${valueText} on ${labelDate}`;
    }

    if (m.category === 'count') {
      const count = entry?.valueCount ?? 0;
      const singular = m.countLabelSingular || 'time';
      const plural = m.countLabelPlural || 'times';
      const label = count === 1 ? singular : plural;
      return `${count} ${label} on ${labelDate}`;
    }

    const unit = m.unit || m.goalUnit || '';
    const v = entry?.valueNumber ?? 0;
    const unitPart = unit ? ` ${unit}` : '';
    return `${v}${unitPart} on ${labelDate}`;
  }

  return null;
};

const formatHabitPeriodTooltip = (habit: Habit, span: HabitPeriodSpan): string | null => {
  const cfg = habit.currentConfig;
  if (!cfg) return null;

  const required = span.required ?? null;
  const actual = span.actual ?? 0;
  const progress = formatProgressText(cfg, actual, required);
  if (!progress) return null;
  return `${progress} for ${formatRangeLabel(span.start, span.end)}`;
};

const colorClass = (state: HabitTileState) => {
  if (state.color === 'success') {
    return 'bg-[var(--habit-tile-success-bg)] text-[var(--journal-green-text)]';
  }
  if (state.color === 'warning') {
    return 'bg-[var(--habit-tile-warning-bg)] text-[var(--journal-yellow-text)]';
  }
  if (state.color === 'error') {
    return 'bg-[var(--habit-tile-error-bg)] text-[var(--journal-red-text)]';
  }
  // neutral / no entry
  return 'bg-[var(--habit-tile-neutral-bg)] text-[var(--journal-neutral-fg)]';
};

const isMeasureStyleHabit = (habit: Habit): boolean => {
  const config = habit.currentConfig;
  if (!config) return false;
  if (config.trackingMode !== 'measured' || !config.measured) return false;
  return config.measured.category !== 'count';
};

const isMeasuredCountHabit = (habit: Habit): boolean => {
  const config = habit.currentConfig;
  if (!config) return false;
  if (config.trackingMode !== 'measured' || !config.measured) return false;
  return config.measured.category === 'count';
};

const isCountBandHabit = (habit: Habit): boolean => {
  const config = habit.currentConfig;
  if (!config) return false;
  if (config.trackingMode === 'boolean') return true;
  return isMeasuredCountHabit(habit);
};

const isCountTileHabit = (habit: Habit): boolean => {
  const config = habit.currentConfig;
  if (!config) return false;
  // "Count" UI applies to:
  // - boolean habits that can be logged multiple times per period (not once-per-day)
  // - measured habits in "count" category
  if (isMeasuredCountHabit(habit)) return true;
  if (config.trackingMode !== 'boolean' || !config.boolean) return false;
  return !config.boolean.oncePerDay;
};

const nonMeasureHasReport = (habit: Habit, date: string): boolean => {
  const entry = byDate.value[date]?.[habit.id];
  if (!entry) return false;
  return entry.valueCount != null || entry.valueNumber != null || entry.valueParts != null;
};

const nonMeasureIsNonZero = (habit: Habit, date: string): boolean => {
  const config = habit.currentConfig;
  if (!config) return false;
  const entry = byDate.value[date]?.[habit.id];
  if (!entry) return false;
  // Boolean + measured-count both store their numeric count in valueCount.
  return (entry.valueCount ?? 0) > 0;
};

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

const countFillFor = (habit: Habit, date: string): number => {
  const config = habit.currentConfig;
  if (!config) return 0;

  const entry = byDate.value[date]?.[habit.id];
  const actual = entry?.valueCount ?? 0;

  const required = (() => {
    if (config.trackingMode === 'boolean' && config.boolean) return config.boolean.count || 1;
    if (config.trackingMode === 'measured' && config.measured && config.measured.category === 'count') {
      return config.measured.everyCount ?? null;
    }
    return null;
  })();
  if (required == null || required <= 0) return actual > 0 ? 1 : 0;

  const dir = normalizeGoalDirection(config.direction);
  if (dir === 'at-most') {
    const ratio = actual / required;
    return ratio <= 1 ? clamp01(ratio) : clamp01(ratio - 1);
  }
  // at-least
  return clamp01(actual / required);
};

const countShowsProgress = (habit: Habit, color: HabitTileState['color']): boolean => {
  const dir = normalizeGoalDirection(habit.currentConfig?.direction);
  if (dir === 'at-least') return color === 'warning';
  // at-most: show usage progress within the limit, and overage progress when exceeded.
  return color === 'success' || color === 'error';
};

const normalizeGoalDirection = (dir: unknown): 'at-least' | 'at-most' => {
  const raw = String(dir ?? '').toLowerCase().replace(/_/g, '-').trim();
  return raw.includes('most') ? 'at-most' : 'at-least';
};

const measureDayIsNonZero = (habit: Habit, date: string): boolean => {
  const config = habit.currentConfig;
  if (!config || config.trackingMode !== 'measured' || !config.measured) return false;

  const entry = byDate.value[date]?.[habit.id];
  if (!entry) return false;

  const m = config.measured;

  if (m.category === 'time') {
    const fmt = String(m.timeFormat ?? '').toLowerCase();
    if (fmt === 'minutes' || fmt === 'hours') {
      return (entry.valueNumber ?? 0) > 0;
    }
    const parts = entry.valueParts as unknown;
    if (parts && typeof parts === 'object') {
      const hh = Number((parts as any).hh ?? 0);
      const mm = Number((parts as any).mm ?? 0);
      const ss = Number((parts as any).ss ?? 0);
      return hh > 0 || mm > 0 || ss > 0;
    }
    return (entry.valueNumber ?? 0) > 0;
  }

  if (m.category === 'count') {
    return (entry.valueCount ?? 0) > 0;
  }

  return (entry.valueNumber ?? 0) > 0;
};

const measureDayHasReport = (habit: Habit, date: string): boolean => {
  const entry = byDate.value[date]?.[habit.id];
  if (!entry) return false;
  return entry.valueCount != null || entry.valueNumber != null || entry.valueParts != null;
};

const measureFillClass = (color: HabitTileState['color']) => {
  if (color === 'success') return 'bg-[var(--habit-tile-success-bg)]';
  if (color === 'warning') return 'bg-[var(--habit-tile-warning-bg)]';
  if (color === 'error') return 'bg-[var(--habit-tile-error-bg)]';
  return 'bg-[var(--habit-tile-neutral-bg)]';
};

const measureBandProgressStyle = (color: HabitTileState['color']) => {
  if (color === 'success') {
    return { background: 'color-mix(in srgb, var(--habit-tile-success-bg) var(--habit-band-progress-alpha), transparent)' };
  }
  if (color === 'warning') {
    return { background: 'color-mix(in srgb, var(--habit-tile-warning-bg) var(--habit-band-progress-alpha), transparent)' };
  }
  if (color === 'error') {
    return { background: 'color-mix(in srgb, var(--habit-tile-error-bg) var(--habit-band-progress-alpha), transparent)' };
  }
  return {};
};

const measureTrackClass = (color: HabitTileState['color']) => {
  if (color === 'success') return 'bg-[var(--habit-period-success-bg)]';
  if (color === 'warning') return 'bg-[var(--habit-period-warning-bg)]';
  if (color === 'error') return 'bg-[var(--habit-period-error-bg)]';
  return 'bg-[var(--journal-neutral-bg)]';
};

const measureTextClass = (color: HabitTileState['color']) => {
  if (color === 'success') return 'text-[var(--journal-green-text)]';
  if (color === 'warning') return 'text-[var(--journal-yellow-text)]';
  if (color === 'error') return 'text-[var(--journal-red-text)]';
  return 'text-[var(--journal-neutral-fg)]';
};

const measureShowsProgress = (habit: Habit, color: HabitTileState['color']): boolean => {
  const dir = normalizeGoalDirection(habit.currentConfig?.direction);
  if (dir === 'at-least') return color === 'warning';
  // at-most: show usage progress within the limit, and overage progress when exceeded.
  return color === 'success' || color === 'error';
};

const measureBandClass = (habit: Habit, color: HabitTileState['color']) => {
  void habit;
  void color;
  return 'bg-transparent';
};

const measureTileClass = (habit: Habit, color: HabitTileState['color']) => {
  // For "progress" tiles, the two-segment painter handles backgrounds,
  // so keep the button itself transparent.
  const base = measureShowsProgress(habit, color) ? 'bg-transparent' : measureFillClass(color);
  return `${base} ${measureTextClass(color)}`;
};

const measureFillFor = (habit: Habit, date: string): number => {
  if (!isMeasureStyleHabit(habit)) return 0;
  return tileStateFor(habit, date).fill ?? 0;
};

const measureTileInGroup = (habit: Habit, index: number): boolean => {
  if (!isMeasureStyleHabit(habit)) return false;
  return spanForIndex(habit, index) != null;
};

const measureGroupTileClass = (habit: Habit, color: HabitTileState['color']) => {
  // Tiles inside a multi-day band should match the same fill color as
  // standalone tiles; the band itself provides the alternate background.
  return `${measureFillClass(color)} ${measureTextClass(color)}`;
};

const measureGroupColorFor = (habit: Habit, date: string, index: number): HabitTileState['color'] => {
  const span = spanForIndex(habit, index);
  // If the period is unresolved (neutral), do not force tile colors — keep
  // per-day coloring. Only resolved periods override tiles.
  if (span && span.color !== 'neutral') return span.color;
  return tileStateForUi(habit, date, index).color;
};

const measureMarkFor = (habit: Habit, date: string, index: number): string => {
  if (!isMeasureStyleHabit(habit)) return '';

  const hasReport = measureDayHasReport(habit, date);
  const isPast = date < todayKey.value;
  const missedIsNotDone = habit.missedEntryMode === 'not-done';
  const span = spanForIndex(habit, index);
  const allowMissingInGroup = !!span && span.color !== 'neutral';

  // Suppress marks for "neutral missed days" (and for any unreported
  // non-past days), so the grid doesn't imply a failure when we intentionally
  // treat missing entries as neutral.
  if (!hasReport) {
    // For grouped (non-neutral) periods, always show the day mark so 0/missing
    // days are explicitly indicated (per spec), regardless of missedEntryMode.
    if (!allowMissingInGroup) {
      if (!isPast) return '';
      if (!missedIsNotDone) return '';
    }
  }

  const dir = normalizeGoalDirection(habit.currentConfig?.direction);
  const nonZero = measureDayIsNonZero(habit, date);

  if (span && span.color !== 'neutral') {
    if (dir === 'at-least') {
      if (span.color === 'success') return nonZero ? '✓' : '';
      if (span.color === 'warning') return nonZero ? '✓' : '×';
      // error
      return nonZero ? '✓' : '×';
    }

    // at-most
    // If the cadence isn't resolved yet, keep unreported days neutral.
    if (span.end >= todayKey.value && !hasReport) return '';
    // In a failed cadence period, days without a contribution are still "good"
    // (they helped stay within the limit).
    if (span.color === 'error') return nonZero ? '×' : '✓';
    // Within-limit days: show ✓ only for 0-contribution days (abstinence),
    // otherwise rely on the ring for "used allowance" signal.
    return nonZero ? '' : '✓';
  }

  const color = tileStateForUi(habit, date, index).color;
  if (color === 'success') return '✓';
  if (color === 'error') return '×';
  return '';
};

const nonMeasureMarkFor = (habit: Habit, date: string, index: number): string => {
  const config = habit.currentConfig;
  if (!config) return '';

  const span = spanForIndex(habit, index);
  const isPast = date < todayKey.value;
  const missedIsNotDone = habit.missedEntryMode === 'not-done';
  const hasReport = nonMeasureHasReport(habit, date);
  const allowMissingInGroup = !!span && span.color !== 'neutral';

  // Suppress marks for "neutral missed days" (and for any unreported
  // non-past days), so the grid doesn't imply a failure when we intentionally
  // treat missing entries as neutral.
  if (!hasReport) {
    if (!allowMissingInGroup) {
      if (!isPast) return '';
      if (!missedIsNotDone) return '';
    }
  }

  const dir = normalizeGoalDirection(config.direction);
  const nonZero = nonMeasureIsNonZero(habit, date);

  if (span && span.color !== 'neutral') {
    if (dir === 'at-least') {
      if (span.color === 'success') return nonZero ? '✓' : '';
      if (span.color === 'warning') return nonZero ? '✓' : '×';
      // error
      return nonZero ? '✓' : '×';
    }

    // at-most
    // If the cadence isn't resolved yet, keep unreported days neutral.
    if (span.end >= todayKey.value && !hasReport) return '';
    // In a failed cadence period, days without a contribution are still "good".
    if (span.color === 'error') return nonZero ? '×' : '✓';
    // success or neutral fallback: 0 is "good", otherwise rely on ring.
    return nonZero ? '' : '✓';
  }

  const color = tileStateForUi(habit, date, index).color;
  if (color === 'success') return '✓';
  if (color === 'error') return '×';
  return '';
};

const todayRingClass = (isToday: boolean) => (isToday ? '' : '');

type HabitPeriodSpan = {
  startIndex: number;
  endIndex: number;
  start: string;
  end: string;
  color: HabitTileState['color'];
  fill: number;
  actual: number;
  required?: number | null;
  hasReports: boolean;
  exceeded?: boolean;
  partialLeft?: boolean;
  partialRight?: boolean;
};

const usesMultiDayCadence = (habit: Habit): boolean => {
  const config = habit.currentConfig;
  if (!config) return false;

  if (config.trackingMode === 'boolean' && config.boolean) {
    const interval = config.boolean.interval || 1;
    const unit = config.boolean.unit || 'day';
    return unit !== 'day' || interval > 1;
  }

  if (config.trackingMode === 'measured' && config.measured) {
    const interval = config.measured.cadenceInterval || 1;
    const unit = config.measured.cadenceUnit || 'day';
    return unit !== 'day' || interval > 1;
  }

  return false;
};

const habitPeriodSpans = (habit: Habit): HabitPeriodSpan[] => {
  if (!usesMultiDayCadence(habit)) return [];

  const days = visibleDays.value;
  if (!days.length) return [];

  const entries = entriesByHabit.value[habit.id] || [];
  const firstVisible = days[0];
  const lastVisible = days[days.length - 1];
  const spans: HabitPeriodSpan[] = [];
  const hasReportsCache = new Map<string, boolean>();

  let current: HabitPeriodSpan | null = null;

  for (let idx = 0; idx < days.length; idx++) {
    const dateKey = days[idx];

    // Skip days outside the habit's active window.
    if (dateKey < habit.startDate || (habit.endDate && dateKey > habit.endDate)) {
      continue;
    }

    const visual = getHabitPeriodStackState(habit, entries, dateKey, todayKey.value);
    const { start, end, color, fill, actual, exceeded, required } = visual;

    const cacheKey = `${start}:${end}`;
    const hasReports =
      hasReportsCache.get(cacheKey) ??
      (() => {
        const v =
          entries.some(
            (e) =>
              e.entryDate >= start &&
              e.entryDate <= end &&
              (e.valueCount != null || e.valueNumber != null || e.valueParts != null)
          );
        hasReportsCache.set(cacheKey, v);
        return v;
      })();

    if (
      !current ||
      current.start !== start ||
      current.end !== end ||
      current.color !== color
    ) {
      if (current) {
        spans.push(current);
      }
      const partialLeft = start < firstVisible;
      const partialRight = end > lastVisible;
      current = {
        startIndex: idx,
        endIndex: idx,
        start,
        end,
        color,
        fill,
        actual,
        required,
        hasReports,
        exceeded,
        partialLeft,
        partialRight
      };
    } else {
      current.endIndex = idx;
    }
  }

  if (current) {
    spans.push(current);
  }

  return spans;
};

const groupBandClass = (span: HabitPeriodSpan) => {
  void span;
  return 'bg-transparent';
};

const spanForIndex = (habit: Habit, index: number): HabitPeriodSpan | null => {
  const spans = spansForHabit(habit);
  if (!spans.length) return null;
  return spans.find((span) => index >= span.startIndex && index <= span.endIndex) ?? null;
};

const tileStateForUi = (habit: Habit, date: string, index: number): HabitTileState => {
  const base = tileStateFor(habit, date);
  const span = spanForIndex(habit, index);
  if (!span) return base;
  if (span.color === 'neutral') return base;

  const entry = byDate.value[date]?.[habit.id];
  const hasReport =
    entry != null && (entry.valueCount != null || entry.valueNumber != null || entry.valueParts != null);
  const shouldImputeZeroBadge =
    !hasReport && span.actual > 0 && base.badge == null && !isMeasureStyleHabit(habit);

  return {
    ...base,
    color: span.color,
    badge: base.badge ?? (shouldImputeZeroBadge ? '0' : null)
  };
};

const fillPct = (fill: number | undefined) => {
  const pct = Math.round(((fill ?? 0) * 100));
  return Math.max(0, Math.min(100, pct));
};

const percentStyle = (fill: number | undefined) => ({ width: `${fillPct(fill)}%` });
const remainderLeftStyle = (fill: number | undefined) => ({ left: `${fillPct(fill)}%` });
const remainderStyle = (fill: number | undefined) => {
  const pct = fillPct(fill);
  return { left: `${pct}%`, width: `calc(100% - ${pct}%)` };
};

const RING_RADIUS = 45;
const RING_CIRC = 2 * Math.PI * RING_RADIUS;
const ringDashStyle = (fill: number | undefined) => {
  const f = clamp01(fill ?? 0);
  return {
    strokeDasharray: `${RING_CIRC}`,
    strokeDashoffset: `${RING_CIRC * (1 - f)}`
  };
};

// Fill-style progress is rendered as a bottom-to-top fill (more intuitive "fill up"
// metaphor than a sector slice at this tile size).
const tileFillClipIdFor = (habitId: string, dateKey: string) =>
  `habit-tile-fill-${habitId}-${dateKey}`.replace(/[^a-zA-Z0-9_-]/g, '');
const tileFillClipUrlFor = (habitId: string, dateKey: string) => `url(#${tileFillClipIdFor(habitId, dateKey)})`;
const tileFillClipY = (fill: number | undefined) => {
  const f = clamp01(fill ?? 0);
  return 100 - (f * 100);
};
const tileFillClipH = (fill: number | undefined) => {
  const f = clamp01(fill ?? 0);
  return f * 100;
};

const BAND_OVERHANG_PX = 7; // extra width beyond end rings (px per side)
const BAND_OPEN_OVERHANG_PX = 16; // extra overhang when the band is open-ended (partial/future)

const bandLeftOpen = (span: HabitPeriodSpan): boolean => {
  if (!!span.partialLeft) return true;
  return false;
};

const bandRightOpen = (span: HabitPeriodSpan): boolean =>
  !!span.partialRight || span.end > todayKey.value;

const bandOverhangLeftPx = (span: HabitPeriodSpan) => (bandLeftOpen(span) ? BAND_OPEN_OVERHANG_PX : BAND_OVERHANG_PX);
const bandOverhangRightPx = (span: HabitPeriodSpan) => (bandRightOpen(span) ? BAND_OPEN_OVERHANG_PX : BAND_OVERHANG_PX);

const bandBoxWidthPx = (span: HabitPeriodSpan): number => {
  const days = Math.max(1, span.endIndex - span.startIndex + 1);
  const base = days * DAY_WIDTH_PX + Math.max(0, days - 1) * DAY_GAP_PX;
  return base + bandOverhangLeftPx(span) + bandOverhangRightPx(span);
};

const bandBoxStyle = (span: HabitPeriodSpan) => {
  const leftOver = bandOverhangLeftPx(span);
  const rightOver = bandOverhangRightPx(span);
  const shiftPx = (rightOver - leftOver) / 2;
  return {
    left: shiftPx === 0 ? '50%' : `calc(50% + ${shiftPx}px)`,
    width: `${bandBoxWidthPx(span)}px`,
    transform: 'translate(-50%, -50%)'
  };
};

const bandOutlineClass = (span: HabitPeriodSpan): string => {
  const leftOpen = bandLeftOpen(span);
  const rightOpen = bandRightOpen(span);

  if (leftOpen && rightOpen) return 'border-l-0 border-r-0';
  if (leftOpen) return 'border-l-0';
  if (rightOpen) return 'border-r-0';
  return '';
};

const bandOutlineStyle = (span: HabitPeriodSpan) => {
  const outlineColor = (() => {
    // Use journal card background tokens so band outlines feel consistent.
    if (span.color === 'success') return 'color-mix(in srgb, var(--journal-green-bg) 65%, transparent)';
    // Bands are binary (met vs unmet); treat warning like error.
    if (span.color === 'warning' || span.color === 'error') return 'color-mix(in srgb, var(--journal-red-bg) 65%, transparent)';
    return 'color-mix(in srgb, var(--journal-neutral-bg) 65%, var(--ui-border))';
  })();

  return { borderColor: outlineColor };
};

const tileContributesToBand = (habit: Habit, date: string): boolean =>
  entryHasPositiveProgress(byDate.value[date]?.[habit.id]);

const bandFillClass = (span: HabitPeriodSpan): string => {
  const leftOpen = bandLeftOpen(span);
  const rightOpen = bandRightOpen(span);

  // Match the same edge semantics as the previous band indicator:
  // open edges stay square so the period reads as continuing off-screen/future.
  if (leftOpen && rightOpen) return 'rounded-none';
  if (leftOpen) return 'rounded-r-md rounded-l-none';
  if (rightOpen) return 'rounded-l-md rounded-r-none';
  return 'rounded-md';
};

const bandFillStyle = (span: HabitPeriodSpan) => {
  // Bands are binary: goal met (green) vs unmet (red). Neutral remains neutral.
  if (span.color === 'success') return { background: 'var(--habit-period-success-bg)' };
  if (span.color === 'warning') return { background: 'var(--habit-period-error-bg)' };
  if (span.color === 'error') return { background: 'var(--habit-period-error-bg)' };
  return { background: 'color-mix(in srgb, var(--habit-period-neutral) 30%, transparent)' };
};

const dayMarkForUi = (habit: Habit, date: string, index: number): string => {
  if (isMeasureStyleHabit(habit)) return measureMarkFor(habit, date, index);
  return nonMeasureMarkFor(habit, date, index);
};

const ringFillStroke = (color: HabitTileState['color']) => {
  if (color === 'success') return 'var(--habit-tile-success-bg)';
  if (color === 'warning') return 'var(--habit-tile-warning-bg)';
  if (color === 'error') return 'var(--habit-tile-error-bg)';
  return 'var(--habit-tile-neutral-bg)';
};

const ringAltStroke = (color: HabitTileState['color']) => {
  if (color === 'success') return 'var(--habit-period-success-bg)';
  if (color === 'warning') return 'var(--habit-period-warning-bg)';
  if (color === 'error') return 'var(--habit-period-error-bg)';
  return 'var(--ui-border)';
};

const isBinaryAtMostGoal = (habit: Habit | null | undefined): boolean => {
  const cfg = habit?.currentConfig;
  if (!cfg) return false;
  if (normalizeGoalDirection(cfg.direction) !== 'at-most') return false;
  if (cfg.trackingMode === 'boolean' && cfg.boolean) return (cfg.boolean.count || 1) <= 1;
  if (cfg.trackingMode === 'measured' && cfg.measured && cfg.measured.category === 'count') {
    return (cfg.measured.everyCount || 1) <= 1;
  }
  return false;
};

const isOncePerDayCompletionHabit = (habit: Habit | null | undefined): boolean => {
  const cfg = habit?.currentConfig;
  if (!cfg) return false;
  if (cfg.trackingMode === 'completion') return true;
  if (cfg.trackingMode === 'boolean' && cfg.boolean) return Boolean((cfg.boolean as any).oncePerDay);
  return false;
};

const ringTrackStroke = (habit: Habit | null | undefined, color: HabitTileState['color']) => {
  if (color === 'neutral') return 'var(--ui-border)';
  const dir = normalizeGoalDirection(habit?.currentConfig?.direction);
  if (dir === 'at-most') {
    // For binary "at-most 1" goals, keep success rings on the primary color
    // even when the progress fill is 0, avoiding a secondary/alternate track.
    if (color === 'success' && isBinaryAtMostGoal(habit)) return ringFillStroke(color);
    if (color === 'success') return 'var(--habit-period-success-bg)';
    if (color === 'warning') return 'var(--habit-period-warning-bg)';
    if (color === 'error') return 'var(--habit-period-error-bg)';
  }
  if (dir === 'at-least') {
    // Two-tone for yellow: use the warning background as the "remaining" segment.
    if (color === 'warning') return 'var(--habit-period-warning-bg)';
  }
  return 'var(--ui-border)';
};

const tileUsesAtMostProgressRing = (habit: Habit, date: string, index: number): boolean => {
  if (normalizeGoalDirection(habit.currentConfig?.direction) !== 'at-most') return false;

  const color = tileRingColorFor(habit, date, index);
  if (color !== 'success' && color !== 'error') return false;

  const rawFill = clamp01(tileRingFillFor(habit, date, index));
  return rawFill > 0 && rawFill < 1;
};

const tileAtMostSingleDayRatioFor = (habit: Habit, date: string, index: number): number | null => {
  if (normalizeGoalDirection(habit.currentConfig?.direction) !== 'at-most') return null;
  if (spanForIndex(habit, index)) return null;
  const cfg = habit.currentConfig;
  if (!cfg) return null;
  if (date < habit.startDate || (habit.endDate && date > habit.endDate)) return null;
  if (date > todayKey.value) return null;

  const entry = byDate.value[date]?.[habit.id];
  const hasReport = hasEntryReport(entry);
  // Don't show "at-most progress rings" for purely neutral/unreported days.
  // (Prevents the empty two-tone ring appearance across the whole timeline.)
  if (!hasReport && !(date < todayKey.value && habit.missedEntryMode === 'not-done')) return null;

  if (cfg.trackingMode === 'boolean' && cfg.boolean) {
    if (cfg.boolean.oncePerDay) return null;
    const required = cfg.boolean.count || 1;
    if (required <= 0) return null;
    const actual = entry?.valueCount ?? 0;
    return actual / required;
  }

  if (cfg.trackingMode === 'measured' && cfg.measured) {
    const m = cfg.measured;
    if (m.category === 'count') {
      const required = m.everyCount ?? null;
      if (!required || required <= 0) return null;
      const actual = entry?.valueCount ?? 0;
      return actual / required;
    }

    const goal = (() => {
      if (m.category === 'time') {
        const fmt = String(m.timeFormat ?? '').toLowerCase();
        if (fmt === 'minutes') return (m.goalValue ?? 0) * 60;
        if (fmt === 'hours') return (m.goalValue ?? 0) * 3600;
        const parts = m.goalParts as any;
        if (!parts) return null;
        const hh = Number(parts.hh ?? 0);
        const mm = Number(parts.mm ?? 0);
        const ss = Number(parts.ss ?? 0);
        return hh * 3600 + mm * 60 + ss;
      }
      return m.goalValue ?? null;
    })();
    if (goal == null || goal <= 0) return null;

    const actual = (() => {
      if (!entry) return 0;
      if (m.category === 'time') {
        const fmt = String(m.timeFormat ?? '').toLowerCase();
        if (fmt === 'minutes') return (entry.valueNumber ?? 0) * 60;
        if (fmt === 'hours') return (entry.valueNumber ?? 0) * 3600;
        const parts = entry.valueParts as any;
        const hh = Number(parts?.hh ?? 0);
        const mm = Number(parts?.mm ?? 0);
        const ss = Number(parts?.ss ?? 0);
        if (!parts && entry.valueNumber != null) return entry.valueNumber;
        return hh * 3600 + mm * 60 + ss;
      }
      return entry.valueNumber ?? 0;
    })();

    return actual / goal;
  }

  return null;
};

const tileAtMostSingleDayShowRing = (habit: Habit, date: string, index: number): boolean => {
  if (!habitsShowProgressRings.value) return false;
  return (tileAtMostSingleDayRatioFor(habit, date, index) ?? 0) > 0;
};

const tileAtMostSingleDayIsExceeded = (habit: Habit, date: string, index: number): boolean => {
  const ratio = tileAtMostSingleDayRatioFor(habit, date, index);
  return ratio != null && ratio > 1;
};

const tileAtMostSingleDayTrackStroke = (habit: Habit, date: string, index: number): string =>
  tileAtMostSingleDayIsExceeded(habit, date, index)
    ? 'var(--habit-period-error-bg)'
    : 'var(--habit-period-success-bg)';

const tileAtMostSingleDayProgressStroke = (habit: Habit, date: string, index: number): string =>
  tileAtMostSingleDayIsExceeded(habit, date, index)
    ? 'var(--habit-tile-error-bg)'
    : 'var(--habit-tile-success-bg)';

const tileAtMostSingleDayProgressFillFor = (habit: Habit, date: string, index: number): number => {
  const ratio = tileAtMostSingleDayRatioFor(habit, date, index);
  if (ratio == null) return 0;
  // Two-tone: progress is primary color, remainder is the alternate track.
  // When exceeded, show only the 100–200% range.
  if (!habitsShowProgressRings.value) return 1;
  return clamp01(ratio > 1 ? ratio - 1 : ratio);
};

const tileAtLeastSingleDayRatioFor = (habit: Habit, date: string, index: number): number | null => {
  if (normalizeGoalDirection(habit.currentConfig?.direction) !== 'at-least') return null;
  if (spanForIndex(habit, index)) return null;
  const cfg = habit.currentConfig;
  if (!cfg) return null;
  if (date < habit.startDate || (habit.endDate && date > habit.endDate)) return null;
  if (date > todayKey.value) return null;

  const entry = byDate.value[date]?.[habit.id];
  if (!hasEntryReport(entry)) return null;

  // Count-like (boolean multi-count or measured count)
  if (cfg.trackingMode === 'boolean' && cfg.boolean) {
    if (cfg.boolean.oncePerDay) return null;
    const required = cfg.boolean.count || 1;
    if (required <= 0) return null;
    const actual = entry?.valueCount ?? 0;
    return actual / required;
  }

  if (cfg.trackingMode === 'measured' && cfg.measured) {
    const m = cfg.measured;
    if (m.category === 'count') {
      const required = m.everyCount ?? null;
      if (!required || required <= 0) return null;
      const actual = entry?.valueCount ?? 0;
      return actual / required;
    }

    const goal = (() => {
      if (m.category === 'time') {
        const fmt = String(m.timeFormat ?? '').toLowerCase();
        if (fmt === 'minutes') return (m.goalValue ?? 0) * 60;
        if (fmt === 'hours') return (m.goalValue ?? 0) * 3600;
        const parts = m.goalParts as any;
        if (!parts) return null;
        const hh = Number(parts.hh ?? 0);
        const mm = Number(parts.mm ?? 0);
        const ss = Number(parts.ss ?? 0);
        return hh * 3600 + mm * 60 + ss;
      }
      return m.goalValue ?? null;
    })();
    if (goal == null || goal <= 0) return null;

    const actual = entryActualForTile(habit, entry);
    return actual / goal;
  }

  return null;
};

const tileAtLeastSingleDayIsExceeded = (habit: Habit, date: string, index: number): boolean => {
  if (!habitsShowProgressRings.value) return false;
  const ratio = tileAtLeastSingleDayRatioFor(habit, date, index);
  return ratio != null && ratio > 1;
};

const tileAtLeastSingleDayOverFillFor = (habit: Habit, date: string, index: number): number => {
  const ratio = tileAtLeastSingleDayRatioFor(habit, date, index);
  if (ratio == null) return 0;
  return clamp01(Math.max(0, ratio - 1));
};

const spanIsUndecided = (span: HabitPeriodSpan): boolean => span.end >= todayKey.value;

const entryActualForTile = (habit: Habit, entry: HabitEntry | undefined | null): number => {
  if (!entry) return 0;
  const cfg = habit.currentConfig;
  if (!cfg) return 0;

  if (cfg.trackingMode === 'boolean' && cfg.boolean) {
    return entry.valueCount ?? 0;
  }

  if (cfg.trackingMode === 'measured' && cfg.measured) {
    const m = cfg.measured;
    if (m.category === 'count') return entry.valueCount ?? 0;
    if (m.category === 'time') {
      const fmt = String(m.timeFormat ?? '').toLowerCase();
      if (fmt === 'minutes') return (entry.valueNumber ?? 0) * 60;
      if (fmt === 'hours') return (entry.valueNumber ?? 0) * 3600;
      const parts = entry.valueParts as any;
      const hh = Number(parts?.hh ?? 0);
      const mm = Number(parts?.mm ?? 0);
      const ss = Number(parts?.ss ?? 0);
      if (!parts && entry.valueNumber != null) return entry.valueNumber;
      return hh * 3600 + mm * 60 + ss;
    }
    return entry.valueNumber ?? 0;
  }

  return 0;
};

type AtMostCadenceTileRing = null | {
  kind: 'warning' | 'error';
  fill: number;
};

const tileAtMostCadenceRingFor = (habit: Habit, date: string, index: number): AtMostCadenceTileRing => {
  const span = spanForIndex(habit, index);
  if (!span) return null;
  if (normalizeGoalDirection(habit.currentConfig?.direction) !== 'at-most') return null;
  // Once-per-day completion habits should not use yellow cadence progress rings.
  if (isOncePerDayCompletionHabit(habit)) return null;
  if (date > todayKey.value) return null;

  const required = span.required ?? null;
  if (required == null || required <= 0) return null;

  const entry = byDate.value[date]?.[habit.id];
  const hasReport = hasEntryReport(entry);
  const actual = hasReport ? entryActualForTile(habit, entry) : 0;

  // Only draw a cadence progress ring on days with a non-zero report.
  if (!(actual > 0)) return null;

  const ratio = actual / required;
  const groupFailed = span.color === 'error' || !!span.exceeded;

  // If a single day exceeds the cadence max, always render as 100–200% error.
  if (ratio > 1) return { kind: 'error', fill: clamp01(ratio - 1) };

  // Within the max: color depends on the cadence outcome.
  return { kind: groupFailed ? 'error' : 'warning', fill: clamp01(ratio) };
};

const tileAtMostCadenceShowRing = (habit: Habit, date: string, index: number): boolean =>
  tileAtMostCadenceRingFor(habit, date, index) != null;

const tileAtMostCadenceTrackStroke = (habit: Habit, date: string, index: number): string => {
  const ring = tileAtMostCadenceRingFor(habit, date, index);
  if (!ring) return 'var(--ui-border)';
  return ring.kind === 'error' ? 'var(--habit-period-error-bg)' : 'var(--habit-period-warning-bg)';
};

const tileAtMostCadenceProgressStroke = (habit: Habit, date: string, index: number): string => {
  const ring = tileAtMostCadenceRingFor(habit, date, index);
  if (!ring) return 'var(--ui-border)';
  return ring.kind === 'error' ? 'var(--habit-tile-error-bg)' : 'var(--habit-tile-warning-bg)';
};

const tileAtMostCadenceFillFor = (habit: Habit, date: string, index: number): number =>
  habitsShowProgressRings.value ? (tileAtMostCadenceRingFor(habit, date, index)?.fill ?? 0) : (tileAtMostCadenceRingFor(habit, date, index) ? 1 : 0);

const tileAtLeastCadenceFillFor = (habit: Habit, date: string, index: number): number => {
  const span = spanForIndex(habit, index);
  if (!span) return 0;
  if (normalizeGoalDirection(habit.currentConfig?.direction) !== 'at-least') return 0;
  if (date > todayKey.value) return 0;

  const required = span.required ?? null;
  if (required == null || required <= 0) return 0;

  const entry = byDate.value[date]?.[habit.id];
  if (!hasEntryReport(entry)) return 0;

  const actual = entryActualForTile(habit, entry);
  if (!(actual > 0)) return 0;

  return clamp01(actual / required);
};

const tileRingTrackStroke = (habit: Habit, date: string, index: number) => {
  const color = tileRingColorFor(habit, date, index);
  // Special-case: for "at-most 1" binary goals, an error tile can have 0 fill
  // (no progress segment). In that case, use the primary red so the ring doesn't
  // look like an alternate "track-only" outline.
  if (
    normalizeGoalDirection(habit.currentConfig?.direction) === 'at-most' &&
    color === 'error' &&
    isBinaryAtMostGoal(habit) &&
    clamp01(tileRingFillFor(habit, date, index)) === 0
  ) {
    return ringFillStroke(color);
  }
  // At-most progress rings swap primary/alternate colors:
  // track becomes the primary solid color, and progress uses the lighter alt color.
  if (tileUsesAtMostProgressRing(habit, date, index)) return ringFillStroke(color);
  return ringTrackStroke(habit, color);
};

const tileRingProgressStroke = (habit: Habit, date: string, index: number) => {
  const color = tileRingColorFor(habit, date, index);
  if (tileUsesAtMostProgressRing(habit, date, index)) return ringAltStroke(color);
  return ringFillStroke(color);
};

const ringEffectiveFill = (
  habit: Habit,
  color: HabitTileState['color'],
  rawFill: number | undefined,
  options: { invertAtMostSuccess?: boolean } = {}
) => {
  const dir = normalizeGoalDirection(habit.currentConfig?.direction);
  const f = clamp01(rawFill ?? 0);
  const invertAtMostSuccess = options.invertAtMostSuccess ?? false;
  // Optional inversion for at-most success (unused in current UI).
  if (invertAtMostSuccess && dir === 'at-most' && color === 'success') return clamp01(1 - f);
  return f;
};

const bandTileShowsGoalProgress = (habit: Habit, date: string, span: HabitPeriodSpan): boolean => {
  if (span.color === 'neutral') return false;
  const hasPositive = tileContributesToBand(habit, date);
  const dir = normalizeGoalDirection(habit.currentConfig?.direction);
  if (dir === 'at-most') {
    // For at-most periods that are met (success), highlight abstinent days (0/unreported).
    if (span.color === 'success') return !hasPositive;
    // For exceeded/other states, highlight the days that contributed (non-zero).
    return hasPositive;
  }
  // at-least: highlight days that contributed (non-zero).
  return hasPositive;
};

const missingDayRingColorFor = (
  habit: Habit,
  date: string,
  entry: HabitEntry | undefined | null
): HabitTileState['color'] | null => {
  if (hasEntryReport(entry)) return null;
  if (date >= todayKey.value) return null;
  if (date < habit.startDate || (habit.endDate && date > habit.endDate)) return null;

  // Neutral-missed mode: keep unreported days visually neutral.
  if (habit.missedEntryMode !== 'not-done') return 'neutral';

  // Not-done-missed mode: treat missed past days as an implicit failure/success,
  // depending on goal direction.
  const dir = normalizeGoalDirection(habit.currentConfig?.direction);
  if (dir === 'at-most') return 'success';
  if (dir === 'at-least') return 'error';
  return 'neutral';
};

const tileRingColorFor = (habit: Habit, date: string, index: number): HabitTileState['color'] => {
  const entry = byDate.value[date]?.[habit.id];
  const span = spanForIndex(habit, index);
  const spanHasReports = !!span?.hasReports;
  const hasReport = hasEntryReport(entry);
  const hasPositive = entryHasPositiveProgress(entry);

  // Cadence rule: if at least one day in the cadence has been reported, then
  // missing days in that cadence are treated as implicit 0 (never neutral).
  if (!spanHasReports) {
    const missingColor = missingDayRingColorFor(habit, date, entry);
    if (missingColor) return missingColor;
  }

  if (span) {
    const dir = normalizeGoalDirection(habit.currentConfig?.direction);

    if (dir === 'at-most') {
      const hasReportEffective = hasReport || (spanHasReports && date < todayKey.value);
      const contributed = tileContributesToBand(habit, date);
      const groupFailed = span.color === 'error' || !!span.exceeded;

      if (groupFailed) {
        // Cadence violated: render red rings for all past days (including 0/unreported days).
        // Non-zero days will still show an error via the cadence ring branch.
        if (date >= todayKey.value) return 'neutral';
        return hasReportEffective ? 'error' : 'neutral';
      }

      // Group is met or still progressing:
      // - Non-zero days use the cadence progress ring branch (yellow), so keep them neutral here.
      // - 0 days are "good" only when explicitly reported or when missedEntryMode is not-done.
      if (contributed) {
        // For once-per-day completion habits, a done day should be green even in cadence.
        if (isOncePerDayCompletionHabit(habit)) return 'success';
        return 'neutral';
      }
      return hasReportEffective ? 'success' : 'neutral';
    }

    // at-least cadence:
    // - If anything in this cadence was reported, unreported past days become implicit 0 (red).
    // - Explicit reported 0 is red.
    // - Positive reports are yellow for unresolved/failed cadences, but green ticks once met.
    if (span.color === 'success') {
      // Met cadence: contributing days are green ✓, non-contributing days are green rings (no mark).
      if (hasReport && hasPositive) return 'success';
      if (hasReport && !hasPositive) return 'success';
      if (!hasReport && spanHasReports && date < todayKey.value) return 'success';
      return 'neutral';
    }

    if (!hasReport && spanHasReports && date < todayKey.value) return 'error';
    if (hasReport && !hasPositive) return 'error';
    if (hasReport && hasPositive) {
      // Once-per-day completion habits should not show yellow progress rings.
      if (isOncePerDayCompletionHabit(habit)) return 'success';
      return 'warning';
    }
    return 'neutral';
  }
  return tileStateForUi(habit, date, index).color;
};

const tileRingInvertAtMostSuccessFor = (_habit: Habit, _date: string, _index: number): boolean => false;

const tileDisplayMarkFor = (habit: Habit, date: string, index: number): string => {
  // Marks always align with the ring we actually render:
  // - green => ✓
  // - red => ×
  // - yellow (when progress rings are disabled) => -
  // - yellow/neutral (when progress rings are enabled) => no mark

  const cadenceRing = tileAtMostCadenceRingFor(habit, date, index);
  if (cadenceRing) {
    if (cadenceRing.kind === 'error') return '×';
    return habitsShowProgressRings.value ? '' : '-';
  }

  if (tileAtMostSingleDayShowRing(habit, date, index)) {
    return tileAtMostSingleDayIsExceeded(habit, date, index) ? '×' : '✓';
  }

  const span = spanForIndex(habit, index);
  if (span) {
    const entry = byDate.value[date]?.[habit.id];
    const hasReport = hasEntryReport(entry);
    const hasPositive = entryHasPositiveProgress(entry);
    const dir = normalizeGoalDirection(habit.currentConfig?.direction);

    if (dir === 'at-least' && span.color === 'success') {
      // Met cadence: non-contributing days are green rings without marks.
      if (hasReport && !hasPositive) return '';
      if (!hasReport && span.hasReports && date < todayKey.value) return '';
    }

    if (dir === 'at-most' && (span.color === 'error' || !!span.exceeded)) {
      // Violated cadence: 0/unreported days are red rings without marks.
      const contributed = tileContributesToBand(habit, date);
      if (!contributed && date < todayKey.value) return '';
    }
  }

  const color = tileRingColorFor(habit, date, index);
  if (color === 'success') return '✓';
  if (color === 'error') return '×';
  if (color === 'warning') return habitsShowProgressRings.value ? '' : '-';
  return '';
};

const tileMarkTextClassFor = (habit: Habit, date: string, index: number): string => {
  const mark = tileDisplayMarkFor(habit, date, index);
  if (habitsTileStyle.value === 'fill' && mark) {
    // Fill tiles can be two-tone (progress wedge + remainder). Use high-contrast
    // text tokens that remain readable across both sectors in light/dark.
    if (mark === '✓') return 'text-[var(--journal-green-text)] drop-shadow-sm';
    if (mark === '-') return 'text-[var(--journal-yellow-text)] drop-shadow-sm';
    if (mark === '×') return 'text-[var(--journal-red-text)] drop-shadow-sm';
    return 'text-[var(--journal-neutral-fg)] drop-shadow-sm';
  }
  // Use Tailwind arbitrary colors so opacity can be applied via `/60` etc.
  if (mark === '✓') return 'text-[var(--habit-mark-success)]';
  if (mark === '-') return 'text-[var(--habit-mark-warning)]';
  if (mark === '×') return 'text-[var(--habit-mark-error)]';
  return 'text-[var(--habit-mark-neutral)]';
};

const tileRingFillFor = (habit: Habit, date: string, index: number): number => {
  const span = spanForIndex(habit, index);
  if (span) {
    const dir = normalizeGoalDirection(habit.currentConfig?.direction);
    if (dir === 'at-least') {
      const color = tileRingColorFor(habit, date, index);
      if (!habitsShowProgressRings.value) return color === 'neutral' ? 0 : 1;
      if (color === 'warning') return tileAtLeastCadenceFillFor(habit, date, index);
      if (color === 'neutral') return 0;
      return 1;
    }
    // at-most cadence tiles:
    // keep neutral days as track-only rings (matches neutral base elsewhere),
    // while non-neutral days remain full rings unless the dedicated cadence ring branch applies.
    const color = tileRingColorFor(habit, date, index);
    if (!habitsShowProgressRings.value) return color === 'neutral' ? 0 : 1;
    if (color === 'neutral') return 0;
    return 1;
  }
  const entry = byDate.value[date]?.[habit.id];
  const hasReport = hasEntryReport(entry);
  const missedIsNotDone = !hasReport && date < todayKey.value && habit.missedEntryMode === 'not-done';

  // If the user treats missed past days as "not done", render the full ring
  // in the implied color (at-most => success, at-least => error).
  if (missedIsNotDone) return 1;

  const color = tileRingColorFor(habit, date, index);
  if (!habitsShowProgressRings.value) return color === 'neutral' ? 0 : 1;
  if (color === 'neutral') return 0;
  if (isMeasureStyleHabit(habit)) {
    return measureShowsProgress(habit, color) ? (tileStateForUi(habit, date, index).fill ?? 0) : 1;
  }
  // Count/boolean-style habits use the same progress mapping as before,
  // but render as full rings when we're not in a progress visualization.
  return countShowsProgress(habit, color) ? countFillFor(habit, date) : 1;
};

const tileShowsRing = (_habit: Habit, _index: number) => true;

const tileBgClass = (_habit: Habit, _index: number): string => 'bg-transparent';

const tileTextClassFor = (habit: Habit, date: string, index: number): string => {
  const span = spanForIndex(habit, index);
  if (span) {
    const cadenceRing = tileAtMostCadenceRingFor(habit, date, index);
    if (cadenceRing) return measureTextClass(cadenceRing.kind === 'error' ? 'error' : 'warning');
    return measureTextClass(tileRingColorFor(habit, date, index));
  }
  const cadenceRing = tileAtMostCadenceRingFor(habit, date, index);
  if (cadenceRing) return measureTextClass(cadenceRing.kind === 'error' ? 'error' : 'warning');
  if (tileAtMostSingleDayShowRing(habit, date, index)) {
    return measureTextClass(tileAtMostSingleDayIsExceeded(habit, date, index) ? 'error' : 'success');
  }
  return measureTextClass(tileRingColorFor(habit, date, index));
};


const pageLeft = () => {
  if (!canPageLeft.value) return;
  const count = clampedVisibleCount.value;
  if (!count) return;
  const min = sliderMin.value;
  const next = Math.max(min, windowStart.value - count);
  windowStart.value = next;
  userAdjustedWindow.value = true;
};

const pageRight = () => {
  if (!canPageRight.value) return;
  const count = clampedVisibleCount.value;
  if (!count) return;
  const max = sliderMax.value;
  const next = Math.min(max, windowStart.value + count);
  windowStart.value = next;
  userAdjustedWindow.value = true;
};

const timelineColsStyle = computed(() => {
  const count = visibleDays.value.length || 0;
  const base: Record<string, any> = {
    columnGap: `${DAY_GAP_PX}px`,
    justifyContent: 'center',
    ['--habit-day-gap' as any]: `${DAY_GAP_PX}px`
  };
  if (!count) return base;
  return { ...base, gridTemplateColumns: `repeat(${count}, ${DAY_WIDTH_PX}px)` };
});


const habitPeriodSpansById = computed(() => {
  const map = new Map<string, HabitPeriodSpan[]>();
  for (const habit of habits.value ?? []) {
    map.set(habit.id, habitPeriodSpans(habit));
  }
  return map;
});

const spansForHabit = (habit: Habit) => habitPeriodSpansById.value.get(habit.id) ?? [];

const prevDateKey = (key: string) => {
  const d = keyToDate(key);
  d.setDate(d.getDate() - 1);
  return toKey(d);
};

const hasEntryReport = (entry: HabitEntry | undefined | null): boolean => {
  if (!entry) return false;
  return entry.valueCount != null || entry.valueNumber != null || entry.valueParts != null;
};

const entryHasPositiveProgress = (entry: HabitEntry | undefined | null): boolean => {
  if (!entry) return false;
  if (entry.valueCount != null) return entry.valueCount > 0;
  if (entry.valueNumber != null) return entry.valueNumber > 0;
  if (entry.valueParts != null) {
    const parts = entry.valueParts as unknown;
    if (parts && typeof parts === 'object') {
      const hh = Number((parts as any).hh ?? 0);
      const mm = Number((parts as any).mm ?? 0);
      const ss = Number((parts as any).ss ?? 0);
      return hh > 0 || mm > 0 || ss > 0;
    }
  }
  return false;
};

const streakForHabit = (habit: Habit): number => {
  const config = habit.currentConfig;
  if (!config) return 0;

  const entries = entriesByHabit.value[habit.id] || [];
  const today = todayKey.value;
  const dir = normalizeGoalDirection(config.direction);

  const todayEntry = byDate.value[today]?.[habit.id];
  let cursor = hasEntryReport(todayEntry) ? today : prevDateKey(today);
  if (habit.endDate && cursor > habit.endDate) cursor = habit.endDate;
  if (cursor < habit.startDate) return 0;

  let streak = 0;
  const cadenceAtCursor = getHabitPeriodStackState(habit, entries, cursor, today);
  const isSingleDayCadence = cadenceAtCursor.start === cadenceAtCursor.end;

  // Safety cap in case of unexpected date math/config issues.
  for (let i = 0; i < 5000; i++) {
    if (cursor < habit.startDate) break;
    if (habit.endDate && cursor > habit.endDate) {
      cursor = prevDateKey(cursor);
      continue;
    }

    const cadence = getHabitPeriodStackState(habit, entries, cursor, today);

    // Cadence break rules:
    // - at-least: break once a completed cadence period has failed (warning/error).
    // - at-most: break as soon as the cadence has been exceeded (error).
    if (dir === 'at-most') {
      if (cadence.color === 'error') break;
    } else {
      if (cadence.color === 'warning' || cadence.color === 'error') break;
    }

    const entry = byDate.value[cursor]?.[habit.id];
    const hasReport = hasEntryReport(entry);
    const isAtMostZero = dir === 'at-most' && cadence.required === 0;

    if (isSingleDayCadence) {
      // 1-day cadence: streak is consecutive calendar days where the daily goal is met.
      // Include today only if it has an explicit report (handled by cursor init above).
      if (!hasReport) {
        if (isAtMostZero && cursor < today) {
          streak += 1;
          cursor = prevDateKey(cursor);
          continue;
        }
        break;
      }

      const dayState = getHabitDayTileState(habit, entry, cursor, today);
      if (dayState.color !== 'success') break;
      streak += 1;
      cursor = prevDateKey(cursor);
      continue;
    }

    // Multi-day cadence: streak counts days that "count" within a cadence that
    // is met or still unresolved. Days without a contribution do not add to the
    // streak, but also do not break it (cadence failure breaks it).
    if (dir === 'at-least') {
      if (hasReport && entryHasPositiveProgress(entry)) streak += 1;
      cursor = prevDateKey(cursor);
      continue;
    }

    // at-most: only the 0-goal case has a well-defined day-level streak that
    // aligns with the cadence definition (abstinence). Count compliant days.
    if (isAtMostZero) {
      if (!hasReport || !entryHasPositiveProgress(entry)) streak += 1;
    } else if (hasReport) {
      const dayState = getHabitDayTileState(habit, entry, cursor, today);
      if (dayState.color === 'success') streak += 1;
    }

    cursor = prevDateKey(cursor);
  }

  return streak;
};

const habitStreaksById = computed<Record<string, number>>(() => {
  const out: Record<string, number> = {};
  for (const habit of habits.value || []) {
    out[habit.id] = streakForHabit(habit);
  }
  return out;
});

const streakRows = computed(() => {
  const list = (habits.value || []).map((h) => ({
    id: h.id,
    title: h.title,
    streak: habitStreaksById.value[h.id] ?? 0
  }));
  list.sort((a, b) => b.streak - a.streak || a.title.localeCompare(b.title));
  return list;
});

const totalStreakCount = computed(() => streakRows.value.reduce((acc, row) => acc + row.streak, 0));

const handleScrollbarInput = (event: Event) => {
  const target = event.target as HTMLInputElement | null;
  if (!target) return;
  const raw = Number.parseInt(target.value, 10);
  if (Number.isNaN(raw)) return;
  sliderValue.value = raw;
};

function openModal(habit: Habit, date: string) {
  modalHabit.value = habit;
  modalDate.value = date;
  modalOpen.value = true;
}

function openChart(habit: Habit) {
  chartHabit.value = habit;
  chartOpen.value = true;
}

function handleSaved() {
  // Entries map is already updated via upsertLocal in HabitDayModal.
}

function handleEditHabit(habit: Habit) {
  if (!habit) return;
  openEditHabit(habit, { hasEntries: !!habit.hasEntries });
}

async function handleDeleteHabit(habit: Habit) {
  if (!habit) return;
  deleteConfirmHabit.value = habit;
  deleteConfirmOpen.value = true;
}

const confirmDeleteHabit = async (habit: Habit) => {
  if (!habit || deletingId.value) return;
  deletingId.value = habit.id;
  try {
    await removeHabit(habit.id);
    deleteConfirmOpen.value = false;
    deleteConfirmHabit.value = null;
  } catch (e: any) {
    // eslint-disable-next-line no-console
    console.error('[Habits] delete from timeline failed', e);
  } finally {
    deletingId.value = null;
  }
};
</script>

<template>
  <section>
    <ClientOnly>
      <template #fallback>
        <div class="px-4 sm:px-6 lg:px-8 py-8">
          <div class="space-y-4">
            <div class="flex items-center gap-3">
              <USkeleton class="h-6 w-36" />
              <USkeleton class="h-6 w-20" />
            </div>
            <USkeleton class="h-24 w-full" />
            <USkeleton class="h-24 w-full" />
            <USkeleton class="h-24 w-2/3" />
          </div>
        </div>
      </template>

      <DeleteHabitConfirmModal
        v-model:open="deleteConfirmOpen"
        :habit="deleteConfirmHabit"
        :loading="confirmDeleting"
        @confirm="confirmDeleteHabit"
      />

      <div class="relative">
        <div v-if="loading" class="absolute inset-0 z-40 bg-default px-4 sm:px-6 lg:px-8 py-8">
          <div class="space-y-4">
            <div class="flex items-center gap-3">
              <USkeleton class="h-6 w-36" />
              <USkeleton class="h-6 w-20" />
            </div>
            <USkeleton class="h-24 w-full" />
            <USkeleton class="h-24 w-full" />
            <USkeleton class="h-24 w-2/3" />
          </div>
        </div>

        <div :class="loading ? 'invisible' : ''">
          <div class="grid grid-cols-[minmax(12rem,max-content)_minmax(0,1fr)]">
            <!-- Header row -->
            <div
              class="sticky top-[var(--app-header-h,56px)] z-30 bg-default border-b border-r border-default/60 max-w-[36rem] w-full"
            >
              <div v-if="habitsShowTotalStreak" class="flex h-full w-full items-center justify-center">
                <div class="flex h-10 items-center justify-center gap-2 select-none">
                  <div class="flex items-center justify-end text-md tracking-wide font-medium text-default">
                    Total Streak
                  </div>
                  <div
                    class="flex w-12 justify-center items-center mx-1 flex-1 size-7 rounded-full bg-primary/40 dark:bg-primary/70 text-sm font-semibold text-default tabular-nums tracking-wider"
                    aria-label="Total streak"
                  >
                    {{ totalStreakCount }}
                  </div>
                </div>
              </div>
            </div>
            <div class="sticky top-[var(--app-header-h,56px)] z-30 bg-default border-b border-default/40">
              <div class="grid grid-cols-[1.5rem_minmax(0,1fr)_1.5rem] items-center">
                <div class="flex items-center justify-center ml-3">
                  <UButton
                    icon="i-lucide-chevron-left"
                    color="primary"
                    variant="ghost"
                    size="xs"
                    :disabled="!canPageLeft"
                    class="backdrop-blur"
                    @click="pageLeft"
                  />
                </div>

                <div
                  ref="timelineRef"
                  class="relative min-w-0 overflow-x-hidden"
                >
                  <div class="relative">
                    <div class="space-y-2 relative">
                      <!-- Month labels row -->
                      <div
                        class="grid gap-0"
                        :style="timelineColsStyle"
                      >
                        <div
                          v-for="span in monthSpans"
                          :key="`${span.label}-${span.start}-${span.end}`"
                          class="flex justify-center"
                          :style="{ gridColumn: `${span.start + 1} / ${span.end + 2}` }"
                        >
                          <span class="text-md tracking-widest uppercase">
                            {{ span.label }}
                          </span>
                        </div>
                      </div>

                      <!-- Days of week + dates row -->
                      <div
                        class="habit-timeline-grid grid"
                        :style="timelineColsStyle"
                      >
                        <div
                          v-for="(d, idx) in visibleDays"
                          :key="d"
                          class="relative text-center"
                        >
                          <div
                            v-if="isMonthBoundaryAt(idx)"
                            class="absolute -top-full bottom-full left-[calc(var(--habit-day-gap)/-2)] -translate-x-1/2 w-[0.9px] rounded-full bg-[var(--ui-color-neutral-500)]"
                          />
                          <div
                            v-if="isWeekBoundaryAt(idx)"
                            class="absolute top-0 bottom-0 left-[calc(var(--habit-day-gap)/-2)] -translate-x-1/2 w-[0.9px] rounded-full bg-[var(--ui-color-neutral-500)]"
                          />
                          <div class="text-xs text-muted">
                            {{ new Date(d + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short' }) }}
                          </div>
                          <div class="text-sm font-semibold text-default">
                            {{ new Date(d + 'T00:00:00').getDate() }}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div class="flex items-center justify-center mr-3">
                  <UButton
                    icon="i-lucide-chevron-right"
                    color="primary"
                    variant="ghost"
                    size="xs"
                    :disabled="!canPageRight"
                    class="backdrop-blur"
                    @click="pageRight"
                  />
                </div>
              </div>
              <div class="px-2">
                <div class="relative h-6">
                  <div class="habit-scroll-track" />
                  <input
                    type="range"
                    class="habit-scroll-range"
                    :min="sliderMin"
                    :max="sliderMax"
                    :step="clampedVisibleCount || 1"
                    :value="sliderValue"
                    @input="handleScrollbarInput"
                  >
                </div>
              </div>
            </div>

            <!-- Habits rows -->
            <template v-for="habit in habits" :key="habit.id">
              <!-- Info + actions (sticky) -->
              <div
                class="border-t border-default/40 sticky z-10 backdrop-blur border-r border-default/60 max-w-[32rem] w-full"
              >
                <div class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3" :class="habitInfoPaddingClass">
                  <div class="grid grid-rows-2 min-w-0" :class="habitInfoTitleGapClass">
                    <div class="text-sm font-semibold text-default break-words tracking-wide">
                      <UTooltip
                        v-if="habit.description?.trim()"
                        :text="habit.description"
                        :content="{ side: 'bottom' }"
                        :ui="{
                          content: 'z-[9999] text-sm h-auto p-2',
                          text: 'whitespace-pre-line text-md break-words'
                        }"
                      >
                        <span class="cursor-help">{{ habit.title }}</span>
                      </UTooltip>
                      <span v-else>{{ habit.title }}</span>
                    </div>
                    <div class="text-xs text-muted/60 flex gap-1.5 tracking-wide">
                      <template v-if="habit.currentConfig?.trackingMode === 'boolean' && habit.currentConfig.boolean">
                        <span>{{ formatBooleanToken(habit.currentConfig.boolean, habit.currentConfig.direction) }}</span>
                        </template>
                        <template
                          v-else-if="habit.currentConfig?.trackingMode === 'measured' && habit.currentConfig.measured"
                        >
                          <span>{{ formatMeasuredToken(habit.currentConfig.measured, habit.currentConfig.direction) }}</span>
                        </template>
                    </div>
                  </div>

                  <div class="flex items-center justify-end">
                    <div class="min-w-[3.5rem] flex items-center justify-start">
                      <div
                        v-if="(habitStreaksById[habit.id] ?? 0) > 0"
                        class="flex justify-center items-center mr-3 flex-1 size-7 rounded-full bg-primary/40 dark:bg-primary/70 text-xs font-semibold tracking-widest"
                        aria-label="Habit streak"
                      >
                        {{ habitStreaksById[habit.id] ?? 0 }}
                      </div>
                    </div>
                    <UDropdownMenu
                      :items="[[ 
                        { label: 'Chart', icon: 'i-lucide-bar-chart-3', onSelect: () => openChart(habit) },
                        { label: 'Edit', icon: 'i-lucide-pencil', onSelect: () => handleEditHabit(habit) },
                        { label: 'Delete', icon: 'i-lucide-trash-2', color: 'error', disabled: deletingId === habit.id, onSelect: () => handleDeleteHabit(habit) }
                      ]]"
                    >
                      <UButton
                        icon="i-lucide-more-vertical"
                        color="neutral"
                        variant="ghost"
                        size="xs"
                        :loading="deletingId === habit.id"
                        :disabled="deletingId === habit.id"
                        class="mr-2"
                      />
                    </UDropdownMenu>
                  </div>
                </div>
              </div>

              <!-- Tiles -->
              <div class="grid items-center border-t border-default/60">
                <div class="grid grid-cols-[2.5rem_minmax(0,1fr)_2.5rem] h-full items-stretch overflow-x-hidden">
                  <div aria-hidden="true"></div>
                  <div class="relative h-full min-w-0">
                    <div class="habit-timeline-grid relative grid gap-0 h-full" :style="timelineColsStyle">
                      <!-- Multi-day period bands -->
                      <div
                        v-if="spansForHabit(habit).length"
                        class="absolute inset-0 grid items-center gap-0"
                      :style="timelineColsStyle"
                    >
                      <div
                        v-for="(span, spanIndex) in spansForHabit(habit)"
                        :key="`${habit.id}-${span.start}-${span.end}`"
                        class="relative h-full"
                        :style="{ gridColumn: `${span.startIndex + 1} / ${span.endIndex + 2}` }"
                      >
				                        <UTooltip
				                          :text="formatHabitPeriodTooltip(habit, span) || undefined"
				                          :content="{ side: 'bottom'}"
				                          :ui="{ content: 'z-[9999] max-w-xs' }"
				                        >
						                          <div
						                            class="absolute top-1/2 h-[75%] pointer-events-auto border border-default/60"
						                            :style="[bandBoxStyle(span), bandFillStyle(span), bandOutlineStyle(span)]"
					                            :class="[
					                              bandFillClass(span),
					                              bandOutlineClass(span),
					                              isMeasureStyleHabit(habit) ? measureBandClass(habit, span.color) : groupBandClass(span)
					                            ]"
					                          />
						                        </UTooltip>
			                      </div>
		                    </div>

                    <div
                      v-for="(d, dIdx) in visibleDays"
                      :key="`${d}-${habit.id}`"
                      class="relative flex items-center justify-center"
                    >
	                      <UTooltip
	                        v-if="d >= habit.startDate && (!habit.endDate || d <= habit.endDate)"
	                        :text="formatHabitDayTooltip(habit, d) || undefined"
	                        :content="{ side: 'bottom'}"
	                        :ui="{ content: 'z-[9999] max-w-xs' }"
	                      >
		                          <button
		                            class="relative flex rounded-full box-border cursor-pointer shadow-sm hover:shadow-md items-center justify-center hover:-translate-y-0.5 dark:shadow-sm dark:shadow-black/50 dark:hover:shadow-md dark:hover:shadow-black/50 focus-visible:outline-none transition-shadow transition-transform duration-200 bg-[var(--ui-color-neutral-0)] dark:bg-[var(--ui-color-neutral-900)]"
		                            :class="[
		                            tileBgClass(habit, dIdx),
		                            tileTextClassFor(habit, d, dIdx),
		                            todayRingClass(d === todayKey),
		                            'h-9 w-9'
		                          ]"
		                          @click="openModal(habit, d)"
			                        >
				                          <svg
				                            v-if="habitsTileStyle !== 'fill'"
				                            class="absolute inset-0 pointer-events-none"
				                            viewBox="0 0 100 100"
				                          >
				                            <!-- At-most cadence: per-day rings only on non-zero report days -->
				                            <template v-if="tileAtMostCadenceShowRing(habit, d, dIdx)">
				                              <circle
				                                cx="50"
				                                cy="50"
				                                r="45"
				                                fill="none"
				                                stroke-linecap="round"
				                                stroke-width="10"
				                                :style="{ stroke: tileAtMostCadenceTrackStroke(habit, d, dIdx) }"
				                              />
				                              <circle
				                                cx="50"
				                                cy="50"
				                                r="45"
				                                fill="none"
				                                stroke-linecap="round"
				                                stroke-width="10"
				                                transform="rotate(-90 50 50)"
				                                :style="{
				                                  stroke: tileAtMostCadenceProgressStroke(habit, d, dIdx),
				                                  ...ringDashStyle(tileAtMostCadenceFillFor(habit, d, dIdx))
				                                }"
				                              />
				                            </template>

				                            <!-- At-most single-day: two-tone (within) or 100–200% (exceeded) -->
				                            <template v-else-if="tileAtMostSingleDayShowRing(habit, d, dIdx)">
				                              <circle
				                                cx="50"
				                                cy="50"
				                                r="45"
				                                fill="none"
				                                stroke-linecap="round"
				                                stroke-width="10"
				                                :style="{ stroke: tileAtMostSingleDayTrackStroke(habit, d, dIdx) }"
				                              />
				                              <circle
				                                cx="50"
				                                cy="50"
				                                r="45"
				                                fill="none"
				                                stroke-linecap="round"
				                                stroke-width="10"
				                                transform="rotate(-90 50 50)"
				                                :style="{
				                                  stroke: tileAtMostSingleDayProgressStroke(habit, d, dIdx),
				                                  ...ringDashStyle(tileAtMostSingleDayProgressFillFor(habit, d, dIdx))
				                                }"
				                              />
				                            </template>

				                            <!-- At-least single-day exceeded: show 100–200% as a green two-tone ring -->
				                            <template v-else-if="tileAtLeastSingleDayIsExceeded(habit, d, dIdx)">
				                              <circle
				                                cx="50"
				                                cy="50"
				                                r="45"
				                                fill="none"
				                                stroke-linecap="round"
				                                stroke-width="10"
				                                :style="{ stroke: 'var(--habit-period-success-bg)' }"
				                              />
				                              <circle
				                                cx="50"
				                                cy="50"
				                                r="45"
				                                fill="none"
				                                stroke-linecap="round"
				                                stroke-width="10"
				                                transform="rotate(-90 50 50)"
				                                :style="{
				                                  stroke: 'var(--habit-tile-success-bg)',
				                                  ...ringDashStyle(tileAtLeastSingleDayOverFillFor(habit, d, dIdx))
				                                }"
				                              />
				                            </template>

				                            <!-- Default ring rendering -->
				                            <template v-else>
				                              <circle
				                                cx="50"
				                                cy="50"
				                                r="45"
				                                fill="none"
				                                stroke-linecap="round"
				                                stroke-width="10"
				                                :style="{ stroke: tileRingTrackStroke(habit, d, dIdx) }"
				                              />
				                              <circle
				                                cx="50"
				                                cy="50"
				                                r="45"
				                                fill="none"
				                                stroke-linecap="round"
				                                stroke-width="10"
				                                transform="rotate(-90 50 50)"
				                                :style="{
				                                  stroke: tileRingProgressStroke(habit, d, dIdx),
				                                  ...ringDashStyle(
				                                    ringEffectiveFill(
				                                      habit,
				                                      tileRingColorFor(habit, d, dIdx),
				                                      tileRingFillFor(habit, d, dIdx),
				                                      { invertAtMostSuccess: tileRingInvertAtMostSuccessFor(habit, d, dIdx) }
				                                    )
				                                  )
				                                }"
				                              />
				                            </template>
				                          </svg>

					                          <svg
					                            v-else
					                            class="absolute inset-0 pointer-events-none"
					                            viewBox="0 0 100 100"
					                          >
					                            <!-- At-most cadence: per-day sectors only on non-zero report days -->
					                            <template v-if="tileAtMostCadenceShowRing(habit, d, dIdx)">
					                              <circle
					                                cx="50"
					                                cy="50"
					                                r="50"
					                                :fill="habitsShowProgressRings ? tileAtMostCadenceTrackStroke(habit, d, dIdx) : tileAtMostCadenceProgressStroke(habit, d, dIdx)"
					                              />
					                              <template v-if="habitsShowProgressRings">
					                                <circle
					                                  v-if="tileAtMostCadenceFillFor(habit, d, dIdx) >= 1"
					                                  cx="50"
					                                  cy="50"
					                                  r="50"
					                                  :fill="tileAtMostCadenceProgressStroke(habit, d, dIdx)"
					                                />
					                                <template v-else-if="tileAtMostCadenceFillFor(habit, d, dIdx) > 0">
					                                  <defs>
					                                    <clipPath :id="tileFillClipIdFor(habit.id, d)">
					                                      <rect
					                                        x="0"
					                                        :y="tileFillClipY(tileAtMostCadenceFillFor(habit, d, dIdx))"
					                                        width="100"
					                                        :height="tileFillClipH(tileAtMostCadenceFillFor(habit, d, dIdx))"
					                                      />
					                                    </clipPath>
					                                  </defs>
					                                  <circle
					                                    cx="50"
					                                    cy="50"
					                                    r="50"
					                                    :fill="tileAtMostCadenceProgressStroke(habit, d, dIdx)"
					                                    :clip-path="tileFillClipUrlFor(habit.id, d)"
					                                  />
					                                </template>
					                              </template>
					                            </template>

					                            <!-- At-most single-day: show 0–100% or 100–200% as a fill -->
					                            <template v-else-if="tileAtMostSingleDayShowRing(habit, d, dIdx)">
					                              <circle
					                                cx="50"
					                                cy="50"
					                                r="50"
					                                :fill="tileAtMostSingleDayTrackStroke(habit, d, dIdx)"
					                              />
					                              <circle
					                                v-if="tileAtMostSingleDayProgressFillFor(habit, d, dIdx) >= 1"
					                                cx="50"
					                                cy="50"
					                                r="50"
					                                :fill="tileAtMostSingleDayProgressStroke(habit, d, dIdx)"
					                              />
					                              <template v-else-if="tileAtMostSingleDayProgressFillFor(habit, d, dIdx) > 0">
					                                <defs>
					                                  <clipPath :id="tileFillClipIdFor(habit.id, d)">
					                                    <rect
					                                      x="0"
					                                      :y="tileFillClipY(tileAtMostSingleDayProgressFillFor(habit, d, dIdx))"
					                                      width="100"
					                                      :height="tileFillClipH(tileAtMostSingleDayProgressFillFor(habit, d, dIdx))"
					                                    />
					                                  </clipPath>
					                                </defs>
					                                <circle
					                                  cx="50"
					                                  cy="50"
					                                  r="50"
					                                  :fill="tileAtMostSingleDayProgressStroke(habit, d, dIdx)"
					                                  :clip-path="tileFillClipUrlFor(habit.id, d)"
					                                />
					                              </template>
					                            </template>

					                            <!-- At-least single-day exceeded: show 100–200% as a green fill -->
					                            <template v-else-if="tileAtLeastSingleDayIsExceeded(habit, d, dIdx)">
					                              <circle
					                                cx="50"
					                                cy="50"
					                                r="50"
					                                fill="var(--habit-period-success-bg)"
					                              />
					                              <circle
					                                v-if="tileAtLeastSingleDayOverFillFor(habit, d, dIdx) >= 1"
					                                cx="50"
					                                cy="50"
					                                r="50"
					                                fill="var(--habit-tile-success-bg)"
					                              />
					                              <template v-else-if="tileAtLeastSingleDayOverFillFor(habit, d, dIdx) > 0">
					                                <defs>
					                                  <clipPath :id="tileFillClipIdFor(habit.id, d)">
					                                    <rect
					                                      x="0"
					                                      :y="tileFillClipY(tileAtLeastSingleDayOverFillFor(habit, d, dIdx))"
					                                      width="100"
					                                      :height="tileFillClipH(tileAtLeastSingleDayOverFillFor(habit, d, dIdx))"
					                                    />
					                                  </clipPath>
					                                </defs>
					                                <circle
					                                  cx="50"
					                                  cy="50"
					                                  r="50"
					                                  fill="var(--habit-tile-success-bg)"
					                                  :clip-path="tileFillClipUrlFor(habit.id, d)"
					                                />
					                              </template>
					                            </template>

					                            <!-- Default: solid fill when progress is disabled, otherwise two-tone fill -->
					                            <template v-else>
					                              <circle
					                                cx="50"
					                                cy="50"
					                                r="50"
					                                :fill="habitsShowProgressRings ? tileRingTrackStroke(habit, d, dIdx) : ringFillStroke(tileRingColorFor(habit, d, dIdx))"
					                              />
					                              <template v-if="habitsShowProgressRings">
					                                <circle
					                                  v-if="ringEffectiveFill(habit, tileRingColorFor(habit, d, dIdx), tileRingFillFor(habit, d, dIdx)) >= 1"
					                                  cx="50"
					                                  cy="50"
					                                  r="50"
					                                  :fill="tileRingProgressStroke(habit, d, dIdx)"
					                                />
					                                <template
					                                  v-else-if="ringEffectiveFill(habit, tileRingColorFor(habit, d, dIdx), tileRingFillFor(habit, d, dIdx)) > 0"
					                                >
					                                  <defs>
					                                    <clipPath :id="tileFillClipIdFor(habit.id, d)">
					                                      <rect
					                                        x="0"
					                                        :y="tileFillClipY(ringEffectiveFill(habit, tileRingColorFor(habit, d, dIdx), tileRingFillFor(habit, d, dIdx)))"
					                                        width="100"
					                                        :height="tileFillClipH(ringEffectiveFill(habit, tileRingColorFor(habit, d, dIdx), tileRingFillFor(habit, d, dIdx)))"
					                                      />
					                                    </clipPath>
					                                  </defs>
					                                  <circle
					                                    cx="50"
					                                    cy="50"
					                                    r="50"
					                                    :fill="tileRingProgressStroke(habit, d, dIdx)"
					                                    :clip-path="tileFillClipUrlFor(habit.id, d)"
					                                  />
					                                </template>
					                              </template>
					                            </template>
					                          </svg>
                          <span
                            v-if="tileDisplayMarkFor(habit, d, dIdx)"
                            class="relative inline-flex items-center justify-center text-md font-black leading-none select-none"
                            :class="tileMarkTextClassFor(habit, d, dIdx)"
                          >
                            {{ tileDisplayMarkFor(habit, d, dIdx) }}
                          </span>
                        </button>
                      </UTooltip>
                    </div>
                  </div>
                  </div>
                  <div aria-hidden="true"></div>
                </div>
              </div>
            </template>
          </div>

	        <HabitDayModal
	          v-model:open="modalOpen"
	          :habit="modalHabit"
	          :date="modalDate"
	          @saved="handleSaved"
	        />

	        <HabitChartModal
	          v-if="chartOpen"
	          v-model:open="chartOpen"
	          :habit="chartHabit"
	        />
	      </div>
      </div>
	    </ClientOnly>
	  </section>
</template>
