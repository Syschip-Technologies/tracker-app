<script setup lang="ts">
import HabitChartModal from '~/components/habits/HabitChartModal.vue';
import HabitDayModal from '~/components/habits/HabitDayModal.vue';
import DeleteHabitConfirmModal from '~/components/habits/DeleteHabitConfirmModal.vue';
import type {
  HabitCardSummary,
  HabitProgressLayout,
  HabitCardTone,
  HabitHistoryItem,
  HabitPeriodMarker,
  HabitProgressDisplay,
  HabitStatusKey,
  HabitSectionKey
} from '~/components/habits/habitCardModels';
import type { Habit, HabitEntry } from '~~/lib/domain/habits';
import { getHabitDayTileState, getHabitPeriodBounds, getHabitPeriodStatus, getHabitPeriodStackState } from '~~/lib/domain/habitProgress';
import { getHomeHabitStatusSummary } from '~~/lib/domain/homeHabits';
import { formatTimePartsSmart, formatTimeSecondsSmart, formatTimeUnitShort, formatTimeValueShort } from '~~/lib/domain/timeDisplay';
import { todayKey as makeTodayKey } from '~/utils/dates';
import { buildHabitEntryPreloadRequests } from '~/utils/habitEntryPreload';

definePageMeta({ appView: 'habits' });

const habitsApi = useHabitsApi();
const { items: habits, loading: habitsLoading } = habitsApi;
const { map: entriesMap, byDate, fetchEntries, areRangesLoaded } = useHabitEntries();
const { ensureLoaded: ensureHabitChartCacheLoaded } = useHabitChartCache();
const { openCreate, openEdit: openEditHabit } = useAddHabit();
const { removeHabit } = useHabitsManager();

const { habitsShowHistoryFooter, habitsSectionCollapse, habitsShowStreakPill, habitsUsePartialFill, weekStartsOn } = useUserPreferences();

const todayKey = computed(() => makeTodayKey());

const modalOpen = ref(false);
const modalHabit = ref<Habit | null>(null);
const modalDate = ref<string | null>(null);
const chartOpen = ref(false);
const chartHabit = ref<Habit | null>(null);
const deleteConfirmOpen = ref(false);
const deleteConfirmHabit = ref<Habit | null>(null);
const deletingId = ref<string | null>(null);
const pageMounted = ref(false);
const bootstrapped = ref(false);
const initialEntriesReady = ref(false);
const dueTodaySectionEl = ref<HTMLElement | null>(null);
const inProgressSectionEl = ref<HTMLElement | null>(null);
const completedSectionEl = ref<HTMLElement | null>(null);
const behindSectionEl = ref<HTMLElement | null>(null);
const dueTodayExpanded = useState('habits.section.due-today.expanded', () => true);
const inProgressExpanded = useState('habits.section.in-progress.expanded', () => true);
const completedExpanded = useState('habits.section.completed.expanded', () => true);
const behindExpanded = useState('habits.section.behind.expanded', () => true);

const dayFormatter = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const shortMonthFormatter = new Intl.DateTimeFormat(undefined, { month: 'short' });
const compactNumberFormatter = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const shortWeekdayFormatter = new Intl.DateTimeFormat(undefined, { weekday: 'short' });

const activeHabits = computed(() => (habits.value || []).filter((habit) => !habit.archivedAt));
const activeHabitIds = computed(() => activeHabits.value.map((habit) => habit.id));
const activeHabitsById = computed<Record<string, Habit>>(() =>
  Object.fromEntries(activeHabits.value.map((habit) => [habit.id, habit])) as Record<string, Habit>
);

// Prime chart meta/config cache in the background so opening the default 3M chart
// is instant once entries are loaded.
const chartCachePrefetched = useState<Record<string, boolean>>('habits.chart.prefetched', () => ({}));
watch(
  () => activeHabitIds.value.join('|'),
  () => {
    if (!import.meta.client) return;
    const ids = activeHabitIds.value;
    if (!ids.length) return;
    const missing = ids.filter((id) => !chartCachePrefetched.value[id]);
    if (!missing.length) return;
    chartCachePrefetched.value = {
      ...chartCachePrefetched.value,
      ...Object.fromEntries(missing.map((id) => [id, true]))
    };
    void (async () => {
      const batchSize = 8;
      for (let i = 0; i < missing.length; i += batchSize) {
        const slice = missing.slice(i, i + batchSize);
        await Promise.allSettled(slice.map((id) => ensureHabitChartCacheLoaded(id)));
      }
    })();
  },
  { immediate: true }
);

const periodOptions = computed(() => ({ weekStartsOn: weekStartsOn.value }));
const entryPreloadRequests = computed(() =>
  buildHabitEntryPreloadRequests(activeHabits.value, todayKey.value, weekStartsOn.value)
);
const entriesPrimedForHabits = computed(() => {
  if (!activeHabitIds.value.length) return true;
  return areRangesLoaded(entryPreloadRequests.value);
});

const entriesByHabit = computed<Record<string, HabitEntry[]>>(() => {
  const next: Record<string, HabitEntry[]> = {};
  for (const habit of activeHabits.value) {
    next[habit.id] = entriesMap.value[habit.id] || [];
  }
  return next;
});

const loading = computed(() => {
  if (!pageMounted.value) return true;
  if (!bootstrapped.value) return true;
  return !initialEntriesReady.value;
});

const confirmDeleting = computed(() => {
  const id = deleteConfirmHabit.value?.id;
  return !!id && deletingId.value === id;
});

const skeletonCards = Array.from({ length: 6 }, (_, index) => index);
const MAX_EXPLICIT_LOGGED_DOTS = 18;

function parseDateKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split('-').map((value) => Number.parseInt(value, 10));
  return new Date(year || 1970, (month || 1) - 1, day || 1);
}

function formatDateKey(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')
  ].join('-');
}

function addDays(dateKey: string, days: number): string {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + days);
  return formatDateKey(date);
}

function diffDays(fromKey: string, toKey: string): number {
  const from = parseDateKey(fromKey).getTime();
  const to = parseDateKey(toKey).getTime();
  return Math.round((to - from) / (24 * 60 * 60 * 1000));
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(value, 1));
}

function markerFillForUi(value: number): number {
  const clamped = clamp01(value);
  if (clamped <= 0) return 0;
  return habitsUsePartialFill.value ? clamped : 1;
}

function formatShortDate(dateKey: string, includeMonth = true): string {
  const date = parseDateKey(dateKey);
  const day = String(date.getDate());
  if (!includeMonth) return day;
  return `${day} ${shortMonthFormatter.format(date)}`;
}

function formatRangeLabel(startKey: string, endKey: string): string {
  const start = parseDateKey(startKey);
  const end = parseDateKey(endKey);
  const sameMonth = start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth();
  if (sameMonth) {
    return `${shortMonthFormatter.format(end)} ${formatShortDate(startKey, false)}-${formatShortDate(endKey, false)}`;
  }
  return `${shortMonthFormatter.format(start)} ${formatShortDate(startKey, false)} - ${shortMonthFormatter.format(end)} ${formatShortDate(endKey, false)}`;
}

function formatNumberCompact(value: number): string {
  return compactNumberFormatter.format(Number.isFinite(value) ? value : 0);
}

function hasEntryReport(entry: HabitEntry | undefined | null): boolean {
  if (!entry) return false;
  return entry.valueCount != null || entry.valueNumber != null || entry.valueParts != null;
}

function normalizeDirection(direction: unknown): 'at-least' | 'at-most' {
  const raw = String(direction || '').toLowerCase().replace(/_/g, '-').trim();
  return raw.includes('most') ? 'at-most' : 'at-least';
}

