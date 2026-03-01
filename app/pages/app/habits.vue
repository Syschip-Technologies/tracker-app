<script setup lang="ts">
import HabitChartModal from '~/components/habits/HabitChartModal.vue';
import HabitDayModal from '~/components/habits/HabitDayModal.vue';
import DeleteHabitConfirmModal from '~/components/habits/DeleteHabitConfirmModal.vue';
import type {
  HabitCardSummary,
  HabitCardTone,
  HabitHistoryGlyph,
  HabitHistoryItem,
  HabitPeriodDayPill,
  HabitProgressDisplay,
  HabitStatusKey
} from '~/components/habits/habitCardModels';
import type { Habit, HabitEntry } from '~~/lib/domain/habits';
import { getHabitDayTileState, getHabitPeriodBounds, getHabitPeriodStatus, getHabitPeriodStackState } from '~~/lib/domain/habitProgress';
import { formatTimePartsSmart, formatTimeSecondsSmart, formatTimeUnitShort, formatTimeValueShort } from '~~/lib/domain/timeDisplay';
import { todayKey as makeTodayKey } from '~/utils/dates';

definePageMeta({ appView: 'habits' });

const habitsApi = useHabitsApi();
const { items: habits, loading: habitsLoading } = habitsApi;
const { map: entriesMap, byDate, fetchEntries } = useHabitEntries();
const { openCreate, openEdit: openEditHabit } = useAddHabit();
const { removeHabit } = useHabitsManager();

const attentionExpanded = useState('habits.section.attention.expanded', () => true);
const onTrackExpanded = useState('habits.section.ontrack.expanded', () => true);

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

const dayFormatter = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const shortMonthFormatter = new Intl.DateTimeFormat(undefined, { month: 'short' });
const compactNumberFormatter = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const shortWeekdayFormatter = new Intl.DateTimeFormat(undefined, { weekday: 'short' });

const activeHabits = computed(() => (habits.value || []).filter((habit) => !habit.archivedAt));
const activeHabitIds = computed(() => activeHabits.value.map((habit) => habit.id));
const activeHabitsById = computed<Record<string, Habit>>(() =>
  Object.fromEntries(activeHabits.value.map((habit) => [habit.id, habit])) as Record<string, Habit>
);

const entriesPrimedForHabits = computed(() => {
  const ids = activeHabitIds.value;
  if (!ids.length) return true;
  const map = entriesMap.value || {};
  return ids.every((id) => Object.prototype.hasOwnProperty.call(map, id));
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
  if (!activeHabits.value.length) return false;
  return !entriesPrimedForHabits.value;
});

const confirmDeleting = computed(() => {
  const id = deleteConfirmHabit.value?.id;
  return !!id && deletingId.value === id;
});

const skeletonCards = Array.from({ length: 8 }, (_, index) => index);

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

function ordinalSuffix(day: number): string {
  const remainder = day % 100;
  if (remainder >= 11 && remainder <= 13) return 'th';
  if (day % 10 === 1) return 'st';
  if (day % 10 === 2) return 'nd';
  if (day % 10 === 3) return 'rd';
  return 'th';
}

function formatOrdinalDate(dateKey: string): string {
  const date = parseDateKey(dateKey);
  return `${date.getDate()}${ordinalSuffix(date.getDate())} ${shortMonthFormatter.format(date)}`;
}

