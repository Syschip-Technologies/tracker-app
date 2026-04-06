<script setup lang="ts">
import type { DayColor } from '~~/lib/domain/appData';
import type { Habit } from '~~/lib/domain/habits';
import type { HomeHabitSummaryItem, HomeHabitsSummary, ResurfacingCardPayload } from '~~/lib/domain/home';
import { toOnThisDayAnalyticsProperties } from '~~/lib/domain/analytics';
import { getHomeHabitStatusSummary, toHomeHabitSummaryItem } from '~~/lib/domain/homeHabits';

definePageMeta({ appView: 'home' });

const today = new Date();
const todayKey = [
  today.getFullYear(),
  String(today.getMonth() + 1).padStart(2, '0'),
  String(today.getDate()).padStart(2, '0')
].join('-');

const supabaseUser = useSupabaseUser();
const {
  payload: homePayload,
  error: homeError,
  refresh: refreshHome,
  patchJournal: patchHomeJournal,
  patchHabits: patchHomeHabits
} = useHomeData();
const habitsApi = useHabitsApi();
const { items: habits } = habitsApi;
const { map: habitEntriesMap } = useHabitEntries();
const { upsertDay, getDay, loadData: loadJournalData } = useJournalData();
const { createEvent } = useStoryData();
const { capture: captureAnalytics } = useAnalytics();
const {
  setJournalDetailsDraft,
  setMemoryDetailsDraft
} = useHomeComposerDrafts();

const quickJournalPending = ref(false);
const quickJournalAutosaveQueued = ref(false);
const summaryDraft = ref('');
const moodDraft = ref<DayColor>('neutral');
const journalDraftInitialized = ref(false);
const journalDraftTouched = ref(false);
const homeClientReady = ref(false);
let quickJournalAutosaveTimer: ReturnType<typeof setTimeout> | null = null;

const quickMemoryPending = ref(false);
const memoryTitleDraft = ref('');
const memoryDateDraft = ref(todayKey);
const memorySavedFeedbackVisible = ref(false);
let memorySavedFeedbackTimer: ReturnType<typeof setTimeout> | null = null;
const habitDayModalOpen = ref(false);
const habitDayModalHabit = ref<Habit | null>(null);
const habitDayModalDate = ref<string | null>(null);
const goTo = (path: string) => navigateTo(path);

const activeHabits = computed(() => (habits.value || []).filter((habit) => !habit.archivedAt));
const activeHabitsById = computed<Record<string, Habit>>(() =>
  Object.fromEntries(activeHabits.value
    .map((habit) => [habit.id, habit])) as Record<string, Habit>
);

onMounted(() => {
  homeClientReady.value = true;
  void refreshHome({ force: true, forDate: todayKey }).catch(() => {});
  void loadJournalData({ silent: true, range: { from: todayKey, to: todayKey } }).catch(() => {});
});

const greetingName = computed(() => {
  const user = supabaseUser.value as any;
  const fullName = String(user?.user_metadata?.full_name || user?.user_metadata?.name || '').trim();
  if (fullName) return fullName.split(/\s+/)[0];
  const email = String(user?.email || '').trim();
  if (email.includes('@')) return email.split('@')[0];
  return 'there';
});

const greetingPhrase = computed(() => {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
});

const headerDate = computed(() => new Date(`${todayKey}T00:00:00`));

const headerWeekdayLabel = computed(() => {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long'
  }).format(headerDate.value);
});

const headerDateLabel = computed(() => {
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  }).format(headerDate.value);
});

const mobileHeaderDateLabel = computed(() => {
  const date = new Date(`${todayKey}T00:00:00`);
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  }).format(date);
});

const safeColorKey = (key: string) => key.toLowerCase().replace(/[^a-z0-9-]/g, '') || 'violet';

const activePhaseStyle = computed(() => {
  const key = homePayload.value?.activePhase?.colorKey;
  if (!key) return {};
  const safe = safeColorKey(key);
  return {
    background: `color-mix(in srgb, var(--ui-color-${safe}-500) 18%, var(--ui-bg))`,
    color: `var(--ui-color-${safe}-400)`,
    borderColor: `color-mix(in srgb, var(--ui-color-${safe}-500) 35%, transparent)`
  };
});