function isHabitScheduledOnDate(habit: Habit, dateKey: string): boolean {
  if (dateKey < habit.startDate) return false;
  if (habit.endDate && dateKey > habit.endDate) return false;
  return true;
}

function weekdayShortLabel(dateKey: string): string {
  const raw = shortWeekdayFormatter.format(parseDateKey(dateKey));
  if (raw.startsWith('Mo')) return 'Mo';
  if (raw.startsWith('Tu')) return 'Tu';
  if (raw.startsWith('We')) return 'We';
  if (raw.startsWith('Th')) return 'Th';
  if (raw.startsWith('Fr')) return 'Fr';
  if (raw.startsWith('Sa')) return 'Sa';
  if (raw.startsWith('Su')) return 'Su';
  return raw.slice(0, 2);
}

function formatCadenceUnit(unit: string, interval: number): string {
  const base = unit === 'week' ? 'week' : unit === 'month' ? 'month' : 'day';
  return interval === 1 ? base : `${interval} ${base}s`;
}

function formatCadenceLabel(habit: Habit): string {
  const config = habit.currentConfig;
  if (!config) return 'No current goal';

  const directionLabel = normalizeDirection(config.direction) === 'at-most' ? 'At most' : 'At least';

  if (config.trackingMode === 'boolean' && config.boolean) {
    if (config.boolean.oncePerDay && (config.boolean.count || 1) === 1 && (config.boolean.interval || 1) === 1 && config.boolean.unit === 'day') {
      return 'Daily check-in';
    }

    const count = config.boolean.count || 1;
    return `${directionLabel} ${count} ${count === 1 ? 'time' : 'times'} every ${formatCadenceUnit(config.boolean.unit, config.boolean.interval || 1)}`;
  }

  if (config.trackingMode === 'measured' && config.measured) {
    const cadence = `every ${formatCadenceUnit(config.measured.cadenceUnit, config.measured.cadenceInterval || 1)}`;

    if (config.measured.category === 'count') {
      const goal = config.measured.everyCount || 0;
      const singular = config.measured.countLabelSingular || 'time';
      const plural = config.measured.countLabelPlural || 'times';
      return `${directionLabel} ${goal} ${goal === 1 ? singular : plural} ${cadence}`;
    }

    if (config.measured.category === 'time') {
      const format = String(config.measured.timeFormat || '').toLowerCase();
      if ((format === 'minutes' || format === 'hours') && config.measured.goalValue != null) {
        return `${directionLabel} ${formatTimeValueShort(config.measured.goalValue, config.measured.goalUnit || config.measured.unit)} ${cadence}`;
      }
      if (config.measured.goalParts) {
        return `${directionLabel} ${formatTimePartsSmart(config.measured.goalParts, config.measured.timeFormat)} ${cadence}`;
      }
    }

    if (config.measured.goalValue != null) {
      const unit = config.measured.goalUnit || config.measured.unit || '';
      return `${directionLabel} ${formatNumberCompact(config.measured.goalValue)}${unit ? ` ${unit}` : ''} ${cadence}`;
    }

    return `${directionLabel} ${config.measured.category} ${cadence}`;
  }

  return 'No current goal';
}

function usesMultiDayCadence(habit: Habit): boolean {
  const config = habit.currentConfig;
  if (!config) return false;

  if (config.trackingMode === 'boolean' && config.boolean) {
    return config.boolean.unit !== 'day' || (config.boolean.interval || 1) > 1;
  }

  if (config.trackingMode === 'measured' && config.measured) {
    return config.measured.cadenceUnit !== 'day' || (config.measured.cadenceInterval || 1) > 1;
  }

  return false;
}

function formatScalarForHabit(habit: Habit, scalar: number): string {
  const config = habit.currentConfig;
  if (!config) return formatNumberCompact(scalar);

  if (config.trackingMode === 'boolean' && config.boolean) {
    const rounded = Math.max(0, Math.round(scalar));
    return `${rounded} ${rounded === 1 ? 'time' : 'times'}`;
  }

  if (config.trackingMode === 'measured' && config.measured) {
    const measured = config.measured;

    if (measured.category === 'count') {
      const rounded = Math.max(0, Math.round(scalar));
      const singular = measured.countLabelSingular || 'time';
      const plural = measured.countLabelPlural || 'times';
      return `${rounded} ${rounded === 1 ? singular : plural}`;
    }

    if (measured.category === 'time') {
      const format = String(measured.timeFormat || '').toLowerCase();
      if (format === 'minutes' || format === 'hours') {
        const unit = formatTimeUnitShort(measured.goalUnit || measured.unit || (format === 'minutes' ? 'min' : 'hr'));
        const divisor = format === 'minutes' ? 60 : 3600;
        return `${formatNumberCompact(scalar / divisor)} ${unit}`;
      }
      return formatTimeSecondsSmart(scalar, measured.timeFormat);
    }

    const unit = measured.goalUnit || measured.unit || '';
    return `${formatNumberCompact(scalar)}${unit ? ` ${unit}` : ''}`;
  }

  return formatNumberCompact(scalar);
}

function formatProgressSummary(habit: Habit, actual: number, required: number | null): string {
  if (required == null) return formatScalarForHabit(habit, actual);

  const direction = normalizeDirection(habit.currentConfig?.direction);
  if (direction === 'at-most') {
    if (actual > required) return `Over by ${formatScalarForHabit(habit, actual - required)}`;
    return `${formatScalarForHabit(habit, Math.max(required - actual, 0))} remaining`;
  }

  if (actual >= required) return `${formatScalarForHabit(habit, actual)} complete`;
  return `${formatScalarForHabit(habit, Math.max(required - actual, 0))} to go`;
}

function preferredTimeProgressUnit(
  measured: NonNullable<Habit['currentConfig']>['measured'],
  requiredSeconds: number
): 'h' | 'm' | null {
  const explicit = formatTimeUnitShort(measured?.goalUnit || measured?.unit || measured?.timeFormat || null);
  if (explicit === 'h' || explicit === 'm') return explicit;
  if (requiredSeconds >= 3600) return 'h';
  if (requiredSeconds >= 60) return 'm';
  return null;
}

function dayActualAndRequired(habit: Habit, entry: HabitEntry | undefined | null): { actual: number; required: number | null } {
  const config = habit.currentConfig;
  if (!config) return { actual: 0, required: null };

  if (config.trackingMode === 'boolean' && config.boolean) {
    const direction = normalizeDirection(config.direction);
    const isDailySingleCheckAvoid =
      direction === 'at-most'
      && Boolean(config.boolean.oncePerDay)
      && (config.boolean.unit || 'day') === 'day'
      && (config.boolean.interval || 1) === 1
      && (config.boolean.count || 1) === 1;

    return {
      actual: entry?.valueCount ?? 0,
      required: isDailySingleCheckAvoid ? 0 : (config.boolean.count || 1)
    };
  }

  if (config.trackingMode === 'measured' && config.measured) {
    if (config.measured.category === 'count') {
      return {
        actual: entry?.valueCount ?? 0,
        required: config.measured.everyCount ?? null
      };
    }

    if (config.measured.category === 'time') {
      const format = String(config.measured.timeFormat || '').toLowerCase();
      const actual = (() => {
        if (!entry) return 0;
        if (format === 'minutes') return (entry.valueNumber ?? 0) * 60;
        if (format === 'hours') return (entry.valueNumber ?? 0) * 3600;
        if (entry.valueParts) {
          const hh = Number(entry.valueParts.hh ?? 0);
          const mm = Number(entry.valueParts.mm ?? 0);
          const ss = Number(entry.valueParts.ss ?? 0);
          return hh * 3600 + mm * 60 + ss;
        }
        return entry.valueNumber ?? 0;
      })();

      const required = (() => {
        if (format === 'minutes') return (config.measured?.goalValue ?? 0) * 60;
        if (format === 'hours') return (config.measured?.goalValue ?? 0) * 3600;
        if (config.measured?.goalParts) {
          const hh = Number(config.measured.goalParts.hh ?? 0);
          const mm = Number(config.measured.goalParts.mm ?? 0);
          const ss = Number(config.measured.goalParts.ss ?? 0);
          return hh * 3600 + mm * 60 + ss;
        }
        return config.measured?.goalValue ?? null;
      })();

      return { actual, required };
    }

    return {
      actual: entry?.valueNumber ?? 0,
      required: config.measured.goalValue ?? null
    };
  }

  return { actual: 0, required: null };
}