function formatRangeLabel(startKey: string, endKey: string): string {
  return `${formatOrdinalDate(startKey)} - ${formatOrdinalDate(endKey)}`;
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

function weekdayShortLabel(dateKey: string): string {
  const raw = shortWeekdayFormatter.format(parseDateKey(dateKey));
  if (raw.startsWith('Tu')) return 'Tu';
  if (raw.startsWith('Th')) return 'Th';
  if (raw.startsWith('Sa')) return 'Sa';
  if (raw.startsWith('Su')) return 'Su';
  return raw.charAt(0);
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

function dayActualAndRequired(habit: Habit, entry: HabitEntry | undefined | null): { actual: number; required: number | null } {
  const config = habit.currentConfig;
  if (!config) return { actual: 0, required: null };

  if (config.trackingMode === 'boolean' && config.boolean) {
    return {
      actual: entry?.valueCount ?? 0,
      required: config.boolean.count || 1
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

function historyGlyphForTone(tone: HabitCardTone, hasProgress: boolean, isInactive = false): HabitHistoryGlyph {
  if (isInactive) return 'inactive';
  if (tone === 'success') return 'check';
  if (tone === 'error') return 'cross';
  if (tone === 'warning') return hasProgress ? 'progress' : 'cross';
  return 'empty';
}

function historySummaryForDay(habit: Habit, dateKey: string, entry: HabitEntry | undefined | null): string {
  const { actual, required } = dayActualAndRequired(habit, entry);
  const dateLabel = dayFormatter.format(parseDateKey(dateKey));
  const summary = required == null
    ? formatScalarForHabit(habit, actual)
    : `${formatScalarForHabit(habit, actual)} / ${formatScalarForHabit(habit, required)}`;
  return `${dateLabel} • ${summary}`;
}

function historySummaryForPeriod(habit: Habit, start: string, end: string, actual: number, required: number | null): string {
  const range = formatRangeLabel(start, end);
  const summary = required == null
    ? formatScalarForHabit(habit, actual)
    : `${formatScalarForHabit(habit, actual)} / ${formatScalarForHabit(habit, required)}`;
  return `${range} • ${summary}`;
}

function buildCurrentPeriodDayPills(habit: Habit, start: string, end: string): HabitPeriodDayPill[] {
  const pills: HabitPeriodDayPill[] = [];
  const totalDays = diffDays(start, end) + 1;
  if (totalDays > 7) return pills;

  for (let offset = 0; offset < totalDays; offset += 1) {
    const dateKey = addDays(start, offset);
    const entry = byDate.value[dateKey]?.[habit.id];
    const isInactive = dateKey < habit.startDate || !!(habit.endDate && dateKey > habit.endDate);
    const dayState = isInactive
      ? { color: 'neutral' as HabitCardTone, fill: 0 }
      : getHabitDayTileState(habit, entry, dateKey, todayKey.value);
    const { actual, required } = dayActualAndRequired(habit, entry);
    const direction = normalizeDirection(habit.currentConfig?.direction);
    const fill = (() => {
      if (isInactive || required == null || required <= 0) return dayState.fill ?? 0;
      const ratio = actual / required;
      if (direction === 'at-most') return clamp01(ratio > 1 ? ratio - 1 : ratio);
      return clamp01(ratio);
    })();

    pills.push({
      key: dateKey,
      label: weekdayShortLabel(dateKey),
      dateLabel: String(parseDateKey(dateKey).getDate()),
      tooltip: isInactive ? `${dayFormatter.format(parseDateKey(dateKey))} • Outside schedule` : historySummaryForDay(habit, dateKey, entry),
      tone: isInactive ? 'neutral' : dayState.color,
      fill,
      isToday: dateKey === todayKey.value,
      isInactive
    });
  }

  return pills;
}

function buildSingleDayHistory(habit: Habit): HabitHistoryItem[] {
  const items: HabitHistoryItem[] = [];

  for (let offset = 13; offset >= 0; offset -= 1) {
    const dateKey = addDays(todayKey.value, -offset);
    const entry = byDate.value[dateKey]?.[habit.id];
    const isInactive = dateKey < habit.startDate || !!(habit.endDate && dateKey > habit.endDate);
    const dayState = isInactive
      ? { color: 'neutral' as HabitCardTone, fill: 0 }
      : getHabitDayTileState(habit, entry, dateKey, todayKey.value);
    const { actual, required } = dayActualAndRequired(habit, entry);
    const direction = normalizeDirection(habit.currentConfig?.direction);
    const fill = (() => {
      if (isInactive || required == null || required <= 0) return dayState.fill ?? 0;
      const ratio = actual / required;
      if (direction === 'at-most') return clamp01(ratio > 1 ? ratio - 1 : ratio);
      return clamp01(ratio);
    })();
    const tone = isInactive ? 'neutral' : dayState.color;

    items.push({
      key: dateKey,
      label: dayFormatter.format(parseDateKey(dateKey)),
      tooltip: isInactive ? `${dayFormatter.format(parseDateKey(dateKey))} • Outside schedule` : historySummaryForDay(habit, dateKey, entry),
      tone,
      glyph: historyGlyphForTone(tone, fill > 0, isInactive),
      fill,
      isAnchor: dateKey === todayKey.value,
      isCurrent: dateKey === todayKey.value,
      isInactive
    });
  }

  return items;
}

function buildMultiDayHistory(habit: Habit, entries: HabitEntry[]): HabitHistoryItem[] {
  const items: HabitHistoryItem[] = [];
  const currentBounds = getHabitPeriodBounds(habit, todayKey.value);
  let cursor = addDays(currentBounds.start, -1);
  const completedPeriods: Array<{ start: string; end: string }> = [];

  while (cursor >= habit.startDate && completedPeriods.length < 6) {
    const bounds = getHabitPeriodBounds(habit, cursor);
    completedPeriods.unshift(bounds);
    cursor = addDays(bounds.start, -1);
  }

  for (const bounds of completedPeriods) {
    const status = getHabitPeriodStatus(habit, entries, bounds.end);
    const visual = getHabitPeriodStackState(habit, entries, bounds.end, todayKey.value);
    items.push({
      key: `${bounds.start}:${bounds.end}`,
      label: formatRangeLabel(bounds.start, bounds.end),
      tooltip: historySummaryForPeriod(habit, bounds.start, bounds.end, status.actual, status.required),
      tone: visual.color,
      glyph: historyGlyphForTone(visual.color, visual.fill > 0),
      fill: clamp01(visual.fill),
      isAnchor: false,
      isCurrent: false
    });
  }

  items.push({
    key: `current:${currentBounds.start}:${currentBounds.end}`,
    label: formatRangeLabel(currentBounds.start, currentBounds.end),
    tooltip: historySummaryForPeriod(habit, currentBounds.start, currentBounds.end, getHabitPeriodStatus(habit, entries, todayKey.value).actual, getHabitPeriodStatus(habit, entries, todayKey.value).required),
    tone: getHabitPeriodStackState(habit, entries, todayKey.value, todayKey.value).color,
    glyph: historyGlyphForTone(getHabitPeriodStackState(habit, entries, todayKey.value, todayKey.value).color, getHabitPeriodStackState(habit, entries, todayKey.value, todayKey.value).fill > 0),
    fill: clamp01(getHabitPeriodStackState(habit, entries, todayKey.value, todayKey.value).fill),
    isAnchor: true,
    isCurrent: true
  });

  return items;
}

function buildHistory(habit: Habit, entries: HabitEntry[]): HabitHistoryItem[] {
  return usesMultiDayCadence(habit) ? buildMultiDayHistory(habit, entries) : buildSingleDayHistory(habit);
}

function previousCompletedPeriodState(habit: Habit, entries: HabitEntry[]) {
  const currentBounds = getHabitPeriodBounds(habit, todayKey.value);
  const previousDate = addDays(currentBounds.start, -1);
  if (previousDate < habit.startDate) return null;
  const status = getHabitPeriodStatus(habit, entries, previousDate);
  const visual = getHabitPeriodStackState(habit, entries, previousDate, todayKey.value);
  return { status, visual };
}

function windowStreakForHabit(habit: Habit): number {
  const entries = entriesByHabit.value[habit.id] || [];
  const seen = new Set<string>();
  let cursor = todayKey.value;
  let streak = 0;

  for (let guard = 0; guard < 365; guard += 1) {
    if (cursor < habit.startDate) break;
    const bounds = getHabitPeriodBounds(habit, cursor);
    const key = `${bounds.start}:${bounds.end}`;
    if (seen.has(key)) break;
    seen.add(key);

    const status = getHabitPeriodStatus(habit, entries, bounds.end);
    const isCurrent = bounds.start <= todayKey.value && todayKey.value <= bounds.end;

    if (isCurrent && status.satisfied !== true) {
      cursor = addDays(bounds.start, -1);
      continue;
    }

    if (status.satisfied !== true) break;
    streak += 1;
    cursor = addDays(bounds.start, -1);
  }

  return streak;
}

function progressDisplayFor(habit: Habit, actual: number, required: number | null, start: string, end: string): HabitProgressDisplay {
  const direction = normalizeDirection(habit.currentConfig?.direction);
  const baseRatio = required && required > 0 ? actual / required : 0;
  const dayPills = buildCurrentPeriodDayPills(habit, start, end);
  const tone = (() => {
    if (required == null || required <= 0) return actual > 0 ? 'success' : 'neutral';
    if (direction === 'at-most') {
      if (actual > required) return 'error';
      return actual / required >= 0.8 ? 'warning' : 'success';
    }
    if (actual >= required) return 'success';
    if (actual > 0) return 'warning';
    return 'neutral';
  })();

  return {
    rangeLabel: formatRangeLabel(start, end),
    summaryLabel: formatProgressSummary(habit, actual, required),
    ratio: required && required > 0 ? clamp01(baseRatio) : 0,
    overRatio: required && required > 0 && baseRatio > 1 ? clamp01(baseRatio - 1) : 0,
    tone,
    isOverLimit: direction === 'at-most' && required != null && actual > required,
    showDayPills: dayPills.length > 0,
    dayPills
  };
}

function classifyHabit(
  habit: Habit,
  entries: HabitEntry[],
  currentStatus: ReturnType<typeof getHabitPeriodStatus>,
  progress: HabitProgressDisplay
): {
  key: HabitStatusKey;
  label: string;
  tone: HabitCardTone;
  sortRank: number;
  needsAttention: boolean;
} {
  const currentBounds = getHabitPeriodBounds(habit, todayKey.value);
  const isDaily = currentBounds.start === currentBounds.end;
  const todayEntry = byDate.value[todayKey.value]?.[habit.id];
  const direction = normalizeDirection(habit.currentConfig?.direction);
  const periodDays = diffDays(currentBounds.start, currentBounds.end) + 1;
  const daysRemaining = diffDays(todayKey.value, currentBounds.end);
  const previous = previousCompletedPeriodState(habit, entries);

  if (isDaily && !hasEntryReport(todayEntry)) {
    return {
      key: 'not-logged-today',
      label: 'Not logged today',
      tone: 'neutral',
      sortRank: 1,
      needsAttention: true
    };
  }

  if (progress.isOverLimit) {
    return {
      key: 'behind-goal',
      label: 'Behind goal',
      tone: 'error',
      sortRank: 0,
      needsAttention: true
    };
  }

  if (previous) {
    const previousFailed = direction === 'at-most'
      ? previous.visual.color === 'error'
      : previous.visual.color === 'warning' || previous.visual.color === 'error';

    if (previousFailed) {
      return {
        key: 'behind-goal',
        label: 'Behind goal',
        tone: 'error',
        sortRank: 0,
        needsAttention: true
      };
    }
  }

  if (currentStatus.required != null && currentStatus.required > 0) {
    if (direction === 'at-most') {
      const usageRatio = currentStatus.actual / currentStatus.required;
      if (usageRatio >= 0.8) {
        return {
          key: 'at-risk',
          label: 'At risk',
          tone: 'warning',
          sortRank: 2,
          needsAttention: true
        };
      }
    } else if (currentStatus.actual < currentStatus.required) {
      const closeToDeadline = daysRemaining <= Math.max(1, Math.ceil(periodDays / 3));
      if (closeToDeadline || currentStatus.actual > 0) {
        return {
          key: 'at-risk',
          label: 'At risk',
          tone: 'warning',
          sortRank: 2,
          needsAttention: true
        };
      }
    }
  }

  return {
    key: 'on-track',
    label: 'On track',
    tone: 'success',
    sortRank: 3,
    needsAttention: false
  };
}

function buildHabitCard(habit: Habit): HabitCardSummary {
  const entries = entriesByHabit.value[habit.id] || [];
  const currentStatus = getHabitPeriodStatus(habit, entries, todayKey.value);
  const progress = progressDisplayFor(habit, currentStatus.actual, currentStatus.required, currentStatus.start, currentStatus.end);
  const classification = classifyHabit(habit, entries, currentStatus, progress);
  const streak = windowStreakForHabit(habit);

  return {
    habit,
    title: habit.title,
    description: habit.description ?? null,
    cadenceLabel: formatCadenceLabel(habit),
    streak,
    streakTone: streak > 0 ? 'warning' : 'neutral',
    statusKey: classification.key,
    statusLabel: classification.label,
    statusTone: classification.tone,
    sortRank: classification.sortRank,
    needsAttention: classification.needsAttention,
    progress: {
      ...progress,
      tone: classification.tone === 'neutral' && progress.tone === 'success' ? 'neutral' : progress.tone
    },
    historyLabel: 'History',
    historyItems: buildHistory(habit, entries),
    primaryActionLabel: 'Log today'
  };
}

const cards = computed(() => {
  const list = activeHabits.value.map((habit) => buildHabitCard(habit));
  list.sort((left, right) => {
    if (left.sortRank !== right.sortRank) return left.sortRank - right.sortRank;
    const leftDue = diffDays(todayKey.value, getHabitPeriodBounds(left.habit, todayKey.value).end);
    const rightDue = diffDays(todayKey.value, getHabitPeriodBounds(right.habit, todayKey.value).end);
    if (leftDue !== rightDue) return leftDue - rightDue;
    return left.title.localeCompare(right.title);
  });
  return list;
});

const needsAttentionCards = computed(() => cards.value.filter((card) => card.needsAttention));
const onTrackCards = computed(() => cards.value.filter((card) => !card.needsAttention));

const entryRequestRange = computed(() => {
  const ids = activeHabitIds.value;
  if (!ids.length) return null;

  let minLookback = todayKey.value;

  for (const habit of activeHabits.value) {
    const currentBounds = getHabitPeriodBounds(habit, todayKey.value);
    let lookback = currentBounds.start;

    if (usesMultiDayCadence(habit)) {
      let cursor = addDays(currentBounds.start, -1);
      let completed = 0;
      while (cursor >= habit.startDate && completed < 6) {
        const bounds = getHabitPeriodBounds(habit, cursor);
        if (bounds.start < lookback) lookback = bounds.start;
        cursor = addDays(bounds.start, -1);
        completed += 1;
      }
    } else {
      const dailyLookback = addDays(todayKey.value, -13);
      lookback = dailyLookback < habit.startDate ? habit.startDate : dailyLookback;
    }

    if (lookback < minLookback) minLookback = lookback;
  }

  return {
    ids,
    from: minLookback,
    to: todayKey.value,
    key: `${minLookback}:${todayKey.value}:${ids.join(',')}`
  };
});

watch(
  () => entryRequestRange.value?.key,
  async () => {
    const request = entryRequestRange.value;
    if (!request) return;
    await fetchEntries(request.ids, { from: request.from, to: request.to });
  },
  { immediate: true }
);

onMounted(async () => {
  pageMounted.value = true;
  const hasCachedHabits = activeHabits.value.length > 0;
  if (hasCachedHabits) bootstrapped.value = true;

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
  ([isHabitsLoading]) => {
    if (!bootstrapped.value && !isHabitsLoading) bootstrapped.value = true;
    if (activeHabits.value.length === 0 && !isHabitsLoading) bootstrapped.value = true;
  },
  { immediate: true }
);

function toggleSection(section: 'attention' | 'ontrack') {
  if (section === 'attention') {
    attentionExpanded.value = !attentionExpanded.value;
    return;
  }
  onTrackExpanded.value = !onTrackExpanded.value;
}

function openTodayModal(habitId: string) {
  const habit = activeHabitsById.value[habitId];
  if (!habit) return;
  modalHabit.value = habit;
  modalDate.value = todayKey.value;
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
    <div class="space-y-6 py-8">
      <div v-if="loading" class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
        <section class="space-y-3">
          <button
            type="button"
            class="group flex w-full items-center justify-between gap-3 rounded-xl py-1 transition-colors hover:bg-muted/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            :aria-expanded="attentionExpanded"
            @click="toggleSection('attention')"
          >
            <span class="flex items-center gap-3">
              <span
                class="flex h-6 w-6 items-center justify-center rounded-full bg-muted/40 text-muted transition-transform duration-200"
                :class="attentionExpanded ? 'rotate-180' : ''"
              >
                <UIcon name="i-lucide-chevron-down" class="h-4 w-4" />
              </span>
              <span class="text-lg font-semibold tracking-tight text-highlighted">
                Needs attention
              </span>
            </span>

            <UBadge
              color="warning"
              variant="soft"
              class="rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em]"
            >
              {{ needsAttentionCards.length }}
            </UBadge>
          </button>

          <div v-if="attentionExpanded" class="space-y-3">
            <div v-if="needsAttentionCards.length" class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <HabitSummaryCard
                v-for="card in needsAttentionCards"
                :key="card.habit.id"
                :summary="card"
                :deleting="deletingId === card.habit.id"
                @open="openTodayModal"
                @chart="openChart"
                @edit="editHabit"
                @delete="queueDelete"
              />
            </div>

            <UCard
              v-else
              :ui="{ root: 'rounded-2xl border border-default/70 bg-default/70', body: 'p-5 sm:p-6' }"
            >
              <div class="flex items-center gap-3">
                <div class="flex size-10 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--journal-green-bg)_22%,transparent)]">
                  <UIcon name="i-lucide-check" class="size-5 text-[var(--habit-mark-success)]" />
                </div>
                <p class="font-medium text-highlighted">
                  Nothing urgent right now
                </p>
              </div>
            </UCard>
          </div>
        </section>

        <section class="space-y-3">
          <button
            type="button"
            class="group flex w-full items-center justify-between gap-3 rounded-xl py-1 transition-colors hover:bg-muted/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            :aria-expanded="onTrackExpanded"
            @click="toggleSection('ontrack')"
          >
            <span class="flex items-center gap-3">
              <span
                class="flex h-6 w-6 items-center justify-center rounded-full bg-muted/40 text-muted transition-transform duration-200"
                :class="onTrackExpanded ? 'rotate-180' : ''"
              >
                <UIcon name="i-lucide-chevron-down" class="h-4 w-4" />
              </span>
              <span class="text-lg font-semibold tracking-tight text-highlighted">
                On track
              </span>
            </span>

            <UBadge
              color="success"
              variant="soft"
              class="rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em]"
            >
              {{ onTrackCards.length }}
            </UBadge>
          </button>

          <div v-if="onTrackExpanded && onTrackCards.length" class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <HabitSummaryCard
              v-for="card in onTrackCards"
              :key="card.habit.id"
              :summary="card"
              :deleting="deletingId === card.habit.id"
              @open="openTodayModal"
              @chart="openChart"
              @edit="editHabit"
              @delete="queueDelete"
            />
          </div>
        </section>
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