const journalDayEntry = computed(() => getDay(todayKey));
const persistedJournalSummary = computed(() => {
  const day = journalDayEntry.value;
  if (day) return day.text ?? '';
  return homePayload.value?.journal.summary ?? '';
});
const persistedJournalColor = computed<DayColor>(() => {
  const day = journalDayEntry.value;
  if (day) return day.color ?? 'neutral';
  return homePayload.value?.journal.color ?? 'neutral';
});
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
  summaryDraft.value !== persistedJournalSummary.value || moodDraft.value !== persistedJournalColor.value
);
const hasSavedJournalCardState = computed(() => {
  return (
    persistedJournalSummary.value.trim().length > 0
    || persistedJournalColor.value !== 'neutral'
    || persistedJournalHasDetails.value
  );
});
const canSaveJournalDraft = computed(() => {
  return summaryDraft.value.trim().length > 0 || moodDraft.value !== 'neutral';
});

const isMemoryDirty = computed(() => {
  return memoryTitleDraft.value.trim().length > 0 || memoryDateDraft.value !== todayKey;
});

const memorySaveState = computed<'saved' | 'unsaved' | 'saving' | null>(() => {
  if (quickMemoryPending.value) return 'saving';
  if (isMemoryDirty.value) return 'unsaved';
  return memorySavedFeedbackVisible.value ? 'saved' : null;
});

const resetMemorySavedFeedbackTimer = () => {
  if (memorySavedFeedbackTimer) {
    clearTimeout(memorySavedFeedbackTimer);
    memorySavedFeedbackTimer = null;
  }
};

const showMemorySavedFeedback = () => {
  resetMemorySavedFeedbackTimer();
  memorySavedFeedbackVisible.value = true;
  memorySavedFeedbackTimer = setTimeout(() => {
    memorySavedFeedbackVisible.value = false;
    memorySavedFeedbackTimer = null;
  }, 2200);
};

watch(
  () => [homePayload.value?.forDate ?? null, persistedJournalSummary.value, persistedJournalColor.value] as const,
  ([forDate, summary, color], previous) => {
    if (!forDate) return;
    const prevForDate = previous?.[0] ?? null;

    if (prevForDate && prevForDate !== forDate) {
      journalDraftInitialized.value = false;
    }

    if (!journalDraftInitialized.value || !isJournalDirty.value) {
      summaryDraft.value = summary;
      moodDraft.value = color;
      journalDraftInitialized.value = true;
      journalDraftTouched.value = false;
    }
  },
  { immediate: true }
);