function compactProgressSummaryForHabit(habit: Habit, actual: number, required: number | null): string {
  const measured = habit.currentConfig?.trackingMode === 'measured' ? habit.currentConfig.measured : null;
  if (measured?.category === 'time' && required != null) {
    const preferredUnit = preferredTimeProgressUnit(measured, required);
    if (preferredUnit) {
      const divisor = preferredUnit === 'm' ? 60 : 3600;
      return `${formatNumberCompact(actual / divisor)}/${formatNumberCompact(required / divisor)}${preferredUnit}`;
    }
  }

  const actualToken = compactValueTokenForHabit(habit, actual);
  const actualLabel = `${actualToken.text}${required == null && actualToken.hint ? actualToken.hint : ''}`;
  if (required == null) return actualLabel;

  const requiredToken = compactValueTokenForHabit(habit, required);
  const requiredLabel = `${requiredToken.text}${requiredToken.hint ?? ''}`;
  if (!requiredLabel) return actualLabel;
  return `${actualToken.text}/${requiredLabel}`;
}

function historySummaryForDay(habit: Habit, dateKey: string, entry: HabitEntry | undefined | null): { title: string; detail: string } {
  const { actual, required } = dayActualAndRequired(habit, entry);
  return {
    title: dayFormatter.format(parseDateKey(dateKey)),
    detail: compactProgressSummaryForHabit(habit, actual, required)
  };
}

function historySummaryForPeriod(habit: Habit, start: string, end: string, actual: number, required: number | null): { title: string; detail: string } {
  return {
    title: formatRangeLabel(start, end),
    detail: compactProgressSummaryForHabit(habit, actual, required)
  };
}

function isSingleCheckHabit(habit: Habit): boolean {
  const config = habit.currentConfig;
  return Boolean(
    config?.trackingMode === 'boolean'
    && config.boolean
    && config.boolean.unit === 'day'
    && (config.boolean.interval || 1) === 1
    && (config.boolean.count || 1) === 1
    && config.boolean.oncePerDay
  );
}

function isBinaryGoalHabit(habit: Habit): boolean {
  const config = habit.currentConfig;
  return Boolean(config?.trackingMode === 'boolean' && config.boolean?.oncePerDay && (config.boolean.count || 1) === 1);
}

function isCountStyleHabit(habit: Habit): boolean {
  const config = habit.currentConfig;
  if (!config) return false;
  if (config.trackingMode === 'measured') {
    return config.measured?.category === 'count';
  }
  if (config.trackingMode === 'boolean' && config.boolean) {
    return !isBinaryGoalHabit(habit);
  }
  return false;
}

function getPeriodDecisionState(
  habit: Habit,
  status: ReturnType<typeof getHabitPeriodStatus>
): {
  successDecided: boolean;
  failureDecided: boolean;
  undecided: boolean;
} {
  const direction = normalizeDirection(habit.currentConfig?.direction);
  const windowClosed = status.end < todayKey.value;

  if (status.required == null) {
    return {
      successDecided: false,
      failureDecided: false,
      undecided: true
    };
  }

  if (direction === 'at-most') {
    const failureDecided = status.actual > status.required;
    const successDecided = !failureDecided
      && windowClosed
      && (habit.missedEntryMode !== 'neutral' || status.hasReports);
    return {
      successDecided,
      failureDecided,
      undecided: !successDecided && !failureDecided
    };
  }

  const successDecided = status.actual >= status.required;
  const failureDecided = !successDecided
    && windowClosed
    && (habit.missedEntryMode !== 'neutral' || status.hasReports);
  return {
    successDecided,
    failureDecided,
    undecided: !successDecided && !failureDecided
  };
}

function compactValueTokenForHabit(habit: Habit, value: number): { text: string; hint: string | null } {
  const config = habit.currentConfig;
  if (!config) {
    return { text: formatNumberCompact(value), hint: null };
  }

  if (config.trackingMode === 'boolean' && config.boolean) {
    return { text: String(Math.max(0, Math.round(value))), hint: null };
  }

  if (config.trackingMode === 'measured' && config.measured) {
    const measured = config.measured;

    if (measured.category === 'time') {
      const preferredUnit = formatTimeUnitShort(measured.goalUnit || measured.unit || measured.timeFormat || null);
      if (preferredUnit === 'm' || preferredUnit === 'h') {
        const divisor = preferredUnit === 'm' ? 60 : 3600;
        return {
          text: formatNumberCompact(value / divisor),
          hint: preferredUnit
        };
      }

      return {
        text: formatTimeSecondsSmart(value, measured.timeFormat),
        hint: null
      };
    }

    if (measured.category === 'count') {
      return { text: String(Math.max(0, Math.round(value))), hint: null };
    }

    return {
      text: formatNumberCompact(value),
      hint: measured.goalUnit || measured.unit || null
    };
  }

  return { text: formatNumberCompact(value), hint: null };
}

function ringDisplayForHabit(
  habit: Habit,
  actual: number,
  required: number | null,
  decision: ReturnType<typeof getPeriodDecisionState>,
  hasReports: boolean
) {
  const direction = normalizeDirection(habit.currentConfig?.direction);
  const singleCheckResolvedSuccess = isSingleCheckHabit(habit)
    && hasReports
    && required != null
    && (
      (direction === 'at-most' && actual <= required)
      || (direction !== 'at-most' && actual >= required)
    );

  if (singleCheckResolvedSuccess) {
    return {
      centerText: null,
      centerHint: null,
      showCheck: true,
      textTone: 'success' as const
    };
  }

  const textTone: HabitCardTone | undefined = decision.successDecided
    ? 'success'
    : decision.failureDecided
      ? 'error'
      : undefined;

  if (isSingleCheckHabit(habit) && required != null) {
    return {
      centerText: '-',
      centerHint: null,
      showCheck: false,
      textTone
    };
  }

  if (required == null) {
    const token = compactValueTokenForHabit(habit, actual);
    return {
      centerText: token.text,
      centerHint: token.hint,
      showCheck: false,
      textTone
    };
  }

  const measured = habit.currentConfig?.trackingMode === 'measured' ? habit.currentConfig.measured : null;
  if (measured?.category === 'time') {
    const preferredUnit = preferredTimeProgressUnit(measured, required);
    if (preferredUnit) {
      const divisor = preferredUnit === 'm' ? 60 : 3600;
      return {
        centerText: `${formatNumberCompact(actual / divisor)}/`,
        centerHint: `${formatNumberCompact(required / divisor)}${preferredUnit}`,
        showCheck: false,
        textTone
      };
    }
  }

  const actualToken = compactValueTokenForHabit(habit, actual);
  const requiredToken = compactValueTokenForHabit(habit, required);
  const requiredLabel = `${requiredToken.text}${requiredToken.hint ?? ''}`;

  return {
    centerText: requiredToken.hint ? `${actualToken.text}/` : `${actualToken.text}/${requiredToken.text}`,
    centerHint: requiredToken.hint ? requiredLabel : null,
    showCheck: false,
    textTone
  };
}

