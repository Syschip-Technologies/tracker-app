<script setup lang="ts">
import { useTodayKeyState } from '~/composables/useTodayState';
import { defineAsyncComponent } from 'vue';
import { FIRST_LOAD_EXAMPLES } from '~~/lib/domain/firstLoadExamples';
import type {
  HabitCardSummary,
  HabitProgressLayout,
  HabitCardTone,
  HabitHistoryItem,
  HabitHistoryVisual,
  HabitPeriodMarker,
  HabitProgressDisplay,
  HabitSectionKey
} from '~/components/habits/habitCardModels';
import { isSingleDayBinaryHabit, type Habit, type HabitEntry } from '~~/lib/domain/habits';
import { formatSingleDayBinaryProgressLabel, getHabitDayTileState, getHabitPeriodBounds, getHabitPeriodStatus, getHabitPeriodStackState, getHabitPeriodVisualState } from '~~/lib/domain/habitProgress';
import { getHomeHabitStatusSummary } from '~~/lib/domain/homeHabits';
import { habitPausedOnDate } from '~~/lib/domain/habitArchive';
import { resolveHabitIcon } from '~~/lib/domain/habitIcons';
import { formatTimeProgressDuration } from '~~/lib/domain/timeDisplay';
import { buildHabitEntryPreloadRequests } from '~/utils/habitEntryPreload';
import { formatHabitPeriodLabel } from '~/utils/habitPeriodDateDisplay';
import { habitWithConfig, resolveHabitConfigForDate } from '~~/lib/domain/habitConfigHistory';
import {
  createHabitResolutionMotion,
  HABIT_RESOLUTION_TIMEOUT_MS,
  HABIT_RESOLUTION_MOVE_MS,
  type HabitLogIdleEvent,
  type HabitLogMutationEvent,
  type HabitResolutionMotion,
  type HabitResolutionOutcome
} from '~/types/habitMotion';

definePageMeta({ appView: 'habits' });

const HabitChartModal = defineAsyncComponent(() => import('~/components/habits/HabitChartModal.vue'));
const HabitDayModal = defineAsyncComponent(() => import('~/components/habits/HabitDayModal.vue'));
const DeleteHabitConfirmModal = defineAsyncComponent(() => import('~/components/habits/DeleteHabitConfirmModal.vue'));
const ArchiveHabitConfirmModal = defineAsyncComponent(() => import('~/components/habits/ArchiveHabitConfirmModal.vue'));

const habitsApi = useHabitsApi();
const { items: habits } = habitsApi;
const { ready: authBootstrapReady } = useAuthBootstrap();
const supabaseUser = useSupabaseUser();
const supabaseSession = useSupabaseSession();
const { map: entriesMap, byDate, fetchEntries, isRangeLoaded, areRangesLoaded } = useHabitEntries();
const {
  configsByHabitId,
  errorByHabitId: habitDetailDataErrorByHabitId,
  ensureLoaded: ensureHabitDetailDataLoaded
} = useHabitChartCache();
const { openCreate, openEdit: openEditHabit } = useAddHabit();
const { removeHabit, open: openHabitsManager } = useHabitsManager();
const archiving = useHabitArchiving();
const { isDemoMode } = useDemoMode();
const { useMobileShell } = useMobileShellRuntime();
const toast = useToast();
const contextualReminderOffer = useContextualReminderOffer();
const route = useRoute();
const router = useRouter();
const modalOpeningId = ref<string | null>(null);
const groupedReminderDate = ref<string | null>(null);

const {
  habitsShowHistoryFooter,
  habitsSectionCollapse,
  mobileHabitsDivideIntoSections,
  habitsShowStreakPill,
  habitsUsePartialFill,
  weekStartsOn,
  examplesDismissed,
  dismissExample
} = useUserPreferences();

const todayKey = useTodayKeyState();
const { status: habitsPageStatus } = useHabitsPageData(todayKey.value, weekStartsOn);
const mobileSelectedDateKey = ref(todayKey.value);
const mobileDateLoading = ref(false);
let mobileDateLoadRevision = 0;

const modalOpen = ref(false);
const mobileHabitLogOverlayVisible = ref(false);
const modalHabit = ref<Habit | null>(null);
const modalDate = ref<string | null>(null);
const modalResolutionBaseline = ref<HabitCardSummary | null>(null);
const webHabitLogOverlayVisible = ref(false);
const habitResolutionMotions = ref<Record<string, HabitResolutionMotion>>({});
const webHabitResolutionTransitions = ref<Record<string, {
  card: HabitCardSummary
  sourceSection: HabitSectionKey
  targetSection: HabitSectionKey
  token: number
}>>({});
const webHabitResolutionTimers = new Map<string, ReturnType<typeof setTimeout>>();
const habitResolutionGate = useHabitResolutionSaveGate(releaseHabitResolution, () => {
  mobileHabitLogOverlayVisible.value = false
  webHabitLogOverlayVisible.value = false
});
const chartOpen = ref(false);
const chartHabit = ref<Habit | null>(null);
const deleteConfirmOpen = ref(false);
const deleteConfirmHabit = ref<Habit | null>(null);
const deletingId = ref<string | null>(null);
const deletedHabitId = ref<string | null>(null);
const archivedHabitId = ref<string | null>(null);
const dueTodaySectionEl = ref<HTMLElement | null>(null);
const inProgressSectionEl = ref<HTMLElement | null>(null);
const completedSectionEl = ref<HTMLElement | null>(null);
const behindSectionEl = ref<HTMLElement | null>(null);
const dueTodayExpanded = useState('habits.section.due-today.expanded', () => true);
const inProgressExpanded = useState('habits.section.in-progress.expanded', () => true);
const completedExpanded = useState('habits.section.completed.expanded', () => true);
const behindExpanded = useState('habits.section.behind.expanded', () => true);

const compactNumberFormatter = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const shortWeekdayFormatter = new Intl.DateTimeFormat(undefined, { weekday: 'short' });

const activeHabits = computed(() => (habits.value || []).filter((habit) => !habit.archivedAt));
const archivedHabitCount = computed(() => (habits.value || []).filter((habit) => !!habit.archivedAt).length);
const habitsExample = computed(() => (
  activeHabits.value.length === 0 && archivedHabitCount.value === 0 && !examplesDismissed.value.habits
    ? FIRST_LOAD_EXAMPLES.habits
    : null
));
const activeHabitsById = computed<Record<string, Habit>>(() =>
  Object.fromEntries(activeHabits.value.map((habit) => [habit.id, habit])) as Record<string, Habit>
);

const periodOptions = computed(() => ({ weekStartsOn: weekStartsOn.value }));
const entryPreloadRequests = computed(() =>
  buildHabitEntryPreloadRequests(activeHabits.value, todayKey.value, weekStartsOn.value)
);
const entriesReadyForView = computed(() => areRangesLoaded(entryPreloadRequests.value));

const entriesByHabit = computed<Record<string, HabitEntry[]>>(() => {
  const next: Record<string, HabitEntry[]> = {};
  for (const habit of activeHabits.value) {
    next[habit.id] = entriesMap.value[habit.id] || [];
  }
  return next;
});

const habitsPageResolved = computed(() => habitsPageStatus.value === 'success' || habitsPageStatus.value === 'error');
const hasAuthenticatedSession = computed(() => !!supabaseUser.value || !!supabaseSession.value);
const loading = computed(() => {
  if (!authBootstrapReady.value && activeHabits.value.length === 0) return true;
  if (!habitsApi.hasLoaded.value && activeHabits.value.length === 0) return true;
  if (!habitsPageResolved.value && activeHabits.value.length === 0) return true;
  if (habitsApi.loading.value && activeHabits.value.length === 0) return true;
  if (!activeHabits.value.length) return false;
  if (isDemoMode.value) return false;
  return !entriesReadyForView.value;
});

const confirmDeleting = computed(() => {
  const id = deleteConfirmHabit.value?.id;
  return !!id && deletingId.value === id;
});

const skeletonCards = Array.from({ length: 6 }, (_, index) => index);
const HABIT_HISTORY_VISIBLE_BARS = 7;
const MOBILE_HISTORY_INITIAL_PERIODS = 5;
const MOBILE_HISTORY_BATCH_SIZE = 5;
const MOBILE_HISTORY_NAVIGATION_BUFFER = 10;
const MAX_EXPLICIT_LOGGED_DOTS = 18;
const mobileHistoryLimitByHabit = ref<Record<string, number>>({});
const mobileHistoryNavigationLimitByHabit = ref<Record<string, number>>({});
const mobileHistoryPreparingByHabit = ref<Record<string, boolean>>({});
const mobileHistoryLoadingByHabit = ref<Record<string, boolean>>({});
const mobileHistoryNavigatingByHabit = ref<Record<string, boolean>>({});
const mobileHistoryErrorByHabit = ref<Record<string, string | null>>({});
const mobileHistorySessionByHabit = ref<Record<string, number>>({});
const habitCardGridBaseClass = 'mx-auto grid w-full grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] gap-8';

function habitCardGridClassFor(count: number): string {
  if (count <= 1) return `${habitCardGridBaseClass} max-w-[20rem]`;
  if (count === 2) return `${habitCardGridBaseClass} max-w-[42rem]`;
  if (count === 3) return `${habitCardGridBaseClass} max-w-[64rem]`;
  return `${habitCardGridBaseClass} max-w-none`;
}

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

function addDaysKey(dateKey: string, days: number): string {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + days);
  return formatDateKey(date);
}

const exampleHabit = computed<Habit>(() => {
  const now = '2024-01-01T00:00:00.000Z';
  const startDate = addDaysKey(todayKey.value, -48);
  return {
    id: 'example-habit',
    title: FIRST_LOAD_EXAMPLES.habits.title,
    description: 'Read for 120 minutes each week.',
    startDate,
    endDate: null,
    missedEntryMode: 'neutral',
    sortOrder: 0,
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
    archivePeriods: [],
    hasEntries: true,
    currentConfig: {
      id: 'example-habit-config',
      habitId: 'example-habit',
      effectiveFrom: startDate,
      trackingMode: 'measured',
      direction: 'at-least',
      boolean: null,
      measured: {
        category: 'time',
        unit: 'min',
        timeFormat: 'minutes',
        goalValue: 120,
        goalUnit: 'min',
        cadenceInterval: 1,
        cadenceUnit: 'week'
      },
      createdAt: now,
      updatedAt: now
    }
  };
});

