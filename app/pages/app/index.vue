<script setup lang="ts">
import { useTodayKeyState } from '~/composables/useTodayState';
import { exampleResurfacingSourceDate } from '~~/lib/domain/firstLoadExamples';
import type { Habit } from '~~/lib/domain/habits';
import type { HomeHabitSummaryItem, HomeHabitsSummary, ResurfacingCardPayload } from '~~/lib/domain/home';
import type { JournalStatusSelections } from '~~/lib/domain/journal';
import {
  changedJournalDayFields, getEnabledJournalStatusSeries, journalDayFields, mergeJournalDayMetadata
} from '~~/lib/domain/journal';
import { toOnThisDayAnalyticsProperties } from '~~/lib/domain/analytics';
import { billingMutationProblem } from '~~/lib/domain/billingErrors';
import { getHomeHabitStatusSummary, toHomeHabitSummaryItem } from '~~/lib/domain/homeHabits';
import { getHabitPeriodBounds } from '~~/lib/domain/habitProgress';
import { getHomeResurfacingLayoutStyle } from '~/utils/homeResurfacingLayout';
import { resolveHomeJournalAccent } from '~/utils/homeAccent';
import { todayKey as resolveTodayKey } from '~/utils/dates';
import { createHabitResolutionMotion, type HabitLogIdleEvent, type HabitLogMutationEvent, type HabitResolutionMotion } from '~/types/habitMotion';

definePageMeta({ appView: 'home', middleware: ['first-run'] });

const todayKeyState = useTodayKeyState();
const exampleTodayKey = useExampleTodayKey();
// Read live, never snapshotted: native resume after midnight moves todayKeyState to the new day, and every write,
// open and refresh on this page must follow it (a snapshot kept saving to yesterday).
const todayKey = computed(() => todayKeyState.value);
const { isPreview, useMobileShell } = useMobileShellRuntime();
const mobilePreviewQuery = () => isPreview.value ? { mobileShell: '1' } : {};
const nativeLifecycle = useNativeLifecycle();
const nativeNetwork = useNativeNetworkState();
const appApi = useAppApi();
const contextualReminderOffer = useContextualReminderOffer();

const supabaseUser = useSupabaseUser();
const {
  payload: homeStorePayload,
  error: homeError,
  refresh: refreshHome,
  setPayload: setHomePayload,
  patchJournal: patchHomeJournal,
  patchHabits: patchHomeHabits
} = useHomeData();
const habitsApi = useHabitsApi();
const { items: habits } = habitsApi;
const { map: habitEntriesMap, fetchEntries: fetchHabitEntries } = useHabitEntries();
const toast = useToast();
const { upsertDay, getDay, latestWriteGuard } = useJournalData();
const { capture: captureAnalytics } = useAnalytics();
const { setJournalDetailsDraft } = useHomeComposerDrafts();
const {
  displayName,
  journalCardTintStatusSeriesId,
  journalStatusSeries,
  lastSyncedAt: preferencesLastSyncedAt,
  homeHabitsShowStatusFilters,
  weekStartsOn,
  examplesDismissed,
  dismissExample
} = useUserPreferences();
const { data: initialHomeData, error: initialHomeError } = await useHomePageData(todayKey.value);
const homePayload = computed(() => homeStorePayload.value ?? initialHomeData.value ?? null);

const initialHomeJournalDraft = (() => {
  const journal = homePayload.value?.journal;
  return {
    summary: journal?.summary ?? '',
    statusSelections: { ...(journal?.statusSelections ?? {}) } as JournalStatusSelections,
    initialized: Boolean(homePayload.value?.forDate)
  };
})();

const quickJournalPending = ref(false);
const quickJournalAutosaveQueued = ref(false);
const summaryDraft = ref(initialHomeJournalDraft.summary);
const statusSelectionsDraft = ref<JournalStatusSelections>(initialHomeJournalDraft.statusSelections);
const journalDraftInitialized = ref(initialHomeJournalDraft.initialized);
const journalDraftTouched = ref(false);
let quickJournalAutosaveTimer: ReturnType<typeof setTimeout> | null = null;
// T0056: the confirmed summary and statuses the Today draft started from. A save sends only what differs from it,
// so a stale card never overwrites what another device saved; it moves only by what a successful save sent.
type QuickJournalBaseline = { dateKey: string; text: string; statusSelections: JournalStatusSelections };
let quickJournalBaseline: QuickJournalBaseline | null = null;
let removeNativeResumeListener: (() => void) | null = null;
let homePageUnmounted = false;
const habitDayModalOpen = ref(false);
const habitDayOpeningId = ref<string | null>(null);
const habitDayModalHabit = ref<Habit | null>(null);
const habitDayModalDate = ref<string | null>(null);
const homeHabitResolutionMotions = ref<Record<string, HabitResolutionMotion>>({});
const HABIT_DAY_OPEN_TIMEOUT_MS = 8_000;
const homeHabitResolutionGate = useHabitResolutionSaveGate(releaseHomeHabitResolution);

const withHabitDayOpenTimeout = async <T,>(operation: Promise<T>): Promise<T> => {
  let timeout: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('habit-day-open-timeout')), HABIT_DAY_OPEN_TIMEOUT_MS);
      })
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
};

const homeStoryColumnCookie = useCookie<string | null>('tracker-home-story-column', {
  default: () => null,
  watch: false,
  sameSite: 'lax',
  maxAge: 60 * 60 * 24 * 30
});
const homeZeroHabitsDismissedCookie = useCookie<string | null>('tracker-home-zero-habits-dismissed', {
  default: () => null,
  watch: false,
  sameSite: 'lax',
  maxAge: 60 * 60 * 24 * 365
});

const activeHabits = computed(() => (habits.value || []).filter((habit) => !habit.archivedAt));
const activeHabitsById = computed<Record<string, Habit>>(() =>
  Object.fromEntries(activeHabits.value
    .map((habit) => [habit.id, habit])) as Record<string, Habit>
);

watch(
  () => initialHomeData.value ?? null,
  (next) => {
    if (!next) return;
    const current = homeStorePayload.value;
    if (!current || current.forDate !== next.forDate) {
      setHomePayload(next);
    }
  },
  { immediate: true }
);

const homePageError = computed(() => {
  if (homeError.value) return homeError.value;
  if (!initialHomeError.value) return null;
  return initialHomeError.value instanceof Error
    ? initialHomeError.value.message
    : 'Failed to load home';
});

const greetingName = computed(() => {
  const preferredName = displayName.value?.trim() || homePayload.value?.greetingName?.trim();
  if (preferredName) return preferredName;
  return resolveAccountDisplayName(supabaseUser.value);
});

const greetingMessages = [
  'Have a fantastic day',
  'Today’s a great day to start',
  'Welcome back',
  'Keep going',
  'Every day counts'
] as const;

function stableMessageIndex(seed: string): number {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = Math.imul(hash ^ seed.charCodeAt(index), 0x45d9f3b);
  }
  return Math.abs(hash) % greetingMessages.length;
}

const greetingPhrase = computed(() => {
  const seed = `${todayKey.value}:${homePayload.value?.greetingName ?? greetingName.value}`;
  return greetingMessages[stableMessageIndex(seed)] ?? greetingMessages[0];
});