function markerVisualForDay(
  habit: Habit,
  dateKey: string,
  periodStatus: ReturnType<typeof getHabitPeriodStatus>
): HabitPeriodMarker {
  const entry = byDate.value[dateKey]?.[habit.id];
  const hasReport = hasEntryReport(entry);
  const direction = normalizeDirection(habit.currentConfig?.direction);
  const currentBounds = getHabitPeriodBounds(habit, todayKey.value, periodOptions.value);
  const canBackfillCurrentCadenceWindow =
    usesMultiDayCadence(habit)
    && direction === 'at-most'
    && dateKey < habit.startDate
    && dateKey >= currentBounds.start
    && dateKey <= todayKey.value;
  const isInactive = (!canBackfillCurrentCadenceWindow && dateKey < habit.startDate) || !!(habit.endDate && dateKey > habit.endDate);
  const isFuture = dateKey > todayKey.value;
  const { actual, required } = dayActualAndRequired(habit, entry);
  const decision = getPeriodDecisionState(habit, periodStatus);

  let fill = 0;
  let overFill = 0;
  let tone: HabitCardTone = 'neutral';
  const isPastDay = dateKey < todayKey.value;
  const isTodayDay = dateKey === todayKey.value;
  const outcomeCollapsed = decision.successDecided || decision.failureDecided;

  if (!isInactive && !isFuture) {
    if (direction === 'at-least' && isCountStyleHabit(habit)) {
      if (actual > 0) {
        fill = markerFillForUi(1);
        tone = 'success';
      } else {
        fill = 0;
        tone = decision.successDecided
          ? 'success'
          : (decision.failureDecided ? 'error' : 'neutral');
      }
    } else if (periodStatus.required != null && periodStatus.required > 0) {
      const ratio = actual / periodStatus.required;
      fill = markerFillForUi(ratio);

      if (direction === 'at-most') {
        if (hasReport && actual <= 0) {
          // Explicit "not done" report for avoid goals should show a solid success fill.
          fill = markerFillForUi(1);
          tone = 'success';
        } else if (decision.failureDecided) {
          tone = 'error';
        } else if (decision.successDecided) {
          tone = 'success';
        } else if (hasReport) {
          tone = actual > 0 ? 'warning' : 'success';
        } else {
          tone = 'neutral';
        }
      } else {
        if (decision.successDecided) {
          tone = 'success';
        } else if (decision.failureDecided) {
          tone = actual > 0 ? 'warning' : 'error';
        } else if (actual > 0) {
          tone = 'warning';
        } else {
          tone = 'neutral';
        }
        overFill = decision.successDecided && ratio > 1 ? markerFillForUi(ratio - 1) : 0;
      }
    } else {
      const dayState = getHabitDayTileState(habit, entry, dateKey, todayKey.value);
      fill = markerFillForUi(dayState.fill ?? 0);
      tone = dayState.color;
    }

    const noProgressOrFill = actual <= 0 && fill <= 0;
    if (outcomeCollapsed && noProgressOrFill) {
      if (isPastDay) {
        tone = decision.successDecided ? 'success' : 'error';
      } else if (isTodayDay) {
        tone = 'neutral';
      }
    }
  }

  return {
    key: dateKey,
    label: weekdayShortLabel(dateKey),
    dateLabel: String(parseDateKey(dateKey).getDate()),
    tooltip: isInactive ? 'Outside schedule' : compactProgressSummaryForHabit(habit, actual, required),
    tone,
    fill,
    overFill,
    isToday: dateKey === todayKey.value,
    isFuture,
    isInactive
  };
}

function buildPeriodMarkers(
  habit: Habit,
  start: string,
  end: string,
  periodStatus: ReturnType<typeof getHabitPeriodStatus>
): HabitPeriodMarker[] {
  const markers: HabitPeriodMarker[] = [];
  const totalDays = diffDays(start, end) + 1;

  for (let offset = 0; offset < totalDays; offset += 1) {
    markers.push(markerVisualForDay(habit, addDays(start, offset), periodStatus));
  }

  return markers;
}

function historyPeriodLabelForCount(habit: Habit, count: number): string {
  const config = habit.currentConfig;
  const safeCount = Math.max(1, count);
  if (!config) return `Last ${safeCount} ${safeCount === 1 ? 'period' : 'periods'}`;

  if (config.trackingMode === 'boolean' && config.boolean) {
    if (config.boolean.unit === 'day' && (config.boolean.interval || 1) === 1) return `Last ${safeCount} ${safeCount === 1 ? 'day' : 'days'}`;
    if (config.boolean.unit === 'week' && (config.boolean.interval || 1) === 1) return `Last ${safeCount} ${safeCount === 1 ? 'week' : 'weeks'}`;
    if (config.boolean.unit === 'month' && (config.boolean.interval || 1) === 1) return `Last ${safeCount} ${safeCount === 1 ? 'month' : 'months'}`;
  }

  if (config.trackingMode === 'measured' && config.measured) {
    if (config.measured.cadenceUnit === 'day' && (config.measured.cadenceInterval || 1) === 1) return `Last ${safeCount} ${safeCount === 1 ? 'day' : 'days'}`;
    if (config.measured.cadenceUnit === 'week' && (config.measured.cadenceInterval || 1) === 1) return `Last ${safeCount} ${safeCount === 1 ? 'week' : 'weeks'}`;
    if (config.measured.cadenceUnit === 'month' && (config.measured.cadenceInterval || 1) === 1) return `Last ${safeCount} ${safeCount === 1 ? 'month' : 'months'}`;
  }

  return `Last ${safeCount} ${safeCount === 1 ? 'period' : 'periods'}`;
}

function buildSingleDayHistory(habit: Habit): HabitHistoryItem[] {
  const items: HabitHistoryItem[] = [];
  const entries = entriesByHabit.value[habit.id] || [];
  const currentStatus = getHabitPeriodStatus(habit, entries, todayKey.value, periodOptions.value);
  const currentDecision = getPeriodDecisionState(habit, currentStatus);
  const historyStart = todayKey.value < habit.startDate ? todayKey.value : (addDays(todayKey.value, -9) > habit.startDate ? addDays(todayKey.value, -9) : habit.startDate);
  const visibleDays = diffDays(historyStart, todayKey.value);

  for (let offset = visibleDays; offset >= 0; offset -= 1) {
    const dateKey = addDays(todayKey.value, -offset);
    const status = getHabitPeriodStatus(habit, entries, dateKey, periodOptions.value);
    const marker = markerVisualForDay(habit, dateKey, status);
    const isCurrent = marker.isToday;
    const tone = isCurrent
      ? (currentDecision.successDecided ? 'success' : currentDecision.failureDecided ? 'error' : 'neutral')
      : (marker.tone === 'warning' ? 'error' : marker.tone);
    const tooltip = marker.isInactive
      ? { title: dayFormatter.format(parseDateKey(dateKey)), detail: 'Outside schedule' }
      : historySummaryForDay(habit, dateKey, byDate.value[dateKey]?.[habit.id]);

    items.push({
      key: dateKey,
      label: dayFormatter.format(parseDateKey(dateKey)),
      tooltipTitle: tooltip.title,
      tooltipDetail: tooltip.detail,
      tone,
      progress: progressDisplayForDate(habit, dateKey),
      isCurrent,
      isUndecided: isCurrent && currentDecision.undecided,
      isPassed: tone === 'success',
      isInactive: marker.isInactive
    });
  }

  return items;
}

