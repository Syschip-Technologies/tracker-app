<script setup lang="ts">
import { useTodayKeyState } from '~/composables/useTodayState';
import type { DropdownMenuItem } from '@nuxt/ui';
import type { DateKey } from '~~/lib/domain/appData';
import { isSingleDayBinaryHabit, type Habit, type HabitConfigVersion, type HabitEntry } from '~~/lib/domain/habits';
import { formatSingleDayBinaryProgressLabel, getHabitAggregateVisualColor, getHabitDayTileState, getHabitPeriodBounds, getHabitPeriodStackState, getHabitPeriodStatus, type HabitTileColor } from '~~/lib/domain/habitProgress';
import { formatHabitGoalTooltip } from '~~/lib/domain/habitGoalText';
import { addDaysKey, addMonthsKeyClamped, endOfYearKey, startOfYearKey, yearFromDateKey } from '~~/lib/domain/habitChart';
import { isWeekStartKeyUTC, startOfWeekKeyUTC } from '~~/lib/domain/weekStart';
import { formatNumberTrim, formatTimeSecondsSmart, formatTimeUnitShort, formatTimeValueShort } from '~~/lib/domain/timeDisplay';
import { useHabitEntries } from '~/composables/useHabitEntries';
import { useHabitChartCache } from '~/composables/useHabitChartCache';
import { formatHabitPeriodLabel } from '~/utils/habitPeriodDateDisplay';
import { habitWithConfig, resolveHabitConfigForDate } from '~~/lib/domain/habitConfigHistory';

type ChartMeta = {
  minEntryDate: DateKey | null;
  maxEntryDate: DateKey | null;
  years: number[];
};

type RecentPreset = '1w' | '1m' | '3m' | '6m' | '1y' | 'all';

type ChartRange =
  | { kind: 'recent'; preset: RecentPreset }
  | { kind: 'calendar'; preset: 'year'; year: number };

type ChartBar = {
  index: number;
  start: DateKey;
  end: DateKey;
  color: HabitTileColor;
  actual: number;
  required: number | null;
  satisfied: boolean | null;
  hasReports: boolean;
  exceeded?: boolean;
  clipped?: boolean;
};

type MobileChartBar = ChartBar & {
  sourceCount: number;
};

const props = defineProps<{
  open: boolean;
  habit: Habit | null;
  embedded?: boolean;
  /** Local illustrative data: bypass account caches, requests, and saved chart preferences. */
  previewEntries?: HabitEntry[];
}>();

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
}>();

const isOpen = computed({
  get: () => props.open,
  set: (v) => emit('update:open', v)
});

const activeHabit = computed(() => props.habit);
const isPreview = computed(() => props.previewEntries !== undefined);
const todayDateKey = useTodayKeyState();
const today = computed(() => todayDateKey.value as DateKey);
const { weekStartsOn, habitChartModalByHabitId, setHabitChartModalPreference } = useUserPreferences();
const periodOptions = computed(() => ({ weekStartsOn: weekStartsOn.value }));

const { map: entriesMap, fetchEntries, isRangeLoaded } = useHabitEntries();
const { metaByHabitId, configsByHabitId, errorByHabitId, ensureLoaded: ensureChartCacheLoaded } = useHabitChartCache();

const meta = computed<ChartMeta | null>(() => {
  const habit = activeHabit.value;
  if (!habit) return null;
  if (isPreview.value) {
    const dates = (props.previewEntries ?? []).map(entry => entry.entryDate).sort();
    return {
      minEntryDate: dates[0] ?? null,
      maxEntryDate: dates.at(-1) ?? null,
      years: [...new Set(dates.map(date => yearFromDateKey(date)))]
    };
  }
  return (metaByHabitId.value[habit.id] as ChartMeta | undefined) ?? null;
});

const configs = computed<HabitConfigVersion[]>(() => {
  const habit = activeHabit.value;
  if (!habit) return [];
  if (isPreview.value) return habit.currentConfig ? [habit.currentConfig] : [];
  return configsByHabitId.value[habit.id] ?? [];
});

const loading = ref(false);
const error = ref<string | null>(null);

const range = ref<ChartRange>({ kind: 'recent', preset: props.embedded ? '1m' : '3m' });
const offset = ref(0);

const scrollEl = ref<HTMLElement | null>(null);
const xAxisTrackGridEl = ref<HTMLElement | null>(null);
const plotTrackGridEl = ref<HTMLElement | null>(null);
const plotColumnEl = ref<HTMLElement | null>(null);
const plotEl = ref<HTMLElement | null>(null);
const mobilePlotEl = ref<HTMLElement | null>(null);
const hoveredBarIndex = ref<number | null>(null);
const selectedMobileBarIndex = ref<number | null>(null);
const mobileRangePopoverOpen = ref(false);

const close = () => {
  isOpen.value = false;
};

const habitEntriesAll = computed<HabitEntry[]>(() => {
  if (isPreview.value) return props.previewEntries ?? [];
  const habit = activeHabit.value;
  if (!habit) return [];
  return entriesMap.value[habit.id] ?? [];
});

const minEntryDateFromCache = computed<DateKey | null>(() => {
  const list = habitEntriesAll.value;
  if (!list.length) return null;
  let min: DateKey | null = null;
  for (const entry of list) {
    const key = entry.entryDate as DateKey;
    if (!min || key < min) {
      min = key;
    }
  }
  return min;
});

const effectiveConfigFor = (dateKey: DateKey): HabitConfigVersion | null => (
  resolveHabitConfigForDate(configs.value, dateKey, activeHabit.value?.currentConfig ?? null)
);

const clampToHabitWindow = (habit: Habit, from: DateKey, to: DateKey): { from: DateKey; to: DateKey } => {
  const min = habit.startDate as DateKey;
  const max = (habit.endDate as DateKey | null) ?? null;
  const outFrom = from < min ? min : from;
  const outTo = max && to > max ? max : to;
  return { from: outFrom, to: outTo };
};

const yearListDesc = computed(() => {
  const habit = activeHabit.value;
  const currentYear = yearFromDateKey(today.value);
  const years = new Set((meta.value?.years ?? []).filter((year) => Number.isFinite(year)));

  if (habit) {
    const startYear = yearFromDateKey(habit.startDate as DateKey);
    const configuredEndYear = habit.endDate ? yearFromDateKey(habit.endDate as DateKey) : currentYear;
    const endYear = Math.max(startYear, Math.min(currentYear, configuredEndYear));
    for (let year = startYear; year <= endYear; year += 1) years.add(year);
  } else {
    years.add(currentYear);
  }

  return [...years].sort((a, b) => b - a);
});

const userTouchedRange = ref(false);

const savedChartPreference = computed(() => {
  if (isPreview.value) return null;
  const habitId = activeHabit.value?.id?.trim();
  if (!habitId) return null;
  return habitChartModalByHabitId.value[habitId] ?? null;
});

const rangeMode = computed<'recent' | 'calendar'>({
  get: () => (range.value.kind === 'recent' ? 'recent' : 'calendar'),
  set: (mode) => {
    userTouchedRange.value = true;
    if (mode === 'recent') {
      const savedPreset = props.embedded
        ? savedChartPreference.value?.mobileRecentPreset
        : savedChartPreference.value?.recentPreset;
      range.value = { kind: 'recent', preset: savedPreset ?? pickSurfaceDefaultRecentPreset() };
      offset.value = 0;
      return;
    }

    const savedYear = props.embedded
      ? savedChartPreference.value?.mobileCalendarYear
      : savedChartPreference.value?.calendarYear;
    const pick = pickCalendarYearPreference(savedYear);
    range.value = { kind: 'calendar', preset: 'year', year: pick };
    offset.value = 0;
  }
});