const headerDate = computed(() => new Date(`${todayKey.value}T00:00:00`));

const headerWeekdayLabel = computed(() => {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short'
  }).format(headerDate.value);
});

const webHeaderWeekdayLabel = computed(() => {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'long'
  }).format(headerDate.value);
});

const headerDateLabel = computed(() => {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(headerDate.value);
});

const mobileHeaderDateLabel = computed(() => {
  const date = new Date(`${todayKey.value}T00:00:00`);
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(date);
});

// The day the journal card shows and saves to: the Home payload's day. After a resume past midnight todayKey moves
// first; the card (and its draft) only moves when the new payload arrives, so a draft never changes days.
const journalDateKey = computed(() => homePayload.value?.forDate ?? todayKey.value);
const journalDayEntry = computed(() => getDay(journalDateKey.value));
const useLiveJournalDisplay = computed(() => {
  const snapshot = homePayload.value?.journalDisplay;
  if (!snapshot) return true;
  if (!preferencesLastSyncedAt.value) return false;
  if (!snapshot.updatedAt) return true;
  return Date.parse(preferencesLastSyncedAt.value) >= Date.parse(snapshot.updatedAt);
});
const homeJournalStatusSeries = computed(() => {
  const snapshot = homePayload.value?.journalDisplay;
  return useLiveJournalDisplay.value || !snapshot
    ? journalStatusSeries.value
    : snapshot.statusSeries;
});
const homeJournalTintStatusSeriesId = computed(() => {
  const snapshot = homePayload.value?.journalDisplay;
  return useLiveJournalDisplay.value || !snapshot
    ? journalCardTintStatusSeriesId.value
    : snapshot.tintStatusSeriesId;
});
const enabledHomeStatusSeries = computed(() => getEnabledJournalStatusSeries(homeJournalStatusSeries.value));
const visibleHomeStatusSeries = computed(() => enabledHomeStatusSeries.value.slice(0, 3));
const mobileHomeStatusSeries = computed(() => enabledHomeStatusSeries.value.slice(0, 5));
const hiddenHomeStatusSeriesCount = computed(() => Math.max(0, enabledHomeStatusSeries.value.length - visibleHomeStatusSeries.value.length));
const todayJournalAccent = computed(() => {
  const journal = homePayload.value?.journal;
  if (!journal) return null;
  return resolveHomeJournalAccent({
    color: journal.color,
    statusSeries: enabledHomeStatusSeries.value,
    statusSelections: statusSelectionsDraft.value,
    preferredSeriesId: homeJournalTintStatusSeriesId.value
  });
});
const activePhases = computed(() => homePayload.value?.activePhases ?? []);
const persistedJournalSummary = computed(() => {
  const day = journalDayEntry.value;
  if (day) return day.text ?? '';
  return homePayload.value?.journal.summary ?? '';
});
const persistedJournalStatusSelections = computed<JournalStatusSelections>(() => {
  const day = journalDayEntry.value;
  if (day) return { ...day.statusSelections };
  return { ...(homePayload.value?.journal.statusSelections ?? {}) };
});
const persistedJournalStatusSignature = computed(() => JSON.stringify(persistedJournalStatusSelections.value));
const draftStatusSignature = computed(() => JSON.stringify(statusSelectionsDraft.value));
const persistedJournalHasDetails = computed(() => {
  const day = journalDayEntry.value;
  if (day) {
    return (day.journalEntry ?? '').trim().length > 0 || (day.mediaCount ?? 0) > 0;
  }
  const journal = homePayload.value?.journal;
  if (!journal) return false;
  return journal.hasJournalEntry || journal.mediaCount > 0;
});
const isJournalDirty = computed(() =>
  summaryDraft.value !== persistedJournalSummary.value || draftStatusSignature.value !== persistedJournalStatusSignature.value
);
const hasSavedJournalCardState = computed(() => {
  return (
    persistedJournalSummary.value.trim().length > 0
    || Object.keys(persistedJournalStatusSelections.value).length > 0
    || persistedJournalHasDetails.value
  );
});
const canSaveJournalDraft = computed(() => {
  return summaryDraft.value.trim().length > 0 || Object.keys(statusSelectionsDraft.value).length > 0;
});

watch(
  () => [homePayload.value?.forDate ?? null, persistedJournalSummary.value, persistedJournalStatusSignature.value] as const,
  ([forDate, summary], previous) => {
    if (!forDate) return;
    const prevForDate = previous?.[0] ?? null;

    if (prevForDate && prevForDate !== forDate) {
      // A pending autosave belongs to the previous day: save it there before the draft resets.
      if (quickJournalAutosaveTimer) {
        resetQuickJournalAutosave();
        saveRolledOverDraft(prevForDate, summaryDraft.value, { ...statusSelectionsDraft.value }, quickJournalBaselineFor(prevForDate));
      }
      journalDraftInitialized.value = false;
    }

    if (!journalDraftInitialized.value || !journalDraftTouched.value || !isJournalDirty.value) {
      summaryDraft.value = summary;
      statusSelectionsDraft.value = { ...persistedJournalStatusSelections.value };
      journalDraftInitialized.value = true;
      journalDraftTouched.value = false;
      quickJournalBaseline = { dateKey: forDate, text: summary, statusSelections: { ...persistedJournalStatusSelections.value } };
    }
  },
  { immediate: true }
);

watch(
  () => [summaryDraft.value, draftStatusSignature.value, hasSavedJournalCardState.value, isJournalDirty.value, journalDraftTouched.value, useMobileShell.value] as const,
  ([, , hasSavedState, dirty, touched, mobileShell]) => {
    if ((!hasSavedState && !mobileShell) || !dirty || !touched) {
      quickJournalAutosaveQueued.value = false;
      resetQuickJournalAutosave();
      return;
    }
    if (quickJournalPending.value) {
      quickJournalAutosaveQueued.value = true;
      return;
    }
    scheduleQuickJournalAutosave();
  }
);