function buildMultiDayHistory(habit: Habit, entries: HabitEntry[]): HabitHistoryItem[] {
  const items: HabitHistoryItem[] = [];
  const currentBounds = getHabitPeriodBounds(habit, todayKey.value, periodOptions.value);
  let cursor = addDays(currentBounds.start, -1);
  const completedPeriods: Array<{ start: string; end: string }> = [];

  while (cursor >= habit.startDate && completedPeriods.length < 9) {
    const bounds = getHabitPeriodBounds(habit, cursor, periodOptions.value);
    completedPeriods.unshift(bounds);
    cursor = addDays(bounds.start, -1);
  }

  for (const bounds of completedPeriods) {
    const status = getHabitPeriodStatus(habit, entries, bounds.end, periodOptions.value);
    const visual = getHabitPeriodStackState(habit, entries, bounds.end, todayKey.value, periodOptions.value);
    const tone = visual.color === 'warning' ? 'error' : visual.color;
    const tooltip = historySummaryForPeriod(habit, bounds.start, bounds.end, status.actual, status.required);

    items.push({
      key: `${bounds.start}:${bounds.end}`,
      label: formatRangeLabel(bounds.start, bounds.end),
      tooltipTitle: tooltip.title,
      tooltipDetail: tooltip.detail,
      tone,
      progress: progressDisplayForDate(habit, bounds.end),
      isCurrent: false,
      isPassed: tone === 'success'
    });
  }

  const currentStatus = getHabitPeriodStatus(habit, entries, todayKey.value, periodOptions.value);
  const currentDecision = getPeriodDecisionState(habit, currentStatus);
  const currentTooltip = historySummaryForPeriod(habit, currentBounds.start, currentBounds.end, currentStatus.actual, currentStatus.required);

  items.push({
    key: `current:${currentBounds.start}:${currentBounds.end}`,
    label: formatRangeLabel(currentBounds.start, currentBounds.end),
    tooltipTitle: currentTooltip.title,
    tooltipDetail: currentTooltip.detail,
    tone: currentDecision.successDecided ? 'success' : currentDecision.failureDecided ? 'error' : 'neutral',
    progress: progressDisplayForDate(habit, todayKey.value),
    isCurrent: true,
    isUndecided: currentDecision.undecided,
    isPassed: currentDecision.successDecided
  });

  return items;
}

function buildHistory(habit: Habit, entries: HabitEntry[]): HabitHistoryItem[] {
  return usesMultiDayCadence(habit) ? buildMultiDayHistory(habit, entries) : buildSingleDayHistory(habit);
}

function cadencePeriodOutcome(
  habit: Habit,
  entries: HabitEntry[],
  periodEnd: string
): 'success' | 'fail' | 'unresolved' {
  const status = getHabitPeriodStatus(habit, entries, periodEnd, periodOptions.value);
  if (status.required == null) return 'unresolved';
  if (habit.missedEntryMode === 'neutral' && !status.hasReports) return 'unresolved';

  const direction = normalizeDirection(habit.currentConfig?.direction);
  const isStrictPast = status.end < todayKey.value;

  if (direction === 'at-most') {
    if (status.actual > status.required) return 'fail';
    if (isStrictPast) return 'success';
    return 'unresolved';
  }

  if (status.actual >= status.required) return 'success';
  if (isStrictPast) return 'fail';
  return 'unresolved';
}

function cadenceGoalStreakForHabit(habit: Habit): number {
  const entries = entriesByHabit.value[habit.id] || [];
  const seen = new Set<string>();
  let cursor = todayKey.value;
  let streak = 0;
  let skippingUnresolvedTail = true;

  for (let guard = 0; guard < 365; guard += 1) {
    if (cursor < habit.startDate) break;
    const bounds = getHabitPeriodBounds(habit, cursor, periodOptions.value);
    const key = `${bounds.start}:${bounds.end}`;
    if (seen.has(key)) break;
    seen.add(key);

    const outcome = cadencePeriodOutcome(habit, entries, bounds.end);
    if (skippingUnresolvedTail && outcome === 'unresolved') {
      cursor = addDays(bounds.start, -1);
      continue;
    }
    skippingUnresolvedTail = false;
    if (outcome !== 'success') break;
    streak += 1;
    cursor = addDays(bounds.start, -1);
  }

  return streak;
}

function windowStreakForHabit(habit: Habit): number {
  const entries = entriesByHabit.value[habit.id] || [];
  let cursor = todayKey.value;
  let streak = 0;
  const direction = normalizeDirection(habit.currentConfig?.direction);

  for (let guard = 0; guard < 3650; guard += 1) {
    if (cursor < habit.startDate) break;
    const entry = byDate.value[cursor]?.[habit.id];
    const hasReport = hasEntryReport(entry);
    const status = getHabitPeriodStatus(habit, entries, cursor, periodOptions.value);

    if (!hasReport) {
      if (cursor === todayKey.value) {
        cursor = addDays(cursor, -1);
        continue;
      }
      if (direction === 'at-most' && status.required === 0) {
        streak += 1;
        cursor = addDays(cursor, -1);
        continue;
      }
      break;
    }

    const dayState = getHabitDayTileState(habit, entry, cursor, todayKey.value);
    if (dayState.color !== 'success') break;

    streak += 1;
    cursor = addDays(cursor, -1);
  }

  return streak;
}

function streakForHabit(habit: Habit): number {
  if (usesMultiDayCadence(habit)) return cadenceGoalStreakForHabit(habit);
  return windowStreakForHabit(habit);
}

function progressLayoutFor(start: string, end: string): HabitProgressLayout {
  const totalDays = diffDays(start, end) + 1;
  if (totalDays === 1) return 'single-day';
  return 'day-tiles';
}

function progressDisplayForPeriod(
  habit: Habit,
  actual: number,
  required: number | null,
  start: string,
  end: string,
  decision: ReturnType<typeof getPeriodDecisionState>,
  hasReports = false
): HabitProgressDisplay {
  const direction = normalizeDirection(habit.currentConfig?.direction);
  const baseRatio = required && required > 0 ? actual / required : 0;
  const layout = progressLayoutFor(start, end);
  const periodStatus = {
    start,
    end,
    actual,
    required,
    satisfied: decision.successDecided ? true : decision.failureDecided ? false : null
  } as ReturnType<typeof getHabitPeriodStatus>;
  const markers = layout === 'single-day' ? [] : buildPeriodMarkers(habit, start, end, periodStatus);

  let tone: HabitCardTone = 'neutral';
  let ratio = 0;
  let overRatio = 0;
  let isOverLimit = false;

  if (required == null || required <= 0) {
    tone = actual > 0 ? 'success' : 'neutral';
    ratio = actual > 0 ? 1 : 0;
  } else if (direction === 'at-most') {
    if (decision.failureDecided) {
      tone = 'error';
      ratio = 1;
      isOverLimit = true;
    } else {
      ratio = clamp01(baseRatio);
      tone = ratio > 0
        ? (decision.successDecided ? 'success' : 'warning')
        : 'neutral';
    }
  } else {
    ratio = clamp01(baseRatio);
    if (decision.successDecided) {
      tone = 'success';
      overRatio = clamp01(baseRatio - 1);
    } else if (decision.failureDecided) {
      tone = 'error';
    } else if (actual > 0) {
      tone = 'warning';
    }
  }

  const singleCheckAvoidSuccess = isSingleCheckHabit(habit)
    && hasReports
    && direction === 'at-most'
    && required != null
    && actual <= required;

  if (singleCheckAvoidSuccess) {
    tone = 'success';
    ratio = 1;
    overRatio = 0;
    isOverLimit = false;
  }

  const ringDisplay = ringDisplayForHabit(habit, actual, required, decision, hasReports);

  return {
    layout,
    rangeLabel: formatRangeLabel(start, end),
    summaryLabel: formatProgressSummary(habit, actual, required),
    ring: {
      centerText: ringDisplay.centerText,
      centerHint: ringDisplay.centerHint,
      showCheck: ringDisplay.showCheck,
      textTone: ringDisplay.textTone,
      ratio,
      overRatio,
      tone,
      excessTone: direction === 'at-least' ? 'success' : 'error',
      isOverLimit
    },
    markers
  };
}