const exampleHabitEntries = computed<HabitEntry[]>(() => (
  (() => {
    const now = '2024-01-01T00:00:00.000Z';
    const habit = exampleHabit.value;
    const currentBounds = getHabitPeriodBounds(habit, todayKey.value, periodOptions.value);
    const completedTotals = [135, 150, 95, 125, 140, 110];
    const completedPeriods: Array<{ start: string; end: string }> = [];
    let cursor = addDaysKey(currentBounds.start, -1);

    while (completedPeriods.length < completedTotals.length) {
      const bounds = getHabitPeriodBounds(habit, cursor, periodOptions.value);
      completedPeriods.unshift(bounds);
      cursor = addDaysKey(bounds.start, -1);
    }

    const clampToPeriod = (dateKey: string, start: string, end: string) => {
      if (dateKey < start) return start;
      if (dateKey > end) return end;
      return dateKey;
    };

    const entries: HabitEntry[] = [];
    const pushEntry = (id: string, entryDate: string, valueNumber: number) => {
      entries.push({
        id,
        habitId: 'example-habit',
        entryDate,
        valueNumber,
        valueCount: null,
        valueParts: null,
        note: null,
        createdAt: now,
        updatedAt: now
      });
    };

    completedPeriods.forEach((period, index) => {
      const total = completedTotals[index] ?? 120;
      const firstValue = Math.round(total * 0.58);
      const secondValue = total - firstValue;
      const firstDate = clampToPeriod(addDaysKey(period.start, 1), period.start, period.end);
      const secondDate = clampToPeriod(addDaysKey(period.end, -1), period.start, period.end);
      pushEntry(`example-habit-entry-${index}-a`, firstDate, firstValue);
      pushEntry(`example-habit-entry-${index}-b`, secondDate === firstDate ? period.end : secondDate, secondValue);
    });

    pushEntry('example-habit-entry-current-a', clampToPeriod(addDaysKey(todayKey.value, -2), currentBounds.start, todayKey.value), 55);
    pushEntry('example-habit-entry-current-b', todayKey.value, 35);

    return entries;
  })()
));

const exampleHabitVisible = computed(() => activeHabits.value.length === 0 && !!habitsExample.value);

function isExampleHabit(habit: Pick<Habit, 'id'>): boolean {
  return exampleHabitVisible.value && habit.id === exampleHabit.value.id;
}

function entriesForHabit(habit: Habit): HabitEntry[] {
  if (isExampleHabit(habit)) return exampleHabitEntries.value;
  return entriesByHabit.value[habit.id] || [];
}

function entryForHabitDate(habit: Habit, dateKey: string): HabitEntry | undefined {
  if (isExampleHabit(habit)) {
    return exampleHabitEntries.value.find((entry) => entry.entryDate === dateKey);
  }
  return byDate.value[dateKey]?.[habit.id];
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

function formatNumberCompact(value: number): string {
  return compactNumberFormatter.format(Number.isFinite(value) ? value : 0);
}

function hasEntryReport(entry: HabitEntry | undefined | null): boolean {
  if (!entry) return false;
  return entry.valueCount != null || entry.valueNumber != null || entry.valueParts != null;
}

function countsAsLoggedToday(habit: Habit, entry: HabitEntry | undefined | null): boolean {
  if (!entry) return false;

  const config = habit.currentConfig;
  if (config?.trackingMode === 'boolean' && config.boolean?.oncePerDay) {
    return entry.valueCount != null;
  }

  if (entry.valueCount != null) return entry.valueCount > 0;
  if (entry.valueNumber != null) return entry.valueNumber > 0;
  if (entry.valueParts) {
    return Object.values(entry.valueParts).some((value) => (value ?? 0) > 0);
  }

  return false;
}

function normalizeDirection(direction: unknown): 'at-least' | 'at-most' {
  const raw = String(direction || '').toLowerCase().replace(/_/g, '-').trim();
  return raw.includes('most') ? 'at-most' : 'at-least';
}

function isHabitScheduledOnDate(habit: Habit, dateKey: string): boolean {
  if (dateKey < habit.startDate) return false;
  if (habit.endDate && dateKey > habit.endDate) return false;
  if (habitPausedOnDate(habit, dateKey)) return false;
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

function toCapitalCaseLabel(label: string): string {
  return label.replace(/\b[a-z]/g, (match) => match.toUpperCase());
}

function formatCadenceLabel(habit: Habit): string {
  const config = habit.currentConfig;
  if (!config) return 'Habit';

  const shortUnit = (unit: string) => (unit === 'week' ? 'w' : unit === 'month' ? 'm' : 'd');
  const labelFor = (unit: string, interval: number) => {
    if (interval === 1) {
      if (unit === 'day') return 'Daily';
      if (unit === 'week') return 'Weekly';
      if (unit === 'month') return 'Monthly';
    }
    return `Every ${interval}${shortUnit(unit)}`;
  };

  if (config.trackingMode === 'boolean' && config.boolean) {
    return labelFor(config.boolean.unit, config.boolean.interval || 1);
  }

  if (config.trackingMode === 'measured' && config.measured) {
    return labelFor(config.measured.cadenceUnit, config.measured.cadenceInterval || 1);
  }

  return 'Habit';
}

function formatTrackingLabel(habit: Habit): string {
  const config = habit.currentConfig;
  if (!config) return 'Habit';
  if (config.trackingMode === 'boolean') {
    return (config.boolean?.oncePerDay && (config.boolean.count || 1) === 1) ? 'Check' : 'Count';
  }
  if (config.measured?.category === 'time') return 'Time';
  if (config.measured?.category === 'count') return 'Count';
  if (config.measured?.category === 'distance') return 'Distance';
  if (config.measured?.category === 'weight') return 'Weight';
  if (config.measured?.category === 'volume') return 'Volume';
  if (config.measured?.category === 'energy') return 'Energy';
  if (config.measured?.category === 'money') return 'Money';
  return 'Measure';
}

function historyVisualForHabit(_habit: Habit): HabitHistoryVisual {
  // Match the card reference: show a compact "pulse" bar history for all habits.
  return 'bars';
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
      return formatTimeProgressDuration(scalar, measured.timeFormat, measured.goalUnit || measured.unit);
    }

    const unit = measured.goalUnit || measured.unit || '';
    return `${formatNumberCompact(scalar)}${unit ? ` ${unit}` : ''}`;
  }

  return formatNumberCompact(scalar);
}

function formatProgressSummary(habit: Habit, actual: number, required: number | null, hasReports: boolean): string {
  const binaryLabel = formatSingleDayBinaryProgressLabel(habit, actual, hasReports);
  if (binaryLabel) return binaryLabel;
  if (required == null) return formatScalarForHabit(habit, actual);

  const direction = normalizeDirection(habit.currentConfig?.direction);
  if (direction === 'at-most') {
    if (actual > required) return `Over by ${formatScalarForHabit(habit, actual - required)}`;
    if (required === 0) return 'Within limit';
    return `${formatScalarForHabit(habit, Math.max(required - actual, 0))} left`;
  }

  if (actual >= required) return `${formatScalarForHabit(habit, actual)} complete`;
  return `${formatScalarForHabit(habit, Math.max(required - actual, 0))} to go`;
}