watch(
  () => [summaryDraft.value, moodDraft.value, hasSavedJournalCardState.value, isJournalDirty.value, journalDraftTouched.value] as const,
  ([, , hasSavedState, dirty, touched]) => {
    if (!hasSavedState || !dirty || !touched) {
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

const homeGridClass = computed(() => {
  return homePayload.value?.resurfacing
    ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'
    : 'lg:grid-cols-[minmax(0,1.52fr)_minmax(17rem,0.72fr)]';
});
const hasResurfacing = computed(() => Boolean(homePayload.value?.resurfacing));
const hasHabits = computed(() => (homePayload.value?.habits.totalCount ?? 0) > 0);
const hasDueTodayHabits = computed(() => (homePayload.value?.habits.dueTodayCount ?? 0) > 0);
const showBottomHabitsRow = computed(() => hasHabits.value && !hasDueTodayHabits.value);
const showWideJournal = computed(() => !hasResurfacing.value);
const viewedResurfacingCandidateKeys = new Set<string>();
const markedSeenResurfacingCandidateKeys = new Set<string>();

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
  const status = getHomeHabitStatusSummary(habit, entries, todayKey);
  const nextItem = toHomeHabitSummaryItem(
    habit,
    entries,
    todayKey,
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

const resetQuickJournalAutosave = () => {
  if (quickJournalAutosaveTimer) {
    clearTimeout(quickJournalAutosaveTimer);
    quickJournalAutosaveTimer = null;
  }
};

const scheduleQuickJournalAutosave = () => {
  resetQuickJournalAutosave();
  if (!hasSavedJournalCardState.value || !isJournalDirty.value || quickJournalPending.value) return;
  quickJournalAutosaveTimer = setTimeout(() => {
    void persistQuickJournal({
      text: summaryDraft.value,
      color: moodDraft.value
    });
  }, 700);
};

const handleSummaryDraftUpdate = (value: string) => {
  summaryDraft.value = value;
  journalDraftTouched.value = true;
};

const handleMoodSelect = (value: DayColor) => {
  moodDraft.value = value;
  journalDraftTouched.value = true;
};

const persistQuickJournal = async (next: { text: string; color: DayColor }) => {
  const current = homePayload.value?.journal;
  if (!current || quickJournalPending.value) return;

  quickJournalPending.value = true;
  quickJournalAutosaveQueued.value = false;
  try {
    await upsertDay(todayKey, {
      text: next.text,
      journalEntry: current.journalEntry,
      color: next.color
    });
    patchHomeJournal({
      summary: next.text,
      journalEntry: current.journalEntry,
      color: next.color
    });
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
    color: moodDraft.value
  });
};

const handleJournalReset = async () => {
  resetQuickJournalAutosave();
  const previousSummary = summaryDraft.value;
  const previousColor = moodDraft.value;
  summaryDraft.value = '';
  moodDraft.value = 'neutral';
  try {
    await persistQuickJournal({
      text: '',
      color: 'neutral'
    });
  } catch (error) {
    summaryDraft.value = previousSummary;
    moodDraft.value = previousColor;
    throw error;
  }
};

const openJournalDetails = async () => {
  setJournalDetailsDraft({
    dateKey: todayKey,
    text: summaryDraft.value,
    color: moodDraft.value,
    journalEntry: journalDayEntry.value?.journalEntry ?? homePayload.value?.journal.journalEntry ?? null
  });

  await navigateTo({
    path: '/app/journal',
    query: {
      compose: 'home',
      modal: 'journal',
      date: todayKey
    }
  });
};

const handleMemorySave = async () => {
  const title = memoryTitleDraft.value.trim();
  if (!title || quickMemoryPending.value) return;

  quickMemoryPending.value = true;
  try {
    await createEvent({
      title,
      eventDate: memoryDateDraft.value || todayKey,
      colorKey: 'violet',
      description: null,
      phaseId: null
    });
    memoryTitleDraft.value = '';
    memoryDateDraft.value = todayKey;
    showMemorySavedFeedback();
    await refreshHome({ force: true, silent: true, forDate: todayKey });
  } finally {
    quickMemoryPending.value = false;
  }
};

async function handleResurfacingSeen(card: ResurfacingCardPayload) {
  if (markedSeenResurfacingCandidateKeys.has(card.candidateKey)) return;
  markedSeenResurfacingCandidateKeys.add(card.candidateKey);

  if (!viewedResurfacingCandidateKeys.has(card.candidateKey)) {
    viewedResurfacingCandidateKeys.add(card.candidateKey);
    captureAnalytics('on_this_day_viewed', toOnThisDayAnalyticsProperties(card));
  }

  try {
    await $fetch('/api/home/resurfacing/seen', {
      method: 'POST',
      body: {
        resurfacingKey: card.resurfacingKey,
        sourceKind: card.sourceKind,
        sourceId: card.sourceId,
        forDate: homePayload.value?.forDate ?? todayKey
      }
    });
  } catch {
    markedSeenResurfacingCandidateKeys.delete(card.candidateKey);
  }
}

watch([memoryTitleDraft, memoryDateDraft], () => {
  if (isMemoryDirty.value) {
    memorySavedFeedbackVisible.value = false;
    resetMemorySavedFeedbackTimer();
  }
});

onBeforeUnmount(() => {
  resetQuickJournalAutosave();
  resetMemorySavedFeedbackTimer();
});

const openMemoryDetails = async () => {
  setMemoryDetailsDraft({
    title: memoryTitleDraft.value.trim(),
    eventDate: memoryDateDraft.value || todayKey,
    description: null
  });

  await navigateTo({
    path: '/app/story',
    query: {
      compose: 'home',
      modal: 'event'
    }
  });
};

const openResurfacingSource = async (card: ResurfacingCardPayload) => {
  captureAnalytics('on_this_day_clicked', toOnThisDayAnalyticsProperties(card));

  if (card.sourceKind === 'habit-milestone') {
    await navigateTo('/app/habits');
    return;
  }
  if (card.sourceKind === 'story-event' || card.sourceKind === 'phase-start' || card.sourceKind === 'phase-end') {
    await navigateTo('/app/story');
    return;
  }
  await navigateTo({
    path: '/app/journal',
    query: {
      compose: 'home',
      modal: 'journal',
      date: card.sourceDate
    }
  });
};

const openHabitDayForToday = async (habitId: string) => {
  if (!habitId) return;

  let habit = activeHabitsById.value[habitId] ?? null;
  if (!habit) {
    await habitsApi.refresh({ force: true, silent: true });
    habit = activeHabitsById.value[habitId] ?? null;
  }
  if (!habit) return;

  habitDayModalHabit.value = habit;
  habitDayModalDate.value = todayKey;
  habitDayModalOpen.value = true;
};

const handleHabitDaySaved = () => {
  const summary = homePayload.value?.habits;
  const habitId = habitDayModalHabit.value?.id;
  if (summary && habitId) {
    patchHomeHabits(buildOptimisticHomeHabitsSummary(habitId, summary));
  }

  void refreshHome({ force: true, silent: true, forDate: todayKey });
};

const handleHabitDayOptimistic = () => {
  const summary = homePayload.value?.habits;
  const habitId = habitDayModalHabit.value?.id;
  if (summary && habitId) {
    patchHomeHabits(buildOptimisticHomeHabitsSummary(habitId, summary));
  }
};
</script>

<template>
  <section class="px-4 sm:px-6 lg:px-6 py-8">
    <div v-if="homeError && homeClientReady && !homePayload" class="mx-auto ">
      <UAlert color="error" variant="soft" :title="homeError" />
    </div>

    <div v-else-if="!homeClientReady || !homePayload" class="mx-auto  space-y-4">
      <USkeleton class="app-skeleton h-12 w-72 rounded-full" />
      <div class="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(20rem,0.8fr)]">
        <USkeleton class="app-skeleton app-skeleton-card h-[20rem] rounded-[1.25rem]" />
        <div class="space-y-4">
          <USkeleton class="app-skeleton app-skeleton-card h-[15rem] rounded-[1.25rem]" />
          <USkeleton class="app-skeleton app-skeleton-card h-[10rem] rounded-[1.25rem]" />
        </div>
      </div>
    </div>

    <div v-else class="mx-auto  space-y-1.5">
      <header class="flex-1 space-y-1.5">
        <div class="flex flex-col gap-2 pr-1 pb-2 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
          <div class="flex min-w-0 items-end">
            <h1 class="font-display text-[clamp(1.85rem,3.4vw,2.7rem)] leading-none tracking-tight text-highlighted">
              {{ greetingPhrase }}, {{ greetingName }}
            </h1>
          </div>
          <div class="hidden min-w-[12.5rem] self-stretch text-right sm:flex">
            <div class="flex h-full w-full flex-col gap-1 items-end">
              <div class="flex h-[50%] font-medium leading-none text-toned">{{ headerWeekdayLabel }}</div>
              <div class="flex h-[50%] leading-none text-muted">{{ headerDateLabel }}</div>
            </div>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-3">
          <button
            v-if="homePayload.activePhase"
            type="button"
            class="inline-flex h-9 items-center rounded-full border px-4 text-xs font-semibold tracking-wide transition-opacity hover:opacity-80"
            :style="activePhaseStyle"
            @click="goTo('/app/story')"
          >
            {{ homePayload.activePhase.title }}
          </button>
          <span class="text-sm text-toned sm:hidden">{{ headerWeekdayLabel }}, {{ mobileHeaderDateLabel }}</span>
        </div>
      </header>

      <div v-if="showWideJournal" class="grid items-start gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(17rem,0.72fr)]">
        <div class="space-y-4">
          <HomeJournalCard
            :journal="homePayload.journal"
            :summary-draft="summaryDraft"
            :draft-color="moodDraft"
            :has-saved-card-state="hasSavedJournalCardState"
            :is-saving="quickJournalPending"
            wide
            @update:summary-draft="handleSummaryDraftUpdate"
            @select-mood="handleMoodSelect"
            @save="handleJournalSave"
            @reset="handleJournalReset"
            @open-details="openJournalDetails"
            @open-page="goTo('/app/journal')"
          />

          <HomeHabitsCard
            :summary="homePayload.habits"
            wide
            @open-habits="goTo('/app/habits')"
            @open-habit-day="openHabitDayForToday"
          />
        </div>

        <HomeAddMemoryCard
          :title-draft="memoryTitleDraft"
          :date-draft="memoryDateDraft"
          :save-state="memorySaveState"
          :saving="quickMemoryPending"
          @update:title-draft="memoryTitleDraft = $event"
          @update:date-draft="memoryDateDraft = $event"
          @save="handleMemorySave"
          @add-details="openMemoryDetails"
          @open-page="goTo('/app/story')"
        />
      </div>

      <div v-else-if="showBottomHabitsRow" class="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <HomeJournalCard
          :journal="homePayload.journal"
          :summary-draft="summaryDraft"
          :draft-color="moodDraft"
          :has-saved-card-state="hasSavedJournalCardState"
          :is-saving="quickJournalPending"
          @update:summary-draft="handleSummaryDraftUpdate"
          @select-mood="handleMoodSelect"
          @save="handleJournalSave"
          @reset="handleJournalReset"
          @open-details="openJournalDetails"
          @open-page="goTo('/app/journal')"
        />

        <div class="space-y-4">
          <HomeResurfacingCard
            :card="homePayload.resurfacing!"
            @open-source="openResurfacingSource"
            @seen="handleResurfacingSeen"
          />
          <HomeAddMemoryCard
            :title-draft="memoryTitleDraft"
            :date-draft="memoryDateDraft"
            :save-state="memorySaveState"
            :saving="quickMemoryPending"
            @update:title-draft="memoryTitleDraft = $event"
            @update:date-draft="memoryDateDraft = $event"
            @save="handleMemorySave"
            @add-details="openMemoryDetails"
            @open-page="goTo('/app/story')"
          />
        </div>

        <div class="lg:col-span-2">
          <HomeHabitsCard
            :summary="homePayload.habits"
            wide
            @open-habits="goTo('/app/habits')"
            @open-habit-day="openHabitDayForToday"
          />
        </div>
      </div>

      <div v-else class="grid items-start gap-4 xl:gap-4" :class="homeGridClass">
        <div class="space-y-4">
          <HomeJournalCard
            :journal="homePayload.journal"
            :summary-draft="summaryDraft"
            :draft-color="moodDraft"
            :has-saved-card-state="hasSavedJournalCardState"
          :is-saving="quickJournalPending"
            @update:summary-draft="handleSummaryDraftUpdate"
            @select-mood="handleMoodSelect"
            @save="handleJournalSave"
          @reset="handleJournalReset"
            @open-details="openJournalDetails"
            @open-page="goTo('/app/journal')"
          />

          <HomeHabitsCard
            :summary="homePayload.habits"
            @open-habits="goTo('/app/habits')"
            @open-habit-day="openHabitDayForToday"
          />
        </div>

        <div class="space-y-4">
          <HomeResurfacingCard
            v-if="homePayload.resurfacing"
            :card="homePayload.resurfacing"
            @open-source="openResurfacingSource"
            @seen="handleResurfacingSeen"
          />

          <HomeAddMemoryCard
            :title-draft="memoryTitleDraft"
            :date-draft="memoryDateDraft"
            :save-state="memorySaveState"
            :saving="quickMemoryPending"
            @update:title-draft="memoryTitleDraft = $event"
            @update:date-draft="memoryDateDraft = $event"
            @save="handleMemorySave"
            @add-details="openMemoryDetails"
            @open-page="goTo('/app/story')"
          />
        </div>
      </div>

      <ClientOnly>
        <HabitDayModal
          v-model:open="habitDayModalOpen"
          :habit="habitDayModalHabit"
          :date="habitDayModalDate"
          @optimistic="handleHabitDayOptimistic"
          @saved="handleHabitDaySaved"
        />
      </ClientOnly>
    </div>
  </section>
</template>