function progressDisplayForDate(habit: Habit, referenceDate: string): HabitProgressDisplay {
  const entries = entriesByHabit.value[habit.id] || [];
  const status = getHabitPeriodStatus(habit, entries, referenceDate, periodOptions.value);
  const decision = getPeriodDecisionState(habit, status);
  return progressDisplayForPeriod(habit, status.actual, status.required, status.start, status.end, decision, status.hasReports);
}

type HabitClassification = {
  key: HabitStatusKey;
  label: string;
  tone: HabitCardTone;
  sortRank: number;
  needsAttention: boolean;
  sectionKey: HabitSectionKey;
  sectionLabel: string;
  sectionTone: HabitCardTone;
  surfaceTone: HabitCardTone;
};

function classifyHabit(
  habit: Habit,
  entries: HabitEntry[],
  currentStatus: ReturnType<typeof getHabitPeriodStatus>,
  progress: HabitProgressDisplay
): HabitClassification {
  const currentBounds = getHabitPeriodBounds(habit, todayKey.value, periodOptions.value);
  const isDaily = currentBounds.start === currentBounds.end;
  const todayEntry = byDate.value[todayKey.value]?.[habit.id];
  const direction = normalizeDirection(habit.currentConfig?.direction);
  const hasTodayReport = hasEntryReport(todayEntry);
  const decision = getPeriodDecisionState(habit, currentStatus);
  const dueToday = (
    isHabitScheduledOnDate(habit, todayKey.value)
    && direction !== 'at-most'
    && currentStatus.end === todayKey.value
    && !decision.successDecided
    && !decision.failureDecided
  );

  const makeClassification = (
    key: HabitStatusKey,
    label: string,
    tone: HabitCardTone,
    sectionKey: HabitSectionKey,
    sectionLabel: string,
    sectionTone: HabitCardTone
  ): HabitClassification => ({
    key,
    label,
    tone,
    sortRank: sectionKey === 'due-today' ? 0 : sectionKey === 'in-progress' ? 1 : sectionKey === 'completed' ? 2 : 3,
    needsAttention: sectionKey === 'due-today' || sectionKey === 'behind',
    sectionKey,
    sectionLabel,
    sectionTone,
    surfaceTone: sectionKey === 'completed' ? 'success' : sectionKey === 'behind' ? 'error' : sectionKey === 'due-today' ? 'warning' : 'neutral'
  });

  if (direction === 'at-most') {
    if (progress.ring.isOverLimit) {
      return makeClassification('behind-goal', 'Over limit', 'error', 'behind', 'Behind', 'error');
    }

    if (decision.successDecided) {
      return makeClassification('completed', 'Completed', 'success', 'completed', 'Completed', 'success');
    }

    if (currentStatus.actual > 0) {
      return makeClassification('at-risk', 'In progress', 'neutral', 'in-progress', 'In Progress', 'neutral');
    }

    return makeClassification('under-cap', 'No entries', 'neutral', 'in-progress', 'In Progress', 'neutral');
  }

  if (decision.failureDecided) {
    return makeClassification('behind-goal', 'Goal missed', 'error', 'behind', 'Behind', 'error');
  }

  if (decision.successDecided) {
    return makeClassification('completed', 'Completed', 'success', 'completed', 'Completed', 'success');
  }

  if (dueToday) {
    if (currentStatus.actual > 0) {
      return makeClassification('at-risk', 'Due today', 'warning', 'due-today', 'Due Today', 'warning');
    }
    return makeClassification('not-logged-today', 'Due today', 'warning', 'due-today', 'Due Today', 'warning');
  }

  if (currentStatus.actual > 0) {
    return makeClassification('at-risk', 'In progress', 'neutral', 'in-progress', 'In Progress', 'neutral');
  }

  if (isDaily && !hasTodayReport) {
    return makeClassification('not-logged-today', 'No entries', 'neutral', 'in-progress', 'In Progress', 'neutral');
  }

  return makeClassification('open-period', 'No entries', 'neutral', 'in-progress', 'In Progress', 'neutral');
}

function buildHabitCard(habit: Habit): HabitCardSummary {
  const entries = entriesByHabit.value[habit.id] || [];
  const currentStatus = getHabitPeriodStatus(habit, entries, todayKey.value, periodOptions.value);
  const currentDecision = getPeriodDecisionState(habit, currentStatus);
  const progress = progressDisplayForPeriod(
    habit,
    currentStatus.actual,
    currentStatus.required,
    currentStatus.start,
    currentStatus.end,
    currentDecision,
    currentStatus.hasReports
  );
  const classification = getHomeHabitStatusSummary(habit, entries, todayKey.value, periodOptions.value);
  // Give "Due today" a visible progress accent even at 0 progress.
  if (classification.bucket === 'due-today' && progress.ring.tone === 'neutral') {
    progress.ring.tone = 'warning';
  }
  const historyItems = buildHistory(habit, entries);
  const historyEmpty = historyItems.length === 1 && !!historyItems[0]?.isUndecided;
  const historySuccessCount = historyItems.filter((item) => item.tone === 'success').length;
  const historyVisibleCount = historyItems.length;

  return {
    habit,
    title: habit.title,
    description: habit.description ?? null,
    cadenceLabel: formatCadenceLabel(habit),
    streak: classification.streak,
    streakTone: classification.streak > 0 ? 'warning' : 'neutral',
    outlineTone: classification.sectionKey === 'completed' ? 'success' : classification.sectionKey === 'due-today' ? 'warning' : classification.sectionKey === 'behind' ? 'error' : 'neutral',
    statusKey: classification.statusKey,
    statusLabel: classification.statusLabel,
    statusTone: classification.statusTone,
    sortRank: classification.sortRank,
    needsAttention: classification.needsAttention,
    sectionKey: classification.bucket,
    sectionLabel: classification.sectionLabel,
    sectionTone: classification.sectionTone,
    surfaceTone: classification.surfaceTone,
    isBinaryGoal: classification.isBinaryGoal,
    progress,
    historyLabel: 'History',
    historyCountLabel: historyEmpty ? 'No history' : `${historySuccessCount}/${historyVisibleCount}`,
    historyPeriodLabel: historyEmpty ? '' : historyPeriodLabelForCount(habit, historyVisibleCount),
    historyEmpty,
    historyItems,
    primaryActionLabel: 'Log today'
  };
}

const cards = computed(() => {
  return activeHabits.value.map((habit) => buildHabitCard(habit));
});

const dueTodayCards = computed(() => cards.value.filter((card) => card.sectionKey === 'due-today'));
const inProgressCards = computed(() => cards.value.filter((card) => card.sectionKey === 'in-progress'));
const completedCards = computed(() => cards.value.filter((card) => card.sectionKey === 'completed'));
const behindCards = computed(() => cards.value.filter((card) => card.sectionKey === 'behind'));
const flatCards = computed(() => cards.value);

const sectionCards = computed(() => ([
  { key: 'due-today' as const, title: 'Due Today', tone: 'warning' as const, cards: dueTodayCards.value },
  { key: 'in-progress' as const, title: 'In Progress', tone: 'neutral' as const, cards: inProgressCards.value },
  { key: 'completed' as const, title: 'Completed', tone: 'success' as const, cards: completedCards.value },
  { key: 'behind' as const, title: 'Behind', tone: 'error' as const, cards: behindCards.value }
]).filter((section) => section.cards.length));
const bannerPills = computed(() => ([
  { key: 'due-today' as const, title: 'Due today', tone: 'warning' as const, count: dueTodayCards.value.length },
  { key: 'in-progress' as const, title: 'In Progress', tone: 'neutral' as const, count: inProgressCards.value.length },
  { key: 'completed' as const, title: 'Completed', tone: 'success' as const, count: completedCards.value.length },
  { key: 'behind' as const, title: 'Behind', tone: 'error' as const, count: behindCards.value.length }
]));