const recentPresetOrder: Record<Exclude<RecentPreset, 'all'>, number> = {
  '1w': 1,
  '1m': 2,
  '3m': 3,
  '6m': 4,
  '1y': 5
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const parseDateKeyUTC = (key: DateKey): Date => {
  const [y = 1970, m = 1, d = 1] = key.split('-').map((p) => Number.parseInt(p, 10));
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
};
const daysBetweenInclusive = (from: DateKey, to: DateKey): number => {
  const a = parseDateKeyUTC(from).getTime();
  const b = parseDateKeyUTC(to).getTime();
  const diff = Math.max(0, Math.round((b - a) / MS_PER_DAY));
  return diff + 1;
};
const isWeekStartKey = (key: DateKey): boolean => isWeekStartKeyUTC(key, weekStartsOn.value);
const startOfPreferredWeekKey = (key: DateKey): DateKey => startOfWeekKeyUTC(key, weekStartsOn.value) as DateKey;

const cadenceSpanDays = computed(() => {
  const habit = activeHabit.value;
  if (!habit) return 1;
  const cfg = habit.currentConfig ?? null;
  const effective = habitWithConfig(habit, cfg);
  const bounds = getHabitPeriodBounds(effective, today.value, periodOptions.value);
  return daysBetweenInclusive(bounds.start as DateKey, bounds.end as DateKey);
});

const cadenceUnitForToday = computed(() => {
  const habit = activeHabit.value;
  if (!habit) return { unit: 'day' as const, interval: 1 };
  const cfg = habit.currentConfig;
  const trackingMode = cfg?.trackingMode ?? 'boolean';
  if (trackingMode === 'boolean') {
    const unit = cfg?.boolean?.unit ?? 'day';
    const interval = cfg?.boolean?.interval ?? 1;
    return { unit, interval };
  }
  const unit = cfg?.measured?.cadenceUnit ?? 'day';
  const interval = cfg?.measured?.cadenceInterval ?? 1;
  return { unit, interval };
});

const presetMinSpanDays = (preset: Exclude<RecentPreset, 'all'>): number => {
  // Use conservative minimums so we only disable when we're sure the preset
  // can't cover a cadence period.
  if (preset === '1w') return 7;
  if (preset === '1m') return 28;
  if (preset === '3m') return 28 * 3;
  if (preset === '6m') return 28 * 6;
  return 365;
};

const windowFromForPreset = (to: DateKey, preset: Exclude<RecentPreset, 'all'>): DateKey => {
  if (preset !== '1w') {
    return windowFromForRecentPreset(to, preset);
  }
  const cadence = cadenceUnitForToday.value;
  // For weekly cadence, show a single calendar week (to-date) to keep the
  // x-axis interpretable.
  if (cadence.unit === 'week' && cadence.interval === 1) {
    return startOfPreferredWeekKey(to);
  }
  return windowFromForRecentPreset(to, '1w');
};

const isRecentPresetDisabled = (preset: Exclude<RecentPreset, 'all'>): boolean => {
  // Never allow a range that is smaller than the cadence period.
  if (presetMinSpanDays(preset) < cadenceSpanDays.value) return true;

  const fit = smallestFullFitPreset.value;
  if (!fit) return false;
  return recentPresetOrder[preset] > recentPresetOrder[fit];
};

const isMobileRecentPresetDisabled = (preset: Exclude<RecentPreset, 'all'>): boolean => (
  presetMinSpanDays(preset) < cadenceSpanDays.value
);

const pickSelectableRecentPreset = (): RecentPreset => {
  const preferred = defaultPreset.value;
  if (preferred === 'all') return preferred;
  if (!isRecentPresetDisabled(preferred)) return preferred;

  const candidates: RecentPreset[] = ['1w', '1m', '3m', '6m', '1y', 'all'];
  for (const p of candidates) {
    if (p === 'all') return 'all';
    if (!isRecentPresetDisabled(p)) return p;
  }
  return 'all';
};

const pickMobileDefaultRecentPreset = (): RecentPreset => {
  if (!isMobileRecentPresetDisabled('1m')) return '1m';
  const candidates: RecentPreset[] = ['1w', '3m', '6m', '1y', 'all'];
  for (const preset of candidates) {
    if (preset === 'all' || !isMobileRecentPresetDisabled(preset)) return preset;
  }
  return 'all';
};

const pickSurfaceDefaultRecentPreset = (): RecentPreset => (
  props.embedded ? pickMobileDefaultRecentPreset() : pickSelectableRecentPreset()
);

const normalizeRecentRangeSelection = () => {
  if (range.value.kind !== 'recent') return;
  const preset = range.value.preset;
  if (preset === 'all') return;

  // If the currently-selected preset is invalid, prefer snapping to the
  // smallest preset that fits the full history (so the UI highlight always
  // matches the visible clamped window), falling back to the best selectable
  // preset.
  if (presetMinSpanDays(preset) < cadenceSpanDays.value) {
    range.value = { kind: 'recent', preset: pickSurfaceDefaultRecentPreset() };
    offset.value = 0;
    return;
  }

  // Mobile keeps the chosen time scale even when a new habit has less history;
  // the data window can still clamp safely to the habit's actual lifetime.
  if (props.embedded) return;

  const fit = smallestFullFitPreset.value;
  if (fit && recentPresetOrder[preset] > recentPresetOrder[fit]) {
    range.value = { kind: 'recent', preset: fit };
    offset.value = 0;
    return;
  }

  if (!isRecentPresetDisabled(preset)) return;
  range.value = { kind: 'recent', preset: pickSurfaceDefaultRecentPreset() };
  offset.value = 0;
};

const selectRecentPreset = (preset: RecentPreset) => {
  if (preset !== 'all' && isRecentPresetDisabled(preset)) return;
  userTouchedRange.value = true;
  range.value = { kind: 'recent', preset };
  offset.value = 0;
};

const selectCalendarYear = (year: number) => {
  userTouchedRange.value = true;
  range.value = { kind: 'calendar', preset: 'year', year };
  offset.value = 0;
};

const mobileRecentRangeItems = computed(() => ([
  { label: '1W', value: '1w', disabled: isMobileRecentPresetDisabled('1w') },
  { label: '1M', value: '1m', disabled: isMobileRecentPresetDisabled('1m') },
  { label: '3M', value: '3m', disabled: isMobileRecentPresetDisabled('3m') },
  { label: '6M', value: '6m', disabled: isMobileRecentPresetDisabled('6m') },
  { label: '1Y', value: '1y', disabled: isMobileRecentPresetDisabled('1y') },
  { label: 'All', value: 'all', disabled: false }
]));

const mobileCalendarYearItems = computed(() => yearListDesc.value.map(year => ({
  label: String(year),
  value: year,
  disabled: false
})));

const mobileRangeModeLabel = computed(() => range.value.kind === 'recent' ? 'Range' : 'Year');
const mobileRangeModes: Array<{ label: string; value: 'recent' | 'calendar' }> = [
  { label: 'Range', value: 'recent' },
  { label: 'Year', value: 'calendar' }
];

function selectMobileRecentRange(value: unknown) {
  if (typeof value !== 'string') return;
  if (!['1w', '1m', '3m', '6m', '1y', 'all'].includes(value)) return;
  const preset = value as RecentPreset;
  if (preset !== 'all' && isMobileRecentPresetDisabled(preset)) return;
  userTouchedRange.value = true;
  range.value = { kind: 'recent', preset };
  offset.value = 0;
}

function selectMobileCalendarYear(value: unknown) {
  const year = Number(value);
  if (Number.isFinite(year)) selectCalendarYear(year);
}

const recentPresetStep = (preset: RecentPreset): { months: number; days: number } => {
  if (preset === '1w') return { months: 0, days: 7 };
  if (preset === '1m') return { months: 1, days: 0 };
  if (preset === '3m') return { months: 3, days: 0 };
  if (preset === '6m') return { months: 6, days: 0 };
  if (preset === '1y') return { months: 12, days: 0 };
  return { months: 0, days: 0 };
};

const windowFromForRecentPreset = (to: DateKey, preset: RecentPreset): DateKey => {
  const { months, days } = recentPresetStep(preset);
  if (months) return addMonthsKeyClamped(to, -months);
  if (days) return addDaysKey(to, -(days - 1));
  return to;
};

const smallestFullFitPreset = computed<Exclude<RecentPreset, 'all'> | null>(() => {
  const habit = activeHabit.value;
  if (!habit) return null;
  const start = (meta.value?.minEntryDate ?? minEntryDateFromCache.value ?? (habit.startDate as DateKey));
  // Always anchor to "today" for default range selection, even if the most
  // recent logged entry is in the past (so the default range reflects the
  // current date context, not only the last entry date).
  const to = today.value;
  const candidates: Array<Exclude<RecentPreset, 'all'>> = ['1w', '1m', '3m', '6m', '1y'];
  for (const p of candidates) {
    // Never consider a preset that can't represent a single cadence window.
    if (presetMinSpanDays(p) < cadenceSpanDays.value) continue;
    // Weekly cadence uses a calendar-week view for 1W that is anchored to "today"
    // (not the last entry date). Only treat 1W as a "full fit" when the current
    // calendar week covers the habit history window we care about.
    if (p === '1w') {
      const cadence = cadenceUnitForToday.value;
      if (cadence.unit === 'week' && cadence.interval === 1) {
        const weekStart = startOfPreferredWeekKey(today.value);
        const weekEnd = addDaysKey(weekStart, 6);
        if (weekStart <= start && weekEnd >= to) return p;
        continue;
      }
    }

    const from = windowFromForPreset(to, p);
    if (from <= start) return p;
  }
  return null;
});

const defaultPreset = computed<RecentPreset>(() => {
  const fit = smallestFullFitPreset.value;

  const allowed = (p: Exclude<RecentPreset, 'all'>) => presetMinSpanDays(p) >= cadenceSpanDays.value;

  // Default should be the smallest period that fits the full data, but cap at 3M
  // when possible. When cadence spans are larger (e.g. multi-month windows),
  // ensure we never default to a disabled preset.
  if (fit === '1w' && allowed('1w')) return '1w';
  if (fit === '1m' && allowed('1m')) return '1m';

  if (allowed('3m')) return '3m';
  if (allowed('6m')) return '6m';
  if (allowed('1y')) return '1y';
  return 'all';
});

const pickCalendarYearPreference = (preferredYear?: number | null): number => {
  const curYear = yearFromDateKey(today.value);
  const years = yearListDesc.value;
  if (preferredYear && years.includes(preferredYear)) return preferredYear;
  if (years.includes(curYear)) return curYear;
  return years[0] ?? curYear;
};

const applySavedChartPreference = () => {
  const saved = savedChartPreference.value;
  showGoalLine.value = saved?.showGoalLine ?? true;
  showBarColors.value = saved?.showBarColors ?? true;
  const savedMode = props.embedded ? saved?.mobileMode : saved?.mode;
  const savedRecentPreset = props.embedded ? saved?.mobileRecentPreset : saved?.recentPreset;
  const savedCalendarYear = props.embedded ? saved?.mobileCalendarYear : saved?.calendarYear;

  if (savedMode === 'calendar') {
    range.value = {
      kind: 'calendar',
      preset: 'year',
      year: pickCalendarYearPreference(savedCalendarYear)
    };
    offset.value = 0;
    userTouchedRange.value = true;
    return;
  }

  range.value = {
    kind: 'recent',
    preset: savedRecentPreset ?? pickSurfaceDefaultRecentPreset()
  };
  offset.value = 0;
  userTouchedRange.value = !!saved;
};

const persistChartPreference = () => {
  if (isPreview.value) return;
  const habitId = activeHabit.value?.id?.trim();
  if (!habitId) return;
  const saved = savedChartPreference.value;
  const currentMode = range.value.kind === 'calendar' ? 'calendar' : 'recent';

  setHabitChartModalPreference(habitId, {
    mode: props.embedded ? (saved?.mode ?? 'recent') : currentMode,
    recentPreset: !props.embedded && range.value.kind === 'recent'
      ? range.value.preset
      : (saved?.recentPreset ?? defaultPreset.value),
    calendarYear: !props.embedded && range.value.kind === 'calendar'
      ? range.value.year
      : (saved?.calendarYear ?? pickCalendarYearPreference(null)),
    mobileMode: props.embedded ? currentMode : (saved?.mobileMode ?? 'recent'),
    mobileRecentPreset: props.embedded && range.value.kind === 'recent'
      ? range.value.preset
      : (saved?.mobileRecentPreset ?? pickMobileDefaultRecentPreset()),
    mobileCalendarYear: props.embedded && range.value.kind === 'calendar'
      ? range.value.year
      : (saved?.mobileCalendarYear ?? pickCalendarYearPreference(null)),
    showGoalLine: showGoalLine.value,
    showBarColors: showBarColors.value
  });
};

const windowFromTo = computed((): { from: DateKey; to: DateKey; label: string } | null => {
  const habit = activeHabit.value;
  if (!habit) return null;

  const t = today.value;
  const r = range.value;

  const fmtRangeLabel = (from: DateKey, to: DateKey) => formatHabitPeriodLabel(from, to);

  if (r.kind === 'recent') {
    if (r.preset === 'all') {
      const from = (meta.value?.minEntryDate ?? (habit.startDate as DateKey));
      // "All" should include the current day context, not stop at the last
      // logged entry date.
      const to = t;
      const clamped = clampToHabitWindow(habit, from, to);
      return { ...clamped, label: 'All' };
    }

    const { months, days } = recentPresetStep(r.preset);

    // For 1W, align the window to cadence-friendly boundaries so the header
    // range reads as a real period (e.g. Dec 22–28 for weekly habits).
    if (r.preset === '1w') {
      const cadence = cadenceUnitForToday.value;
      const ref = addDaysKey(t, -(offset.value * 7));
      if (cadence.unit === 'week' && cadence.interval === 1) {
        const weekStart = startOfPreferredWeekKey(ref);
        const weekEnd = addDaysKey(weekStart, 6);
        const clamped = clampToHabitWindow(habit, weekStart, weekEnd);
        return { ...clamped, label: fmtRangeLabel(clamped.from, clamped.to) };
      }
      const baseTo = ref;
      const from = addDaysKey(baseTo, -(days - 1));
      const clamped = clampToHabitWindow(habit, from, baseTo);
      return { ...clamped, label: fmtRangeLabel(clamped.from, clamped.to) };
    }

    const baseTo = months ? addMonthsKeyClamped(t, -(offset.value * months)) : addDaysKey(t, -(offset.value * days));
    const from = months ? addMonthsKeyClamped(baseTo, -months) : addDaysKey(baseTo, -(days - 1));
    const clamped = clampToHabitWindow(habit, from, baseTo);
    return { ...clamped, label: fmtRangeLabel(clamped.from, clamped.to) };
  }

  const year = r.year;
  const from = startOfYearKey(year);
  // For the current year, behave like "year-to-date" so we don't render future
  // empty calendar periods (this keeps x-labels + layout consistent with past years).
  const to = year === yearFromDateKey(t) ? t : endOfYearKey(year);
  const clamped = clampToHabitWindow(habit, from, to);
  return { ...clamped, label: String(year) };
});

const fetchWindowFromTo = computed((): { from: DateKey; to: DateKey } | null => {
  const habit = activeHabit.value;
  const win = windowFromTo.value;
  if (!habit || !win) return null;
  const fromCfg = effectiveConfigFor(win.from);
  const toCfg = effectiveConfigFor(win.to);
  const fromBounds = getHabitPeriodBounds(habitWithConfig(habit, fromCfg), win.from, periodOptions.value);
  const toBounds = getHabitPeriodBounds(habitWithConfig(habit, toCfg), win.to, periodOptions.value);
  const clamped = clampToHabitWindow(habit, fromBounds.start as DateKey, toBounds.end as DateKey);
  return clamped;
});

const calendarDropdownItems = computed<DropdownMenuItem[][]>(() => {
  const base: DropdownMenuItem[] = yearListDesc.value.map((y) => ({
    label: String(y),
    onSelect: () => selectCalendarYear(y)
  }));
  return [base];
});

const calendarDropdownLabel = computed(() => {
  const r = range.value;
  if (r.kind === 'calendar' && r.preset === 'year') return String(r.year);
  // Fallback should never be hit (calendar mode always uses a year).
  return String(yearFromDateKey(today.value));
});

const canStepBack = computed(() => {
  const habit = activeHabit.value;
  const win = windowFromTo.value;
  if (!habit || !win) return false;

  // For navigation, allow stepping back to the habit's start window even if the
  // first logged entry is later (we still want to show empty/partial periods).
  const min = habit.startDate as DateKey;
  const r = range.value;

  if (r.kind === 'calendar' && r.preset === 'year') {
    const idx = yearListDesc.value.indexOf(r.year);
    return idx >= 0 && idx < yearListDesc.value.length - 1;
  }

  const previewOffset = offset.value + 1;
  const r2: ChartRange = r.kind === 'recent' ? { kind: 'recent', preset: r.preset } : r;
  if (r2.kind !== 'recent' || r2.preset === 'all') return false;

  const t = today.value;
  if (r2.preset === '1w') {
    const cadence = cadenceUnitForToday.value;
    const ref = addDaysKey(t, -(previewOffset * 7));
    // Weekly cadence: 1W is aligned to week boundaries, so the preview window
    // can still overlap the habit start even if `ref` itself is earlier.
    if (cadence.unit === 'week' && cadence.interval === 1) {
      const weekStart = startOfPreferredWeekKey(ref);
      const weekEnd = addDaysKey(weekStart, 6);
      return weekEnd >= min;
    }
    return ref >= min;
  }

  const months = r2.preset === '1m' ? 1 : r2.preset === '3m' ? 3 : r2.preset === '6m' ? 6 : r2.preset === '1y' ? 12 : 0;
  const toPreview = addMonthsKeyClamped(t, -(previewOffset * months));
  return toPreview >= min;
});

const canStepForward = computed(() => {
  const r = range.value;
  if (r.kind === 'calendar' && r.preset === 'year') {
    const idx = yearListDesc.value.indexOf(r.year);
    return idx > 0;
  }
  return offset.value > 0;
});

const stepBack = () => {
  const r = range.value;
  if (r.kind === 'calendar' && r.preset === 'year') {
    const years = yearListDesc.value;
    const idx = years.indexOf(r.year);
    const next = idx >= 0 ? years[idx + 1] : null;
    if (next) range.value = { kind: 'calendar', preset: 'year', year: next };
    return;
  }
  offset.value += 1;
};

const stepForward = () => {
  const r = range.value;
  if (r.kind === 'calendar' && r.preset === 'year') {
    const years = yearListDesc.value;
    const idx = years.indexOf(r.year);
    const next = idx > 0 ? years[idx - 1] : null;
    if (next) range.value = { kind: 'calendar', preset: 'year', year: next };
    return;
  }
  offset.value = Math.max(0, offset.value - 1);
};

let mobileChartSwipeStart: { pointerId: number; x: number; y: number } | null = null;

function startMobileChartSwipe(event: PointerEvent) {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  mobileChartSwipeStart = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
}

function finishMobileChartSwipe(event: PointerEvent) {
  const start = mobileChartSwipeStart;
  mobileChartSwipeStart = null;
  if (!start || start.pointerId !== event.pointerId) return;

  const deltaX = event.clientX - start.x;
  const deltaY = event.clientY - start.y;
  if (Math.abs(deltaX) <= 10 && Math.abs(deltaY) <= 10) {
    selectMobileBarAt(event.clientX, event.clientY);
    return;
  }
  if (Math.abs(deltaX) < 42 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.25) return;

  if (deltaX > 0 && canStepBack.value) stepBack();
  if (deltaX < 0 && canStepForward.value) stepForward();
}

function selectMobileBarAt(clientX: number, clientY: number) {
  const plot = mobilePlotEl.value;
  const count = mobileBars.value.length;
  if (!plot || !count) return;
  const drawable = plot.querySelector<HTMLElement>('.mobile-embedded-chart-drawable');
  const rect = (drawable ?? plot).getBoundingClientRect();
  if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return;
  const position = Math.min(.999999, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
  const nextIndex = Math.min(count - 1, Math.floor(position * count));
  selectedMobileBarIndex.value = selectedMobileBarIndex.value === nextIndex ? null : nextIndex;
}

function stepSelectedMobileBar(direction: -1 | 1) {
  const count = mobileBars.value.length;
  if (!count) return;
  const current = selectedMobileBarIndex.value ?? (direction > 0 ? -1 : count);
  selectedMobileBarIndex.value = Math.min(count - 1, Math.max(0, current + direction));
}

function onMobilePlotKeydown(event: KeyboardEvent) {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  stepSelectedMobileBar(event.key === 'ArrowLeft' ? -1 : 1);
}

function cancelMobileChartSwipe() {
  mobileChartSwipeStart = null;
}

const bars = computed<ChartBar[]>(() => {
  const habit = activeHabit.value;
  const win = windowFromTo.value;
  const fetchWin = fetchWindowFromTo.value;
  if (!habit || !win || !fetchWin) return [];

  const out: ChartBar[] = [];
  const entryList = habitEntriesAll.value.filter((e) => e.entryDate >= fetchWin.from && e.entryDate <= fetchWin.to);
  const t = today.value;

  let cursor = fetchWin.from;
  let idx = 0;
  while (cursor <= fetchWin.to) {
    const cfg = effectiveConfigFor(cursor);
    const effective = habitWithConfig(habit, cfg);
    const stack = getHabitPeriodStackState(effective, entryList, cursor, t, periodOptions.value);
    const status = getHabitPeriodStatus(effective, entryList, cursor, periodOptions.value);
    const start = stack.start as DateKey;
    const end = stack.end as DateKey;
    const isStrictPast = end < t;
    const resolutionKey = (isStrictPast ? end : t);
    // For the "current" period, treat `habit.currentConfig` as the source of truth.
    // Relying on `effectiveFrom` dateKeys here can drift by a day due to UTC/local
    // boundaries, which can make the chart interpret the current goal incorrectly.
    const cfgForResolution = isStrictPast ? effectiveConfigFor(resolutionKey) : (habit.currentConfig ?? null);
    const effectiveForResolution = habitWithConfig(habit, cfgForResolution);
    const cfgDirRaw = (effectiveForResolution.currentConfig?.direction ?? 'at-least').toString().toLowerCase().replace(/_/g, '-').trim();
    const directionForResolution = (cfgDirRaw === 'at-most' || cfgDirRaw === 'most' || cfgDirRaw === 'max' || cfgDirRaw === '<=') ? 'at-most' : 'at-least';
    const statusForResolution = getHabitPeriodStatus(effectiveForResolution, entryList, cursor, periodOptions.value);
    const requiredForResolution = statusForResolution.required;
    const satisfiedForResolution = statusForResolution.satisfied;

    // Prevent infinite loops on unexpected bounds.
    if (end < cursor) break;

    const overlaps = end >= win.from && start <= win.to;
    if (overlaps) {
      const isSingleDay = start === end;

      // Single-day cadence bars should mirror the Habits view day-tile semantics.
      // In particular, daily at-most goals should turn green immediately once a
      // compliant report is logged (they can still later flip to red if exceeded).
      const barColor: HabitTileColor = isSingleDay
        ? (getHabitDayTileState(effective, aggregatedEntryForDay(start), start, t).color as HabitTileColor)
        : (() => {
            // "Resolved" means the cadence outcome is decided:
            // - at-least: resolved as soon as satisfied, otherwise only once the period is in the past
            // - at-most: resolved as soon as over limit, otherwise only once the period is in the past
            const isResolved =
              satisfiedForResolution == null
                ? false
                : (directionForResolution === 'at-least'
                    ? (satisfiedForResolution === true || isStrictPast)
                    : (satisfiedForResolution === false || isStrictPast));

            if (!isResolved) return 'neutral';
            if (!isStrictPast) return directionForResolution === 'at-least' ? 'success' : 'error';
            return stack.color as HabitTileColor;
          })();
      out.push({
        index: idx,
        start,
        end,
        color: barColor,
        actual: stack.actual,
        required: requiredForResolution ?? stack.required,
        satisfied: satisfiedForResolution ?? status.satisfied,
        hasReports: status.hasReports,
        exceeded: stack.exceeded
      });
      idx += 1;
    }

    cursor = addDaysKey(end, 1);
  }

  return out;
});

const MOBILE_MAX_CHART_COLUMNS = 56;

const mobileBars = computed<MobileChartBar[]>(() => {
  const source = bars.value;
  if (source.length <= MOBILE_MAX_CHART_COLUMNS) {
    return source.map(bar => ({ ...bar, sourceCount: 1 }));
  }

  const bucketSize = Math.ceil(source.length / MOBILE_MAX_CHART_COLUMNS);
  const grouped: MobileChartBar[] = [];
  for (let index = 0; index < source.length; index += bucketSize) {
    const bucket = source.slice(index, index + bucketSize);
    const first = bucket[0];
    const last = bucket.at(-1);
    if (!first || !last) continue;

    const goalValues = bucket
      .map(bar => bar.required)
      .filter((value): value is number => value != null && Number.isFinite(value));
    const actual = bucket.reduce((total, bar) => total + bar.actual, 0) / bucket.length;
    const required = goalValues.length
      ? goalValues.reduce((total, value) => total + value, 0) / goalValues.length
      : null;
    const directions = new Set(bucket.map((bar) => (
      effectiveConfigFor(bar.start)?.direction ?? activeHabit.value?.currentConfig?.direction ?? 'at-least'
    )));
    const sourceTones = bucket.map(bar => bar.color).filter(tone => tone !== 'neutral');
    const color: HabitTileColor = directions.size === 1
      ? getHabitAggregateVisualColor({
          start: first.start,
          end: last.end,
          actual,
          required,
          hasReports: bucket.some(bar => bar.hasReports),
          direction: directions.values().next().value,
          missedEntryMode: activeHabit.value?.missedEntryMode ?? 'neutral',
          todayKey: today.value
        })
      : !sourceTones.length
        ? 'neutral'
        : sourceTones.every(tone => tone === sourceTones[0])
          ? sourceTones[0]!
          : 'warning';

    grouped.push({
      index: grouped.length,
      start: first.start,
      end: last.end,
      color,
      actual,
      required,
      satisfied: null,
      hasReports: bucket.some(bar => bar.hasReports),
      exceeded: bucket.some(bar => bar.exceeded),
      sourceCount: bucket.length
    });
  }
  return grouped;
});
const mobileAggregationLabel = computed(() => {
  const largestBucket = Math.max(1, ...mobileBars.value.map(bar => bar.sourceCount));
  if (largestBucket <= 1) return null;
  const cadence = cadenceUnitForToday.value;
  const unit = cadence.interval === 1 ? cadence.unit : 'period';
  return `Each bar averages up to ${largestBucket} ${unit}${largestBucket === 1 ? '' : 's'}`;
});
const mobileChartDense = computed(() => mobileBars.value.length > 31);
const mobileLabelStride = computed(() => Math.max(1, Math.ceil(mobileBars.value.length / 7)));
const mobileLabelIndices = computed(() => {
  const count = mobileBars.value.length;
  if (!count) return new Set<number>();
  const minGap = Math.max(2, Math.ceil(mobileBars.value.length / 8));
  const last = count - 1;
  const selected: number[] = [0];

  for (let index = mobileLabelStride.value; index < last; index += mobileLabelStride.value) {
    if (index - selected[selected.length - 1]! >= minGap && last - index >= minGap) selected.push(index);
  }
  if (last > 0) selected.push(last);

  const currentIndex = mobileBars.value.findIndex((bar) => bar.start <= today.value && bar.end >= today.value);
  if (currentIndex > 0 && currentIndex < last && !selected.includes(currentIndex)) {
    const conflictsWithEndpoint = currentIndex < minGap || last - currentIndex < minGap;
    if (!conflictsWithEndpoint) {
      for (let index = selected.length - 2; index >= 1; index -= 1) {
        if (Math.abs(selected[index]! - currentIndex) < minGap) selected.splice(index, 1);
      }
      selected.push(currentIndex);
    }
  }
  return new Set(selected.sort((a, b) => a - b));
});
const showMobileBarLabel = (index: number) => mobileLabelIndices.value.has(index);
const mobileChartMaximum = computed(() => Math.max(1, yMax.value));
const mobileBarHeight = (bar: ChartBar) => `${Math.max(bar.actual > 0 ? 4 : 1, (bar.actual / mobileChartMaximum.value) * 100)}%`;
const mobileGoalRatio = computed(() => {
  const goal = goalValue.value;
  return goal == null ? null : Math.min(1, Math.max(0, goal / mobileChartMaximum.value));
});
const mobileGoalHeight = computed(() => {
  const ratio = mobileGoalRatio.value;
  return ratio == null ? null : `${ratio * 100}%`;
});
const mobileGoalLabelEdge = computed(() => {
  const ratio = mobileGoalRatio.value;
  if (ratio == null) return undefined;
  if (ratio >= .96) return 'top';
  if (ratio <= .04) return 'bottom';
  return undefined;
});
const mobileAxisTicks = computed(() => {
  const ticks = yTicks.value;
  if (!ticks.length) return [];
  const top = ticks.at(-1) ?? 0;
  const middle = ticks[Math.floor((ticks.length - 1) / 2)] ?? 0;
  return [...new Set([top, middle, ticks[0] ?? 0])].map(value => ({
    value,
    label: formatAxisValue(value)
  }));
});

const chartHeight = ref(320);
const chartWrapEl = ref<HTMLElement | null>(null);
const X_AXIS_LABELS_PX = 68;
const X_AXIS_TITLE_PX = 34;
// The chart body uses a separate row for the x-axis title below the x-axis
// scroller, with a `gap-2` between them (see `chartWrapEl` flex container).
// If we don't reserve for that gap, the chart grid can overflow downward on
// range switches, visually collapsing the space between the scrollbar and title.
const X_AXIS_TITLE_GAP_PX = 8;
const X_AXIS_RESERVED_PX = X_AXIS_LABELS_PX + X_AXIS_TITLE_PX + X_AXIS_TITLE_GAP_PX - 14;
const Y_AXIS_GUTTER_PX = 56;
// Keep the top tick and tallest bars below the value badge. The plot viewport
// clips overflow intentionally, so this must cover the 20px badge plus its gap.
const PLOT_TOP_PAD_PX = 28;
const MIN_BAR_GAP_PX = 5;
const DEFAULT_BAR_GAP_PX = 5;
const MAX_BAR_GAP_PX = 64;

const barGapPx = ref(DEFAULT_BAR_GAP_PX);
const barJustify = ref<'start' | 'center'>('center');
const barWidthPx = ref(12);
const plotPadPx = ref(12);

const chartTotalHeight = computed(() => chartHeight.value + X_AXIS_LABELS_PX);

// During modal open animation, wrapper height changes rapidly and can cause
// visible reflow/flicker. Lock chart height briefly so we only settle once.
const layoutLockUntilMs = ref(0);

const scrollLeftPx = ref(0);
const scrollViewportWidthPx = ref(0);
const xAxisTrackColumnLeftPx = ref(0);
const xAxisTrackMeasuredWidthPx = ref(0);
const plotTrackLeftWithinPlotPx = ref(0);
const plotColumnWidthPx = ref(0);
const yAxisLabelsEl = ref<HTMLElement | null>(null);
const yAxisLabelGutterWidthPx = ref(0);
const updateScrollCenterX = () => {
  if (!import.meta.client) return;
  const el = scrollEl.value;
  if (!el) return;
  scrollLeftPx.value = el.scrollLeft;
  scrollViewportWidthPx.value = el.clientWidth;
};

const updateXAxisTrackMetrics = () => {
  if (!import.meta.client) return;
  const trackEl = plotTrackGridEl.value ?? xAxisTrackGridEl.value;
  const plotColumnRect = plotColumnEl.value?.getBoundingClientRect() ?? null;
  const plotInner = plotEl.value?.querySelector(':scope > div.relative') as HTMLElement | null;
  const plotInnerRect = plotInner?.getBoundingClientRect() ?? null;
  if (!trackEl) {
    xAxisTrackColumnLeftPx.value = 0;
    xAxisTrackMeasuredWidthPx.value = 0;
    plotTrackLeftWithinPlotPx.value = 0;
    plotColumnWidthPx.value = plotColumnRect?.width ?? 0;
    return;
  }

  const trackRect = trackEl.getBoundingClientRect();
  plotColumnWidthPx.value = plotColumnRect?.width ?? 0;
  xAxisTrackColumnLeftPx.value = plotColumnRect ? Math.max(0, trackRect.left - plotColumnRect.left) : 0;
  xAxisTrackMeasuredWidthPx.value = trackRect.width;
  plotTrackLeftWithinPlotPx.value = plotInnerRect ? Math.max(0, trackRect.left - plotInnerRect.left) : 0;
};

watchEffect((onCleanup) => {
  if (!import.meta.client) return;
  const el = scrollEl.value;
  if (!el) return;
  const handler = () => {
    updateScrollCenterX();
    updateXAxisTrackMetrics();
  };
  el.addEventListener('scroll', handler, { passive: true });
  updateScrollCenterX();
  updateXAxisTrackMetrics();
  onCleanup(() => {
    el.removeEventListener('scroll', handler);
  });
});

let chartResizeObserver: ResizeObserver | null = null;
let chartResizeRaf = 0;
const attachChartResizeObserver = () => {
  if (!import.meta.client) return;
  const el = chartWrapEl.value;
  if (!el) return;
  if (!('ResizeObserver' in window)) return;

  if (!chartResizeObserver) {
    chartResizeObserver = new ResizeObserver(() => {
      // Keep chart height in sync with the available vertical space,
      // especially during modal open animations / dynamic content changes.
      if (chartResizeRaf) return;
      chartResizeRaf = requestAnimationFrame(() => {
        chartResizeRaf = 0;
        recomputeLayout();
      });
    });
  }

  try {
    chartResizeObserver.disconnect();
    chartResizeObserver.observe(el);
  } catch {
    // no-op
  }
};

const detachChartResizeObserver = () => {
  if (chartResizeRaf) {
    cancelAnimationFrame(chartResizeRaf);
    chartResizeRaf = 0;
  }
  if (!chartResizeObserver) return;
  try {
    chartResizeObserver.disconnect();
  } catch {
    // no-op
  }
};

let plotResizeObserver: ResizeObserver | null = null;
let plotResizeRaf = 0;
const attachPlotResizeObserver = () => {
  if (!import.meta.client) return;
  const el = plotEl.value;
  if (!el) return;
  if (!('ResizeObserver' in window)) return;

  if (!plotResizeObserver) {
    plotResizeObserver = new ResizeObserver(() => {
      // When responsive vars change (e.g. --bar-w via breakpoints), the plot can
      // overflow without the wrapper resizing. Recompute gaps when that happens.
      if (plotResizeRaf) return;
      plotResizeRaf = requestAnimationFrame(() => {
        plotResizeRaf = 0;
        recomputeBarLayout();
      });
    });
  }

  try {
    plotResizeObserver.disconnect();
    plotResizeObserver.observe(el);
  } catch {
    // no-op
  }
};

const detachPlotResizeObserver = () => {
  if (plotResizeRaf) {
    cancelAnimationFrame(plotResizeRaf);
    plotResizeRaf = 0;
  }
  if (!plotResizeObserver) return;
  try {
    plotResizeObserver.disconnect();
  } catch {
    // no-op
  }
};

let yAxisLabelsResizeObserver: ResizeObserver | null = null;
const updateYAxisLabelGutterWidth = () => {
  if (!import.meta.client) return;
  yAxisLabelGutterWidthPx.value = Math.ceil(yAxisLabelsEl.value?.getBoundingClientRect().width ?? 0);
};

const attachYAxisLabelsResizeObserver = () => {
  if (!import.meta.client) return;
  const el = yAxisLabelsEl.value;
  if (!el) return;
  if (!('ResizeObserver' in window)) {
    updateYAxisLabelGutterWidth();
    return;
  }

  if (!yAxisLabelsResizeObserver) {
    yAxisLabelsResizeObserver = new ResizeObserver(() => {
      updateYAxisLabelGutterWidth();
    });
  }

  try {
    yAxisLabelsResizeObserver.disconnect();
    yAxisLabelsResizeObserver.observe(el);
    updateYAxisLabelGutterWidth();
  } catch {
    // no-op
  }
};

const detachYAxisLabelsResizeObserver = () => {
  if (!yAxisLabelsResizeObserver) return;
  try {
    yAxisLabelsResizeObserver.disconnect();
  } catch {
    // no-op
  }
};

const recomputeBarLayout = () => {
  if (!import.meta.client) return;
  const viewportEl = scrollEl.value;
  const plotColumnWidth = plotColumnEl.value?.clientWidth ?? 0;
  const varsEl = plotEl.value;
  const n = bars.value.length;
  if (!viewportEl || !varsEl) {
    barGapPx.value = DEFAULT_BAR_GAP_PX;
    barJustify.value = 'center';
    scrollViewportWidthPx.value = viewportEl?.clientWidth ?? 0;
    if (viewportEl && viewportEl.scrollLeft !== 0) viewportEl.scrollLeft = 0;
    scrollLeftPx.value = 0;
    return;
  }

  scrollViewportWidthPx.value = viewportEl.clientWidth;
  const layoutViewportWidth = Math.max(viewportEl.clientWidth, plotColumnWidth);

  const cs = getComputedStyle(varsEl);
  const gridEl = varsEl.querySelector('.grid.grid-flow-col') as HTMLElement | null;
  const gridCs = gridEl ? getComputedStyle(gridEl) : null;
  const padL = gridCs ? Number.parseFloat(gridCs.paddingLeft) || 0 : 0;
  const padR = gridCs ? Number.parseFloat(gridCs.paddingRight) || 0 : 0;
  const plotPad = Math.max(0, padL, padR, Number.parseFloat(cs.getPropertyValue('--plot-pad')) || 0) || 12;

  let barW = Number.parseFloat(cs.getPropertyValue('--bar-w')) || 12;
  const sample = gridEl?.firstElementChild as HTMLElement | null;
  const measuredW = sample?.getBoundingClientRect().width ?? 0;
  if (measuredW > 0) barW = measuredW;

  barWidthPx.value = barW;
  plotPadPx.value = plotPad;

  if (n <= 1) {
    barGapPx.value = DEFAULT_BAR_GAP_PX;
    barJustify.value = 'center';
    if (viewportEl.scrollLeft !== 0) viewportEl.scrollLeft = 0;
    scrollLeftPx.value = 0;
    updateXAxisTrackMetrics();
    return;
  }

  const available = Math.max(0, layoutViewportWidth - padL - padR);
  const barOnlyWidth = n * barW;
  const minContentWidth = barOnlyWidth + (Math.max(0, n - 1) * MIN_BAR_GAP_PX);

  if (available < minContentWidth) {
    barGapPx.value = MIN_BAR_GAP_PX;
    barJustify.value = 'start';
    updateScrollCenterX();
    return;
  }

  const gapFill = (available - barOnlyWidth) / Math.max(1, n - 1);
  const gap = Math.min(MAX_BAR_GAP_PX, Math.max(MIN_BAR_GAP_PX, Math.floor(gapFill)));
  barGapPx.value = gap;
  barJustify.value = 'center';
  // Keep the centered mode anchored; stale scrollLeft from previous wide ranges
  // shifts bars/ticks left while axis title remains centered.
  if (viewportEl.scrollLeft !== 0) viewportEl.scrollLeft = 0;
  scrollLeftPx.value = 0;

  // Guard: if we still overflow after layout (e.g. due to CSS rounding / padding),
  // clamp to the minimum gap before allowing horizontal scrolling.
  if (gap > MIN_BAR_GAP_PX) {
    requestAnimationFrame(() => {
      const el = scrollEl.value;
      if (!el) return;
      const effectiveWidth = Math.max(el.clientWidth, plotColumnEl.value?.clientWidth ?? 0);
      const trackWidth = plotTrackGridEl.value?.getBoundingClientRect().width
        ?? ((plotPadPx.value * 2) + (n * barWidthPx.value) + (Math.max(0, n - 1) * barGapPx.value));
      // X-axis labels can intentionally overflow their narrow tick columns at
      // wider ranges (for example weekly cadence labels in 6M). Using the
      // scroll container width here incorrectly treats label overflow as plot
      // overflow and collapses the bars to the left. Guard only against the
      // actual bar track width instead.
      const scrollable = trackWidth > effectiveWidth + 1;
      if (scrollable) {
        barGapPx.value = MIN_BAR_GAP_PX;
        barJustify.value = 'start';
      }
      updateScrollCenterX();
    });
    return;
  }
  updateScrollCenterX();
};

const barJustifyClass = computed(() => (barJustify.value === 'start' ? 'justify-start' : 'justify-center'));
const plotTranslateStyle = computed(() => ({
  transform: `translateX(${-scrollLeftPx.value}px)`,
  willChange: 'transform'
}));
const axisGridStyle = computed(() => ({
  gridTemplateColumns: `${Y_AXIS_GUTTER_PX}px ${Math.max(0, yAxisLabelGutterWidthPx.value)}px minmax(0, 1fr)`
}));

const recomputeChartHeight = () => {
  if (!import.meta.client) return;
  const viewport = Math.max(600, window.innerHeight || 0);
  // Use the space available inside the chart wrapper when possible so the
  // chart grows with the near-fullscreen modal.
  const wrapperH = chartWrapEl.value?.clientHeight ?? 0;
  const lockActive = Date.now() < layoutLockUntilMs.value;
  const available = (!lockActive && wrapperH > 0) ? wrapperH : Math.round(viewport * 0.62);
  // Reserve space for x-axis labels + title.
  const h = available - X_AXIS_RESERVED_PX;
  chartHeight.value = Math.max(280, Math.round(h));
};

const robustMax = (values: number[]) => {
  // Use the actual in-range maximum; the scale builder rounds only as far as
  // needed to cover it and allows an exact value to sit on the top tick.
  let max = 0;
  for (const value of values) {
    if (!Number.isFinite(value) || value < 0) continue;
    if (value > max) max = value;
  }
  return Math.max(1, max);
};

const naturalNumericStep = (max: number, targetIntervals = 5, integerOnly = false) => {
  if (!Number.isFinite(max) || max <= 0) return 1;
  const raw = max / Math.max(1, targetIntervals);
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const multiples = integerOnly ? [1, 2, 3, 5, 10] : [1, 2, 2.5, 5, 10];
  const normalized = raw / magnitude;
  const multiple = multiples.find(candidate => candidate >= normalized) ?? 10;
  return Math.max(integerOnly ? 1 : Number.EPSILON, multiple * magnitude);
};

const naturalTimeStepSeconds = (maxSeconds: number, targetIntervals = 5) => {
  if (!Number.isFinite(maxSeconds) || maxSeconds <= 0) return 5 * 60;
  const raw = Math.max(1, maxSeconds / Math.max(1, targetIntervals));
  const naturalSteps = [
    1, 2, 5, 10, 15, 30,
    ...[1, 2, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720, 1080, 1440]
      .map(minutes => minutes * 60)
  ];
  return naturalSteps.find(step => step >= raw)
    ?? naturalNumericStep(maxSeconds / 3600, targetIntervals) * 3600;
};

const ticksForScale = (highestValue: number, step: number) => {
  const safeStep = Math.max(Number.EPSILON, step);
  const intervals = Math.max(1, Math.ceil((highestValue / safeStep) - 1e-9));
  const max = intervals * safeStep;
  const precision = Math.max(0, -Math.floor(Math.log10(safeStep)) + 2);
  const ticks = Array.from({ length: intervals + 1 }, (_, index) => (
    Number((index * safeStep).toFixed(precision))
  ));
  return { max, ticks };
};

const isBooleanOncePerDayDaily = computed(() => {
  const habit = activeHabit.value;
  const cfg = habit?.currentConfig ?? null;
  if (!habit || !cfg) return false;
  if (cfg.trackingMode !== 'boolean') return false;
  if (!cfg.boolean?.oncePerDay) return false;
  const unit = cfg.boolean?.unit ?? 'day';
  const interval = cfg.boolean?.interval ?? 1;
  return unit === 'day' && interval === 1;
});

const goalRequiredFromConfig = (cfg: HabitConfigVersion | null): number | null => {
  if (!cfg) return null;
  if (cfg.trackingMode === 'boolean') {
    return cfg.boolean?.count ?? 1;
  }
  const measured = cfg.measured;
  if (!measured) return null;
  if (measured.category === 'count') {
    return measured.everyCount ?? null;
  }
  if (measured.category === 'time') {
    const format = measured.timeFormat;
    if (format === 'minutes' || format === 'hours') {
      return measured.goalValue == null ? null : (
        format === 'hours'
          ? measured.goalValue * 3600
          : measured.goalValue * 60
      );
    }
    if (measured.goalParts) {
      const hh = measured.goalParts.hh ?? 0;
      const mm = measured.goalParts.mm ?? 0;
      const ss = measured.goalParts.ss ?? 0;
      if (format === 'mm:ss') return (mm * 60) + ss;
      return (hh * 3600) + (mm * 60) + ss;
    }
    return null;
  }
  return measured.goalValue ?? null;
};

const goalLineStateForBar = (bar: ChartBar) => {
  const habit = activeHabit.value;
  if (!habit) return null;
  const isCurrentWindow = bar.start <= today.value && bar.end >= today.value;
  const startCfg = isCurrentWindow
    ? (habit.currentConfig ?? effectiveConfigFor(bar.start))
    : effectiveConfigFor(bar.start);
  const endCfg = isCurrentWindow
    ? (habit.currentConfig ?? effectiveConfigFor(bar.end))
    : effectiveConfigFor(bar.end);
  const startGoal = goalRequiredFromConfig(startCfg);
  const endGoal = goalRequiredFromConfig(endCfg);
  if (startGoal == null || !Number.isFinite(startGoal) || endGoal == null || !Number.isFinite(endGoal)) {
    return null;
  }
  return { startCfg, endCfg, startGoal, endGoal };
};

const goalLineGoalValues = computed(() => (
  bars.value.flatMap((bar) => {
    const state = goalLineStateForBar(bar);
    return state ? [state.startGoal, state.endGoal] : [];
  })
));

const goalValue = computed(() => {
  const habit = activeHabit.value;
  if (!habit) return null;

  // The mobile chart renders one stable goal line from the current config.
  const cfg = habit.currentConfig ?? null;
  const effective = habitWithConfig(habit, cfg);
  const all = entriesMap.value[habit.id] ?? [];
  return getHabitPeriodStatus(effective, all, today.value, periodOptions.value).required;
});

const yScale = computed(() => {
  const displayedBars = props.embedded ? mobileBars.value : bars.value;
  const maxData = robustMax(displayedBars.map((b) => b.actual));
  const maxGoal = robustMax([
    ...displayedBars.map((b) => b.required ?? 0),
    ...(props.embedded
      ? [goalValue.value ?? 0]
      : goalLineGoalValues.value)
  ]);
  const highestValue = Math.max(1, maxData, maxGoal);

  const habit = activeHabit.value;
  const cfg = habit?.currentConfig ?? null;
  const mode = cfg?.trackingMode ?? 'boolean';

  const once = mode === 'boolean'
    && Boolean(cfg?.boolean?.oncePerDay);

  const measured = cfg?.measured;
  const isTime = mode === 'measured' && measured?.category === 'time';

  if (isBooleanOncePerDayDaily.value) {
    return { max: 1, ticks: [0, 1] };
  }

  if (once) {
    return ticksForScale(highestValue, naturalNumericStep(highestValue, 5, true));
  }

  if (isTime) {
    return ticksForScale(highestValue, naturalTimeStepSeconds(highestValue, 5));
  }

  return ticksForScale(highestValue, naturalNumericStep(highestValue, 5));
});

const yMax = computed(() => yScale.value.max);
const yTicks = computed(() => yScale.value.ticks);

const yForValue = (value: number) => {
  const max = yMax.value || 1;
  const clamped = Math.max(0, Math.min(max, value));
  const drawable = Math.max(1, chartHeight.value - PLOT_TOP_PAD_PX);
  return PLOT_TOP_PAD_PX + (1 - clamped / max) * drawable;
};

const barHeight = (value: number) => {
  const max = yMax.value || 1;
  const clamped = Math.max(0, Math.min(max, value));
  const drawable = Math.max(1, chartHeight.value - PLOT_TOP_PAD_PX);
  return (clamped / max) * drawable;
};

const goalSummaryText = computed(() => {
  const habit = activeHabit.value;
  const g = goalValue.value;
  if (!habit || g == null) return null;
  const cfg = habit.currentConfig ?? null;
  const dir = (cfg?.direction ?? 'at-least') as 'at-least' | 'at-most';
  if (isSingleDayBinaryHabit({ currentConfig: cfg }) && dir === 'at-most') {
    return formatHabitGoalTooltip(cfg).goal?.replace(/^Goal:\s*/, '') ?? 'Avoid each day';
  }

  const cadenceFromCfg = () => {
    const unit = (cfg?.trackingMode === 'boolean' ? cfg?.boolean?.unit : cfg?.measured?.cadenceUnit) ?? 'day';
    const interval = (cfg?.trackingMode === 'boolean' ? cfg?.boolean?.interval : cfg?.measured?.cadenceInterval) ?? 1;
    if (interval === 1) return `/ ${unit}`;
    return `/ ${interval} ${unit}s`;
  };

  const goalValueText = () => {
    if (cfg?.trackingMode === 'boolean') {
      return `${formatNumberTrim(g)}×`;
    }
    const m = cfg?.measured;
    if (m?.category === 'count') {
      return `${formatNumberTrim(g)}×`;
    }
    const bar: ChartBar = {
      index: 0,
      start: today.value,
      end: today.value,
      color: 'neutral',
      actual: 0,
      required: g,
      satisfied: null,
      hasReports: false
    };
    return formatGoal(bar) ?? formatSummaryValue(g);
  };

  return `${dir === 'at-most' ? 'At most' : 'At least'} ${goalValueText()} ${cadenceFromCfg()}`;
});

type GoalLineSegment = {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  goalFrom: number;
  goalTo: number;
  hoverable: boolean;
  tooltipText: string;
  tooltipY: number;
};

const formatGoalValueForConfig = (cfg: HabitConfigVersion | null, goalValue: number): string => {
  if (!cfg) return formatNumberTrim(goalValue);
  if (cfg.trackingMode === 'boolean') {
    return formatNumberTrim(goalValue);
  }
  const measured = cfg.measured;
  if (!measured) return formatNumberTrim(goalValue);
  if (measured.category === 'count') {
    const plural = measured.countLabelPlural || 'times';
    return `${formatNumberTrim(goalValue)} ${plural}`;
  }
  if (measured.category === 'time') {
    return formatTimeScalarForChart(goalValue, measured);
  }
  const unit = measured.goalUnit || measured.unit || '';
  const n = formatNumberTrim(goalValue);
  return unit ? `${n} ${unit}` : n;
};

const goalSummaryTextForConfig = (cfg: HabitConfigVersion | null, goalValue: number | null): string | null => {
  if (goalValue == null || !Number.isFinite(goalValue) || !cfg) return null;
  const dir = (cfg?.direction ?? 'at-least') as 'at-least' | 'at-most';
  if (isSingleDayBinaryHabit({ currentConfig: cfg }) && dir === 'at-most') {
    return formatHabitGoalTooltip(cfg).goal?.replace(/^Goal:\s*/, '') ?? 'Avoid each day';
  }
  const cadenceUnit = (cfg?.trackingMode === 'boolean' ? cfg?.boolean?.unit : cfg?.measured?.cadenceUnit) ?? 'day';
  const cadenceInterval = (cfg?.trackingMode === 'boolean' ? cfg?.boolean?.interval : cfg?.measured?.cadenceInterval) ?? 1;
  const cadenceLabel = cadenceInterval === 1 ? `/ ${cadenceUnit}` : `/ ${cadenceInterval} ${cadenceUnit}s`;
  const summaryValue = formatGoalValueForConfig(cfg, goalValue);
  return `${dir === 'at-most' ? 'At most' : 'At least'} ${summaryValue} ${cadenceLabel}`;
};

const goalLineSegments = computed<GoalLineSegment[]>(() => {
  const segments: GoalLineSegment[] = [];
  let previous: { right: number; y: number; label: string; goal: number } | null = null;

  bars.value.forEach((bar, index) => {
    const state = goalLineStateForBar(bar);
    if (!state) return;
    const { startCfg, endCfg, startGoal, endGoal } = state;
    const isFirstVisibleBar = index === 0;
    const displayStartGoal = (isFirstVisibleBar && startGoal !== endGoal) ? endGoal : startGoal;
    const displayStartCfg = (isFirstVisibleBar && startGoal !== endGoal) ? endCfg : startCfg;

    const left = plotPadPx.value + (index * (barWidthPx.value + barGapPx.value));
    const right = left + barWidthPx.value;
    const startY = yForValue(displayStartGoal);
    const endY = yForValue(endGoal);
    const startLabel = goalSummaryTextForConfig(displayStartCfg, displayStartGoal);
    const endLabel = goalSummaryTextForConfig(endCfg, endGoal);
    const segmentLabel = startLabel && endLabel
      ? (startLabel === endLabel ? startLabel : `${startLabel} -> ${endLabel}`)
      : (startLabel ?? endLabel);
    if (!segmentLabel) return;

    if (previous) {
      const isFlatBridge = previous.goal === displayStartGoal && previous.label === segmentLabel;
      segments.push({
        key: `goal-bridge-${index - 1}-${index}`,
        x1: previous.right,
        y1: previous.y,
        x2: left,
        y2: startY,
        goalFrom: previous.goal,
        goalTo: displayStartGoal,
        hoverable: isFlatBridge,
        tooltipText: previous.label === segmentLabel ? segmentLabel : `${previous.label} -> ${segmentLabel}`,
        tooltipY: (previous.y + startY) / 2
      });
    }

    const hasInBarTransition = startGoal !== endGoal;

    segments.push({
      key: `goal-bar-${index}`,
      x1: left,
      y1: startY,
      x2: right,
      y2: endY,
      goalFrom: startGoal,
      goalTo: endGoal,
      hoverable: !hasInBarTransition,
      tooltipText: segmentLabel,
      tooltipY: (startY + endY) / 2
    });

    previous = { right, y: endY, label: segmentLabel, goal: endGoal };
  });

  return segments;
});

const goalLineWidthPx = computed(() => {
  if (!bars.value.length) return 0;
  return (plotPadPx.value * 2) + (bars.value.length * barWidthPx.value) + (Math.max(0, bars.value.length - 1) * barGapPx.value);
});

const xAxisTrackOffsetPx = computed(() => {
  if (barJustify.value === 'start') return 0;
  return xAxisTrackMeasuredWidthPx.value > 0
    ? xAxisTrackColumnLeftPx.value
    : Math.max(0, (scrollViewportWidthPx.value - goalLineWidthPx.value) / 2);
});

const xAxisTitleTrackWidthPx = computed(() => {
  if (barJustify.value === 'start') {
    return Math.max(scrollViewportWidthPx.value, 0);
  }
  return xAxisTrackMeasuredWidthPx.value || goalLineWidthPx.value || Math.max(scrollViewportWidthPx.value, 0);
});

const xAxisTitleAnchorStyle = computed(() => {
  const width = xAxisTitleTrackWidthPx.value;
  if (width <= 0) return { left: '50%' };
  return {
    left: `${xAxisTrackOffsetPx.value + (width / 2)}px`
  };
});

const showGoalLine = ref(true);
const showBarColors = ref(true);
const hoveredGoalLineKey = ref<string | null>(null);
const hoveredGoalLineSegment = computed(() => (
  goalLineSegments.value.find((segment) => segment.key === hoveredGoalLineKey.value && segment.hoverable) ?? null
));

watch(showGoalLine, (enabled) => {
  if (!enabled) hoveredGoalLineKey.value = null;
});

const goalTooltipStyle = computed(() => {
  const segment = hoveredGoalLineSegment.value;
  if (!segment) return null;
  const trackOffset = plotTrackLeftWithinPlotPx.value;
  const segmentCenterX = trackOffset + ((segment.x1 + segment.x2) / 2);
  const visibleLeft = scrollLeftPx.value;
  const visibleRight = scrollLeftPx.value + scrollViewportWidthPx.value;
  const contentLeft = trackOffset + plotPadPx.value;
  const contentRight = Math.max(contentLeft, trackOffset + goalLineWidthPx.value - plotPadPx.value);
  const centerX = scrollViewportWidthPx.value > 0
    ? Math.min(
        Math.max(segmentCenterX, Math.max(contentLeft, visibleLeft + 16)),
        Math.min(contentRight, visibleRight - 16)
      )
    : Math.min(Math.max(segmentCenterX, contentLeft), contentRight);
  return {
    left: `${centerX}px`,
    top: `${Math.min(chartHeight.value - 8, segment.tooltipY + 8)}px`
  };
});

const recomputeLayout = () => {
  recomputeChartHeight();
  recomputeBarLayout();
  nextTick(() => updateXAxisTrackMetrics());
};

type XLabelParts = { day: string; month: string };

const labelPartsForBar = (bar: ChartBar, prev?: ChartBar): XLabelParts => {
  const habit = activeHabit.value;
  if (!habit) return { day: '', month: '' };
  const cfg = effectiveConfigFor(bar.start);
  const unit = (cfg?.trackingMode === 'boolean' ? cfg?.boolean?.unit : cfg?.measured?.cadenceUnit) ?? 'day';
  const interval = (cfg?.trackingMode === 'boolean' ? cfg?.boolean?.interval : cfg?.measured?.cadenceInterval) ?? 1;
  const r = range.value;
  const n = bars.value.length;

  const dayOfMonth = parseInt(bar.start.slice(8, 10), 10);
  const dayNum = () => String(dayOfMonth);
  const endDayNum = () => String(parseInt(bar.end.slice(8, 10), 10));
  const isWeekStart = isWeekStartKey(bar.start);
  const isFirstMondayOfMonth = isWeekStartKeyUTC(bar.start, 1) && dayOfMonth <= 7;
  const monthShort = formatMonthShort(bar.start);
  const monthKey = bar.start.slice(0, 7);
  const prevMonthKey = prev?.start.slice(0, 7);
  const monthChanged = !prev || prevMonthKey !== monthKey;
  const sameMonth = bar.start.slice(0, 7) === bar.end.slice(0, 7);

  // Daily cadence: vary by selected range for legibility.
  if (unit === 'day' && interval === 1) {
    if (r.kind === 'recent' && r.preset === '1w') {
      // Always keep day numbers on the first row; month (when needed) in a second row.
      if (bar.index === 0) return { day: dayNum(), month: isFirstMondayOfMonth ? monthShort : '' };
      if (isFirstMondayOfMonth) return { day: dayNum(), month: monthShort };
      return { day: dayNum(), month: '' };
    }
    if (r.kind === 'recent' && r.preset === '1m') {
      // 1M is still compact enough to label every day.
      if (bar.index === 0) return { day: dayNum(), month: isFirstMondayOfMonth ? monthShort : '' };
      if (isFirstMondayOfMonth) return { day: dayNum(), month: monthShort };
      return { day: dayNum(), month: '' };
    }
    if (r.kind === 'recent' && r.preset === '3m') {
      // 3M: show the axis start, first Monday-of-month labels, and weekly start-day ticks.
      if (bar.index === 0) return { day: dayNum(), month: isFirstMondayOfMonth ? monthShort : '' };
      if (isFirstMondayOfMonth) return { day: dayNum(), month: monthShort };
      if (isWeekStart) return { day: dayNum(), month: '' };
      return { day: '', month: '' };
    }
    if (n <= 14) {
      if (bar.index === 0) return { day: dayNum(), month: isFirstMondayOfMonth ? monthShort : '' };
      if (isFirstMondayOfMonth) return { day: dayNum(), month: monthShort };
      return { day: dayNum(), month: '' };
    }
    if (n <= 40) {
      // Approx monthly: label the axis start, first Monday-of-month labels, and weekly anchors.
      if (bar.index === 0) return { day: dayNum(), month: isFirstMondayOfMonth ? monthShort : '' };
      if (isFirstMondayOfMonth) return { day: dayNum(), month: monthShort };
      if (isWeekStart) return { day: dayNum(), month: '' };
      return { day: '', month: '' };
    }
    // 3M+ : show sparse ticks: axis start, first Monday-of-month labels, and week starts.
    if (bar.index === 0) return { day: dayNum(), month: isFirstMondayOfMonth ? monthShort : '' };
    if (isFirstMondayOfMonth) return { day: dayNum(), month: monthShort };
    if (isWeekStart) return { day: dayNum(), month: '' };
    return { day: '', month: '' };
  }

  // Weekly cadence: month boundaries are the cleanest.
  if (unit === 'week' && interval === 1) {
    // Show explicit week ranges so the x-axis reads as real periods.
    const startMonth = formatMonthShort(bar.start);
    const endMonth = formatMonthShort(bar.end);
    if (sameMonth) {
      return { day: `${startMonth} ${dayNum()} - ${endDayNum()}`, month: '' };
    }
    return { day: `${startMonth} ${dayNum()} - ${endDayNum()} ${endMonth}`, month: '' };
  }

  // Monthly cadence: always show month.
  if (unit === 'month' && interval === 1) {
    return { day: '', month: formatMonthShort(bar.start) };
  }

  // Multi-interval cadences (e.g. 5 days, 2 weeks): keep labels sparse.
  if (n <= 12) {
    return monthChanged ? { day: `${formatMonthShort(bar.start)} ${dayNum()}`, month: '' } : { day: '', month: '' };
  }
  return monthChanged ? { day: '', month: formatMonthShort(bar.start) } : { day: '', month: '' };
};

const xLabelPartsForBar = (bar: ChartBar, i: number): XLabelParts => {
  const base = labelPartsForBar(bar, bars.value[i - 1]);
  if (base.day || base.month) return base;

  if (i === 0) {
    // Match the x-axis two-row convention without forcing month labels onto day 1.
    if (bar.start === bar.end) {
      const dayOfMonth = parseInt(bar.start.slice(8, 10), 10);
      const isFirstMondayOfMonth = isWeekStartKeyUTC(bar.start, 1) && dayOfMonth <= 7;
      return { day: String(dayOfMonth), month: isFirstMondayOfMonth ? formatMonthShort(bar.start) : '' };
    }
    return { day: formatDateCompact(bar.start), month: '' };
  }

  return { day: '', month: '' };
};

const xLabels = computed<XLabelParts[]>(() => bars.value.map((bar, i) => xLabelPartsForBar(bar, i)));
const monthBoundaries = computed(() => {
  return bars.value.map((bar, i) => {
    if (i === 0) return false;
    const prev = bars.value[i - 1];
    return prev ? prev.start.slice(0, 7) !== bar.start.slice(0, 7) : false;
  });
});

const axisTitles = computed(() => {
  const habit = activeHabit.value;
  if (!habit) return { y: 'Value', x: 'Periods' };
  const cfg = habit.currentConfig;
  const mode = cfg?.trackingMode ?? 'boolean';

  if (mode === 'boolean') {
    const once = Boolean(cfg?.boolean?.oncePerDay);
    if (isBooleanOncePerDayDaily.value) {
      return { y: 'Status', x: cadenceTitle(cfg, habit) };
    }
    return { y: once ? 'Days done' : 'Count', x: cadenceTitle(cfg, habit) };
  }
  const m = cfg?.measured;
  if (!m) return { y: 'Value', x: cadenceTitle(cfg, habit) };
  if (m.category === 'count') {
    const plural = m.countLabelPlural || 'times';
    return { y: capitalize(plural), x: cadenceTitle(cfg, habit) };
  }
  if (m.category === 'time') {
    const fmt = String(m.timeFormat ?? '').toLowerCase();
    const unit = m.goalUnit || m.unit || '';
    if (fmt === 'minutes' || fmt === 'hours') return { y: `Time (${unit || fmt})`, x: cadenceTitle(cfg, habit) };
    return { y: 'Time', x: cadenceTitle(cfg, habit) };
  }
  const unit = m.goalUnit || m.unit || '';
  return { y: unit ? `${capitalize(m.category)} (${unit})` : capitalize(m.category), x: cadenceTitle(cfg, habit) };
});

const formatAxisValue = (value: number): string => {
  const habit = activeHabit.value;
  if (!habit) return formatNumberTrim(value);
  const cfg = habit.currentConfig;
  const mode = cfg?.trackingMode ?? 'boolean';
  if (mode === 'boolean') {
    if (isBooleanOncePerDayDaily.value) {
      return formatSingleDayBinaryProgressLabel(habit, value, true) ?? formatNumberTrim(value);
    }
    return formatNumberTrim(value);
  }
  const m = cfg?.measured;
  if (!m) return formatNumberTrim(value);
  if (m.category === 'time') {
    return formatTimeScalarForChart(value, m);
  }
  return formatNumberTrim(value);
};

const decimalPlaces = (value: number | null | undefined): number => {
  if (value == null || !Number.isFinite(value)) return 0;
  const text = String(value);
  if (!text.includes('.')) return 0;
  return Math.min(2, text.replace(/0+$/, '').split('.')[1]?.length ?? 0);
};

const measuredSummaryDecimals = (measured: NonNullable<HabitConfigVersion['measured']>): number => {
  const goalDecimals = decimalPlaces(measured.goalValue);
  if (goalDecimals > 0) return goalDecimals;
  if (measured.category === 'count' || measured.category === 'energy') return 0;
  return 1;
};

const formatSummaryValue = (value: number): string => {
  const habit = activeHabit.value;
  if (!habit) return formatNumberTrim(value);
  const cfg = habit.currentConfig;
  if (cfg?.trackingMode === 'boolean') return formatNumberTrim(value, 0);
  const m = cfg?.measured;
  if (!m) return formatNumberTrim(value);
  if (m.category === 'count') {
    const plural = m.countLabelPlural || 'times';
    return `${formatNumberTrim(value, 0)} ${plural}`;
  }
  if (m.category === 'time') {
    return formatTimeSummaryScalarForChart(value, m);
  }
  const unit = m.goalUnit || m.unit || '';
  const n = formatNumberTrim(value, measuredSummaryDecimals(m));
  return unit ? `${n} ${unit}` : n;
};

const formatActual = (bar: ChartBar): string => {
  const habit = activeHabit.value;
  if (!habit) return formatNumberTrim(bar.actual);
  const cfg = effectiveConfigFor(bar.start);
  if (cfg?.trackingMode === 'boolean') {
    const once = Boolean(cfg.boolean?.oncePerDay);
    if (once && isBooleanOncePerDayDaily.value) {
      return formatSingleDayBinaryProgressLabel({ currentConfig: cfg }, bar.actual, bar.hasReports) ?? formatNumberTrim(bar.actual);
    }
    return once ? `${formatNumberTrim(bar.actual)} day${bar.actual === 1 ? '' : 's'}` : formatNumberTrim(bar.actual);
  }
  const m = cfg?.measured;
  if (!m) return formatNumberTrim(bar.actual);
  if (m.category === 'count') {
    const plural = m.countLabelPlural || 'times';
    return `${formatNumberTrim(bar.actual)} ${plural}`;
  }
  if (m.category === 'time') {
    return formatTimeScalarForChart(bar.actual, m);
  }
  const unit = m.goalUnit || m.unit || '';
  const n = formatNumberTrim(bar.actual);
  return unit ? `${n} ${unit}` : n;
};

const formatGoal = (bar: ChartBar): string | null => {
  const g = bar.required;
  if (g == null || !Number.isFinite(g)) return null;
  const habit = activeHabit.value;
  if (!habit) return formatNumberTrim(g);
  const cfg = effectiveConfigFor(bar.start);
  if (cfg?.trackingMode === 'boolean') {
    const once = Boolean(cfg.boolean?.oncePerDay);
    return once ? `${formatNumberTrim(g)} day${g === 1 ? '' : 's'}` : formatNumberTrim(g);
  }
  const m = cfg?.measured;
  if (!m) return formatNumberTrim(g);
  if (m.category === 'count') {
    const plural = m.countLabelPlural || 'times';
    return `${formatNumberTrim(g)} ${plural}`;
  }
  if (m.category === 'time') {
    return formatTimeScalarForChart(g, m);
  }
  const unit = m.goalUnit || m.unit || '';
  const n = formatNumberTrim(g);
  return unit ? `${n} ${unit}` : n;
};

const formatProgressScalar = (value: number, cfg: HabitConfigVersion | null): string => {
  if (!Number.isFinite(value)) return '—';
  if (!cfg) return formatNumberTrim(value);

  if (cfg.trackingMode === 'boolean') {
    // For progress fractions like "4/6", keep the scalar numeric (no "days").
    return formatNumberTrim(value);
  }

  const m = cfg.measured;
  if (!m) return formatNumberTrim(value);
  if (m.category === 'count') {
    // Keep numeric for progress fractions.
    return formatNumberTrim(value);
  }
  if (m.category === 'time') {
    return formatTimeScalarForChart(value, m);
  }
  const unit = m.goalUnit || m.unit || '';
  const n = formatNumberTrim(value);
  return unit ? `${n} ${unit}` : n;
};

const barHoverText = (bar: ChartBar): string => {
  const cfg = effectiveConfigFor(bar.start);
  const binaryLabel = formatSingleDayBinaryProgressLabel(
    { currentConfig: cfg },
    bar.actual,
    bar.hasReports
  );
  if (binaryLabel) return binaryLabel;

  // For cadence-period bars, show progress as actual/goal instead of
  // unit-suffixed values like "4 days".
  const isCadenceBar = bar.start !== bar.end;
  const required = bar.required;
  if (!isCadenceBar || required == null || !Number.isFinite(required) || required <= 0) {
    return formatActual(bar);
  }
  return `${formatProgressScalar(bar.actual, cfg)}/${formatProgressScalar(required, cfg)}`;
};

const selectedMobileBar = computed<MobileChartBar | null>(() => {
  const index = selectedMobileBarIndex.value;
  return index == null ? null : mobileBars.value[index] ?? null;
});
const selectedMobileBarDate = computed(() => {
  const bar = selectedMobileBar.value;
  if (!bar) return '';
  return bar.start === bar.end
    ? formatDateCompact(bar.start)
    : `${formatDateCompact(bar.start)} – ${formatDateCompact(bar.end)}`;
});
const selectedMobileBarValue = computed(() => {
  const bar = selectedMobileBar.value;
  if (!bar) return '';
  const value = barHoverText(bar);
  return bar.sourceCount > 1 ? `Avg ${value}` : value;
});
const selectedMobileBarLabelSize = computed(() => {
  const units = selectedMobileBarValue.value.length + (selectedMobileBarDate.value.length * 0.65);
  return units > 32 ? 'xs' : units > 24 ? 'sm' : 'md';
});
const MOBILE_VALUE_LABEL_GAP_PX = 5;
const mobileValueLabelHeightPx = (size: 'md' | 'sm' | 'xs') => (size === 'xs' ? 26 : size === 'sm' ? 30 : 34);
const estimateMobileValueLabelWidth = (size: 'md' | 'sm' | 'xs', date: string, value: string) => {
  const charW = size === 'xs' ? 5.2 : size === 'sm' ? 5.6 : 6;
  const longest = Math.max(date.length, value.length);
  return Math.min(128, Math.max(50, longest * charW + 14));
};
const readMobileValueLabelSize = (
  column: HTMLElement,
  size: 'md' | 'sm' | 'xs',
  date: string,
  value: string,
) => {
  const label = column.querySelector('.mobile-embedded-chart-value-label');
  if (label) {
    const rect = label.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return { width: rect.width, height: rect.height };
    }
  }
  return {
    width: estimateMobileValueLabelWidth(size, date, value),
    height: mobileValueLabelHeightPx(size),
  };
};
const pickMobileBarLabelPlacement = (index: number): 'above' | 'left' | 'right' => {
  const plot = mobilePlotEl.value;
  if (!plot) return 'above';

  const drawable = plot.querySelector('.mobile-embedded-chart-drawable');
  const column = plot.querySelectorAll('.mobile-embedded-chart-column')[index] as HTMLElement | undefined;
  const barEl = column?.querySelector('.mobile-embedded-chart-bar');
  if (!drawable || !column || !barEl) return 'above';

  const drawableRect = drawable.getBoundingClientRect();
  const columnRect = column.getBoundingClientRect();
  const barRect = barEl.getBoundingClientRect();
  const labelSize = selectedMobileBarLabelSize.value;
  const { width: labelWidth, height: labelHeight } = readMobileValueLabelSize(
    column,
    labelSize,
    selectedMobileBarDate.value,
    selectedMobileBarValue.value,
  );
  const gap = MOBILE_VALUE_LABEL_GAP_PX;

  const aboveFitsVertically = (barRect.top - drawableRect.top) >= (labelHeight + gap);
  const columnCenter = columnRect.left + (columnRect.width / 2);
  const aboveLeft = columnCenter - (labelWidth / 2);
  const aboveRight = columnCenter + (labelWidth / 2);
  const aboveFitsHorizontally = aboveLeft >= drawableRect.left && aboveRight <= drawableRect.right;
  if (aboveFitsVertically && aboveFitsHorizontally) return 'above';

  const rightSpace = drawableRect.right - columnRect.right;
  const leftSpace = columnRect.left - drawableRect.left;
  const sideNeeded = labelWidth + gap;
  const fitsRight = rightSpace >= sideNeeded;
  const fitsLeft = leftSpace >= sideNeeded;

  if (fitsRight && fitsLeft) return rightSpace >= leftSpace ? 'right' : 'left';
  if (fitsRight) return 'right';
  if (fitsLeft) return 'left';
  if (aboveFitsVertically) return 'above';

  return rightSpace >= leftSpace ? 'right' : 'left';
};
const selectedMobileBarLabelPlacement = ref<'above' | 'left' | 'right'>('above');
const refreshMobileBarLabelPlacement = async () => {
  const index = selectedMobileBarIndex.value;
  if (index == null) {
    selectedMobileBarLabelPlacement.value = 'above';
    return;
  }
  selectedMobileBarLabelPlacement.value = pickMobileBarLabelPlacement(index);
  await nextTick();
  selectedMobileBarLabelPlacement.value = pickMobileBarLabelPlacement(index);
};
watch(selectedMobileBarIndex, () => { void refreshMobileBarLabelPlacement(); });
watch([selectedMobileBarLabelSize, selectedMobileBarValue, selectedMobileBarDate], () => {
  if (selectedMobileBarIndex.value != null) void refreshMobileBarLabelPlacement();
});
watch([mobileBars, yScale], () => {
  if (selectedMobileBarIndex.value != null) void refreshMobileBarLabelPlacement();
}, { flush: 'post' });
watchEffect((onCleanup) => {
  if (!import.meta.client || selectedMobileBarIndex.value == null) return;
  const dismissOutsidePlot = (event: PointerEvent) => {
    const target = event.target;
    if (target instanceof Node && mobilePlotEl.value?.contains(target)) return;
    selectedMobileBarIndex.value = null;
  };
  document.addEventListener('pointerdown', dismissOutsidePlot, { capture: true });
  onCleanup(() => document.removeEventListener('pointerdown', dismissOutsidePlot, { capture: true }));
});
watch(
  [() => activeHabit.value?.id, () => windowFromTo.value?.from, () => windowFromTo.value?.to],
  () => { selectedMobileBarIndex.value = null; }
);

const hoveredBar = computed<ChartBar | null>(() => {
  const i = hoveredBarIndex.value;
  if (i == null) return null;
  return bars.value[i] ?? null;
});
const hoveredBarValueText = computed(() => (hoveredBar.value ? barHoverText(hoveredBar.value) : null));
const hoveredBarValuePos = ref<{ x: number; y: number } | null>(null);
const hoveredBarValueStyle = computed(() => {
  const pos = hoveredBarValuePos.value;
  if (!pos) return null;
  return { left: `${pos.x}px`, top: `${pos.y}px` };
});

const updateHoveredBarValuePos = (i: number, el: HTMLElement | null) => {
  if (!import.meta.client) return;
  const plot = plotEl.value;
  if (!plot || !el) {
    hoveredBarValuePos.value = null;
    return;
  }
  const inner = plot.querySelector(':scope > div.relative') as HTMLElement | null;
  const innerRect = inner?.getBoundingClientRect();
  const barRect = el.getBoundingClientRect();
  if (!innerRect) {
    hoveredBarValuePos.value = null;
    return;
  }
  const x = (barRect.left - innerRect.left) + (barRect.width / 2);
  const bar = bars.value[i];
  const y = (bar ? yForValue(bar.actual) : 0);
  hoveredBarValuePos.value = { x, y };
};

const onBarEnter = (i: number, event: MouseEvent) => {
  hoveredBarIndex.value = i;
  // Anchor tooltip to the hovered bar column (not the plot container).
  updateHoveredBarValuePos(i, event.currentTarget as HTMLElement | null);
};

const onBarLeave = () => {
  hoveredBarIndex.value = null;
  hoveredBarValuePos.value = null;
};

const barTooltipXAxisText = (bar: ChartBar, i: number): string | null => {
  // Only show the x-axis value when the axis is intentionally hiding labels
  // for density; prevents duplicate tooltip content.
  const axisLabel = xLabels.value[i] ?? xLabelPartsForBar(bar, i);
  if (axisLabel.day || axisLabel.month) return null;
  if (bar.start === bar.end) return String(parseInt(bar.start.slice(8, 10), 10));
  return `${formatDateCompact(bar.start)} – ${formatDateCompact(bar.end)}`;
};

const barClass = (color: HabitTileColor) => {
  if (!showBarColors.value) return 'bg-[var(--habit-chart-neutral-bar)]';
  if (color === 'success') return 'bg-[var(--habit-tile-success-bg)]';
  if (color === 'warning') return 'bg-[var(--habit-tile-warning-bg)]';
  if (color === 'error') return 'bg-[var(--habit-tile-error-bg)]';
  return 'bg-[var(--habit-chart-neutral-bar)]';
};

const gridLineClass = 'bg-default/20';

function hasEntryReport(entry: HabitEntry | undefined | null): boolean {
  if (!entry) return false;
  return entry.valueCount != null || entry.valueNumber != null || entry.valueParts != null;
}

function dayEntriesFor(dateKey: DateKey): HabitEntry[] {
  return habitEntriesAll.value.filter((e) => e.entryDate === dateKey);
}

function dayHasReports(dateKey: DateKey): boolean {
  return dayEntriesFor(dateKey).some((e) => hasEntryReport(e));
}

function aggregatedEntryForDay(dateKey: DateKey): HabitEntry | undefined {
  const habit = activeHabit.value;
  if (!habit) return undefined;
  const cfg = effectiveConfigFor(dateKey) ?? habit.currentConfig;
  if (!cfg) return undefined;

  const list = dayEntriesFor(dateKey).filter((e) => hasEntryReport(e));
  if (!list.length) return undefined;

  if (cfg.trackingMode === 'boolean') {
    const valueCount = list.reduce((acc, e) => acc + (e.valueCount ?? 0), 0);
    return { entryDate: dateKey, valueCount } as HabitEntry;
  }

  const m = cfg.measured;
  if (!m) {
    const valueNumber = list.reduce((acc, e) => acc + (e.valueNumber ?? 0), 0);
    return { entryDate: dateKey, valueNumber } as HabitEntry;
  }

  if (m.category === 'count') {
    const valueCount = list.reduce((acc, e) => acc + (e.valueCount ?? 0), 0);
    return { entryDate: dateKey, valueCount } as HabitEntry;
  }

  if (m.category === 'time') {
    const fmt = String(m.timeFormat ?? '').toLowerCase();
    if (fmt === 'minutes' || fmt === 'hours') {
      // Keep raw units so getMeasuredEntryValue can convert correctly.
      const valueNumber = list.reduce((acc, e) => acc + Number(e.valueNumber ?? 0), 0);
      return { entryDate: dateKey, valueNumber } as HabitEntry;
    }

    // For parts-based formats, aggregate to seconds and pass as valueNumber.
    const seconds = list.reduce((acc, e) => {
      const parts = (e.valueParts ?? {}) as any;
      const hh = Number(parts.hh ?? 0);
      const mm = Number(parts.mm ?? 0);
      const ss = Number(parts.ss ?? 0);
      if (e.valueParts) return acc + hh * 3600 + mm * 60 + ss;
      return acc + Number(e.valueNumber ?? 0);
    }, 0);
    return { entryDate: dateKey, valueNumber: seconds } as HabitEntry;
  }

  const valueNumber = list.reduce((acc, e) => acc + (e.valueNumber ?? 0), 0);
  return { entryDate: dateKey, valueNumber } as HabitEntry;
}

const dayActualValue = (dateKey: DateKey): number => {
  const habit = activeHabit.value;
  if (!habit) return 0;
  const cfg = effectiveConfigFor(dateKey) ?? habit.currentConfig;
  if (!cfg) return 0;

  const list = dayEntriesFor(dateKey).filter((e) => hasEntryReport(e));
  if (!list.length) return 0;

  if (cfg.trackingMode === 'boolean') {
    return list.reduce((acc, e) => acc + (e.valueCount ?? 0), 0);
  }

  const m = cfg.measured;
  if (!m) return list.reduce((acc, e) => acc + (e.valueNumber ?? 0), 0);

  if (m.category === 'count') {
    return list.reduce((acc, e) => acc + (e.valueCount ?? 0), 0);
  }

  if (m.category === 'time') {
    const fmt = String(m.timeFormat ?? '').toLowerCase();
    if (fmt === 'hh:mm' || fmt === 'mm:ss' || fmt === 'hh:mm:ss') {
      return list.reduce((acc, e) => {
        const parts = (e.valueParts ?? {}) as any;
        const hh = Number(parts.hh ?? 0);
        const mm = Number(parts.mm ?? 0);
        const ss = Number(parts.ss ?? 0);
        return acc + hh * 3600 + mm * 60 + ss;
      }, 0);
    }
    if (fmt === 'minutes') return list.reduce((acc, e) => acc + (Number(e.valueNumber ?? 0) * 60), 0);
    if (fmt === 'hours') return list.reduce((acc, e) => acc + (Number(e.valueNumber ?? 0) * 3600), 0);
    // Unknown scalar time format; assume seconds.
    return list.reduce((acc, e) => acc + (Number(e.valueNumber ?? 0)), 0);
  }

  // distance/volume/weight/energy/money (and quantity-style units)
  return list.reduce((acc, e) => acc + (e.valueNumber ?? 0), 0);
};

type ResolvedOutcome = 'success' | 'fail' | 'unresolved';

const resolvedOutcomeForBar = (bar: ChartBar): ResolvedOutcome => {
  const habit = activeHabit.value;
  if (!habit || bar.required == null) return 'unresolved';

  // For single-day cadence, reuse the same day-tile semantics as the Habits view.
  // This avoids incorrectly treating "at-most" days as unresolved until they're
  // strictly in the past (that rule is for multi-day cadence windows).
  if (bar.start === bar.end) {
    const cfg = effectiveConfigFor(bar.start) ?? habit.currentConfig;
    const effective = habitWithConfig(habit, cfg);
    const aggEntry = aggregatedEntryForDay(bar.start);
    const state = getHabitDayTileState(effective, aggEntry, bar.start, today.value);
    if (state.color === 'success') return 'success';
    if (state.color === 'warning' || state.color === 'error') return 'fail';
    return 'unresolved';
  }

  // When missed days are neutral, a totally unreported period is excluded from stats.
  if (habit.missedEntryMode === 'neutral' && !bar.hasReports) return 'unresolved';

  const cfg = effectiveConfigFor(bar.start) ?? habit.currentConfig;
  const dir = (cfg?.direction ?? habit.currentConfig?.direction ?? 'at-least') as 'at-least' | 'at-most';

  // "Completed" period means its end is strictly in the past.
  const isStrictPast = bar.end < today.value;

  if (dir === 'at-most') {
    if (bar.actual > bar.required) return 'fail';
    if (isStrictPast) return 'success';
    return 'unresolved';
  }

  // at-least
  if (bar.actual >= bar.required) return 'success';
  if (isStrictPast) return 'fail';
  return 'unresolved';
};

const streakWithinWindow = (cursorInit: DateKey, minDate: DateKey): number => {
  const habit = activeHabit.value;
  if (!habit || !habit.currentConfig) return 0;

  const config = habit.currentConfig;
  const dir = (config.direction ?? 'at-least') as 'at-least' | 'at-most';
  const t = today.value;

  let cursor = cursorInit;
  if (habit.endDate && cursor > (habit.endDate as DateKey)) cursor = habit.endDate as DateKey;
  if (cursor < habit.startDate) return 0;

  let streak = 0;

  // Safety cap in case of unexpected date math/config issues.
  for (let i = 0; i < 5000; i++) {
    if (cursor < habit.startDate) break;
    if (cursor < minDate) break;
    if (habit.endDate && cursor > (habit.endDate as DateKey)) {
      cursor = addDaysKey(cursor, -1);
      continue;
    }

    const cfgAtCursor = effectiveConfigFor(cursor);
    const effective = habitWithConfig(habit, cfgAtCursor);
    const cadence = getHabitPeriodStackState(effective, habitEntriesAll.value, cursor, t, periodOptions.value);

    // Cadence break rules:
    // - at-least: break once a completed cadence period has failed (warning/error).
    // - at-most: break as soon as the cadence has been exceeded (error).
    if (dir === 'at-most') {
      if (cadence.color === 'error') break;
    } else {
      if (cadence.color === 'warning' || cadence.color === 'error') break;
    }

    const dayReported = dayHasReports(cursor);
    const dayVal = dayActualValue(cursor);
    const isAtMostZero = dir === 'at-most' && (cadence.required ?? 0) === 0;
    const isSingleDayCadence = cadence.start === cadence.end;

    if (isSingleDayCadence) {
      // 1-day cadence: streak is consecutive calendar days where the daily goal is met.
      if (!dayReported) {
        if (isAtMostZero && cursor < t) {
          streak += 1;
          cursor = addDaysKey(cursor, -1);
          continue;
        }
        break;
      }

      const aggEntry = aggregatedEntryForDay(cursor);
      const dayState = getHabitDayTileState(effective, aggEntry, cursor, t);
      if (dayState.color !== 'success') break;
      streak += 1;
      cursor = addDaysKey(cursor, -1);
      continue;
    }

    // Multi-day cadence: streak counts days that "count" within a cadence that
    // is met or still unresolved. Days without a contribution do not add to the
    // streak, but also do not break it (cadence failure breaks it).
    if (dir === 'at-least') {
      if (dayReported && dayVal > 0) streak += 1;
      cursor = addDaysKey(cursor, -1);
      continue;
    }

    // at-most: only the 0-goal case has a well-defined day-level streak that
    // aligns with the cadence definition (abstinence). Count compliant days.
    if (isAtMostZero) {
      if (!dayReported || dayVal <= 0) streak += 1;
    } else if (dayReported) {
      if (dayVal <= (cadence.required ?? 0)) streak += 1;
    }

    cursor = addDaysKey(cursor, -1);
  }

  return streak;
};

const chartStats = computed(() => {
  const habit = activeHabit.value;
  const win = windowFromTo.value;
  const b = bars.value;
  if (!habit || !win || !b.length) return null;

  const withGoal = b.filter((bar) => bar.required != null);
  const withGoalOutcomes = withGoal.map((bar) => ({ bar, outcome: resolvedOutcomeForBar(bar) }));

  // Stats should not count the current (in-progress) period/day unless:
  // - Single-day: today has an explicit report
  // - Multi-day: the current period has already resolved (met/fail)
  const isBarEligibleForStats = (bar: ChartBar, outcome: ResolvedOutcome): boolean => {
    const isStrictPast = bar.end < today.value;
    if (isStrictPast) return true;

    const isSingleDay = bar.start === bar.end;
    const isTodayBar = isSingleDay && bar.start === today.value;
    if (isTodayBar) return bar.hasReports;

    // Multi-day (and any future bars): include only once resolved.
    return outcome !== 'unresolved';
  };

  // For X/Y ("Goal met"), include unreported periods in Y even when missedEntryMode is neutral.
  // Unresolved periods simply don't count toward X.
  const eligible = withGoalOutcomes.filter((r) => isBarEligibleForStats(r.bar, r.outcome));
  // "Met" must respect neutral behavior:
  // - missedEntryMode=neutral + unreported -> unresolved (never counts as met)
  // - missedEntryMode=not-done -> treated as 0, so at-most can succeed, at-least fails
  // resolvedOutcomeForBar already encodes those rules.
  // For the "Goal met" percentage, do not give credit for completely unreported
  // periods/days (otherwise at-most goals can show 100% even when the user has
  // not logged anything). The only exception is an at-most 0 goal (abstinence),
  // where a missing report can still be interpreted as compliant when
  // missedEntryMode is configured as "not-done".
  const countsAsMet = (row: { bar: ChartBar; outcome: ResolvedOutcome }): boolean => {
    if (row.outcome !== 'success') return false;
    if (row.bar.hasReports) return true;

    const cfg = effectiveConfigFor(row.bar.start) ?? habit.currentConfig;
    const dirRaw = (cfg?.direction ?? habit.currentConfig?.direction ?? 'at-least')
      .toString()
      .toLowerCase()
      .replace(/_/g, '-')
      .trim();
    const dir = (dirRaw === 'at-most' || dirRaw === 'most' || dirRaw === 'max' || dirRaw === '<=') ? 'at-most' : 'at-least';
    if (dir !== 'at-most') return false;
    if ((row.bar.required ?? 0) !== 0) return false;
    if (habit.missedEntryMode !== 'not-done') return false;
    return true;
  };
  const met = eligible.filter(countsAsMet).length;
  const totalWithGoal = eligible.length;

  // For avg, keep the neutral-aware behavior: when missedEntryMode is neutral,
  // a totally unreported period is excluded from the average.
  const avgEligible = eligible.filter((r) => {
    if (habit.missedEntryMode === 'neutral' && !r.bar.hasReports) return false;
    return true;
  });
  const avg = avgEligible.length
    ? avgEligible.reduce((acc, r) => acc + (Number.isFinite(r.bar.actual) ? r.bar.actual : 0), 0) / avgEligible.length
    : null;

  // "Current streak" matches the same UI logic used in the timeline:
  // include today only when it has an explicit report.
  const todayHas = dayHasReports(today.value);
  const streakCursor = todayHas ? today.value : addDaysKey(today.value, -1);
  const currentStreak = streakWithinWindow(streakCursor, win.from);

  // Best streak within the current chart window.
  let bestStreak = 0;
  let d = win.from;
  const end = win.to < today.value ? win.to : today.value;
  while (d <= end) {
    const cursor = dayHasReports(d) ? d : addDaysKey(d, -1);
    bestStreak = Math.max(bestStreak, streakWithinWindow(cursor, win.from));
    d = addDaysKey(d, 1);
  }

  // Period win streak: consecutive cadence periods meeting the goal.
  let currentPeriodStreak = 0;
  // If the most recent cadence period is still unresolved (e.g. current week
  // not finished / not yet reported), do not let it reset the streak.
  let cursorIdx = withGoalOutcomes.length - 1;
  while (cursorIdx >= 0 && withGoalOutcomes[cursorIdx]?.outcome === 'unresolved') {
    cursorIdx -= 1;
  }
  for (let i = cursorIdx; i >= 0; i--) {
    const row = withGoalOutcomes[i];
    if (!row || row.outcome !== 'success') break;
    currentPeriodStreak += 1;
  }
  let bestPeriodStreak = 0;
  let run = 0;
  for (const row of withGoalOutcomes) {
    if (row.outcome === 'success') {
      run += 1;
      bestPeriodStreak = Math.max(bestPeriodStreak, run);
    } else {
      run = 0;
    }
  }

  return {
    currentStreak,
    bestStreak,
    currentPeriodStreak,
    bestPeriodStreak,
    met,
    total: totalWithGoal,
    avg
  };
});

const isSingleDayCadence = computed(() => {
  const habit = activeHabit.value;
  const win = windowFromTo.value;
  if (!habit || !win) return true;
  const anchor = win.to;
  const cfg = effectiveConfigFor(anchor);
  const effective = habitWithConfig(habit, cfg);
  const bounds = getHabitPeriodBounds(effective, anchor, periodOptions.value);
  return bounds.start === bounds.end;
});

type StatChip = {
  key: string;
  label: string;
  value: string;
  hint?: string | null; // tooltip for value
};

const statsTooltipContent = {
  side: 'bottom',
  sideOffset: 10,
  collisionPadding: 8,
  class: 'z-[200]'
} as const;

const { content: mobileRangePopoverContent } = useMobileFloatingContent({
  side: 'bottom',
  align: 'start',
  sideOffset: 6,
  mobile: computed(() => props.embedded)
});

const statsGroups = computed((): { streak: StatChip[]; best: StatChip[]; summary: StatChip[] } | null => {
  const habit = activeHabit.value;
  const s = chartStats.value;
  if (!habit || !s) return null;

  const cadenceInfo = (() => {
    const cfg = habit.currentConfig ?? null;
    const unit = (cfg?.trackingMode === 'boolean' ? cfg?.boolean?.unit : cfg?.measured?.cadenceUnit) ?? 'day';
    const interval = (cfg?.trackingMode === 'boolean' ? cfg?.boolean?.interval : cfg?.measured?.cadenceInterval) ?? 1;
    return { unit, interval };
  })();

  const isCadence = !isSingleDayCadence.value;

  const metPct = (() => {
    if (!s.total) return '—';
    const pct = Math.round((s.met / s.total) * 100);
    return `${pct}%`;
  })();
  const metHint = s.total ? `${s.met}/${s.total}` : null;

  const avgLabel = (() => {
    if (!isCadence) return 'Avg/day';
    if (cadenceInfo.interval === 1 && cadenceInfo.unit === 'week') return 'Avg/week';
    if (cadenceInfo.interval === 1 && cadenceInfo.unit === 'month') return 'Avg/month';
    return 'Avg/period';
  })();
  const avgValue = s.avg == null ? '—' : formatSummaryValue(s.avg);

  const currentStreakValue = formatNumberTrim(s.currentStreak);
  const bestStreakValue = formatNumberTrim(s.bestStreak);

  const streak: StatChip[] = [
    { key: 'currentStreak', label: 'Current Streak', value: currentStreakValue },
    ...(isCadence
      ? [{
          key: 'periodStreak',
          label: 'Goal Streak',
          value: `${formatNumberTrim(s.currentPeriodStreak)}`
        }]
      : [])
  ];

  const best: StatChip[] = [
    { key: 'bestStreak', label: 'Best Streak', value: bestStreakValue },
    ...(isCadence
      ? [{
          key: 'bestPeriod',
          label: 'Best Goal Streak',
          value: `${formatNumberTrim(s.bestPeriodStreak)}`
        }]
      : [])
  ];

  const isDailyBinary = (() => {
    const cfg = habit.currentConfig;
    if (!cfg) return false;
    if (cfg.trackingMode !== 'boolean') return false;
    const b = cfg.boolean;
    if (!b) return false;
    if (!b.oncePerDay) return false;
    const unit = b.unit ?? 'day';
    const interval = b.interval ?? 1;
    return unit === 'day' && interval === 1;
  })();

  const summary: StatChip[] = [
    { key: 'goalMet', label: 'Goal Met', value: metPct, hint: metHint },
    ...(isDailyBinary ? [] : [{ key: 'avg', label: avgLabel, value: avgValue }])
  ];

  return { streak, best, summary };
});

const mobileStatItems = computed(() => {
  const groups = statsGroups.value;
  if (!groups) return [];
  return [...groups.streak, ...groups.best, ...groups.summary].slice(0, 4);
});

const initializing = ref(false);

const ensureWindowEntriesLoaded = async (habit: Habit, window: { from: DateKey; to: DateKey } | null) => {
  if (isPreview.value) return;
  if (!window) return;
  if (isRangeLoaded(habit.id, { from: window.from, to: window.to })) return;
  loading.value = true;
  try {
    await fetchEntries([habit.id], { from: window.from, to: window.to });
  } finally {
    loading.value = false;
  }
};

const scrollToEnd = async () => {
  await nextTick();
  const el = scrollEl.value;
  if (!el) return;
  el.scrollLeft = el.scrollWidth;
};

watch(
  () => isOpen.value,
  async (open) => {
    if (!open) return;
    initializing.value = true;
    userTouchedRange.value = false;
    layoutLockUntilMs.value = Date.now() + 320;
    // Reset range immediately to avoid an in-between state (e.g. showing the
    // previous habit's calendar/rolling selection) while we hydrate meta/cache.
    // This uses the best-available default (falls back to habit.startDate until
    // meta is loaded), and may be refined later in this open() flow.
    range.value = { kind: 'recent', preset: pickSurfaceDefaultRecentPreset() };
    offset.value = 0;
    try {
      await nextTick();
      recomputeLayout();
      attachChartResizeObserver();
      attachPlotResizeObserver();
      attachYAxisLabelsResizeObserver();
      if (import.meta.client) {
        window.addEventListener('resize', recomputeLayout, { passive: true });
      }
      offset.value = 0;
      error.value = null;
      // The parent sets `habit` and `open` together; on some ticks the modal
      // can observe `open=true` slightly before `habit` is propagated.
      let habit = activeHabit.value;
      if (!habit) {
        await nextTick();
        habit = activeHabit.value;
      }
      if (habit && !isPreview.value) {
        // To avoid first-paint redraws, wait for meta/config hydration so
        // window bounds and goal lines are computed from final inputs.
        await ensureChartCacheLoaded(habit.id);
        const cachedErr = errorByHabitId.value[habit.id];
        if (cachedErr) error.value = cachedErr;
      }
      applySavedChartPreference();
      normalizeRecentRangeSelection();
      await nextTick();
      recomputeLayout();
      const fetchWin = fetchWindowFromTo.value;
      if (habit && fetchWin) {
        await ensureWindowEntriesLoaded(habit, fetchWin);
      }
      await nextTick();
      attachPlotResizeObserver();
      recomputeBarLayout();
      await scrollToEnd();
      initializing.value = false;
      persistChartPreference();
    } catch {
      // If initialization throws (usually due to unexpected data), don't leave
      // the modal overlay trapping the UI.
      console.error('[HabitChartModal] open_failed');
      error.value = 'Failed to open chart';
      loading.value = false;
      initializing.value = false;
      isOpen.value = false;
    }
  }
  ,
  { immediate: true }
);

watch(
  () => props.embedded ? pickMobileDefaultRecentPreset() : defaultPreset.value,
  (next) => {
    if (!isOpen.value) return;
    if (initializing.value) return;
    if (userTouchedRange.value) return;
    if (range.value.kind !== 'recent') return;
    if (range.value.preset === next) return;
    range.value = { kind: 'recent', preset: next };
    offset.value = 0;
  },
  { flush: 'post' }
);

watch(
  [() => range.value.kind, () => range.value.preset, defaultPreset, cadenceSpanDays, smallestFullFitPreset],
  () => {
    if (!isOpen.value) return;
    if (initializing.value) return;
    if (userTouchedRange.value) return;
    normalizeRecentRangeSelection();
  },
  { flush: 'post' }
);

watch(
  () => isOpen.value,
  (open) => {
    if (!import.meta.client) return;
    if (open) return;
    window.removeEventListener('resize', recomputeLayout);
    detachChartResizeObserver();
    detachPlotResizeObserver();
    detachYAxisLabelsResizeObserver();
  }
);

watchEffect(() => {
  if (!isOpen.value) return;
  if (isPreview.value) return;
  const habit = activeHabit.value;
  if (!habit) return;
  const cachedErr = errorByHabitId.value[habit.id];
  if (cachedErr) error.value = cachedErr;
});

watch(goalLineSegments, (segments) => {
  if (!segments.some((segment) => segment.key === hoveredGoalLineKey.value)) {
    hoveredGoalLineKey.value = null;
  }
});

watch(
  [showGoalLine, showBarColors, () => range.value.kind, () => range.value.preset, () => range.value.kind === 'calendar' ? range.value.year : null],
  () => {
    if (!isOpen.value) return;
    if (initializing.value) return;
    persistChartPreference();
  },
  { flush: 'post' }
);

watch(fetchWindowFromTo, async (next, prev) => {
  if (!isOpen.value) return;
  if (initializing.value) return;
  if (!next) return;
  if (prev && next.from === prev.from && next.to === prev.to) return;
  const habit = activeHabit.value;
  if (habit) {
    await ensureWindowEntriesLoaded(habit, next);
  }
  await nextTick();
  recomputeLayout();
  if (offset.value === 0) await scrollToEnd();
});

watch(
  () => bars.value.length,
  async (next, prev) => {
    if (!isOpen.value) return;
    if (next === prev) return;
    await nextTick();
    recomputeLayout();
  },
  { flush: 'post' }
);

// Formatting helpers ---------------------------------------------------------
function capitalize(s: string): string {
  if (!s) return s;
  return s.slice(0, 1).toUpperCase() + s.slice(1);
}

function cadenceTitle(cfg: HabitConfigVersion | null, habit: Habit): string {
  const c = cfg ?? habit.currentConfig;
  if (!c) return 'Periods';
  const unit = (c.trackingMode === 'boolean' ? c.boolean?.unit : c.measured?.cadenceUnit) ?? 'day';
  const interval = (c.trackingMode === 'boolean' ? c.boolean?.interval : c.measured?.cadenceInterval) ?? 1;
  const u = interval === 1 ? unit : `${interval} ${unit}s`;
  return u === 'day' ? 'Days' : u === 'week' ? 'Weeks' : u === 'month' ? 'Months' : 'Periods';
}

function formatDateCompact(key: DateKey): string {
  const [y = 1970, m = 1, d = 1] = key.split('-').map((p) => parseInt(p, 10));
  return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function formatMobileAxisDateParts(key: DateKey): { day: string; month: string } {
  const [y = 1970, m = 1, d = 1] = key.split('-').map((part) => parseInt(part, 10));
  const date = new Date(y, (m || 1) - 1, d || 1);
  return {
    day: String(date.getDate()),
    month: date.toLocaleDateString('en-GB', { month: 'short' })
  };
}

function formatMonthShort(key: DateKey): string {
  const [y = 1970, m = 1] = key.split('-').map((p) => parseInt(p, 10));
  return new Date(y, (m || 1) - 1, 1).toLocaleDateString(undefined, { month: 'short' });
}

function formatTimeScalarForChart(valueSeconds: number, cfg: NonNullable<HabitConfigVersion['measured']>): string {
  const fmt = String(cfg.timeFormat ?? '').toLowerCase();
  const unit = cfg.goalUnit || cfg.unit || '';
  if (fmt === 'minutes') return formatTimeValueShort(valueSeconds / 60, unit || 'm');
  if (fmt === 'hours') {
    if (Math.round(valueSeconds) % 3600 === 0) {
      return formatTimeValueShort(valueSeconds / 3600, unit || 'h');
    }
    return formatTimeSecondsSmart(valueSeconds, Math.round(valueSeconds) % 60 === 0 ? 'hh:mm' : 'hh:mm:ss');
  }
  return formatTimeSecondsSmart(valueSeconds, cfg.timeFormat);
}

function formatTimeSummaryScalarForChart(valueSeconds: number, cfg: NonNullable<HabitConfigVersion['measured']>): string {
  const fmt = String(cfg.timeFormat ?? '').toLowerCase();
  const unit = formatTimeUnitShort(cfg.goalUnit || cfg.unit || '');
  if (fmt === 'minutes') {
    const value = formatNumberTrim(valueSeconds / 60, 0);
    return unit ? `${value}${unit}` : value;
  }
  if (fmt === 'hours') {
    if (Math.round(valueSeconds) % 3600 === 0) {
      const value = formatNumberTrim(valueSeconds / 3600, 1);
      return unit ? `${value}${unit}` : value;
    }
    return formatTimeSecondsSmart(valueSeconds, Math.round(valueSeconds) % 60 === 0 ? 'hh:mm' : 'hh:mm:ss');
  }
  return formatTimeSecondsSmart(valueSeconds, cfg.timeFormat);
}
</script>

<template>
  <div v-if="props.embedded" class="mobile-embedded-habit-chart">
    <MobileHabitPeriodNavigator
      :label="windowFromTo?.label ?? ''"
      :previous-disabled="!canStepBack"
      :next-disabled="!canStepForward"
      @previous="stepBack"
      @next="stepForward"
    />
    <div class="mobile-chart-range-controls">
      <UPopover
        v-model:open="mobileRangePopoverOpen"
        :content="mobileRangePopoverContent"
        :ui="{ content: 'z-[95] w-52 p-0' }"
      >
        <UButton
          :label="mobileRangeModeLabel"
          trailing-icon="i-lucide-chevron-down"
          color="neutral"
          variant="outline"
          size="xs"
          class="mobile-chart-range-menu-trigger"
        />
        <template #content>
          <div class="w-52 p-2.5">
            <section aria-labelledby="mobile-chart-range-title">
              <h3 id="mobile-chart-range-title" class="px-1 pb-1.5 text-[9px] font-extrabold uppercase tracking-[0.11em] text-muted">Range</h3>
              <MobileSegmentedControl
                v-model="rangeMode"
                :items="mobileRangeModes"
                aria-label="Chart range type"
                block
              />
            </section>
            <section class="mt-2 border-t border-default pt-2" aria-labelledby="mobile-chart-display-title">
              <h3 id="mobile-chart-display-title" class="px-1 pb-1.5 text-[9px] font-extrabold uppercase tracking-[0.11em] text-muted">Display</h3>
              <div class="grid gap-1 px-1 py-0.5">
                <UCheckbox
                  v-model="showGoalLine"
                  label="Goal line"
                  color="primary"
                  variant="list"
                  size="sm"
                  class="min-h-7 items-center"
                />
                <UCheckbox
                  v-model="showBarColors"
                  label="Status colors"
                  color="primary"
                  variant="list"
                  size="sm"
                  class="min-h-7 items-center"
                />
              </div>
            </section>
          </div>
        </template>
      </UPopover>
      <div class="mobile-chart-window-pills" :aria-label="rangeMode === 'recent' ? 'Rolling period' : 'Calendar year'">
        <UButton
          v-for="item in rangeMode === 'recent' ? mobileRecentRangeItems : mobileCalendarYearItems"
          :key="item.value"
          :label="item.label"
          :disabled="item.disabled"
          :color="(range.kind === 'recent' ? range.preset : range.year) === item.value ? 'primary' : 'neutral'"
          :variant="(range.kind === 'recent' ? range.preset : range.year) === item.value ? 'solid' : 'soft'"
          size="xs"
          class="mobile-chart-window-pill"
          @click="rangeMode === 'recent' ? selectMobileRecentRange(item.value) : selectMobileCalendarYear(item.value)"
        />
      </div>
    </div>

    <div v-if="error" class="mobile-embedded-chart-error">{{ error }}</div>
    <div
      v-else
      class="mobile-embedded-chart-card"
      @pointerdown="startMobileChartSwipe"
      @pointerup="finishMobileChartSwipe"
      @pointercancel="cancelMobileChartSwipe"
    >
      <div v-if="initializing || loading" class="mobile-embedded-chart-loading">
        <UIcon name="i-lucide-loader-circle" class="size-5 animate-spin motion-reduce:animate-none" />
        <span>Loading chart</span>
      </div>
      <div class="mobile-embedded-chart-frame">
        <div class="mobile-embedded-chart-y-axis" aria-hidden="true">
          <div class="mobile-embedded-chart-y-scale">
            <span v-for="tick in mobileAxisTicks" :key="tick.value">{{ tick.label }}</span>
            <strong
              v-if="showGoalLine && mobileGoalHeight"
              class="mobile-embedded-chart-goal-label"
              :data-edge="mobileGoalLabelEdge"
              :style="{ bottom: mobileGoalHeight }"
            >{{ goalValue == null ? 'Goal' : formatAxisValue(goalValue) }}</strong>
          </div>
        </div>
        <div
          ref="mobilePlotEl"
          class="mobile-embedded-chart-plot min-w-0 flex-1"
          :class="{ 'opacity-40': initializing, 'is-dense': mobileChartDense }"
          :style="{ '--mobile-chart-columns': mobileBars.length }"
          :tabindex="mobileBars.length ? 0 : -1"
          role="group"
          :aria-label="selectedMobileBar ? `${selectedMobileBarDate}, ${selectedMobileBarValue}` : 'Habit chart. Tap a bar to inspect its value.'"
          @keydown="onMobilePlotKeydown"
        >
          <div class="mobile-embedded-chart-drawable" :style="{ '--mobile-chart-columns': mobileBars.length }">
            <span v-if="showGoalLine && mobileGoalHeight" class="mobile-embedded-chart-goal" :style="{ bottom: mobileGoalHeight }" />
            <div
              v-for="(bar, index) in mobileBars"
              :key="`${bar.start}:${bar.end}`"
              class="mobile-embedded-chart-column"
              :data-selected="selectedMobileBarIndex === index ? 'true' : undefined"
              :data-edge="index === 0 ? 'start' : index === mobileBars.length - 1 ? 'end' : undefined"
              :style="{ '--mobile-chart-bar-height': mobileBarHeight(bar) }"
            >
              <span
                v-if="selectedMobileBarIndex === index"
                class="mobile-embedded-chart-value-label"
                :data-tone="showBarColors ? bar.color : 'neutral'"
                :data-size="selectedMobileBarLabelSize"
                :data-placement="selectedMobileBarLabelPlacement"
                aria-hidden="true"
              >
                <small>{{ selectedMobileBarDate }}</small>
                <strong>{{ selectedMobileBarValue }}</strong>
              </span>
              <span class="mobile-embedded-chart-bar" :data-tone="showBarColors ? bar.color : 'neutral'" :style="{ height: 'var(--mobile-chart-bar-height)' }" />
              <small v-if="showMobileBarLabel(index)" class="mobile-embedded-chart-x-label">
                <span>{{ formatMobileAxisDateParts(bar.start).day }}</span>
                <span>{{ formatMobileAxisDateParts(bar.start).month }}</span>
              </small>
            </div>
          </div>
        </div>
      </div>
      <p v-if="mobileAggregationLabel" class="mobile-embedded-chart-aggregation">{{ mobileAggregationLabel }}</p>
    </div>

    <div v-if="mobileStatItems.length" class="mobile-embedded-chart-stats" aria-label="Chart summary">
      <div v-for="item in mobileStatItems" :key="item.key"><strong>{{ item.value }}</strong><span>{{ item.label }}</span></div>
    </div>

  </div>

  <UModal
    v-else
    v-model:open="isOpen"
    :dismissible="true"
    :close="false"
    :transition="false"
    :title="`${activeHabit?.title ?? 'Habit'} chart`"
    :description="'Review progress history, trends, and goal performance for this habit.'"
    :ui="{ overlay: 'z-[90]', content: 'z-[95] max-w-none w-[calc(100vw-2.5rem)] h-[calc(100dvh-2.5rem)] border-0 ring-0 shadow-none' }"
  >
    <template #content>
      <UCard
        :ui="{
          root: 'h-full min-h-0 overflow-hidden flex flex-col border-0 ring-0 shadow-none',
          body: 'web-habit-chart-scrollbar flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto px-4 py-3'
        }"
      >
        <div class="relative pt-1">
          <h2 class="text-xl text-default font-light text-center tracking-wider">
            {{ activeHabit?.title ?? 'Habit' }}
          </h2>
          <UButton
            icon="i-lucide-x"
            color="error"
            variant="ghost"
            size="xs"
            class="web-close-x absolute right-0 top-0"
            aria-label="Close habit chart"
            @click="close"
          />
        </div>

        <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div class="flex items-end justify-start gap-3">
            <div class="flex items-start gap-5">
              <div class="flex flex-col items-start gap-2">
                <div class="text-xs uppercase tracking-widest">Goal</div>
                <div class="text-sm font-medium leading-tight tabular-nums">
                  {{ goalSummaryText ?? '—' }}
                </div>
              </div>

              <div class="flex flex-col items-start gap-2">
                <div class="text-xs uppercase tracking-widest">Show Goal Line</div>
                <USwitch v-model="showGoalLine" size="sm" />
              </div>

              <div class="flex flex-col items-start gap-2">
                <div class="text-xs uppercase tracking-widest">Color Bars</div>
                <USwitch v-model="showBarColors" size="sm" />
              </div>
            </div>
          </div>

          <div class="flex items-center justify-center gap-3">
            <UButton
              aria-label="Previous period"
              icon="i-lucide-chevron-left"
              color="neutral"
              variant="ghost"
              size="sm"
              square
              class="justify-center"
              :disabled="!canStepBack"
              @click="stepBack"
            />
            <div class="text-md text-default font-light text-center tracking-wider tabular-nums">
              {{ windowFromTo?.label ?? '' }}
            </div>
            <UButton
              aria-label="Next period"
              icon="i-lucide-chevron-right"
              color="neutral"
              variant="ghost"
              size="sm"
              square
              class="justify-center"
              :disabled="!canStepForward"
              @click="stepForward"
            />
          </div>

          <div class="flex items-end justify-end gap-3">
            <div class="flex flex-col items-end gap-2">
              <div class="text-xs text-muted uppercase tracking-widest mr-1">Range</div>
              <div v-if="rangeMode === 'recent'">
                <UFieldGroup size="sm">
                  <UButton
                    :color="range.kind === 'recent' && range.preset === '1w' && !isRecentPresetDisabled('1w') ? 'primary' : 'neutral'"
                    :variant="range.kind === 'recent' && range.preset === '1w' && !isRecentPresetDisabled('1w') ? 'subtle' : 'outline'"
                    label="1W"
                    :disabled="isRecentPresetDisabled('1w')"
                    class="disabled:text-muted/20"
                    @click="selectRecentPreset('1w')"
                  />
                  <UButton
                    :color="range.kind === 'recent' && range.preset === '1m' && !isRecentPresetDisabled('1m') ? 'primary' : 'neutral'"
                    :variant="range.kind === 'recent' && range.preset === '1m' && !isRecentPresetDisabled('1m') ? 'subtle' : 'outline'"
                    label="1M"
                    :disabled="isRecentPresetDisabled('1m')"
                    class="disabled:text-muted/20"
                    @click="selectRecentPreset('1m')"
                  />
                  <UButton
                    :color="range.kind === 'recent' && range.preset === '3m' && !isRecentPresetDisabled('3m') ? 'primary' : 'neutral'"
                    :variant="range.kind === 'recent' && range.preset === '3m' && !isRecentPresetDisabled('3m') ? 'subtle' : 'outline'"
                    label="3M"
                    :disabled="isRecentPresetDisabled('3m')"
                    class="disabled:text-muted/20"
                    @click="selectRecentPreset('3m')"
                  />
                  <UButton
                    :color="range.kind === 'recent' && range.preset === '6m' && !isRecentPresetDisabled('6m') ? 'primary' : 'neutral'"
                    :variant="range.kind === 'recent' && range.preset === '6m' && !isRecentPresetDisabled('6m') ? 'subtle' : 'outline'"
                    label="6M"
                    :disabled="isRecentPresetDisabled('6m')"
                    class="disabled:text-muted/20"
                    @click="selectRecentPreset('6m')"
                  />
                  <UButton
                    :color="range.kind === 'recent' && range.preset === '1y' && !isRecentPresetDisabled('1y') ? 'primary' : 'neutral'"
                    :variant="range.kind === 'recent' && range.preset === '1y' && !isRecentPresetDisabled('1y') ? 'subtle' : 'outline'"
                    label="1Y"
                    :disabled="isRecentPresetDisabled('1y')"
                    class="disabled:text-muted/20"
                    @click="selectRecentPreset('1y')"
                  />
                  <UButton
                    :color="range.kind === 'recent' && range.preset === 'all' ? 'primary' : 'neutral'"
                    :variant="range.kind === 'recent' && range.preset === 'all' ? 'subtle' : 'outline'"
                    label="All"
                    class="disabled:text-muted/20"
                    @click="selectRecentPreset('all')"
                  />
                </UFieldGroup>
              </div>
              <div v-else>
                <UDropdownMenu :items="calendarDropdownItems">
                  <AppButton
                    size="sm"
                    :label="calendarDropdownLabel"
                    trailing-icon="i-lucide-chevron-down"
                  />
                </UDropdownMenu>
              </div>
            </div>

            <div class="flex flex-col items-end gap-2">
              <div class="text-xs text-muted uppercase tracking-widest mr-1">Mode</div>
              <UFieldGroup size="sm">
                <UButton
                  :color="rangeMode === 'recent' ? 'primary' : 'neutral'"
                  :variant="rangeMode === 'recent' ? 'subtle' : 'outline'"
                  label="Rolling"
                  @click="rangeMode = 'recent'"
                />
                <UButton
                  :color="rangeMode === 'calendar' ? 'primary' : 'neutral'"
                  :variant="rangeMode === 'calendar' ? 'subtle' : 'outline'"
                  label="Calendar"
                  @click="rangeMode = 'calendar'"
                />
              </UFieldGroup>
            </div>
          </div>
        </div>

        <div class="border-b border-default" />

        <div v-if="statsGroups" class="web-habit-chart-scrollbar flex items-center justify-center overflow-x-auto pb-1">
          <div class="flex h-full items-center justify-center gap-4 w-max px-1">
            <div class="flex h-full inline-flex items-center gap-3 rounded-full border border-[var(--app-primary-surface-border)] bg-[var(--app-primary-surface)] px-4 py-1.5 whitespace-nowrap">
              <template v-for="(item, idx) in statsGroups.streak" :key="item.key">
                <div class="inline-flex items-baseline gap-2">
                  <span class="text-xs text-muted tracking-wider">{{ item.label }}</span>
                  <UTooltip v-if="item.key === 'goalMet' && item.hint" :text="item.hint" :content="statsTooltipContent">
                    <span class="text-sm font-semibold text-default tabular-nums tracking-wider">{{ item.value }}</span>
                  </UTooltip>
                  <span v-else class="text-sm font-semibold text-default tabular-nums tracking-wider">{{ item.value }}</span>
                </div>

                <div
                  v-if="idx === 0 && statsGroups.streak.length > 1 && statsGroups.streak[1]?.key === 'periodStreak'"
                  class="flex h-full w-px bg-[var(--app-primary-surface-border)]"
                />
              </template>
            </div>

            <div class="flex h-full inline-flex items-center gap-3 rounded-full border border-[var(--app-primary-surface-border)] bg-[var(--app-primary-surface)] px-4 py-1.5 whitespace-nowrap">
              <template v-for="(item, idx) in statsGroups.best" :key="item.key">
                <div class="inline-flex items-baseline gap-2">
                  <span class="text-xs text-muted tracking-wider">{{ item.label }}</span>
                  <UTooltip v-if="item.key === 'goalMet' && item.hint" :text="item.hint" :content="statsTooltipContent">
                    <span class="text-sm font-semibold text-default tabular-nums tracking-wider">{{ item.value }}</span>
                  </UTooltip>
                  <span v-else class="text-sm font-semibold text-default tabular-nums tracking-wider">{{ item.value }}</span>
                </div>

                <div
                  v-if="idx === 0 && statsGroups.best.length > 1"
                  class="flex h-full w-px bg-[var(--app-primary-surface-border)]"
                />
              </template>
            </div>

            <div class="flex h-full inline-flex items-center gap-3 rounded-full border border-[var(--app-primary-surface-border)] bg-[var(--app-primary-surface)] px-4 py-1.5 whitespace-nowrap">
              <template v-for="(item, idx) in statsGroups.summary" :key="item.key">
                <div class="inline-flex items-baseline gap-2">
                  <span class="text-xs text-muted tracking-wider">{{ item.label }}</span>
                  <UTooltip v-if="item.key === 'goalMet' && item.hint" :text="item.hint" :content="statsTooltipContent">
                    <span class="text-sm font-semibold text-default tabular-nums tracking-wider">{{ item.value }}</span>
                  </UTooltip>
                  <span v-else class="text-sm font-semibold text-default tabular-nums tracking-wider">{{ item.value }}</span>
                </div>

                <div
                  v-if="idx === 0 && statsGroups.summary.length > 1"
                  class="flex h-full w-px bg-[var(--app-primary-surface-border)]"
                />
              </template>
            </div>
          </div>
        </div>

        <div v-if="error" class="rounded-md border border-primary/15 bg-primary/5 p-3 text-sm text-default dark:border-primary/20 dark:bg-primary/10">
          {{ error }}
        </div>
		<div v-else ref="chartWrapEl" class="relative mt-3 flex flex-col gap-2 min-h-0 flex-1">
          <div
            v-if="initializing"
            class="absolute inset-0 z-40 flex items-center justify-center"
            aria-live="polite"
          >
            <div class="inline-flex items-center gap-2 rounded-full border border-default/60 bg-default/70 px-4 py-2 text-xs text-muted backdrop-blur">
              <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin" />
              <span>Loading chart</span>
            </div>
          </div>
          <div
            v-if="loading"
            class="absolute right-2 top-2 z-30 inline-flex items-center gap-2 rounded-full border border-default/60 bg-default/70 px-3 py-1 text-[11px] text-muted backdrop-blur"
          >
            <UIcon name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
            <span>Syncing</span>
          </div>

          <div
            class="grid gap-2 flex-1 min-h-0"
            :class="initializing ? 'opacity-0 pointer-events-none select-none' : 'opacity-100'"
            :style="axisGridStyle"
          >
		            <!-- Y axis title gutter -->
		            <div class="relative" :style="{ height: `${chartTotalHeight}px` }">
		              <div
		                class="absolute left-0 right-0 flex items-center justify-left"
		                :style="{ top: `${chartHeight / 2}px`, transform: 'translateY(-50%)' }"
		              >
		                <div class="w-fit text-left text-xs uppercase tracking-widest text-wrap">
		                  {{ axisTitles.y }}
		                </div>
		              </div>
		            </div>

	            <!-- Y axis tick labels -->
	            <div ref="yAxisLabelsEl" class="relative pr-2" :style="{ height: `${chartTotalHeight}px` }">
	              <div class="invisible pointer-events-none select-none text-right text-[11px] text-muted tabular-nums">
	                <div v-for="tick in yTicks" :key="`y-measure-${tick}`">
	                  {{ formatAxisValue(tick) }}
	                </div>
	              </div>

	              <div
	                v-for="tick in yTicks"
	                :key="`y-${tick}`"
	                class="absolute right-2 text-right text-[11px] text-muted tabular-nums whitespace-nowrap"
	                :style="{ top: `${yForValue(tick)}px`, transform: 'translateY(-50%)' }"
	              >
	                {{ formatAxisValue(tick) }}
	              </div>
	            </div>

            <!-- Plot + x-axis labels -->
            <div ref="plotColumnEl" class="flex h-full flex-col min-w-0" :style="{ height: `${chartTotalHeight}px` }">
              <!-- Plot (scroll-linked to x-axis scroller below) -->
              <div
                class="min-w-0 overflow-hidden"
                :style="{ height: `${chartHeight}px` }"
              >
                <div class="min-w-full h-full">
                  <div
                    ref="plotEl"
                    class="w-fit min-w-full h-full flex flex-col [--bar-w:10px] sm:[--bar-w:12px] lg:[--bar-w:14px] [--plot-pad:max(12px,calc(var(--bar-w)/2))]"
                    :style="[{ '--bar-gap': `${barGapPx}px` }, plotTranslateStyle]"
                  >
                    <div class="relative h-full">
                    <!-- Gridlines -->
	                    <div
	                      v-for="tick in yTicks"
	                      :key="`grid-${tick}`"
	                      class="absolute h-px left-[var(--plot-pad)] w-7"
	                      :class="gridLineClass"
	                      :style="{ top: `${yForValue(tick)}px` }"
	                    />

                      <div
                        v-if="showGoalLine && goalLineSegments.length"
                        class="pointer-events-none absolute inset-0 z-[2] flex"
                        :class="barJustifyClass"
                      >
                        <svg
                          class="h-full overflow-visible shrink-0"
                          :width="goalLineWidthPx"
                          :height="chartHeight"
                          :viewBox="`0 0 ${goalLineWidthPx} ${chartHeight}`"
                        >
                          <template v-for="segment in goalLineSegments" :key="segment.key">
                            <line
                              :x1="segment.x1"
                              :y1="segment.y1"
                              :x2="segment.x2"
                              :y2="segment.y2"
                              stroke="var(--ui-primary)"
                              stroke-opacity="0.72"
                              stroke-width="1.5"
                              stroke-dasharray="4 4"
                              vector-effect="scaling-stroke"
                              pointer-events="none"
                            />
                          </template>
                        </svg>
                      </div>

                      <div
                        v-if="showGoalLine && goalLineSegments.length"
                        class="pointer-events-none absolute inset-0 z-20 flex"
                        :class="barJustifyClass"
                      >
                        <svg
                          class="pointer-events-none h-full overflow-visible shrink-0"
                          :width="goalLineWidthPx"
                          :height="chartHeight"
                          :viewBox="`0 0 ${goalLineWidthPx} ${chartHeight}`"
                        >
                          <template v-for="segment in goalLineSegments.filter((item) => item.hoverable)" :key="`${segment.key}-hover`">
                            <line
                              :x1="segment.x1"
                              :y1="segment.y1"
                              :x2="segment.x2"
                              :y2="segment.y2"
                              stroke="transparent"
                              stroke-width="20"
                              vector-effect="non-scaling-stroke"
                              pointer-events="stroke"
                              class="pointer-events-auto cursor-default"
                              @mouseenter="hoveredGoalLineKey = segment.key"
                              @mouseleave="hoveredGoalLineKey = null"
                            />
                          </template>
                        </svg>
                      </div>

                      <div
                        v-if="showGoalLine && hoveredGoalLineSegment && goalTooltipStyle"
                        class="pointer-events-none absolute z-30 -translate-x-1/2"
                        :style="goalTooltipStyle"
                      >
                        <div class="rounded-md bg-primary px-2 py-1.5 text-xs font-medium tabular-nums text-inverted shadow-lg whitespace-nowrap">
                          Goal: {{ hoveredGoalLineSegment.tooltipText }}
                        </div>
                      </div>

                      <div
                        v-if="hoveredBarValueText && hoveredBarValueStyle"
                        class="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-full -mt-1"
                        :style="hoveredBarValueStyle"
                      >
                        <div class="rounded-xs border border-default/50 bg-default px-1.5 h-5 flex items-center justify-center text-[11px] text-center text-default whitespace-nowrap shadow-sm">
                          <span class="relative -top-px">{{ hoveredBarValueText }}</span>
                        </div>
                      </div>

	                    <div class="relative z-10 h-full flex items-end">
	                      <div class="w-full flex items-end" :class="barJustifyClass">
	                        <div ref="plotTrackGridEl" class="grid grid-flow-col auto-cols-[var(--bar-w)] gap-[var(--bar-gap)] items-end h-full pl-[var(--plot-pad)] pr-[var(--plot-pad)] w-fit">
	                          <div
	                            v-for="(bar, i) in bars"
	                            :key="`${bar.start}-${bar.end}`"
	                            class="w-[var(--bar-w)] min-w-[var(--bar-w)] max-w-[var(--bar-w)] shrink-0"
	                          >
                            <div
                              class="relative w-full h-full flex items-end"
                              @mouseenter="onBarEnter(i, $event)"
                              @mouseleave="onBarLeave()"
                            >
                              <div
                                class="rounded-t-xs w-full"
                                :class="barClass(bar.color)"
                                :style="{ height: `${barHeight(bar.actual)}px` }"
                              />
                              <div
                                v-if="bar.actual > yMax"
                                class="absolute -top-1 left-1/2 h-1 w-2 -translate-x-1/2 rounded-sm bg-default/60"
                                title="Value capped"
                              />
                            </div>
	                          </div>
	                        </div>
	                      </div>
	                    </div>
	                  </div>
                  </div>
                </div>
              </div>

              <!-- X axis labels + scrollbar -->
              <div
                ref="scrollEl"
                class="web-habit-chart-scrollbar shrink-0 overflow-x-auto overflow-y-hidden"
                :style="{ height: `${X_AXIS_LABELS_PX}px` }"
              >
                <div
                  class="min-w-full h-full pt-2 pb-3"
                  :style="plotColumnWidthPx > 0 ? { minWidth: `${plotColumnWidthPx}px` } : undefined"
                >
                  <div
                    class="w-fit min-w-full h-full flex flex-col [--bar-w:10px] sm:[--bar-w:12px] lg:[--bar-w:14px] [--plot-pad:max(12px,calc(var(--bar-w)/2))]"
                    :style="{ '--bar-gap': `${barGapPx}px` }"
                  >
                    <div class="h-full flex flex-col">
                      <div>
                        <div class="w-full flex" :class="barJustifyClass">
                          <div ref="xAxisTrackGridEl" class="grid grid-flow-col auto-cols-[var(--bar-w)] gap-[var(--bar-gap)] pl-[var(--plot-pad)] pr-[var(--plot-pad)] w-fit">
                            <div
                              v-for="(bar, i) in bars"
                              :key="`x-${bar.start}-${bar.end}`"
                              class="relative h-10 w-[var(--bar-w)] min-w-[var(--bar-w)] max-w-[var(--bar-w)] shrink-0"
                            >
                              <div
                                v-if="monthBoundaries[i]"
                                class="absolute -left-[calc(var(--bar-gap)/2)] top-0 bottom-0 w-px bg-default/25"
                              />
                              <div
                                v-if="hoveredBarIndex === i && barTooltipXAxisText(bar, i)"
                                class="pointer-events-none absolute inset-x-0 top-2 flex justify-center z-30"
                              >
                                <div class="rounded-xs border border-default/50 bg-default px-1.5 h-5 flex items-center justify-center text-[11px] text-center text-default whitespace-nowrap shadow-sm">
                                  <span class="relative -top-px">{{ barTooltipXAxisText(bar, i) }}</span>
                                </div>
                              </div>
                              <div
                                class="absolute left-1/2 -translate-x-1/2 top-0 h-1 w-px"
                                :class="(xLabels[i]?.day || xLabels[i]?.month) ? 'bg-default/35' : 'bg-default/15'"
                              />
                              <div class="absolute inset-x-0 top-2 flex justify-center">
                                <span class="text-[11px] text-muted whitespace-nowrap px-0.5">
                                  {{ xLabels[i]?.day ?? '' }}
                                </span>
                              </div>
                              <div class="absolute inset-x-0 top-6 flex justify-center">
                                <span class="text-[11px] text-muted whitespace-nowrap px-0.5">
                                  {{ xLabels[i]?.month ?? '' }}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div
            class="grid items-start gap-2"
            :class="initializing ? 'opacity-0 pointer-events-none select-none' : 'opacity-100'"
            :style="axisGridStyle"
          >
            <div />
            <div />
            <div class="min-w-0 pt-3" :style="{ height: `${X_AXIS_TITLE_PX}px` }">
              <div class="relative h-full w-full">
                <div
                  class="absolute top-0 -translate-x-1/2 text-center text-xs uppercase tracking-widest whitespace-nowrap"
                  :style="xAxisTitleAnchorStyle"
                >
                  {{ axisTitles.x }}
                </div>
              </div>
            </div>
          </div>
        </div>
      </UCard>
    </template>
  </UModal>
</template>

<style scoped src="./habit-chart-mobile.css"></style>

<style>
/* Desktop chart inspection benefits from a persistent position cue. This
   deliberately opts these modal scrollers out of the app-wide transient
   scrollbar treatment without changing mobile scroll surfaces. */
.web-habit-chart-scrollbar {
  --app-scrollbar-size: 4px;
  --app-scrollbar-padding: 1px;
  --app-scrollbar-track-inset: 4px;
  scrollbar-color: var(--app-scrollbar-thumb) transparent;
}

.web-habit-chart-scrollbar::-webkit-scrollbar-thumb,
.web-habit-chart-scrollbar::-webkit-scrollbar-thumb:hover {
  border: var(--app-scrollbar-padding) solid transparent;
  border-radius: 999px;
  background: var(--app-scrollbar-thumb);
  background-clip: content-box;
}
</style>