function effectiveHabitForDate(habit: Habit, dateKey: string): Habit {
  if (isExampleHabit(habit)) return habit;
  const config = resolveHabitConfigForDate(
    configsByHabitId.value[habit.id] ?? [],
    dateKey,
    habit.currentConfig
  );
  return habitWithConfig(habit, config);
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

function compactProgressTokensForHabit(
  habit: Habit,
  actual: number,
  required: number | null,
  hasReports: boolean
): { actualLabel: string; goalLabel: string | null } {
  const binaryLabel = formatSingleDayBinaryProgressLabel(habit, actual, hasReports);
  if (binaryLabel) return { actualLabel: binaryLabel, goalLabel: null };

  const actualToken = compactValueTokenForHabit(habit, actual);
  const actualLabel = `${actualToken.text}${required == null && actualToken.hint ? actualToken.hint : ''}`;
  if (required == null) return { actualLabel, goalLabel: null };

  const requiredToken = compactValueTokenForHabit(habit, required);
  const goalLabel = `${requiredToken.text}${requiredToken.hint ?? ''}`;
  return { actualLabel: actualToken.text, goalLabel: goalLabel || null };
}

function compactProgressSummaryForHabit(habit: Habit, actual: number, required: number | null, hasReports: boolean): string {
  const tokens = compactProgressTokensForHabit(habit, actual, required, hasReports);
  return tokens.goalLabel ? `${tokens.actualLabel}/${tokens.goalLabel}` : tokens.actualLabel;
}

function historySummaryForPeriod(
  habit: Habit,
  start: string,
  end: string,
  actual: number,
  required: number | null,
  hasReports: boolean
) {
  const tokens = compactProgressTokensForHabit(habit, actual, required, hasReports);
  return {
    title: formatHabitPeriodLabel(start, end),
    detail: compactProgressSummaryForHabit(habit, actual, required, hasReports),
    ...tokens
  };
}

function isSingleCheckHabit(habit: Habit): boolean {
  return isSingleDayBinaryHabit(habit);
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
  status: ReturnType<typeof getHabitPeriodStatus>,
  evaluationDate = todayKey.value
): {
  successDecided: boolean;
  failureDecided: boolean;
  undecided: boolean;
} {
  const direction = normalizeDirection(habit.currentConfig?.direction);
  const windowClosed = status.end < evaluationDate;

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
      return {
        text: formatTimeProgressDuration(value, measured.timeFormat, measured.goalUnit || measured.unit),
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
      ? (direction === 'at-least' && actual > 0 ? 'warning' : 'error')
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
  const dayHabit = effectiveHabitForDate(habit, dateKey);
  const entry = entryForHabitDate(habit, dateKey);
  const hasReport = hasEntryReport(entry);
  const direction = normalizeDirection(dayHabit.currentConfig?.direction);
  const currentBounds = getHabitPeriodBounds(habit, todayKey.value, periodOptions.value);
  const canBackfillCurrentCadenceWindow =
    usesMultiDayCadence(habit)
    && direction === 'at-most'
    && dateKey < habit.startDate
    && dateKey >= currentBounds.start
    && dateKey <= todayKey.value;
  const isInactive = (!canBackfillCurrentCadenceWindow && dateKey < habit.startDate) || !!(habit.endDate && dateKey > habit.endDate) || habitPausedOnDate(habit, dateKey);
  const isFuture = dateKey > todayKey.value;
  const { actual, required } = dayActualAndRequired(dayHabit, entry);
  const progressTokens = compactProgressTokensForHabit(dayHabit, actual, required, hasReport);
  const decision = getPeriodDecisionState(habit, periodStatus);
  const periodVisualTone = getHabitPeriodVisualState(
    habit,
    entriesForHabit(habit),
    periodStatus.end,
    todayKey.value,
    periodOptions.value
  ).color;
  const unreportedCadenceDay = usesMultiDayCadence(habit) && !hasReport && actual <= 0;
  const isCurrentCadenceWindow = periodStatus.start <= todayKey.value && periodStatus.end >= todayKey.value;

  let fill = 0;
  let overFill = 0;
  let tone: HabitCardTone = 'neutral';
  const isPastDay = dateKey < todayKey.value;
  const outcomeCollapsed = decision.successDecided || decision.failureDecided;

  if (!isInactive && !isFuture) {
    if (!usesMultiDayCadence(habit)) {
      const dayState = getHabitDayTileState(dayHabit, entry, dateKey, todayKey.value);
      tone = dayState.color;
      fill = markerFillForUi(
        dayState.fill
        ?? (
          dayState.color === 'success' || dayState.color === 'error'
            ? 1
            : 0
        )
      );
      overFill = dayState.exceeded ? markerFillForUi(1) : 0;
    } else if (direction === 'at-least' && isCountStyleHabit(dayHabit)) {
      if (actual > 0) {
        fill = markerFillForUi(1);
        tone = 'success';
      } else if (unreportedCadenceDay) {
        fill = 0;
        tone = 'neutral';
      } else {
        fill = periodVisualTone === 'error' ? markerFillForUi(1) : 0;
        tone = periodVisualTone;
      }
    } else if (periodStatus.required != null && periodStatus.required > 0) {
      const ratio = actual / periodStatus.required;
      fill = markerFillForUi(ratio);

      if (direction === 'at-most') {
        if (unreportedCadenceDay) {
          fill = 0;
          tone = 'neutral';
        } else if (hasReport && actual <= 0) {
          // Explicit "not done" report for avoid goals should show a solid success fill.
          fill = markerFillForUi(1);
          tone = 'success';
        } else if (decision.failureDecided) {
          tone = 'error';
        } else if (decision.successDecided) {
          tone = 'success';
        } else if (hasReport) {
          tone = 'success';
        } else {
          tone = 'neutral';
        }
      } else {
        if (decision.successDecided) {
          tone = 'success';
        } else if (decision.failureDecided) {
          tone = actual > 0 ? 'warning' : periodVisualTone;
        } else if (actual > 0) {
          tone = isCurrentCadenceWindow ? 'success' : 'warning';
        } else {
          tone = periodVisualTone;
        }
        if (unreportedCadenceDay) {
          tone = 'neutral';
          fill = 0;
        } else if (tone === 'error' && actual <= 0) {
          fill = markerFillForUi(1);
        }
        overFill = decision.successDecided && ratio > 1 ? markerFillForUi(ratio - 1) : 0;
      }
    } else {
      const dayState = getHabitDayTileState(dayHabit, entry, dateKey, todayKey.value);
      fill = markerFillForUi(dayState.fill ?? 0);
      tone = dayState.color;
    }

    const noProgressOrFill = actual <= 0 && fill <= 0;
    if (outcomeCollapsed && noProgressOrFill && !unreportedCadenceDay) {
      if (isPastDay || dateKey === todayKey.value) {
        tone = periodVisualTone;
      }
    }
  }

  return {
    key: dateKey,
    label: weekdayShortLabel(dateKey),
    dateLabel: String(parseDateKey(dateKey).getDate()),
    tooltip: isInactive ? 'Outside schedule' : compactProgressSummaryForHabit(dayHabit, actual, required, hasReport),
    actualLabel: progressTokens.actualLabel,
    goalLabel: progressTokens.goalLabel,
    hasReport,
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

function buildMultiDayHistory(habit: Habit, entries: HabitEntry[], limit: number): HabitHistoryItem[] {
  const items: HabitHistoryItem[] = [];
  const currentBounds = getHabitPeriodBounds(habit, todayKey.value, periodOptions.value);
  let cursor = addDays(currentBounds.start, -1);
  const completedPeriods: Array<{ start: string; end: string; habit: Habit }> = [];
  let guard = 0;

  while (completedPeriods.length < Math.max(0, limit - 1) && guard < Math.max(60, limit * 6)) {
    if (cursor < habit.startDate) break;
    const periodHabit = effectiveHabitForDate(habit, cursor);
    const bounds = getHabitPeriodBounds(periodHabit, cursor, periodOptions.value);
    if (habit.endDate && bounds.start > habit.endDate) {
      cursor = addDays(bounds.start, -1);
      guard += 1;
      continue;
    }
    if (bounds.end < habit.startDate) break;
    completedPeriods.unshift({ ...bounds, habit: periodHabit });
    cursor = addDays(bounds.start, -1);
    guard += 1;
  }

  for (const bounds of completedPeriods) {
    if (bounds.end < habit.startDate) continue;
    if (habit.endDate && bounds.start > habit.endDate) continue;
    const periodHabit = bounds.habit;
    const status = getHabitPeriodStatus(periodHabit, entries, bounds.end, periodOptions.value);
    const visual = getHabitPeriodStackState(periodHabit, entries, bounds.end, todayKey.value, periodOptions.value);
    const tone = visual?.color || 'neutral';
    const decision = getPeriodDecisionState(periodHabit, status);
    const progress = progressDisplayForPeriod(
      periodHabit,
      status.actual,
      status.required,
      bounds.start,
      bounds.end,
      decision,
      status.hasReports,
      tone
    );
    const tooltip = historySummaryForPeriod(periodHabit, bounds.start, bounds.end, status.actual, status.required, status.hasReports);

    items.push({
      key: `${bounds.start}:${bounds.end}`,
      config: periodHabit.currentConfig,
      startDate: bounds.start,
      endDate: bounds.end,
      label: formatHabitPeriodLabel(bounds.start, bounds.end),
      tooltipTitle: tooltip.title,
      tooltipDetail: tooltip.detail,
      actualLabel: tooltip.actualLabel,
      goalLabel: tooltip.goalLabel,
      tone,
      actualValue: status.actual,
      hasReports: status.hasReports,
      progress,
      isCurrent: false,
      isPassed: tone === 'success',
      isInactive: false
    });
  }

  const currentStatus = getHabitPeriodStatus(habit, entries, todayKey.value, periodOptions.value);
  const currentDecision = getPeriodDecisionState(habit, currentStatus);
  const currentVisualTone = getHabitPeriodStackState(habit, entries, todayKey.value, todayKey.value, periodOptions.value).color;
  const currentTooltip = historySummaryForPeriod(habit, currentBounds.start, currentBounds.end, currentStatus.actual, currentStatus.required, currentStatus.hasReports);

  items.push({
    key: `current:${currentBounds.start}:${currentBounds.end}`,
    config: habit.currentConfig,
    startDate: currentBounds.start,
    endDate: currentBounds.end,
    label: formatHabitPeriodLabel(currentBounds.start, currentBounds.end),
    tooltipTitle: currentTooltip.title,
    tooltipDetail: currentTooltip.detail,
    actualLabel: currentTooltip.actualLabel,
    goalLabel: currentTooltip.goalLabel,
    tone: currentVisualTone,
    actualValue: currentStatus.actual,
    hasReports: currentStatus.hasReports,
    progress: progressDisplayForPeriod(
      habit,
      currentStatus.actual,
      currentStatus.required,
      currentStatus.start,
      currentStatus.end,
      currentDecision,
      currentStatus.hasReports,
      currentVisualTone
    ),
    isCurrent: true,
    isUndecided: currentDecision.undecided,
    isPassed: currentDecision.successDecided
  });

  return items;
}

function buildHistory(habit: Habit, entries: HabitEntry[], limit: number): HabitHistoryItem[] {
  // Walk historical windows using the configuration effective at each cursor.
  // This also handles cadence changes (for example weekly -> daily) without
  // forcing all older entries into the current cadence shape.
  return buildMultiDayHistory(habit, entries, limit);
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
  hasReports = false,
  visualTone: HabitCardTone = 'neutral'
): HabitProgressDisplay {
  const direction = normalizeDirection(habit.currentConfig?.direction);
  const baseRatio = required && required > 0 ? actual / required : 0;
  const layout = progressLayoutFor(start, end);
  const periodStatus = {
    start,
    end,
    actual,
    required,
    satisfied: decision.successDecided ? true : decision.failureDecided ? false : null,
    hasReports
  } as ReturnType<typeof getHabitPeriodStatus>;
  const markers = layout === 'single-day' ? [] : buildPeriodMarkers(habit, start, end, periodStatus);

  let tone: HabitCardTone = 'neutral';
  let ratio = 0;
  let overRatio = 0;
  let isOverLimit = false;

  if (required == null) {
    tone = actual > 0 ? 'success' : visualTone;
    ratio = actual > 0 || visualTone === 'error' ? 1 : 0;
  } else if (required <= 0) {
    if (direction === 'at-most' && actual > required) {
      tone = 'error';
      ratio = 1;
      isOverLimit = true;
    } else if (direction === 'at-most' && hasReports) {
      tone = 'success';
      ratio = 1;
    } else {
      tone = actual > 0 ? 'success' : visualTone;
      ratio = actual > 0 || visualTone === 'error' ? 1 : 0;
    }
  } else if (direction === 'at-most') {
    if (decision.failureDecided) {
      tone = 'error';
      ratio = 1;
      isOverLimit = true;
    } else {
      ratio = clamp01(baseRatio);
      tone = (decision.successDecided || hasReports) ? 'success' : visualTone;
    }
  } else {
    ratio = clamp01(baseRatio);
    if (decision.successDecided) {
      tone = 'success';
      overRatio = clamp01(baseRatio - 1);
    } else if (decision.failureDecided) {
      tone = actual > 0 ? 'warning' : visualTone;
      if (tone === 'error' && actual <= 0) {
        ratio = 1;
      }
    } else if (actual > 0) {
      tone = 'warning';
    } else {
      tone = visualTone;
      if (tone === 'error') {
        ratio = 1;
      }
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
    rangeLabel: formatHabitPeriodLabel(start, end),
    summaryLabel: formatProgressSummary(habit, actual, required, hasReports),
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

function buildHabitCard(habit: Habit, sourceEntries?: HabitEntry[], anchorDate = todayKey.value): HabitCardSummary {
  const allEntries = sourceEntries ?? entriesByHabit.value[habit.id] ?? [];
  const entries = anchorDate === todayKey.value
    ? allEntries
    : allEntries.filter(entry => entry.entryDate <= anchorDate);
  const anchorHabit = effectiveHabitForDate(habit, anchorDate);
  const currentStatus = getHabitPeriodStatus(anchorHabit, entries, anchorDate, periodOptions.value);
  const currentDecision = getPeriodDecisionState(anchorHabit, currentStatus, anchorDate);
  const currentVisualTone = getHabitPeriodVisualState(anchorHabit, entries, anchorDate, anchorDate, periodOptions.value).color;
  const progress = progressDisplayForPeriod(
    anchorHabit,
    currentStatus.actual,
    currentStatus.required,
    currentStatus.start,
    currentStatus.end,
    currentDecision,
    currentStatus.hasReports,
    currentVisualTone
  );
  const classification = getHomeHabitStatusSummary(anchorHabit, entries, anchorDate, periodOptions.value);
  const visibleHistoryLimit = mobileHistoryLimitByHabit.value[habit.id]
    ?? (useMobileShell.value ? MOBILE_HISTORY_INITIAL_PERIODS : HABIT_HISTORY_VISIBLE_BARS);
  const historyLimit = Math.max(
    visibleHistoryLimit,
    mobileHistoryNavigationLimitByHabit.value[habit.id] ?? visibleHistoryLimit
  );
  const historyItems = buildHistory(habit, allEntries, historyLimit);
  if (anchorDate !== todayKey.value && !historyItems.some(item => anchorDate >= item.startDate && anchorDate <= item.endDate)) {
    const anchorTooltip = historySummaryForPeriod(
      anchorHabit,
      currentStatus.start,
      currentStatus.end,
      currentStatus.actual,
      currentStatus.required,
      currentStatus.hasReports
    );
    historyItems.push({
      key: `anchor:${currentStatus.start}:${currentStatus.end}`,
      config: anchorHabit.currentConfig,
      startDate: currentStatus.start,
      endDate: currentStatus.end,
      label: formatHabitPeriodLabel(currentStatus.start, currentStatus.end),
      tooltipTitle: anchorTooltip.title,
      tooltipDetail: anchorTooltip.detail,
      actualLabel: anchorTooltip.actualLabel,
      goalLabel: anchorTooltip.goalLabel,
      tone: currentVisualTone,
      actualValue: currentStatus.actual,
      hasReports: currentStatus.hasReports,
      progress,
      isCurrent: false,
      isPassed: currentDecision.successDecided,
      isInactive: false
    });
    historyItems.sort((left, right) => left.startDate.localeCompare(right.startDate));
  }
  const oldestHistoryItem = historyItems[0] ?? null;
  const historyHasMore = Boolean(oldestHistoryItem && oldestHistoryItem.startDate > habit.startDate);
  const historyEmpty = historyItems.length === 1 && !!historyItems[0]?.isUndecided;
  const historySuccessCount = historyItems.filter((item) => item.tone === 'success').length;
  const historyVisibleCount = historyItems.length;

  return {
    habit,
    title: habit.title,
    description: habit.description ?? null,
    iconName: resolveHabitIcon(habit.title, habit.description),
    trackingLabel: formatTrackingLabel(anchorHabit),
    cadenceLabel: toCapitalCaseLabel(formatCadenceLabel(anchorHabit)),
    streak: classification.streak,
    streakTone: classification.streak > 0 ? 'warning' : 'neutral',
    outlineTone: classification.bucket === 'completed' ? 'success' : classification.bucket === 'due-today' ? 'warning' : classification.bucket === 'behind' ? 'error' : 'neutral',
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
    hasCurrentPeriodEntries: currentStatus.hasReports,
    progress,
    historyLabel: toCapitalCaseLabel('History'),
    historyCountLabel: historyEmpty ? 'No History' : `${historySuccessCount}/${historyVisibleCount}`,
    historyPeriodLabel: historyEmpty ? '' : historyPeriodLabelForCount(habit, historyVisibleCount),
    historyEmpty,
    historyVisual: historyVisualForHabit(habit),
    historyItems,
    historyHasMore,
    primaryActionLabel: 'Log'
  };
}

const cards = computed(() => {
  return activeHabits.value.map((habit) => buildHabitCard(habit));
});
const exampleHabitCard = computed(() => (
  habitsExample.value ? buildHabitCard(exampleHabit.value, exampleHabitEntries.value) : null
));
const snapshotCards = computed(() => {
  const example = exampleHabitCard.value;
  return example && activeHabits.value.length === 0 ? [example] : cards.value;
});

const displayedSnapshotCards = computed(() => snapshotCards.value.map((card) => {
  if (webHabitLogOverlayVisible.value && modalResolutionBaseline.value?.habit.id === card.habit.id) {
    return modalResolutionBaseline.value;
  }
  const transition = webHabitResolutionTransitions.value[card.habit.id];
  return transition ? { ...transition.card, sectionKey: transition.sourceSection } : card;
}));
const dueTodayCards = computed(() => displayedSnapshotCards.value.filter((card) => card.sectionKey === 'due-today'));
const inProgressCards = computed(() => displayedSnapshotCards.value.filter((card) => card.sectionKey === 'in-progress'));
const completedCards = computed(() => displayedSnapshotCards.value.filter((card) => card.sectionKey === 'completed'));
const behindCards = computed(() => displayedSnapshotCards.value.filter((card) => card.sectionKey === 'behind'));
const flatCards = computed(() => displayedSnapshotCards.value.filter(card => !isExampleHabit(card.habit)));

const sectionCards = computed(() => ([
  { key: 'due-today' as const, title: 'Due Today', tone: 'warning' as const, cards: dueTodayCards.value },
  { key: 'in-progress' as const, title: 'In Progress', tone: 'neutral' as const, cards: inProgressCards.value },
  { key: 'completed' as const, title: 'Completed', tone: 'success' as const, cards: completedCards.value },
  { key: 'behind' as const, title: 'Behind', tone: 'error' as const, cards: behindCards.value }
]).filter((section) => Array.isArray(section.cards) && section.cards.length > 0));
const bannerPills = computed(() => ([
  { key: 'due-today' as const, title: 'Due Today', tone: 'warning' as const, count: snapshotCards.value.filter(card => card.sectionKey === 'due-today').length },
  { key: 'in-progress' as const, title: 'In Progress', tone: 'neutral' as const, count: snapshotCards.value.filter(card => card.sectionKey === 'in-progress').length },
  { key: 'completed' as const, title: 'Completed', tone: 'success' as const, count: snapshotCards.value.filter(card => card.sectionKey === 'completed').length },
  { key: 'behind' as const, title: 'Behind', tone: 'error' as const, count: snapshotCards.value.filter(card => card.sectionKey === 'behind').length }
]));

const earliestMobileHabitDate = computed(() => {
  if (activeHabits.value.length) {
    const earliest = activeHabits.value.reduce((candidate, habit) => habit.startDate < candidate ? habit.startDate : candidate, activeHabits.value[0]!.startDate);
    return earliest > todayKey.value ? todayKey.value : earliest;
  }
  return exampleHabitVisible.value ? exampleHabit.value.startDate : todayKey.value;
});
const mobileHabitsForDate = computed(() => activeHabits.value.filter(habit => isHabitScheduledOnDate(habit, mobileSelectedDateKey.value)));
const mobileCards = computed(() => mobileHabitsForDate.value.map(habit => {
  const card = buildHabitCard(habit, entriesForHabit(habit), mobileSelectedDateKey.value);
  if (mobileSelectedDateKey.value === todayKey.value || card.sectionKey !== 'due-today') return card;
  return { ...card, statusLabel: 'Due on this day', sectionLabel: 'Due on this day' };
}));
const mobileExampleHabitCard = computed(() => habitsExample.value && isHabitScheduledOnDate(exampleHabit.value, mobileSelectedDateKey.value)
  ? buildHabitCard(exampleHabit.value, exampleHabitEntries.value, mobileSelectedDateKey.value)
  : null);
const mobileSnapshotCards = computed(() => mobileExampleHabitCard.value && activeHabits.value.length === 0
  ? [mobileExampleHabitCard.value]
  : mobileCards.value);
const mobileDueLabel = computed(() => mobileSelectedDateKey.value === todayKey.value ? 'Due Today' : 'Due That Day');
const mobileSectionCards = computed(() => ([
  { key: 'due-today' as const, title: mobileDueLabel.value, tone: 'warning' as const, cards: mobileSnapshotCards.value.filter(card => card.sectionKey === 'due-today') },
  { key: 'in-progress' as const, title: 'In Progress', tone: 'neutral' as const, cards: mobileSnapshotCards.value.filter(card => card.sectionKey === 'in-progress') },
  { key: 'completed' as const, title: 'Completed', tone: 'success' as const, cards: mobileSnapshotCards.value.filter(card => card.sectionKey === 'completed') },
  { key: 'behind' as const, title: 'Behind', tone: 'error' as const, cards: mobileSnapshotCards.value.filter(card => card.sectionKey === 'behind') }
]).filter(section => section.cards.length > 0));
const mobileBannerPills = computed(() => ([
  { key: 'due-today' as const, title: mobileDueLabel.value, tone: 'warning' as const, count: mobileSnapshotCards.value.filter(card => card.sectionKey === 'due-today').length },
  { key: 'in-progress' as const, title: 'In Progress', tone: 'neutral' as const, count: mobileSnapshotCards.value.filter(card => card.sectionKey === 'in-progress').length },
  { key: 'completed' as const, title: 'Completed', tone: 'success' as const, count: mobileSnapshotCards.value.filter(card => card.sectionKey === 'completed').length },
  { key: 'behind' as const, title: 'Behind', tone: 'error' as const, count: mobileSnapshotCards.value.filter(card => card.sectionKey === 'behind').length }
]));

const mobileSnapshotHabits = computed(() => mobileExampleHabitCard.value && activeHabits.value.length === 0
  ? [exampleHabit.value]
  : mobileHabitsForDate.value);
const mobileLoggedStatuses = computed(() => mobileSnapshotHabits.value.map(habit => ({
  habitId: habit.id,
  logged: countsAsLoggedToday(habit, habit.id === exampleHabit.value.id
    ? exampleHabitEntries.value.find(entry => entry.entryDate === mobileSelectedDateKey.value)
    : byDate.value[mobileSelectedDateKey.value]?.[habit.id])
})));
const mobileLoggedDots = computed(() => {
  const filled = mobileLoggedStatuses.value.filter(item => item.logged).length;
  return Array.from({ length: mobileLoggedStatuses.value.length }, (_, index) => index < filled);
});

function setMobileSelectedDate(dateKey: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
  const earliest = earliestMobileHabitDate.value;
  const clamped = dateKey > todayKey.value
    ? todayKey.value
    : earliest && dateKey < earliest ? earliest : dateKey;
  mobileSelectedDateKey.value = clamped;
}

function moveMobileSelectedDate(days: number) {
  setMobileSelectedDate(addDaysKey(mobileSelectedDateKey.value, days));
}

const mobileDateEntryPreloadRequests = computed(() => (
  buildHabitEntryPreloadRequests(mobileHabitsForDate.value, mobileSelectedDateKey.value, weekStartsOn.value)
));
const mobileHistoricalConfigHabitIds = computed(() => mobileHabitsForDate.value
  .filter(habit => {
    const currentEffectiveFrom = habit.currentConfig?.effectiveFrom;
    return currentEffectiveFrom && mobileSelectedDateKey.value < currentEffectiveFrom
      && !Array.isArray(configsByHabitId.value[habit.id]);
  })
  .map(habit => habit.id));

watch(
  () => [
    mobileDateEntryPreloadRequests.value.map(request => request.key).join('|'),
    mobileHistoricalConfigHabitIds.value.join('|'),
    habitsPageStatus.value
  ] as const,
  async ([, , status]) => {
    const revision = ++mobileDateLoadRevision;
    if (isDemoMode.value || status === 'pending') return;
    const requests = mobileDateEntryPreloadRequests.value.filter(request => (
      request.ids.some(id => !isRangeLoaded(id, { from: request.from, to: request.to }))
    ));
    const configHabitIds = mobileHistoricalConfigHabitIds.value;
    if (!requests.length && !configHabitIds.length) {
      mobileDateLoading.value = false;
      return;
    }
    mobileDateLoading.value = true;
    const results = await Promise.allSettled([
      ...requests.map(request => fetchEntries(request.ids, { from: request.from, to: request.to })),
      ...configHabitIds.map(habitId => ensureHabitDetailDataLoaded(habitId))
    ]);
    if (revision === mobileDateLoadRevision) {
      mobileDateLoading.value = false;
      const configFailed = configHabitIds.some(habitId => Boolean(habitDetailDataErrorByHabitId.value[habitId]));
      if (results.some(result => result.status === 'rejected') || configFailed) {
        toast.add({
          title: 'Could not load this date',
          description: 'Some habit progress may be out of date. Check your connection and try again.',
          color: 'error'
        });
      }
    }
  },
  { immediate: true }
);

watch(todayKey, (nextToday, previousToday) => {
  if (mobileSelectedDateKey.value === previousToday) mobileSelectedDateKey.value = nextToday;
});
watch(earliestMobileHabitDate, earliest => {
  if (earliest && mobileSelectedDateKey.value < earliest) mobileSelectedDateKey.value = earliest;
});

const snapshotHabits = computed(() => (
  exampleHabitCard.value && activeHabits.value.length === 0 ? [exampleHabit.value] : activeHabits.value
));

const habitsScheduledToday = computed(() => snapshotHabits.value.filter((habit) => isHabitScheduledOnDate(habit, todayKey.value)));

function snapshotEntryForHabit(habitId: string) {
  if (habitId === exampleHabit.value.id && exampleHabitVisible.value) {
    return exampleHabitEntries.value.find((entry) => entry.entryDate === todayKey.value) ?? null;
  }
  return byDate.value[todayKey.value]?.[habitId] ?? null;
}

const loggedTodayStatuses = computed(() => habitsScheduledToday.value.map((habit) => ({
  habitId: habit.id,
  logged: countsAsLoggedToday(habit, snapshotEntryForHabit(habit.id))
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

function bannerCardToneClass(tone: HabitCardTone): string {
  if (tone === 'success') {
    return 'border-transparent bg-[color:color-mix(in_srgb,var(--habit-glass-success-bg)_72%,var(--tracker-card-bg))]';
  }
  if (tone === 'warning') {
    return 'border-transparent bg-[color:color-mix(in_srgb,var(--habit-glass-attention-bg)_84%,var(--tracker-card-bg))] dark:bg-[var(--habit-glass-attention-bg)]';
  }
  if (tone === 'error') {
    return 'border-transparent bg-[color:color-mix(in_srgb,var(--habit-glass-error-bg)_72%,var(--tracker-card-bg))]';
  }
  return 'border-transparent bg-[color:color-mix(in_srgb,var(--habit-in-progress-bg)_76%,var(--tracker-card-bg))]';
}

function sectionHeaderClass(_tone: HabitCardTone): string {
  return 'text-default';
}

function sectionAccentClass(tone: HabitCardTone): string {
  if (tone === 'success') return 'border-transparent bg-[color:color-mix(in_srgb,var(--habit-glass-success-bg)_64%,var(--tracker-card-bg))] text-[var(--habit-mark-success)]';
  if (tone === 'warning') return 'border-transparent bg-[color:color-mix(in_srgb,var(--habit-glass-attention-bg)_84%,var(--tracker-card-bg))] text-[var(--habit-count-attention-text)]';
  if (tone === 'error') return 'border-transparent bg-[color:color-mix(in_srgb,var(--habit-glass-error-bg)_64%,var(--tracker-card-bg))] text-[var(--habit-count-error-text)]';
  return 'border-transparent bg-[color:color-mix(in_srgb,var(--habit-in-progress-bg)_76%,var(--tracker-card-bg))] text-[var(--habit-in-progress-text)]';
}

watch(
  () => [entryPreloadRequests.value.map((request) => request.key).join('|'), habitsPageStatus.value] as const,
  async ([, status]) => {
    if (isDemoMode.value) return;
    if (status === 'pending') return;
    const requests = entryPreloadRequests.value;
    if (!requests.length) return;
    await Promise.allSettled(requests.map((request) => fetchEntries(request.ids, { from: request.from, to: request.to })));
  },
  { immediate: true }
);

if (import.meta.client) {
  watch(
    [authBootstrapReady, hasAuthenticatedSession, () => habitsApi.hasLoaded.value, () => habitsPageStatus.value],
    async ([ready, authenticated, loaded, status]) => {
      if (!ready || !authenticated || loaded || isDemoMode.value) return;
      if (status === 'pending') return;
      try {
        await habitsApi.refresh({ force: true });
      } catch {
        console.warn('[Habits] auth_ready_refresh_failed');
      }
    },
    { immediate: true }
  );
}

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

async function openTodayModal(habitId: string, dateKey = todayKey.value) {
  if (modalOpeningId.value) return;
  const habit = activeHabitsById.value[habitId];
  if (!habit) return;
  modalOpeningId.value = habitId;
  try {
    const period = getHabitPeriodBounds(habit, dateKey, { weekStartsOn: weekStartsOn.value })
    await fetchEntries([habitId], { from: period.start, to: period.end }, { force: true });
    modalResolutionBaseline.value = useMobileShell.value
      ? buildHabitCard(habit, entriesForHabit(habit), dateKey)
      : cards.value.find(card => card.habit.id === habitId) ?? null;
    modalHabit.value = habit;
    modalDate.value = dateKey;
    habitResolutionGate.begin({ habitId, dateKey });
    webHabitLogOverlayVisible.value = !useMobileShell.value;
    mobileHabitLogOverlayVisible.value = useMobileShell.value;
    modalOpen.value = true;
    if (groupedReminderDate.value) {
      groupedReminderDate.value = null
      await clearReminderDestinationQuery()
    }
  } catch {
    console.error('[Habits] entry_refresh_failed');
    toast.add({
      title: 'Could not load this entry',
      description: 'Check your connection and try again.',
      color: 'error'
    });
  } finally {
    if (modalOpeningId.value === habitId) modalOpeningId.value = null;
  }
}

const handledReminderDestination = ref<string | null>(null)
const clearReminderDestinationQuery = async () => {
  const query = { ...route.query }
  delete query.habitId
  delete query.date
  await router.replace({ query })
}

watch(
  () => [route.query.habitId, route.query.date, habitsApi.hasLoaded.value, habitsPageResolved.value] as const,
  async ([habitId, dateKey, loaded, resolved]) => {
    if (typeof habitId !== 'string' || !habitId) {
      const validGroupedDate = typeof dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)
        ? dateKey : null
      if (validGroupedDate && loaded && resolved) {
        const key = `group:${validGroupedDate}`
        if (handledReminderDestination.value !== key) {
          handledReminderDestination.value = key
          groupedReminderDate.value = validGroupedDate
          if (useMobileShell.value) setMobileSelectedDate(validGroupedDate)
          const label = new Intl.DateTimeFormat('en-GB', {
            day: 'numeric', month: 'short', year: 'numeric'
          }).format(parseDateKey(validGroupedDate))
          toast.add({
            title: 'Choose a habit to log',
            description: `This reminder is for ${label}.`,
            color: 'primary'
          })
        }
      } else {
        handledReminderDestination.value = null
        groupedReminderDate.value = null
      }
      return
    }
    if (!loaded || !resolved) return
    const validDate = typeof dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)
      ? dateKey
      : todayKey.value
    const key = `${habitId}:${validDate}`
    if (handledReminderDestination.value === key) return
    handledReminderDestination.value = key
    if (activeHabitsById.value[habitId]) {
      await openTodayModal(habitId, validDate)
    }
    await clearReminderDestinationQuery()
  },
  { immediate: true, flush: 'post' }
)

function openMobileHabitLog(payload: { habitId: string; dateKey: string }) {
  void openTodayModal(payload.habitId, groupedReminderDate.value ?? payload.dateKey)
}

function historyWindowStart(habit: Habit, itemLimit: number): string {
  const current = getHabitPeriodBounds(habit, todayKey.value, periodOptions.value)
  let earliest = current.start
  let cursor = addDays(current.start, -1)
  let remaining = Math.max(0, itemLimit - 1)
  let guard = 0

  while (remaining > 0 && cursor >= habit.startDate && guard < Math.max(60, itemLimit * 6)) {
    const periodHabit = effectiveHabitForDate(habit, cursor)
    const bounds = getHabitPeriodBounds(periodHabit, cursor, periodOptions.value)
    earliest = bounds.start
    cursor = addDays(bounds.start, -1)
    remaining -= 1
    guard += 1
  }

  return earliest < habit.startDate ? habit.startDate : earliest
}

async function prepareMobileHabitDetail({ habitId, dateKey }: { habitId: string; dateKey: string }) {
  if (!habitId || isExampleHabit({ id: habitId })) return
  const habit = activeHabitsById.value[habitId]
  if (!habit) return
  const session = mobileHistorySessionByHabit.value[habitId] ?? 0
  const needsConfig = !Array.isArray(configsByHabitId.value[habitId])
  mobileHistoryPreparingByHabit.value = { ...mobileHistoryPreparingByHabit.value, [habitId]: true }
  mobileHistoryErrorByHabit.value = { ...mobileHistoryErrorByHabit.value, [habitId]: null }
  try {
    if (needsConfig) await ensureHabitDetailDataLoaded(habitId)
    if (!Array.isArray(configsByHabitId.value[habitId])) {
      throw new Error(habitDetailDataErrorByHabitId.value[habitId] || 'Could not load habit history')
    }

    const targetLimit = Math.max(
      mobileHistoryNavigationLimitByHabit.value[habitId] ?? 0,
      MOBILE_HISTORY_NAVIGATION_BUFFER
    )
    const recentRange = { from: historyWindowStart(habit, targetLimit), to: todayKey.value }
    const targetHabit = effectiveHabitForDate(habit, dateKey)
    const targetBounds = getHabitPeriodBounds(targetHabit, dateKey, periodOptions.value)
    const targetRange = {
      from: targetBounds.start < habit.startDate ? habit.startDate : targetBounds.start,
      to: targetBounds.end > todayKey.value ? todayKey.value : targetBounds.end
    }
    const ranges = targetRange.from >= recentRange.from
      ? [recentRange]
      : [recentRange, targetRange]
    await Promise.all(ranges.map(range => fetchEntries([habitId], range)))
    if ((mobileHistorySessionByHabit.value[habitId] ?? 0) === session) {
      mobileHistoryNavigationLimitByHabit.value = {
        ...mobileHistoryNavigationLimitByHabit.value,
        [habitId]: targetLimit
      }
    }
  } catch (error) {
    if ((mobileHistorySessionByHabit.value[habitId] ?? 0) !== session) return
    mobileHistoryErrorByHabit.value = {
      ...mobileHistoryErrorByHabit.value,
      [habitId]: error instanceof Error ? error.message : 'Could not load habit history'
    }
  } finally {
    if ((mobileHistorySessionByHabit.value[habitId] ?? 0) === session) {
      mobileHistoryPreparingByHabit.value = { ...mobileHistoryPreparingByHabit.value, [habitId]: false }
    }
  }
}

async function loadOlderHabitHistory(habitId: string) {
  if (mobileHistoryLoadingByHabit.value[habitId]) return
  const habit = activeHabitsById.value[habitId]
  if (!habit) return
  const session = mobileHistorySessionByHabit.value[habitId] ?? 0

  mobileHistoryLoadingByHabit.value = { ...mobileHistoryLoadingByHabit.value, [habitId]: true }
  mobileHistoryErrorByHabit.value = { ...mobileHistoryErrorByHabit.value, [habitId]: null }
  try {
    await ensureHabitDetailDataLoaded(habitId)
    if (!Array.isArray(configsByHabitId.value[habitId])) {
      throw new Error(habitDetailDataErrorByHabitId.value[habitId] || 'Could not load habit history')
    }

    const currentLimit = mobileHistoryLimitByHabit.value[habitId]
      ?? (useMobileShell.value ? MOBILE_HISTORY_INITIAL_PERIODS : HABIT_HISTORY_VISIBLE_BARS)
    const nextLimit = currentLimit + MOBILE_HISTORY_BATCH_SIZE
    const currentStart = historyWindowStart(habit, currentLimit)
    const nextStart = historyWindowStart(habit, nextLimit)
    const nextEnd = addDays(currentStart, -1)

    if (nextStart <= nextEnd) {
      await fetchEntries([habitId], { from: nextStart, to: nextEnd })
    }
    if ((mobileHistorySessionByHabit.value[habitId] ?? 0) === session) {
      mobileHistoryLimitByHabit.value = { ...mobileHistoryLimitByHabit.value, [habitId]: nextLimit }
    }
  } catch (error) {
    if ((mobileHistorySessionByHabit.value[habitId] ?? 0) !== session) return
    mobileHistoryErrorByHabit.value = {
      ...mobileHistoryErrorByHabit.value,
      [habitId]: error instanceof Error ? error.message : 'Could not load earlier periods'
    }
  } finally {
    if ((mobileHistorySessionByHabit.value[habitId] ?? 0) === session) {
      mobileHistoryLoadingByHabit.value = { ...mobileHistoryLoadingByHabit.value, [habitId]: false }
    }
  }
}

async function navigateOlderMobileHabitPeriod(habitId: string) {
  if (mobileHistoryNavigatingByHabit.value[habitId]) return
  const habit = activeHabitsById.value[habitId]
  if (!habit) return
  const session = mobileHistorySessionByHabit.value[habitId] ?? 0

  mobileHistoryNavigatingByHabit.value = { ...mobileHistoryNavigatingByHabit.value, [habitId]: true }
  mobileHistoryErrorByHabit.value = { ...mobileHistoryErrorByHabit.value, [habitId]: null }
  try {
    await ensureHabitDetailDataLoaded(habitId)
    if (!Array.isArray(configsByHabitId.value[habitId])) {
      throw new Error(habitDetailDataErrorByHabitId.value[habitId] || 'Could not load habit history')
    }

    const visibleLimit = mobileHistoryLimitByHabit.value[habitId] ?? MOBILE_HISTORY_INITIAL_PERIODS
    const currentLimit = Math.max(
      visibleLimit,
      mobileHistoryNavigationLimitByHabit.value[habitId] ?? visibleLimit
    )
    const nextLimit = currentLimit + MOBILE_HISTORY_BATCH_SIZE
    const currentStart = historyWindowStart(habit, currentLimit)
    const nextStart = historyWindowStart(habit, nextLimit)
    const nextEnd = addDays(currentStart, -1)

    const range = { from: nextStart, to: nextEnd }
    const cached = nextStart <= nextEnd && isRangeLoaded(habitId, range)
    if (cached && nextStart < currentStart) {
      mobileHistoryNavigationLimitByHabit.value = {
        ...mobileHistoryNavigationLimitByHabit.value,
        [habitId]: nextLimit
      }
    }
    if (nextStart <= nextEnd) {
      // Cached ranges are revealed synchronously, while fetchEntries quietly
      // applies its TTL policy and refreshes stale data without blocking the
      // period transition. Uncached ranges remain pessimistic.
      if (cached) {
        void fetchEntries([habitId], range).catch(() => {})
      } else {
        await fetchEntries([habitId], range)
      }
    }
    if (!cached && (mobileHistorySessionByHabit.value[habitId] ?? 0) === session && nextStart < currentStart) {
      mobileHistoryNavigationLimitByHabit.value = {
        ...mobileHistoryNavigationLimitByHabit.value,
        [habitId]: nextLimit
      }
    }
  } catch (error) {
    if ((mobileHistorySessionByHabit.value[habitId] ?? 0) !== session) return
    mobileHistoryErrorByHabit.value = {
      ...mobileHistoryErrorByHabit.value,
      [habitId]: error instanceof Error ? error.message : 'Could not load the previous period'
    }
  } finally {
    if ((mobileHistorySessionByHabit.value[habitId] ?? 0) === session) {
      mobileHistoryNavigatingByHabit.value = { ...mobileHistoryNavigatingByHabit.value, [habitId]: false }
    }
  }
}

async function prefetchOlderMobileHabitPeriods(habitId: string) {
  if (mobileHistoryNavigatingByHabit.value[habitId]) return
  const habit = activeHabitsById.value[habitId]
  if (!habit || !Array.isArray(configsByHabitId.value[habitId])) return
  const session = mobileHistorySessionByHabit.value[habitId] ?? 0
  const visibleLimit = mobileHistoryLimitByHabit.value[habitId] ?? MOBILE_HISTORY_INITIAL_PERIODS
  const currentLimit = Math.max(
    visibleLimit,
    mobileHistoryNavigationLimitByHabit.value[habitId] ?? visibleLimit
  )
  const nextLimit = currentLimit + MOBILE_HISTORY_BATCH_SIZE
  const currentStart = historyWindowStart(habit, currentLimit)
  const nextStart = historyWindowStart(habit, nextLimit)
  const nextEnd = addDays(currentStart, -1)
  if (nextStart >= currentStart) return

  try {
    const range = { from: nextStart, to: nextEnd }
    const cached = nextStart <= nextEnd && isRangeLoaded(habitId, range)
    if (cached) {
      mobileHistoryNavigationLimitByHabit.value = {
        ...mobileHistoryNavigationLimitByHabit.value,
        [habitId]: Math.max(mobileHistoryNavigationLimitByHabit.value[habitId] ?? 0, nextLimit)
      }
      void fetchEntries([habitId], range).catch(() => {})
      return
    }
    if (nextStart <= nextEnd) await fetchEntries([habitId], range)
    if ((mobileHistorySessionByHabit.value[habitId] ?? 0) !== session) return
    mobileHistoryNavigationLimitByHabit.value = {
      ...mobileHistoryNavigationLimitByHabit.value,
      [habitId]: Math.max(mobileHistoryNavigationLimitByHabit.value[habitId] ?? 0, nextLimit)
    }
  } catch {
    // Read-ahead is opportunistic. The explicit previous-period action owns
    // user-visible loading and recovery if this background request fails.
  }
}

function resetMobileHabitHistory(habitId: string) {
  const withoutHabit = <T,>(record: Record<string, T>) => {
    const { [habitId]: _removed, ...rest } = record
    return rest
  }

  mobileHistorySessionByHabit.value = {
    ...mobileHistorySessionByHabit.value,
    [habitId]: (mobileHistorySessionByHabit.value[habitId] ?? 0) + 1
  }
  mobileHistoryLimitByHabit.value = withoutHabit(mobileHistoryLimitByHabit.value)
  mobileHistoryNavigationLimitByHabit.value = withoutHabit(mobileHistoryNavigationLimitByHabit.value)
  mobileHistoryPreparingByHabit.value = withoutHabit(mobileHistoryPreparingByHabit.value)
  mobileHistoryLoadingByHabit.value = withoutHabit(mobileHistoryLoadingByHabit.value)
  mobileHistoryNavigatingByHabit.value = withoutHabit(mobileHistoryNavigatingByHabit.value)
  mobileHistoryErrorByHabit.value = withoutHabit(mobileHistoryErrorByHabit.value)
}

let modalDateRequest = 0
async function updateModalDate(dateKey: string | null) {
  if (!dateKey || !modalHabit.value) return
  const habit = modalHabit.value
  const request = ++modalDateRequest
  const period = getHabitPeriodBounds(habit, dateKey, { weekStartsOn: weekStartsOn.value })
  try {
    await fetchEntries([habit.id], { from: period.start, to: period.end }, { force: true })
    if (request === modalDateRequest && modalHabit.value?.id === habit.id) {
      modalDate.value = dateKey
      modalResolutionBaseline.value = cards.value.find(card => card.habit.id === habit.id) ?? null
      habitResolutionGate.begin({ habitId: habit.id, dateKey })
    }
  } catch {
    if (request !== modalDateRequest) return
    console.error('[Habits] selected_day_refresh_failed')
    toast.add({ title: 'Could not load this day', description: 'Check your connection and try again.', color: 'error' })
  }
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
  deletedHabitId.value = null;
  deleteConfirmHabit.value = habit;
  deleteConfirmOpen.value = true;
}

async function confirmDeleteHabit(habit: Habit) {
  if (!habit || deletingId.value) return;
  deletingId.value = habit.id;
  try {
    await removeHabit(habit.id);
    deletedHabitId.value = habit.id;
    deleteConfirmOpen.value = false;
    deleteConfirmHabit.value = null;
  } catch {
    console.error('[Habits] delete_failed');
  } finally {
    deletingId.value = null;
  }
}

function progressForDate(card: HabitCardSummary, dateKey: string | null) {
  const period = dateKey
    ? card.historyItems.find(item => dateKey >= item.startDate && dateKey <= item.endDate)
    : null
  const progress = period?.progress ?? card.progress
  return {
    fill: Math.min(100, Math.max(0, progress.ring.ratio * 100)),
    tone: progress.ring.tone
  }
}

function queueArchive(habitId: string) {
  const habit = activeHabitsById.value[habitId];
  if (!habit) return;
  archivedHabitId.value = null;
  archiving.request(habit);
}

async function confirmArchiveHabit() {
  const id = await archiving.confirm();
  if (id) archivedHabitId.value = id;
}

function clearWebHabitResolution(habitId: string, token: number) {
  const transition = webHabitResolutionTransitions.value[habitId]
  const motion = habitResolutionMotions.value[habitId]
  if (transition && transition.token !== token) return
  if (motion && motion.token !== token) return

  const timer = webHabitResolutionTimers.get(habitId)
  if (timer) clearTimeout(timer)
  webHabitResolutionTimers.delete(habitId)

  if (transition) {
    const { [habitId]: _transition, ...remaining } = webHabitResolutionTransitions.value
    webHabitResolutionTransitions.value = remaining
  }
  if (motion) {
    const { [habitId]: _motion, ...remaining } = habitResolutionMotions.value
    habitResolutionMotions.value = remaining
  }
}

function releaseHabitResolution({ habitId, dateKey }: { habitId: string; dateKey: string }) {
  const previousCard = modalResolutionBaseline.value
  const habit = activeHabitsById.value[habitId]
  const nextCard = useMobileShell.value && habit
    ? buildHabitCard(habit, entriesForHabit(habit), dateKey)
    : cards.value.find(card => card.habit.id === habitId) ?? null
  if (!previousCard || !nextCard) {
    modalResolutionBaseline.value = nextCard
    return
  }

  const previous = progressForDate(previousCard, dateKey)
  const next = progressForDate(nextCard, dateKey)
  const progressChanged = Math.abs(previous.fill - next.fill) > 0.001
  const toneChanged = previous.tone !== next.tone
  if (progressChanged || toneChanged) {
    const outcome: HabitResolutionOutcome = next.tone === 'success' && previous.tone !== 'success'
      ? 'completed'
      : next.tone === 'error' && previous.tone !== 'error'
        ? 'behind'
        : 'progress'
    const previousMotion = habitResolutionMotions.value[habitId]
    const period = getHabitPeriodBounds(nextCard.habit, dateKey, periodOptions.value)
    const motion = createHabitResolutionMotion(previousMotion, {
        habitId,
        dateKey,
        periodStart: period.start,
        periodEnd: period.end,
        fromProgress: previous.fill,
        toProgress: next.fill,
        outcome,
        before: { progress: previous.fill, tone: previous.tone, section: previousCard.sectionKey },
        after: { progress: next.fill, tone: next.tone, section: nextCard.sectionKey }
    })
    habitResolutionMotions.value = {
      ...habitResolutionMotions.value,
      [habitId]: motion
    }

    if (!useMobileShell.value) {
      if (previousCard.sectionKey !== nextCard.sectionKey) {
        webHabitResolutionTransitions.value = {
          ...webHabitResolutionTransitions.value,
          [habitId]: {
            card: nextCard,
            sourceSection: previousCard.sectionKey,
            targetSection: nextCard.sectionKey,
            token: motion.token
          }
        }
      }
      const existingTimer = webHabitResolutionTimers.get(habitId)
      if (existingTimer) clearTimeout(existingTimer)
      webHabitResolutionTimers.set(habitId, setTimeout(
        () => clearWebHabitResolution(habitId, motion.token),
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : HABIT_RESOLUTION_TIMEOUT_MS
      ))
    }
  }
  modalResolutionBaseline.value = nextCard
}

function handleHabitLogOptimistic(event: HabitLogMutationEvent) {
  habitResolutionGate.noteMutation(event)
}

function handleHabitLogSaved(event: HabitLogMutationEvent) {
  habitResolutionGate.settle(event, true)
  void contextualReminderOffer.checkAfterMeaningfulAction()
}

function handleHabitLogFailed(event: HabitLogMutationEvent) {
  habitResolutionGate.settle(event, false)
}

function handleHabitLogIdle(event: HabitLogIdleEvent) {
  habitResolutionGate.markIdle(event)
}

function handleHabitLogClosed() {
  habitResolutionGate.finishOverlay()
}

onBeforeUnmount(() => {
  for (const timer of webHabitResolutionTimers.values()) clearTimeout(timer)
  webHabitResolutionTimers.clear()
  habitResolutionGate.cancel()
})
</script>

<template>
  <section :style="{ '--habit-resolution-move-duration': `${HABIT_RESOLUTION_MOVE_MS}ms` }">
    <ClientOnly v-if="useMobileShell">
      <MobileHabitsView
        :sections="mobileSectionCards"
        :example="exampleHabitVisible"
        :example-entries="exampleHabitEntries"
        @dismiss-example="dismissExample('habits')"
        :deleted-habit-id="deletedHabitId"
        :archived-habit-id="archivedHabitId"
        :archived-count="archivedHabitCount"
        :ordered-cards="mobileSnapshotCards"
        :divide-into-sections="mobileHabitsDivideIntoSections"
        :status-counts="mobileBannerPills"
        :today-activity="mobileLoggedDots"
        :selected-date-key="mobileSelectedDateKey"
        :today-key="todayKey"
        :earliest-date-key="earliestMobileHabitDate"
        :week-starts-on="weekStartsOn === 0 ? 0 : 1"
        :date-loading="mobileDateLoading"
        :loading="loading"
        :error="habitsApi.error.value"
        :show-streak-pill="habitsShowStreakPill"
        :history-loading-by-habit="mobileHistoryLoadingByHabit"
        :history-navigating-by-habit="mobileHistoryNavigatingByHabit"
        :history-preparing-by-habit="mobileHistoryPreparingByHabit"
        :history-error-by-habit="mobileHistoryErrorByHabit"
        :history-visible-count-by-habit="mobileHistoryLimitByHabit"
        :initial-history-visible-count="MOBILE_HISTORY_INITIAL_PERIODS"
        :resolution-motions="habitResolutionMotions"
        :log-overlay-visible="mobileHabitLogOverlayVisible"
        @add="openCreate"
        @manage="openHabitsManager"
        @previous-date="moveMobileSelectedDate(-1)"
        @next-date="moveMobileSelectedDate(1)"
        @go-to-day="setMobileSelectedDate"
        @log="openMobileHabitLog"
        @prepare-detail="prepareMobileHabitDetail"
        @load-older-history="loadOlderHabitHistory"
        @navigate-older-period="navigateOlderMobileHabitPeriod"
        @prefetch-older-periods="prefetchOlderMobileHabitPeriods"
        @reset-history="resetMobileHabitHistory"
        @delete="queueDelete"
        @archive="queueArchive"
      />
      <template #fallback>
        <MobileHabitsView
          :sections="[]"
          :status-counts="[]"
          :selected-date-key="todayKey"
          :today-key="todayKey"
          loading
        />
      </template>
    </ClientOnly>

    <div v-else class="space-y-6">
      <div v-if="loading" :class="habitCardGridClassFor(skeletonCards.length)">
        <USkeleton
          v-for="index in skeletonCards"
          :key="index"
          class="app-skeleton app-skeleton-card h-[19rem] w-full rounded-2xl"
        />
      </div>

      <div v-else-if="!activeHabits.length" class="min-h-[calc(100dvh-var(--app-header-h,56px)-5rem)]">
        <div v-if="exampleHabitCard" class="mx-auto flex w-full max-w-[44rem] flex-col gap-6">
          <div class="flex justify-center pb-5">
            <UCard
              :ui="{
                root: 'home-dashboard-card w-fit max-w-full overflow-hidden rounded-md border border-transparent ring-0 shadow-none',
                body: 'px-3.5 py-3 sm:px-3 sm:py-3.5'
              }"
            >
              <div class="grid gap-x-1.5 sm:grid-cols-[8.25rem_minmax(0,1fr)] sm:grid-rows-[auto_auto]">
                <div class="flex min-h-[4.85rem] items-center justify-center border-b border-[color:var(--habit-banner-divider)] px-1.5 text-center sm:row-span-2 sm:border-b-0 sm:border-r sm:pb-0">
                  <div class="mx-auto flex w-[4.7rem] flex-col items-center justify-center leading-4">
                    <span class="block text-sm font-semibold uppercase tracking-[0.12em] text-highlighted">Today's</span>
                    <span class="block text-sm font-semibold uppercase tracking-[0.12em] text-highlighted">Snapshot</span>
                  </div>
                </div>

                <div class="grid w-full px-1 gap-3 pb-3 sm:w-auto sm:grid-cols-4 sm:content-start">
                  <button
                    v-for="section in bannerPills"
                    :key="`example-${section.key}`"
                    type="button"
                    class="flex w-full cursor-default items-center rounded-md border px-2.5 py-0.5 text-left opacity-85 sm:w-[7.55rem]"
                    :class="bannerCardToneClass(section.tone)"
                    disabled
                  >
                    <div class="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1.25 py-1.5 px-1">
                      <span class="flex whitespace-normal text-[10px] font-semibold uppercase leading-[1.28] tracking-[0.14em] text-muted">
                        {{ section.title }}
                      </span>
                      <span class="text-[1.05rem] font-semibold leading-none tracking-tight text-highlighted">{{ section.count }}</span>
                    </div>
                  </button>
                </div>

                <div class="h-full pt-3 border-t border-[color:var(--habit-banner-divider)]">
                  <div class="flex h-full items-center justify-center gap-3">
                    <div
                      class="grid items-center"
                      :style="{ gridTemplateColumns: `repeat(${Math.max(loggedTodayDots?.length || 0, 1)}, minmax(0, 1fr))`, columnGap: 'clamp(0.45rem, 0.95vw, 0.9rem)' }"
                    >
                      <div
                        v-for="(filled, idx) in loggedTodayDots"
                        :key="`example-logged-dot-${idx}`"
                        class="flex items-center justify-center"
                      >
                        <div
                          class="size-2 rounded-full"
                          :class="filled ? 'bg-[var(--journal-green-badge)]' : 'bg-[var(--ui-bg)]'"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </UCard>
          </div>

          <div class="relative mx-auto flex w-full max-w-[64rem] flex-col items-center gap-4 lg:block">
            <div class="mx-auto flex w-full max-w-[20rem] flex-col">
              <HabitSummaryCard
                :summary="exampleHabitCard"
                :show-history-footer="habitsShowHistoryFooter"
                :show-streak-pill="habitsShowStreakPill"
                :use-partial-fill="habitsUsePartialFill"
                example
                @clear-example="dismissExample('habits')"
              />
            </div>

            <div
              class="hidden w-4 shrink-0 -translate-x-1/2 items-center justify-center text-muted lg:absolute lg:top-1/2 lg:flex lg:-translate-y-1/2"
              style="left: calc(50% + 10rem + 1.125rem);"
            >
              <UIcon name="i-lucide-chevron-left" class="size-4" />
            </div>

            <ExampleGuide
              class="habit-example-helper-card relative z-20 w-full max-w-[20rem] lg:absolute lg:top-1/2 lg:-translate-y-1/2"
              label="Example habit"
              description="Explore logging, progress, history, and chart view."
              action-label="Create habit"
              dismissible
              @create="openCreate()"
              @dismiss="dismissExample('habits')"
            />
          </div>
        </div>

        <UCard
          v-else
          :ui="{ root: 'home-dashboard-card mx-auto w-full max-w-xl overflow-hidden rounded-md border border-transparent ring-0 shadow-none', body: 'p-6 sm:p-7' }"
        >
          <div class="flex flex-col items-center space-y-5 text-center">
            <div class="space-y-2">
              <h2 class="font-display text-2xl font-semibold tracking-tight text-highlighted">
                {{ archivedHabitCount ? 'All your habits are archived.' : 'Create your first habit.' }}
              </h2>
              <p class="max-w-md text-sm leading-relaxed text-toned">
                {{ archivedHabitCount ? 'Your history is safe. Restore a habit from Manage habits, or start a new one.' : 'Add one repeatable action to start tracking progress.' }}
              </p>
            </div>

            <AppButton
              v-if="archivedHabitCount"
              label="Manage habits"
              icon="i-lucide-list"
              size="lg"
              class="w-fit shrink-0 px-5"
              @click="openHabitsManager()"
            />
            <AppButton
              label="Add Habit"
              icon="i-lucide-plus"
              size="lg"
              :tone="archivedHabitCount ? 'secondary' : 'primary'"
              class="w-fit shrink-0 px-5"
              @click="openCreate()"
            />
          </div>
        </UCard>
      </div>

      <template v-else>
        <div class="flex justify-center pb-5">
          <UCard
            :ui="{
              root: 'home-dashboard-card w-fit max-w-full overflow-hidden rounded-md border border-transparent ring-0 shadow-none',
              body: 'px-3.5 py-3 sm:px-3 sm:py-3.5'
            }"
          >
            <div class="grid gap-x-1.5 sm:grid-cols-[8.25rem_minmax(0,1fr)] sm:grid-rows-[auto_auto]">
              <div class="flex min-h-[4.85rem] items-center justify-center border-b border-[color:var(--habit-banner-divider)] px-1.5 text-center sm:row-span-2 sm:border-b-0 sm:border-r sm:pb-0">
                <div class="mx-auto flex w-[4.7rem] flex-col items-center justify-center leading-4">
                  <span class="block text-sm font-semibold uppercase tracking-[0.12em] text-highlighted">Today's</span>
                  <span class="block text-sm font-semibold uppercase tracking-[0.12em] text-highlighted">Snapshot</span>
                </div>
              </div>

              <div class="grid w-full px-1 gap-3 pb-3 sm:w-auto sm:grid-cols-4 sm:content-start">
                <button
                  v-for="section in bannerPills"
                  :key="section.key"
                  type="button"
                  class="flex w-full items-center rounded-md border px-2.5 py-0.5 text-left transition duration-150 sm:w-[7.55rem]"
                  :class="[
                    bannerCardToneClass(section.tone),
                    sectionEnabled && section.count ? 'cursor-pointer hover:brightness-[1.03]' : 'cursor-default opacity-85'
                  ]"
                  :disabled="!sectionEnabled || !section.count"
                  @click="scrollToSection(section.key)"
                >
                  <div class="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1.25 py-1.5 px-1">
                    <span class="flex whitespace-normal text-[10px] font-semibold uppercase leading-[1.28] tracking-[0.14em] text-muted">
                      {{ section.title }}
                    </span>
                    <span class="text-[1.05rem] font-semibold leading-none tracking-tight text-highlighted">{{ section.count }}</span>
                  </div>
                </button>
              </div>

              <div class="h-full pt-3 border-t border-[color:var(--habit-banner-divider)]">
                <div class="flex h-full items-center justify-center gap-3">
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
                          :class="index <= loggedTodayPercentageDots ? 'bg-[var(--journal-green-badge)]' : 'bg-[var(--ui-bg)]'"
                        />
                      </div>
                    </div>
                  </UTooltip>

                  <div
                    v-else
                    class="grid items-center"
                    :style="{ gridTemplateColumns: `repeat(${Math.max(loggedTodayDots?.length || 0, 1)}, minmax(0, 1fr))`, columnGap: 'clamp(0.45rem, 0.95vw, 0.9rem)' }"
                  >
                    <div
                      v-for="(filled, idx) in loggedTodayDots"
                      :key="`logged-dot-${idx}`"
                      class="flex items-center justify-center"
                    >
                      <div
                        class="size-2 rounded-full"
                        :class="filled ? 'bg-[var(--journal-green-badge)]' : 'bg-[var(--ui-bg)]'"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </UCard>
        </div>

        <template v-if="!sectionEnabled">
          <div :class="habitCardGridClassFor(flatCards.length)">
            <HabitSummaryCard
              v-for="card in flatCards"
              :key="card.habit.id"
              :summary="card"
              :history-loading="mobileHistoryLoadingByHabit[card.habit.id]"
              :history-error="mobileHistoryErrorByHabit[card.habit.id]"
              @load-older="loadOlderHabitHistory"
              :show-history-footer="habitsShowHistoryFooter"
              :show-streak-pill="habitsShowStreakPill"
              :use-partial-fill="habitsUsePartialFill"
              :deleting="deletingId === card.habit.id"
              :archiving="archiving.pending.value && archiving.candidate.value?.id === card.habit.id"
              :resolution-motion="habitResolutionMotions[card.habit.id]"
              @open="openTodayModal"
              @chart="openChart"
              @edit="editHabit"
              @delete="queueDelete"
              @archive="queueArchive"
              @resolution-finished="clearWebHabitResolution(card.habit.id, $event)"
            />
          </div>
        </template>

        <template v-else>
          <TransitionGroup name="habit-sections" tag="div" class="space-y-6">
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
                <span class="text-md font-medium tracking-tight text-highlighted">
                  {{ section.title }}
                </span>
                <span
                  class="inline-flex items-center justify-center rounded-full text-sm font-semibold tabular-nums py-1.5 min-w-[1.75rem] leading-none"
                  :class="sectionAccentClass(section.tone)"
                >
                  {{ section.cards?.length || 0 }}
                </span>
                <span
                  class="inline-flex size-7 items-center justify-center rounded-full border border-transparent bg-transparent text-muted transition-colors duration-200 hover:bg-muted/20"
                  :class="isSectionExpanded(section.key) ? 'rotate-180' : ''"
                >
                  <UIcon name="i-lucide-chevron-down" class="size-4" />
                </span>
              </button>
            </div>

            <TransitionGroup v-if="isSectionExpanded(section.key)" name="habit-grid" tag="div" :class="habitCardGridClassFor(section.cards?.length || 0)">
              <HabitSummaryCard
                v-for="card in section.cards || []"
                :key="card.habit.id"
                :summary="card"
                :history-loading="mobileHistoryLoadingByHabit[card.habit.id]"
                :history-error="mobileHistoryErrorByHabit[card.habit.id]"
                @load-older="loadOlderHabitHistory"
                :show-history-footer="habitsShowHistoryFooter"
                :show-streak-pill="habitsShowStreakPill"
                :use-partial-fill="habitsUsePartialFill"
                :deleting="deletingId === card.habit.id"
                :archiving="archiving.pending.value && archiving.candidate.value?.id === card.habit.id"
                :resolution-motion="habitResolutionMotions[card.habit.id]"
                @open="openTodayModal"
                @chart="openChart"
                @edit="editHabit"
                @delete="queueDelete"
                @archive="queueArchive"
                @resolution-finished="clearWebHabitResolution(card.habit.id, $event)"
              />
            </TransitionGroup>
          </section>
          </TransitionGroup>
        </template>
      </template>
    </div>

    <ClientOnly>
      <ArchiveHabitConfirmModal
        :open="archiving.open.value" :habit="archiving.candidate.value"
        :loading="archiving.pending.value" :error="archiving.error.value"
        @close="archiving.dismiss" @confirm="confirmArchiveHabit"
      />
      <DeleteHabitConfirmModal
        v-if="deleteConfirmOpen || !!deleteConfirmHabit"
        v-model:open="deleteConfirmOpen"
        :habit="deleteConfirmHabit"
        :loading="confirmDeleting"
        @confirm="confirmDeleteHabit"
      />

      <HabitDayModal
        v-if="!!modalHabit && !!modalDate"
        v-model:open="modalOpen"
        :habit="modalHabit"
        :date="modalDate"
        :mobile="useMobileShell"
        @update:date="updateModalDate"
        @optimistic="handleHabitLogOptimistic"
        @saved="handleHabitLogSaved"
        @failed="handleHabitLogFailed"
        @idle="handleHabitLogIdle"
        @closed="handleHabitLogClosed"
      />

      <HabitChartModal
        v-if="chartOpen && !!chartHabit"
        v-model:open="chartOpen"
        :habit="chartHabit"
      />
    </ClientOnly>
  </section>
</template>

<style scoped>
.habit-grid-enter-active,
.habit-grid-leave-active,
.habit-sections-enter-active,
.habit-sections-leave-active {
  transition: opacity var(--habit-resolution-move-duration) ease, transform var(--habit-resolution-move-duration) cubic-bezier(.45,0,.55,1);
}
.habit-grid-move,
.habit-sections-move {
  transition: transform var(--habit-resolution-move-duration) cubic-bezier(.45,0,.55,1);
}
.habit-grid-enter-from,
.habit-grid-leave-to,
.habit-sections-enter-from,
.habit-sections-leave-to {
  opacity: 0;
  transform: translateY(6px);
}
@media (prefers-reduced-motion: reduce) {
  .habit-grid-enter-active,
  .habit-grid-leave-active,
  .habit-grid-move,
  .habit-sections-enter-active,
  .habit-sections-leave-active,
  .habit-sections-move { transition: none; }
  .habit-grid-enter-from,
  .habit-grid-leave-to,
  .habit-sections-enter-from,
  .habit-sections-leave-to { transform: none; }
}
@media (min-width: 64rem) {
  .habit-example-helper-card {
    left: calc(50% + 10rem + 2.25rem);
  }
}
</style>