const habitsScheduledToday = computed(() => activeHabits.value.filter((habit) => isHabitScheduledOnDate(habit, todayKey.value)));
const loggedTodayStatuses = computed(() => habitsScheduledToday.value.map((habit) => ({
  habitId: habit.id,
  logged: hasEntryReport(byDate.value[todayKey.value]?.[habit.id])
})));
const loggedTodayCount = computed(() => loggedTodayStatuses.value.filter((item) => item.logged).length);
const loggedTodayTotal = computed(() => loggedTodayStatuses.value.length);
const loggedTodayDots = computed(() => {
  const total = loggedTodayTotal.value;
  const filled = loggedTodayCount.value;
  return Array.from({ length: total }, (_, index) => index < filled);
});
const loggedTodayPercent = computed(() => {
  if (!loggedTodayTotal.value) return 0;
  return Math.floor((loggedTodayCount.value / loggedTodayTotal.value) * 100);
});
const useLoggedTodayFallback = computed(() => loggedTodayTotal.value > MAX_EXPLICIT_LOGGED_DOTS);
const loggedTodayPercentageDots = computed(() => Math.max(0, Math.min(10, Math.floor(loggedTodayPercent.value / 10))));

const sectionEnabled = computed(() => habitsSectionCollapse.value);
const expandedBySection = {
  'due-today': dueTodayExpanded,
  'in-progress': inProgressExpanded,
  completed: completedExpanded,
  behind: behindExpanded
} as const;

function bannerToneClass(tone: HabitCardTone): string {
  if (tone === 'success') {
    return 'border-transparent bg-[var(--habit-glass-success-bg)] text-[var(--habit-mark-success)]';
  }
  if (tone === 'warning') {
    return 'border-transparent bg-[var(--habit-pill-warning-bg)] text-[var(--ui-text)]';
  }
  if (tone === 'error') {
    return 'border-transparent bg-[var(--journal-red-bg)] text-[var(--ui-text)]';
  }
  return 'border-[color:var(--habit-glass-neutral-border)] bg-[var(--habit-glass-neutral-bg)] text-muted';
}

function sectionHeaderClass(tone: HabitCardTone): string {
  if (tone === 'success') {
    return 'text-[var(--habit-mark-success)]';
  }
  if (tone === 'warning') {
    return 'text-[var(--habit-mark-warning)]';
  }
  if (tone === 'error') {
    return 'text-[var(--habit-mark-error)]';
  }
  return 'text-muted';
}

function sectionAccentClass(tone: HabitCardTone): string {
  if (tone === 'success') return 'border-transparent bg-[var(--habit-glass-success-bg)] text-[var(--habit-mark-success)]';
  if (tone === 'warning') return 'border-[color:var(--habit-count-warning-border)] bg-[color:var(--habit-count-warning-bg)] text-[var(--habit-count-warning-text)]';
  if (tone === 'error') return 'border-[color:var(--habit-count-error-border)] bg-[color:var(--habit-count-error-bg)] text-[var(--habit-count-error-text)]';
  return 'border-[color:var(--habit-count-neutral-border)] bg-[color:var(--habit-count-neutral-bg)] text-[var(--habit-count-neutral-text)]';
}

watch(
  () => entryPreloadRequests.value.map((request) => request.key).join('|'),
  async () => {
    const requests = entryPreloadRequests.value;
    if (!requests.length) return;
    await Promise.all(requests.map((request) => fetchEntries(request.ids, { from: request.from, to: request.to })));
  },
  { immediate: true }
);

onMounted(async () => {
  pageMounted.value = true;
  const hasCachedHabits = activeHabits.value.length > 0;
  if (hasCachedHabits) bootstrapped.value = true;
  if (!hasCachedHabits) initialEntriesReady.value = true;

  const refreshPromise = habitsApi.refresh({ silent: hasCachedHabits });
  if (!hasCachedHabits) {
    await refreshPromise;
    bootstrapped.value = true;
    return;
  }

  void refreshPromise;
});

watch(
  () => [habitsLoading.value, entriesPrimedForHabits.value, activeHabits.value.length] as const,
  ([isHabitsLoading, entriesPrimed, habitCount]) => {
    if (!bootstrapped.value && !isHabitsLoading) bootstrapped.value = true;
    if (activeHabits.value.length === 0 && !isHabitsLoading) bootstrapped.value = true;
    if (!initialEntriesReady.value && !isHabitsLoading && (habitCount === 0 || entriesPrimed)) {
      initialEntriesReady.value = true;
    }
  },
  { immediate: true }
);

function sectionRefFor(key: HabitSectionKey) {
  if (key === 'due-today') return dueTodaySectionEl;
  if (key === 'in-progress') return inProgressSectionEl;
  if (key === 'completed') return completedSectionEl;
  if (key === 'behind') return behindSectionEl;
  return inProgressSectionEl;
}

function setSectionEl(key: HabitSectionKey, el: Element | { $el?: Element | null } | null) {
  const resolved = el instanceof Element ? el : (el?.$el ?? null);
  sectionRefFor(key).value = resolved as HTMLElement | null;
}