const canToggleResurfacing = import.meta.dev;
const hideResurfacing = useState<boolean>('dev-hide-home-resurfacing', () => false);
const locallySuppressedResurfacingKeys = ref<Set<string>>(new Set());
const suppressingResurfacingKey = ref<string | null>(null);
const currentResurfacingLocallySuppressed = computed(() => {
  const key = homePayload.value?.resurfacing?.resurfacingKey;
  return Boolean(key && locallySuppressedResurfacingKeys.value.has(key));
});
const visibleResurfacingExample = computed(() => {
  if (homePayload.value?.resurfacingSuppressed || currentResurfacingLocallySuppressed.value) return null;
  const examples = homePayload.value?.examples;
  const card = examples?.resurfacing && !examplesDismissed.value.resurfacing ? examples.resurfacing : null;
  if (!card) return null;
  const sourceDate = exampleResurfacingSourceDate(exampleTodayKey.value);
  const dateLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${sourceDate}T12:00:00Z`));
  const key = `example-resurfacing:${exampleTodayKey.value}`;
  return { ...card, candidateKey: key, resurfacingKey: key, sourceDate, dateLabel, headline: dateLabel };
});
const visibleRealResurfacingCard = computed(() => {
  if (canToggleResurfacing && hideResurfacing.value) return null;
  const card = homePayload.value?.resurfacing ?? null;
  return card && !locallySuppressedResurfacingKeys.value.has(card.resurfacingKey) ? card : null;
});
const visibleResurfacingCard = computed(() => {
  if (canToggleResurfacing && hideResurfacing.value) return null;
  return visibleRealResurfacingCard.value ?? visibleResurfacingExample.value ?? null;
});
const hasResurfacing = computed(() => Boolean(visibleResurfacingCard.value));
const hasHabits = computed(() => (homePayload.value?.habits.totalCount ?? 0) > 0);
const zeroHabitsPromptDismissed = computed(() => !hasHabits.value && homeZeroHabitsDismissedCookie.value === '1');
const showHomeHabitsCard = computed(() => hasHabits.value || !zeroHabitsPromptDismissed.value);
const desktopHomeGridClass = computed(() => (
  hasResurfacing.value ? 'home-dashboard-grid--resurfacing' : 'lg:grid-cols-2'
));
const resurfacingColumnStyle = computed<Record<string, string>>(() => (
  hasResurfacing.value ? getHomeResurfacingLayoutStyle(visibleResurfacingCard.value) : {}
));
const homeStoryLayoutKey = computed(() => JSON.stringify({
  hasResurfacing: hasResurfacing.value,
  hasHabits: hasHabits.value,
  resurfacingCandidateKey: visibleResurfacingCard.value?.candidateKey ?? null
}));
const viewedResurfacingCandidateKeys = new Set<string>();
const markedSeenResurfacingCandidateKeys = new Set<string>();
const resurfacingSeenRequests = new Map<string, Promise<void>>();
let lastMeaningfullySeenResurfacingCard: ResurfacingCardPayload | null = null;
const HOME_RESURFACING_SEEN_RETRY_DELAYS_MS = [0, 600, 1800] as const;

function defaultStoryDesktopColumn(): 'left' | 'right' {
  if (hasResurfacing.value) {
    return hasHabits.value ? 'right' : 'left';
  }
  return hasHabits.value ? 'left' : 'right';
}

function readPersistedStoryDesktopColumn(): 'left' | 'right' | null {
  const raw = homeStoryColumnCookie.value;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { key?: string; column?: 'left' | 'right' };
    if (parsed.key !== homeStoryLayoutKey.value) return null;
    return parsed.column === 'left' || parsed.column === 'right' ? parsed.column : null;
  } catch {
    return null;
  }
}

const myStoryDesktopColumn = computed<'left' | 'right'>(() => (
  readPersistedStoryDesktopColumn() ?? defaultStoryDesktopColumn()
));

const formatCadenceUnit = (unit: string, interval: number): string => {
  const base = unit === 'week' ? 'week' : unit === 'month' ? 'month' : 'day';
  return interval === 1 ? base : `${interval} ${base}s`;
};

const formatCadenceLabel = (habit: Habit): string => {
  const config = habit.currentConfig;
  if (!config) return 'Flexible';

  const cadence = (() => {
    if (config.trackingMode === 'boolean' && config.boolean) {
      return {
        unit: config.boolean.unit || 'day',
        interval: config.boolean.interval || 1
      };
    }
    if (config.trackingMode === 'measured' && config.measured) {
      return {
        unit: config.measured.cadenceUnit || 'day',
        interval: config.measured.cadenceInterval || 1
      };
    }
    return null;
  })();

  if (!cadence) return 'Flexible';
  if (cadence.interval <= 1 && cadence.unit === 'day') return 'Daily';
  if (cadence.interval <= 1 && cadence.unit === 'week') return 'Weekly';
  if (cadence.interval <= 1 && cadence.unit === 'month') return 'Monthly';
  return `Every ${formatCadenceUnit(cadence.unit, cadence.interval)}`;
};

const splitSummaryByBucket = (items: HomeHabitSummaryItem[]) => {
  const dueToday = items.filter((item) => item.bucket === 'due-today');
  const inProgress = items.filter((item) => item.bucket === 'in-progress');
  const completed = items.filter((item) => item.bucket === 'completed');
  const behind = items.filter((item) => item.bucket === 'behind');
  return { dueToday, inProgress, completed, behind };
};

const buildOptimisticHomeHabitsSummary = (habitId: string, currentSummary: HomeHabitsSummary): HomeHabitsSummary => {
  const habit = activeHabitsById.value[habitId];
  if (!habit) return currentSummary;

  const entries = habitEntriesMap.value[habitId] || [];
  const status = getHomeHabitStatusSummary(habit, entries, todayKey.value);
  const nextItem = toHomeHabitSummaryItem(
    habit,
    entries,
    todayKey.value,
    formatCadenceLabel(habit),
    status
  );

  const existingItems = [
    ...currentSummary.dueToday,
    ...currentSummary.inProgress,
    ...currentSummary.completed,
    ...currentSummary.behind
  ];
  const existingOrder = new Map(existingItems.map((item, index) => [item.habitId, index]));
  const habitOrder = new Map<string, number>();
  activeHabits.value.forEach((activeHabit, index) => {
    habitOrder.set(activeHabit.id, index);
  });
  const preserved = existingItems.filter((item) => item.habitId !== habitId);
  const nextItems = [...preserved, nextItem];
  const byBucket = splitSummaryByBucket(nextItems);
  const byOrder = (left: HomeHabitSummaryItem, right: HomeHabitSummaryItem) => {
    const leftOrder = habitOrder.get(left.habitId) ?? existingOrder.get(left.habitId) ?? Number.MAX_SAFE_INTEGER;
    const rightOrder = habitOrder.get(right.habitId) ?? existingOrder.get(right.habitId) ?? Number.MAX_SAFE_INTEGER;
    return leftOrder - rightOrder;
  };

  return {
    ...currentSummary,
    dueTodayCount: byBucket.dueToday.length,
    inProgressCount: byBucket.inProgress.length,
    completedCount: byBucket.completed.length,
    behindCount: byBucket.behind.length,
    dueToday: byBucket.dueToday.sort(byOrder),
    inProgress: byBucket.inProgress.sort(byOrder),
    completed: byBucket.completed.sort(byOrder),
    behind: byBucket.behind.sort(byOrder)
  };
};

const triggerHomeHabitCompletionAnimation = (habitId: string, previousSummary: HomeHabitsSummary, nextSummary: HomeHabitsSummary) => {
  const previousItem = [
    ...previousSummary.dueToday,
    ...previousSummary.inProgress,
    ...previousSummary.completed,
    ...previousSummary.behind
  ].find((item) => item.habitId === habitId);
  const nextItem = [
    ...nextSummary.dueToday,
    ...nextSummary.inProgress,
    ...nextSummary.completed,
    ...nextSummary.behind
  ]
    .find((item) => item.habitId === habitId);

  if (!previousItem || !nextItem) return;
  const progressChanged = Math.abs(previousItem.progressFill - nextItem.progressFill) > 0.001;
  const toneChanged = previousItem.progressTone !== nextItem.progressTone;
  if (previousItem.bucket === nextItem.bucket && !progressChanged && !toneChanged) return;

  const habit = habits.value.find(item => item.id === habitId);
  const period = habit
    ? getHabitPeriodBounds(habit, todayKey.value, { weekStartsOn: weekStartsOn.value })
    : { start: todayKey.value, end: todayKey.value };

  const previousMotion = homeHabitResolutionMotions.value[habitId];
  homeHabitResolutionMotions.value = {
    ...homeHabitResolutionMotions.value,
    [habitId]: createHabitResolutionMotion(previousMotion, {
      habitId,
      dateKey: todayKey.value,
      periodStart: period.start,
      periodEnd: period.end,
      fromProgress: previousItem.progressFill * 100,
      toProgress: nextItem.progressFill * 100,
      outcome: nextItem.bucket === 'completed'
        ? 'completed'
        : nextItem.bucket === 'behind'
          ? 'behind'
          : 'progress',
      before: { progress: previousItem.progressFill * 100, tone: previousItem.progressTone, section: previousItem.bucket },
      after: { progress: nextItem.progressFill * 100, tone: nextItem.progressTone, section: nextItem.bucket }
    })
  };
};

const resetQuickJournalAutosave = () => {
  if (quickJournalAutosaveTimer) {
    clearTimeout(quickJournalAutosaveTimer);
    quickJournalAutosaveTimer = null;
  }
};

const scheduleQuickJournalAutosave = () => {
  resetQuickJournalAutosave();
  if ((!hasSavedJournalCardState.value && !useMobileShell.value) || !isJournalDirty.value || quickJournalPending.value) return;
  quickJournalAutosaveTimer = setTimeout(() => {
    void persistQuickJournal({
      text: summaryDraft.value,
      statusSelections: statusSelectionsDraft.value
    });
  }, 700);
};

const handleSummaryDraftUpdate = (value: string) => {
  summaryDraft.value = value;
  journalDraftTouched.value = true;
};

const handleStatusSelect = (seriesId: string, optionId: string | null) => {
  if (optionId) {
    statusSelectionsDraft.value = {
      ...statusSelectionsDraft.value,
      [seriesId]: optionId
    };
  } else {
    const { [seriesId]: _removed, ...rest } = statusSelectionsDraft.value;
    statusSelectionsDraft.value = rest;
  }
  journalDraftTouched.value = true;
};

// The baseline a Today save of `dateKey` diffs against: the draft's own, else what is confirmed for that day.
function quickJournalBaselineFor(dateKey: string): QuickJournalBaseline {
  if (quickJournalBaseline?.dateKey === dateKey) return quickJournalBaseline;
  const day = getDay(dateKey);
  if (day) return { dateKey, text: day.text ?? '', statusSelections: { ...day.statusSelections } };
  const journal = homePayload.value?.forDate === dateKey ? homePayload.value.journal : undefined;
  return { dateKey, text: journal?.summary ?? '', statusSelections: { ...(journal?.statusSelections ?? {}) } };
}

// Today edits only the summary and statuses: never send the long entry or tags it merely displays.
function quickJournalPatch(baseline: QuickJournalBaseline, text: string, statusSelections: JournalStatusSelections) {
  return changedJournalDayFields(
    journalDayFields({ text: baseline.text, statusSelections: baseline.statusSelections }),
    journalDayFields({ text, statusSelections }),
    ['text', 'statusSelections']
  );
}

function advanceQuickJournalBaseline(dateKey: string, patch: ReturnType<typeof quickJournalPatch>) {
  if (quickJournalBaseline?.dateKey !== dateKey) return;
  quickJournalBaseline = {
    dateKey,
    text: patch.text ?? quickJournalBaseline.text,
    statusSelections: patch.statusSelections ? { ...patch.statusSelections } : quickJournalBaseline.statusSelections
  };
}

// The day-change flush: written straight to its own day, whether or not that day is cached and even while another
// Today save runs (day writes are ordered per date). A failure keeps the text in a persistent Retry toast.
function saveRolledOverDraft(dateKey: string, text: string, statusSelections: JournalStatusSelections, baseline: QuickJournalBaseline) {
  const metadata = mergeJournalDayMetadata(getDay(dateKey) ?? {}, { statusSelections });
  const patch = quickJournalPatch(baseline, text, metadata.statusSelections);
  if (!Object.keys(patch).length) return;
  const write = upsertDay(dateKey, patch);
  const isLatest = latestWriteGuard(dateKey);
  write.catch((error) => {
    if (billingMutationProblem(error)?.code === 'access_archived' || !isLatest()) return;
    toast.add({
      id: `journal-rollover-failed-${dateKey}`,
      title: 'Journal entry not saved',
      description: `Your entry for ${dateKey} could not be saved. Check your connection and try again.`,
      color: 'error',
      duration: 0,
      actions: [{ label: 'Retry', onClick: () => { if (isLatest()) saveRolledOverDraft(dateKey, text, statusSelections, baseline); } }]
    });
  });
}

// Resolves false when the write was refused because the trial ended: the app-wide archive offer already answers
// it and the draft stays, so it is not rethrown as an unhandled error.
const persistQuickJournal = async (next: { text: string; statusSelections: JournalStatusSelections; dateKey?: string }) => {
  const dateKey = next.dateKey ?? journalDateKey.value;
  const current = getDay(dateKey) ?? (homePayload.value?.forDate === dateKey ? homePayload.value.journal : undefined);
  if (!current || quickJournalPending.value) return true;

  const metadata = mergeJournalDayMetadata(current, {
    statusSelections: next.statusSelections
  });
  const patch = quickJournalPatch(quickJournalBaselineFor(dateKey), next.text, metadata.statusSelections);
  if (!Object.keys(patch).length) return true;

  quickJournalPending.value = true;
  quickJournalAutosaveQueued.value = false;
  try {
    await upsertDay(dateKey, patch);
    advanceQuickJournalBaseline(dateKey, patch);
    void contextualReminderOffer.checkAfterMeaningfulAction('journal');
    if (homePayload.value?.forDate === dateKey) patchHomeJournal({
      summary: next.text,
      journalEntry: current.journalEntry,
      color: metadata.color,
      statusSelections: metadata.statusSelections,
      tagIds: current.tagIds
    });
    return true;
  } catch (error) {
    if (billingMutationProblem(error)?.code === 'access_archived') return false;
    throw error;
  } finally {
    quickJournalPending.value = false;
    if (quickJournalAutosaveQueued.value) {
      scheduleQuickJournalAutosave();
    }
  }
};

const handleJournalSave = async () => {
  resetQuickJournalAutosave();
  if (!canSaveJournalDraft.value) return;
  await persistQuickJournal({
    text: summaryDraft.value,
    statusSelections: statusSelectionsDraft.value
  });
};

const handleJournalReset = async () => {
  resetQuickJournalAutosave();
  const previousSummary = summaryDraft.value;
  const previousSelections = { ...statusSelectionsDraft.value };
  summaryDraft.value = '';
  statusSelectionsDraft.value = {};
  const restore = () => {
    summaryDraft.value = previousSummary;
    statusSelectionsDraft.value = previousSelections;
  };
  try {
    if (!await persistQuickJournal({ text: '', statusSelections: {} })) restore();
  } catch (error) {
    restore();
    throw error;
  }
};

const openJournalDetails = async () => {
  const draftMetadata = mergeJournalDayMetadata(homePayload.value?.journal ?? {}, {
    statusSelections: statusSelectionsDraft.value
  });
  setJournalDetailsDraft({
    dateKey: journalDateKey.value,
    text: summaryDraft.value,
    color: draftMetadata.color,
    statusSelections: draftMetadata.statusSelections,
    tagIds: journalDayEntry.value?.tagIds ?? homePayload.value?.journal.tagIds ?? [],
    journalEntry: journalDayEntry.value?.journalEntry ?? homePayload.value?.journal.journalEntry ?? null,
    baseline: (({ text, statusSelections }) => ({ text, statusSelections: { ...statusSelections } }))(
      quickJournalBaselineFor(journalDateKey.value)
    )
  });

  await navigateTo({
    path: '/app/journal',
    query: useMobileShell.value
      ? { ...mobilePreviewQuery(), entry: 'drawer', date: journalDateKey.value }
      : { compose: 'home', modal: 'journal', date: journalDateKey.value }
  });
};

async function handleResurfacingSeen(card: ResurfacingCardPayload | null | undefined) {
  if (!card?.resurfacingKey) return;
  if (card.resurfacingKey !== homePayload.value?.resurfacing?.resurfacingKey) return;
  lastMeaningfullySeenResurfacingCard = card;
  if (markedSeenResurfacingCandidateKeys.has(card.resurfacingKey)) return;
  const existingRequest = resurfacingSeenRequests.get(card.resurfacingKey);
  if (existingRequest) return existingRequest;

  if (!viewedResurfacingCandidateKeys.has(card.candidateKey)) {
    viewedResurfacingCandidateKeys.add(card.candidateKey);
    captureAnalytics('on_this_day_viewed', toOnThisDayAnalyticsProperties(card));
  }

  const seenForDate = homePayload.value?.forDate ?? todayKey.value;
  const request = (async () => {
    for (const [attempt, retryDelay] of HOME_RESURFACING_SEEN_RETRY_DELAYS_MS.entries()) {
      if (retryDelay > 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, retryDelay));
      }

      try {
        await appApi.fetchApi('/api/home/resurfacing/seen', {
          method: 'POST',
          body: {
            resurfacingKey: card.resurfacingKey,
            sourceKind: card.sourceKind,
            sourceId: card.sourceId,
            forDate: seenForDate
          }
        });
        markedSeenResurfacingCandidateKeys.add(card.resurfacingKey);
        return;
      } catch {
        if (attempt < HOME_RESURFACING_SEEN_RETRY_DELAYS_MS.length - 1) continue;
        console.warn('[home] resurfacing_seen_write_failed');
      }
    }
  })();
  resurfacingSeenRequests.set(card.resurfacingKey, request);

  try {
    await request;
  } finally {
    if (resurfacingSeenRequests.get(card.resurfacingKey) === request) {
      resurfacingSeenRequests.delete(card.resurfacingKey);
    }
  }
}

async function handleResurfacingSuppression(
  card: ResurfacingCardPayload,
  action: 'dismiss' | 'never'
) {
  if (suppressingResurfacingKey.value || card.resurfacingKey !== homePayload.value?.resurfacing?.resurfacingKey) return;

  suppressingResurfacingKey.value = card.resurfacingKey;
  locallySuppressedResurfacingKeys.value = new Set([
    ...locallySuppressedResurfacingKeys.value,
    card.resurfacingKey
  ]);

  try {
    await appApi.fetchApi('/api/home/resurfacing/action', {
      method: 'POST',
      body: {
        action,
        resurfacingKey: card.resurfacingKey,
        sourceKind: card.sourceKind,
        sourceId: card.sourceId,
        forDate: homePayload.value?.forDate ?? todayKey.value
      }
    });

    const current = homePayload.value;
    if (current?.resurfacing?.resurfacingKey === card.resurfacingKey) {
      setHomePayload({
        ...current,
        resurfacing: null,
        resurfacingSuppressed: true,
        examples: { ...current.examples, resurfacing: null }
      });
    }
  } catch {
    const next = new Set(locallySuppressedResurfacingKeys.value);
    next.delete(card.resurfacingKey);
    locallySuppressedResurfacingKeys.value = next;
    toast.add({
      title: 'Could not hide this memory',
      description: 'Please check your connection and try again.',
      color: 'error'
    });
    console.warn('[home] resurfacing_suppression_failed');
  } finally {
    if (suppressingResurfacingKey.value === card.resurfacingKey) {
      suppressingResurfacingKey.value = null;
    }
  }
}
const refreshTodayAcrossDevices = async () => {
  if (!useMobileShell.value) return;
  await handleResurfacingSeen(lastMeaningfullySeenResurfacingCard);
  await habitsApi.refresh({ force: true, silent: true });
  const currentTodayKey = resolveTodayKey();
  todayKeyState.value = currentTodayKey;
  const habitIds = activeHabits.value.map((habit) => habit.id);
  await Promise.allSettled([
    refreshHome({ force: true, silent: true, forDate: currentTodayKey }),
    habitIds.length
      ? fetchHabitEntries(habitIds, { from: currentTodayKey, to: currentTodayKey }, { force: true })
      : Promise.resolve()
  ]);
};

onMounted(() => {
  void nativeLifecycle.onResume(refreshTodayAcrossDevices).then((removeListener) => {
    if (homePageUnmounted) {
      removeListener();
      return;
    }
    removeNativeResumeListener = removeListener;
  });
});

watch(
  () => nativeNetwork.reconnectTick.value,
  (tick, previousTick) => {
    if (!useMobileShell.value || tick <= (previousTick ?? 0)) return;
    void refreshTodayAcrossDevices();
  }
);

onBeforeUnmount(() => {
  homePageUnmounted = true;
  removeNativeResumeListener?.();
  removeNativeResumeListener = null;
  resetQuickJournalAutosave();
});

const openStoryPhaseComposer = async () => {
  if (!await billingPaywall.admit({
    resource: 'story_items', action: 'story_item',
    onUnlocked: openStoryPhaseComposer,
    onFree: async () => { await navigateTo({ path: '/app/story', query: mobilePreviewQuery() }); }
  })) return;
  await navigateTo({
    path: '/app/story',
    query: {
      ...mobilePreviewQuery(),
      compose: 'home',
      modal: 'phase'
    }
  });
};

const openStoryEventComposer = async () => {
  if (!await billingPaywall.admit({
    resource: 'story_items', action: 'story_item',
    onUnlocked: openStoryEventComposer,
    onFree: async () => { await navigateTo({ path: '/app/story', query: mobilePreviewQuery() }); }
  })) return;
  await navigateTo({
    path: '/app/story',
    query: {
      ...mobilePreviewQuery(),
      compose: 'home',
      modal: 'event'
    }
  });
};

const billingPaywall = useBillingPaywall();
const upgradeHabitsManager = useHabitsManager();
const openHabitComposer = async (admitted = false) => {
  if (!admitted && !await billingPaywall.admit({
    resource: 'active_habits', action: 'create_habit',
    onUnlocked: () => openHabitComposer(true),
    onFree: async () => {
      await navigateTo({ path: '/app/habits', query: mobilePreviewQuery() });
      await upgradeHabitsManager.open();
    }
  })) return;
  await navigateTo({ path: '/app/habits', query: mobilePreviewQuery() });
  if (!import.meta.client) return;
  requestAnimationFrame(() => {
    window.dispatchEvent(new CustomEvent('habits:add-habit', { detail: { admitted: true } }));
  });
};

const hideExample = (key: 'journal' | 'story' | 'habits' | 'resurfacing') => {
  dismissExample(key);
};

const dismissZeroHabitsPrompt = () => {
  if (hasHabits.value) return;
  homeZeroHabitsDismissedCookie.value = '1';
};

const resurfacingStoryRecordId = (card: ResurfacingCardPayload) => {
  if (card.sourceKind === 'story-event' && card.sourceId.startsWith('event:')) {
    return card.sourceId.slice('event:'.length);
  }
  if (card.sourceKind === 'phase-start' && card.sourceId.startsWith('phase:') && card.sourceId.endsWith(':start')) {
    return card.sourceId.slice('phase:'.length, -':start'.length);
  }
  return null;
};

const openResurfacingSource = async (card: ResurfacingCardPayload) => {
  void handleResurfacingSeen(card);
  captureAnalytics('on_this_day_clicked', toOnThisDayAnalyticsProperties(card));

  if (card.sourceKind === 'habit-milestone') {
    await navigateTo({ path: '/app/habits', query: mobilePreviewQuery() });
    return;
  }

  if (card.sourceKind === 'story-event' || card.sourceKind === 'phase-start') {
    const sourceId = resurfacingStoryRecordId(card);
    await navigateTo({
      path: '/app/story',
      query: {
        ...mobilePreviewQuery(),
        ...(sourceId
          ? {
              source: card.sourceKind === 'story-event' ? 'event' : 'phase',
              sourceId
            }
          : {})
      }
    });
    return;
  }

  await navigateTo({
    path: '/app/journal',
    query: useMobileShell.value
      ? {
          ...mobilePreviewQuery(),
          entry: 'page',
          tab: card.sourceKind === 'media-day' ? 'media' : 'journal',
          date: card.sourceDate
        }
      : {
          compose: 'home',
          modal: 'journal',
          panel: card.sourceKind === 'media-day' ? 'memories' : 'journal',
          date: card.sourceDate
        }
  });
};

const openHabitDayForToday = async (habitId: string) => {
  if (!habitId) return;
  if (habitDayOpeningId.value) return;

  habitDayOpeningId.value = habitId;
  let habit = activeHabitsById.value[habitId] ?? null;
  try {
    if (!habit) {
      await withHabitDayOpenTimeout(habitsApi.refresh({ force: true, silent: true }));
      habit = activeHabitsById.value[habitId] ?? null;
    }
    if (!habit) return;

    const period = getHabitPeriodBounds(habit, todayKey.value, { weekStartsOn: weekStartsOn.value });
    await withHabitDayOpenTimeout(
      fetchHabitEntries([habitId], { from: period.start, to: period.end }, { force: true })
    );
    habitDayModalHabit.value = habit;
    habitDayModalDate.value = todayKey.value;
    homeHabitResolutionGate.begin({ habitId, dateKey: todayKey.value });
    habitDayModalOpen.value = true;
  } catch {
    console.error('[home] habit_entry_refresh_failed');
    toast.add({
      title: 'Could not load this entry',
      description: 'Check your connection and try again.',
      color: 'error'
    });
  } finally {
    if (habitDayOpeningId.value === habitId) habitDayOpeningId.value = null;
  }
};

let habitDayDateRequest = 0;
const handleHabitDayDateUpdate = async (date: string | null) => {
  if (!date) {
    habitDayModalDate.value = null;
    return;
  }

  const habit = habitDayModalHabit.value;
  if (!habit) return;
  const request = ++habitDayDateRequest;
  const period = getHabitPeriodBounds(habit, date, { weekStartsOn: weekStartsOn.value });
  try {
    await fetchHabitEntries([habit.id], { from: period.start, to: period.end }, { force: true });
    if (request === habitDayDateRequest) {
      habitDayModalDate.value = date;
      homeHabitResolutionGate.begin({ habitId: habit.id, dateKey: date });
    }
  } catch {
    if (request !== habitDayDateRequest) return;
    console.error('[home] habit_cadence_load_failed');
    toast.add({
      title: 'Could not load this day',
      description: 'Check your connection and try again.',
      color: 'error'
    });
  }
};

const reconcileHomeHabitFromEntries = (habitId: string, animate = false) => {
  const summary = homePayload.value?.habits;
  // The summary is built for todayKey; a payload for another day (mid day-change) waits for its refresh instead.
  if (!summary || !habitId || homePayload.value?.forDate !== todayKey.value) return;
  const nextSummary = buildOptimisticHomeHabitsSummary(habitId, summary);
  if (animate) triggerHomeHabitCompletionAnimation(habitId, summary, nextSummary);
  patchHomeHabits(nextSummary);
};

const refreshAndReconcileHomeHabit = async (habitId: string) => {
  try {
    await refreshHome({ force: true, silent: true, forDate: todayKey.value });
  } catch {
    console.error('[home] post_save_refresh_failed');
  } finally {
    // A deduplicated refresh may have started before the latest autosave.
    // The shared entry cache is mutation-aware, so it must win the final paint.
    reconcileHomeHabitFromEntries(habitId);
  }
};

function releaseHomeHabitResolution({ habitId }: { habitId: string }) {
  reconcileHomeHabitFromEntries(habitId, true);
  void refreshAndReconcileHomeHabit(habitId);
}

const handleHabitDayOptimistic = (event: HabitLogMutationEvent) => {
  homeHabitResolutionGate.noteMutation(event);
};

const handleHabitDaySaved = (event: HabitLogMutationEvent) => {
  homeHabitResolutionGate.settle(event, true);
  void contextualReminderOffer.checkAfterMeaningfulAction();
};

const handleHabitDayFailed = (event: HabitLogMutationEvent) => {
  homeHabitResolutionGate.settle(event, false);
};

const handleHabitDayIdle = (event: HabitLogIdleEvent) => {
  homeHabitResolutionGate.markIdle(event);
};

const handleHabitDayClosed = () => {
  homeHabitResolutionGate.finishOverlay();
};
</script>

<template>
  <section :class="useMobileShell ? 'mobile-today-page' : 'px-3 py-8 sm:px-4 lg:px-5'">
    <div v-if="homePageError && !homePayload" class="w-full">
      <template v-if="useMobileShell">
        <MobileTodayHeader :weekday="headerWeekdayLabel" :date="mobileHeaderDateLabel" :phases="[]" />
        <div class="mobile-today-flow flex flex-col gap-3.5 px-[var(--mobile-today-gutter)] py-3.5">
          <MobileErrorState title="Today could not load" :message="homePageError" />
        </div>
      </template>
      <UAlert v-else color="error" variant="soft" :title="homePageError" />
    </div>

    <div v-else-if="!homePayload" class="w-full">
      <template v-if="useMobileShell">
        <MobileTodayHeader :weekday="headerWeekdayLabel" :date="mobileHeaderDateLabel" :phases="[]" />
        <div class="mobile-today-flow flex flex-col gap-3.5 px-[var(--mobile-today-gutter)] py-3.5" aria-label="Loading Today">
          <div class="overflow-hidden rounded-card border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] p-3 shadow-[var(--mobile-ledger-shadow)]"><div class="app-skeleton h-5 w-36" /><div class="app-skeleton mt-3 h-40 w-full" /></div>
          <div class="overflow-hidden rounded-card border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] p-3 shadow-[var(--mobile-ledger-shadow)]"><div class="app-skeleton h-5 w-24" /><div class="app-skeleton mt-3 h-28 w-full" /></div>
          <div class="overflow-hidden rounded-card border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] p-3 shadow-[var(--mobile-ledger-shadow)]"><div class="app-skeleton h-5 w-28" /><div class="mt-3 grid grid-cols-2 gap-2"><div class="app-skeleton h-14" /><div class="app-skeleton h-14" /></div></div>
        </div>
      </template>
      <template v-else>
        <USkeleton class="app-skeleton h-12 w-72 rounded-card" />
        <div class="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(20rem,0.8fr)]">
          <USkeleton class="app-skeleton app-skeleton-card h-[20rem] rounded-card" />
          <div class="space-y-4">
            <USkeleton class="app-skeleton app-skeleton-card h-[15rem] rounded-card" />
            <USkeleton class="app-skeleton app-skeleton-card h-[10rem] rounded-card" />
          </div>
        </div>
      </template>
    </div>

    <div v-else :class="useMobileShell ? 'w-full' : 'home-dashboard-layout w-full space-y-1.5'">
      <MobileTodayHeader
        v-if="useMobileShell"
        :weekday="headerWeekdayLabel"
        :date="mobileHeaderDateLabel"
        :phases="activePhases"
      />

      <header v-else class="flex-1 space-y-1.5">
        <div class="flex flex-col gap-2 pr-1 pb-2 sm:flex-row sm:items-end sm:justify-between sm:gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:gap-x-6 lg:gap-y-3">
          <div class="flex min-w-0 flex-wrap items-end gap-x-4 gap-y-3">
            <h1 class="font-display text-[clamp(1.85rem,3.4vw,2.7rem)] leading-none tracking-tight text-highlighted">
              {{ greetingPhrase }}, {{ greetingName }}
            </h1>
            <NuxtLink
              v-if="activePhases.length"
              to="/app/story"
              class="inline-flex min-h-9 items-center rounded-sm border border-[color:var(--home-active-phase-pill-border)] bg-[color:var(--home-active-phase-pill-bg)] px-3.5 py-2 text-xs font-semibold uppercase tracking-eyebrow text-[color:var(--home-active-phase-pill-text)] transition-colors hover:bg-[color:var(--home-active-phase-pill-hover-bg)]"
            >
              <span class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <template v-for="(phase, index) in activePhases" :key="phase.id">
                  <span class="leading-none">{{ phase.title }}</span>
                  <span
                    v-if="index < activePhases.length - 1"
                    aria-hidden="true"
                    class="leading-none opacity-55"
                  >|</span>
                </template>
              </span>
            </NuxtLink>
          </div>
          <div
            class="hidden min-w-[12.5rem] text-right sm:flex lg:w-auto lg:self-end"
          >
            <div class="flex w-full flex-col items-end gap-2">
              <div class="font-display font-medium leading-none text-default">{{ webHeaderWeekdayLabel }}</div>
              <div class="font-display leading-none text-muted">{{ headerDateLabel }}</div>
            </div>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-3">
          <span class="font-display text-sm text-muted sm:hidden">{{ headerWeekdayLabel }}, {{ mobileHeaderDateLabel }}</span>
        </div>
      </header>

      <div v-if="useMobileShell" class="mobile-today-flow flex flex-col gap-3.5 px-[var(--mobile-today-gutter)] py-3.5">
        <TrialStatusBar />
        <MobileTodayResurfacing
          v-if="visibleResurfacingCard"
          :card="visibleResurfacingCard"
          :example="!homePayload.resurfacing"
          :example-date="exampleTodayKey"
          :suppressing="suppressingResurfacingKey === visibleResurfacingCard.resurfacingKey"
          @open-source="openResurfacingSource"
          @seen="handleResurfacingSeen"
          @suppress="handleResurfacingSuppression"
          @hide-example="hideExample('resurfacing')"
        />

        <MobileTodayJournal
          :summary="summaryDraft"
          :selections="statusSelectionsDraft"
          :series="mobileHomeStatusSeries"
          :accent="todayJournalAccent"
          @update:summary="handleSummaryDraftUpdate"
          @select-status="handleStatusSelect"
          @open-details="openJournalDetails"
        />

        <MobileTodayHabits
          v-if="showHomeHabitsCard"
          :summary="homePayload.habits"
          :empty-dismissed="zeroHabitsPromptDismissed"
          :resolution-motions="homeHabitResolutionMotions"
          :show-status-filters="homeHabitsShowStatusFilters"
          @open-habit="openHabitDayForToday"
          @add-habit="openHabitComposer"
          @dismiss-empty="dismissZeroHabitsPrompt"
        />

        <MobileTodayStory
          @create-phase="openStoryPhaseComposer"
          @create-event="openStoryEventComposer"
        />
      </div>

      <div v-else class="home-dashboard-single-column space-y-5 lg:hidden">
        <HomeJournalCard
          :journal="homePayload.journal"
          :summary-draft="summaryDraft"
          :draft-status-selections="statusSelectionsDraft"
          :status-series="enabledHomeStatusSeries"
          :tint-status-series-id="homeJournalTintStatusSeriesId"
          :visible-status-series="visibleHomeStatusSeries"
          :hidden-status-series-count="hiddenHomeStatusSeriesCount"
          :has-saved-card-state="hasSavedJournalCardState"
          :is-saving="quickJournalPending"
          page-to="/app/journal"
          :wide="hasResurfacing"
          @update:summary-draft="handleSummaryDraftUpdate"
          @select-status="handleStatusSelect"
          @save="handleJournalSave"
          @reset="handleJournalReset"
          @open-details="openJournalDetails"
        />

        <HomeResurfacingCard
          v-if="visibleResurfacingCard"
          :card="visibleResurfacingCard"
          :example="!homePayload.resurfacing"
          :example-date="exampleTodayKey"
          :suppressing="suppressingResurfacingKey === visibleResurfacingCard.resurfacingKey"
          @open-source="openResurfacingSource"
          @seen="handleResurfacingSeen"
          @suppress="handleResurfacingSuppression"
          @hide-example="hideExample('resurfacing')"
        />

        <HomeHabitsCard
          v-if="hasResurfacing && showHomeHabitsCard"
          :summary="homePayload.habits"
          :resolution-motions="homeHabitResolutionMotions"
          :empty-dismissed="zeroHabitsPromptDismissed"
          :show-status-filters="homeHabitsShowStatusFilters"
          page-to="/app/habits"
          wide
          @open-habit-day="openHabitDayForToday"
          @add-habit="openHabitComposer"
          @dismiss-empty="dismissZeroHabitsPrompt"
        />
        <HomeHabitsCard
          v-if="!hasResurfacing && showHomeHabitsCard"
          :summary="homePayload.habits"
          :resolution-motions="homeHabitResolutionMotions"
          :empty-dismissed="zeroHabitsPromptDismissed"
          :show-status-filters="homeHabitsShowStatusFilters"
          page-to="/app/habits"
          @open-habit-day="openHabitDayForToday"
          @add-habit="openHabitComposer"
          @dismiss-empty="dismissZeroHabitsPrompt"
        />

        <HomeAddMemoryCard
          page-to="/app/story"
          @create-phase="openStoryPhaseComposer"
          @create-event="openStoryEventComposer"
        />
      </div>

      <div
        v-if="!useMobileShell"
        class="hidden items-start gap-5 lg:grid"
        :class="desktopHomeGridClass"
        :style="resurfacingColumnStyle"
      >
        <div class="home-dashboard-left-column space-y-5">
          <div class="home-dashboard-left-primary space-y-5">
            <HomeJournalCard
              class="home-dashboard-order-journal"
              :journal="homePayload.journal"
              :summary-draft="summaryDraft"
              :draft-status-selections="statusSelectionsDraft"
              :status-series="enabledHomeStatusSeries"
              :tint-status-series-id="homeJournalTintStatusSeriesId"
              :visible-status-series="visibleHomeStatusSeries"
              :hidden-status-series-count="hiddenHomeStatusSeriesCount"
              :has-saved-card-state="hasSavedJournalCardState"
              :is-saving="quickJournalPending"
              page-to="/app/journal"
              :wide="hasResurfacing"
              @update:summary-draft="handleSummaryDraftUpdate"
              @select-status="handleStatusSelect"
              @save="handleJournalSave"
              @reset="handleJournalReset"
              @open-details="openJournalDetails"
            />

            <HomeHabitsCard
              v-if="hasResurfacing && showHomeHabitsCard"
              class="home-dashboard-order-habits"
              :summary="homePayload.habits"
              :resolution-motions="homeHabitResolutionMotions"
              :empty-dismissed="zeroHabitsPromptDismissed"
              :show-status-filters="homeHabitsShowStatusFilters"
              page-to="/app/habits"
              wide
              @open-habit-day="openHabitDayForToday"
              @add-habit="openHabitComposer"
              @dismiss-empty="dismissZeroHabitsPrompt"
            />
          </div>

          <HomeAddMemoryCard
            v-if="myStoryDesktopColumn === 'left'"
            class="home-dashboard-order-story"
            page-to="/app/story"
            @create-phase="openStoryPhaseComposer"
            @create-event="openStoryEventComposer"
          />
        </div>

        <div
          class="home-dashboard-right-column space-y-5"
          :class="hasResurfacing ? 'home-dashboard-resurfacing-column' : ''"
          :style="resurfacingColumnStyle"
        >
          <div
            v-if="visibleResurfacingCard || (!hasResurfacing && showHomeHabitsCard)"
            class="home-dashboard-right-primary space-y-5"
            :class="hasResurfacing ? 'w-full' : ''"
          >
            <HomeResurfacingCard
              v-if="visibleResurfacingCard"
              class="home-dashboard-order-resurfacing"
              :card="visibleResurfacingCard"
              :example="!homePayload.resurfacing"
              :example-date="exampleTodayKey"
              :suppressing="suppressingResurfacingKey === visibleResurfacingCard.resurfacingKey"
              @open-source="openResurfacingSource"
              @seen="handleResurfacingSeen"
              @suppress="handleResurfacingSuppression"
              @hide-example="hideExample('resurfacing')"
            />

            <HomeHabitsCard
              v-else-if="showHomeHabitsCard"
              class="home-dashboard-order-habits"
              :summary="homePayload.habits"
              :resolution-motions="homeHabitResolutionMotions"
              :empty-dismissed="zeroHabitsPromptDismissed"
              :show-status-filters="homeHabitsShowStatusFilters"
              page-to="/app/habits"
              @open-habit-day="openHabitDayForToday"
              @add-habit="openHabitComposer"
              @dismiss-empty="dismissZeroHabitsPrompt"
            />
          </div>

          <HomeAddMemoryCard
            v-if="myStoryDesktopColumn === 'right'"
            class="home-dashboard-order-story"
            page-to="/app/story"
            @create-phase="openStoryPhaseComposer"
            @create-event="openStoryEventComposer"
          />
        </div>
      </div>

      <ClientOnly>
  <LazyHabitDayModal
    v-model:open="habitDayModalOpen"
    :date="habitDayModalDate"
    :habit="habitDayModalHabit"
    :mobile="useMobileShell"
          @update:date="handleHabitDayDateUpdate"
          @optimistic="handleHabitDayOptimistic"
          @saved="handleHabitDaySaved"
          @failed="handleHabitDayFailed"
          @idle="handleHabitDayIdle"
          @closed="handleHabitDayClosed"
        />
      </ClientOnly>
    </div>
  </section>
</template>

<style scoped>
.home-dashboard-layout {
  container: home-dashboard / inline-size;
}

.home-dashboard-grid--resurfacing {
  grid-template-columns:
    minmax(max(24rem, 33cqi), 1fr)
    minmax(
      min(100%, var(--resurface-card-min-width, 24rem)),
      var(--resurface-card-max-width, 100%)
    );
}

.home-dashboard-resurfacing-column {
  width: 100%;
  min-width: min(100%, var(--resurface-card-min-width, 24rem));
  max-width: var(--resurface-card-max-width, 100%);
  margin-inline: auto 0;
}

.home-dashboard-single-column :deep(.home-resurfacing-card-shell) {
  min-width: 0;
  max-width: none;
  margin-inline: 0;
}

@container home-dashboard (max-width: 55.99rem) {
  .home-dashboard-grid--resurfacing {
    grid-template-columns: minmax(0, 1fr);
  }

  .home-dashboard-resurfacing-column {
    min-width: 0;
    max-width: none;
    margin-inline: 0;
  }

  .home-dashboard-grid--resurfacing > .home-dashboard-left-column,
  .home-dashboard-grid--resurfacing > .home-dashboard-left-column > .home-dashboard-left-primary,
  .home-dashboard-grid--resurfacing > .home-dashboard-right-column,
  .home-dashboard-grid--resurfacing > .home-dashboard-right-column > .home-dashboard-right-primary {
    display: contents;
  }

  .home-dashboard-grid--resurfacing .home-dashboard-order-journal {
    order: 1;
  }

  .home-dashboard-grid--resurfacing .home-dashboard-order-resurfacing {
    order: 2;
    min-width: 0;
    max-width: none;
    margin-inline: 0;
  }

  .home-dashboard-grid--resurfacing .home-dashboard-order-habits {
    order: 3;
  }

  .home-dashboard-grid--resurfacing .home-dashboard-order-story {
    order: 4;
  }
}
</style>