function scrollToSection(key: HabitSectionKey) {
  if (!sectionEnabled.value) return;
  const target = sectionRefFor(key).value;
  if (!target) return;
  target.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function isSectionExpanded(key: HabitSectionKey) {
  return expandedBySection[key].value;
}

function toggleSectionExpanded(key: HabitSectionKey) {
  if (!sectionEnabled.value) return;
  expandedBySection[key].value = !expandedBySection[key].value;
}

function openTodayModal(habitId: string, dateKey = todayKey.value) {
  const habit = activeHabitsById.value[habitId];
  if (!habit) return;
  modalHabit.value = habit;
  modalDate.value = dateKey;
  modalOpen.value = true;
}

function openChart(habitId: string) {
  const habit = activeHabitsById.value[habitId];
  if (!habit) return;
  chartHabit.value = habit;
  chartOpen.value = true;
}

function editHabit(habitId: string) {
  const habit = activeHabitsById.value[habitId];
  if (!habit) return;
  openEditHabit(habit, { hasEntries: !!habit.hasEntries });
}

function queueDelete(habitId: string) {
  const habit = activeHabitsById.value[habitId];
  if (!habit) return;
  deleteConfirmHabit.value = habit;
  deleteConfirmOpen.value = true;
}

async function confirmDeleteHabit(habit: Habit) {
  if (!habit || deletingId.value) return;
  deletingId.value = habit.id;
  try {
    await removeHabit(habit.id);
    deleteConfirmOpen.value = false;
    deleteConfirmHabit.value = null;
  } catch (error) {
    console.error('[Habits] delete failed', error);
  } finally {
    deletingId.value = null;
  }
}

function handleSaved() {
  // HabitDayModal updates the local entries cache directly.
}
</script>

<template>
  <section>
    <div class="space-y-6">
      <div v-if="loading" class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <USkeleton
          v-for="index in skeletonCards"
          :key="index"
          class="h-[18rem] w-full rounded-2xl"
        />
      </div>

      <div v-else-if="!activeHabits.length">
        <UCard
          :ui="{ root: 'rounded-3xl border border-dashed border-default/80 bg-default/70', body: 'p-8 sm:p-10' }"
        >
          <div class="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div class="max-w-xl space-y-3">
              <h2 class="text-2xl font-semibold tracking-tight text-highlighted">
                No habits yet
              </h2>
              <p class="text-sm text-muted sm:text-base">
                Add a habit to start tracking period progress and recent history from one place.
              </p>
            </div>

            <UButton
              label="Create your first habit"
              icon="i-lucide-plus"
              color="primary"
              variant="solid"
              @click="openCreate()"
            />
          </div>
        </UCard>
      </div>

      <template v-else>
        <div class="flex justify-center pb-4">
          <UCard
            :ui="{
              root: 'w-fit max-w-full overflow-hidden rounded-md border border-[color:var(--habit-banner-border)] bg-[var(--habit-banner-bg)] shadow-[0_24px_60px_rgba(15,23,42,0.06)] backdrop-blur-xl',
              body: 'px-4 py-3.5 sm:px-5 sm:py-4'
            }"
          >
            <div class="flex items-stretch gap-4">
              <div class="flex min-w-10 items-center justify-center px-2 text-center">
                <span class="flex flex-col items-center text-sm font-semibold uppercase leading-4 tracking-[0.08em] text-highlighted">
                  <span>Today's</span>
                  <span>Snapshot</span>
                </span>
              </div>

              <div class="w-px self-stretch bg-[color:var(--habit-banner-divider)]" />

              <div class="flex flex-col gap-3">
                <div class="grid justify-center gap-x-10 gap-y-4 px-2 sm:grid-cols-[auto_auto] sm:items-start">
                  <div class="flex items-center gap-2 self-center text-highlighted">
                    <span class="flex flex-col pt-1 items-center text-[12px]  font-semibold uppercase tracking-[0.12em] transition duration-150">
                      Logged Today :
                    </span>
                    <span class="text-xl font-semibold leading-none tracking-tight ">
                      {{ loggedTodayCount }}
                      <span class="text-xl text-muted">/ {{ loggedTodayTotal }}</span>
                    </span>
                  </div>

                  <div class="grid grid-cols-2 items-start justify-start gap-2 self-start">
                    <button
                      v-for="section in bannerPills"
                      :key="section.key"
                      type="button"
                      class="flex h-8 items-center justify-between gap-2 rounded-full border px-2.5 text-left text-[10px] font-semibold uppercase tracking-[0.12em] transition duration-150"
                      :class="[
                        bannerToneClass(section.tone),
                        sectionEnabled && section.count ? 'cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_12px_32px_rgba(15,23,42,0.08)]' : 'cursor-default opacity-80'
                      ]"
                      :disabled="!sectionEnabled || !section.count"
                      @click="scrollToSection(section.key)"
                    >
                      <span>
                        {{ section.title }}:
                      </span>
                      <span class="tabular-nums text-[14px]">
                        {{ section.count }}
                      </span>
                    </button>
                  </div>
                </div>

                <div class="border-t border-[color:var(--habit-banner-divider)] pt-4">
                  <div class="flex items-center justify-center gap-3">
                    <UTooltip
                      v-if="useLoggedTodayFallback && loggedTodayTotal"
                      :text="`${loggedTodayPercent}% logged today`"
                      :delay-duration="0"
                      :content="{ side: 'bottom', align: 'center', sideOffset: 8 }"
                    >
                      <div
                        class="grid items-center"
                        :style="{ gridTemplateColumns: 'repeat(10, minmax(0, 1fr))', columnGap: 'clamp(0.35rem, 0.85vw, 0.8rem)' }"
                      >
                        <div
                          v-for="index in 10"
                          :key="`logged-fallback-${index}`"
                          class="relative flex h-2.5 items-center justify-center"
                        >
                          <div
                            v-if="index > 1"
                            class="absolute left-0 right-1/2 top-1/2 h-px -translate-y-1/2 bg-[color:var(--habit-banner-connector)]"
                          />
                          <div
                            v-if="index < 10"
                            class="absolute left-1/2 right-0 top-1/2 h-px -translate-y-1/2 bg-[color:var(--habit-banner-connector)]"
                          />
                          <div
                            class="relative size-2.5 rounded-full"
                            :class="index <= loggedTodayPercentageDots ? 'bg-[var(--journal-green-bg)]' : 'bg-[var(--ui-bg)]'"
                          />
                        </div>
                      </div>
                    </UTooltip>

                    <div
                      v-else
                      class="grid items-center"
                      :style="{ gridTemplateColumns: `repeat(${Math.max(loggedTodayDots.length, 1)}, minmax(0, 1fr))`, columnGap: 'clamp(0.45rem, 0.95vw, 0.9rem)' }"
                    >
                      <div
                        v-for="(filled, idx) in loggedTodayDots"
                        :key="`logged-dot-${idx}`"
                        class="flex items-center justify-center"
                      >
                        <div
                          class="size-2 rounded-full"
                          :class="filled ? 'bg-[var(--journal-green-bg)]' : 'bg-[var(--ui-bg)]'"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </UCard>
        </div>

        <template v-if="!sectionEnabled">
          <div class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            <HabitSummaryCard
              v-for="card in flatCards"
              :key="card.habit.id"
              :summary="card"
              :show-history-footer="habitsShowHistoryFooter"
              :show-streak-pill="habitsShowStreakPill"
              :use-partial-fill="habitsUsePartialFill"
              :deleting="deletingId === card.habit.id"
              @open="openTodayModal"
              @chart="openChart"
              @edit="editHabit"
              @delete="queueDelete"
            />
          </div>
        </template>

        <template v-else>
          <section
            v-for="section in sectionCards"
            :key="section.key"
            :ref="(el) => setSectionEl(section.key, el)"
            class="space-y-3 scroll-mt-20"
          >
            <div class="flex items-center justify-between gap-4">
              <button
                type="button"
                class="group inline-flex items-center gap-3 py-1 transition duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                :class="sectionHeaderClass(section.tone)"
                :aria-expanded="isSectionExpanded(section.key)"
                @click="toggleSectionExpanded(section.key)"
              >
                <span class="text-[1.05rem] font-medium tracking-tight text-highlighted">
                  {{ section.title }}
                </span>
                <span
                  class="inline-flex items-center justify-center rounded-full text-sm font-semibold tabular-nums py-1.5 min-w-[1.75rem] leading-none"
                  :class="sectionAccentClass(section.tone)"
                >
                  {{ section.cards.length }}
                </span>
                <span
                  class="inline-flex size-7 items-center justify-center rounded-full border border-default/60 bg-[var(--ui-bg)] text-muted transition-transform duration-200"
                  :class="isSectionExpanded(section.key) ? 'rotate-180' : ''"
                >
                  <UIcon name="i-lucide-chevron-down" class="size-4" />
                </span>
              </button>
            </div>

            <div v-if="isSectionExpanded(section.key)" class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              <HabitSummaryCard
                v-for="card in section.cards"
                :key="card.habit.id"
                :summary="card"
                :show-history-footer="habitsShowHistoryFooter"
                :show-streak-pill="habitsShowStreakPill"
                :use-partial-fill="habitsUsePartialFill"
                :deleting="deletingId === card.habit.id"
                @open="openTodayModal"
                @chart="openChart"
                @edit="editHabit"
                @delete="queueDelete"
              />
            </div>
          </section>
        </template>
      </template>
    </div>

    <ClientOnly>
      <DeleteHabitConfirmModal
        v-model:open="deleteConfirmOpen"
        :habit="deleteConfirmHabit"
        :loading="confirmDeleting"
        @confirm="confirmDeleteHabit"
      />

      <HabitDayModal
        v-model:open="modalOpen"
        :habit="modalHabit"
        :date="modalDate"
        @saved="handleSaved"
      />

      <HabitChartModal
        v-model:open="chartOpen"
        :habit="chartHabit"
      />
    </ClientOnly>
  </section>
</template>
