<script setup lang="ts">
import type { DayColor, DayEntry } from '~~/lib/domain/appData';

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
  loading: homeLoading,
  error: homeError,
  refresh: refreshHome,
  patchJournal: patchHomeJournal
} = useHomeData();
const journalData = useJournalData();
const {
  phases: milestonePhases,
  dataReady: milestonesReady,
  load: loadMilestones,
  createEvent
} = useMilestonesData();

const journalModalOpen = ref(false);
const eventModalOpen = ref(false);
const quickSavePending = ref(false);
const summaryDraft = ref('');
const isEditingSummary = ref(false);

watch(
  () => homePayload.value?.journal.summary,
  (value) => {
    if (isEditingSummary.value) return;
    summaryDraft.value = value ?? '';
  },
  { immediate: true }
);

onMounted(() => {
  void refreshHome({ force: true }).catch(() => {});
  void journalData.loadData({ silent: true, range: { from: todayKey, to: todayKey } }).catch(() => {});
  void loadMilestones({ silent: true }).catch(() => {});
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

const entryForToday = computed<DayEntry | undefined>(() => {
  const existing = journalData.getDay(todayKey);
  if (existing) return existing;
  const payload = homePayload.value?.journal;
  if (!payload) return undefined;
  return {
    date: todayKey,
    text: payload.summary,
    journalEntry: payload.journalEntry,
    color: payload.color,
    completedHabits: [],
    mediaCount: payload.mediaCount,
    createdAt: null,
    updatedAt: null
  };
});

const homeGridClass = computed(() => {
  return homePayload.value?.resurfacing
    ? 'lg:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.82fr)]'
    : 'lg:grid-cols-[minmax(0,1.52fr)_minmax(17rem,0.72fr)]';
});
const hasResurfacing = computed(() => Boolean(homePayload.value?.resurfacing));
const hasHabits = computed(() => (homePayload.value?.habits.totalCount ?? 0) > 0);
const hasDueTodayHabits = computed(() => (homePayload.value?.habits.dueTodayCount ?? 0) > 0);
const showBottomHabitsRow = computed(() => hasHabits.value && !hasDueTodayHabits.value);
const showWideJournal = computed(() => !hasResurfacing.value);

const saveQuickJournalPatch = async (patch: { text?: string; journalEntry?: string | null; color?: DayColor }) => {
  const current = homePayload.value?.journal;
  if (!current) return;

  const merged = {
    text: patch.text ?? summaryDraft.value,
    journalEntry: patch.journalEntry === undefined ? current.journalEntry : patch.journalEntry,
    color: patch.color ?? current.color
  };

  quickSavePending.value = true;
  try {
    await journalData.upsertDay(todayKey, merged);
    patchHomeJournal({
      summary: merged.text,
      journalEntry: merged.journalEntry,
      color: merged.color
    });
  } finally {
    quickSavePending.value = false;
  }
};

const handleSummaryDraftUpdate = (value: string) => {
  isEditingSummary.value = true;
  summaryDraft.value = value;
};

const handleSummarySave = async () => {
  isEditingSummary.value = false;
  await saveQuickJournalPatch({ text: summaryDraft.value });
};

const handleMoodSelect = async (value: DayColor) => {
  await saveQuickJournalPatch({ color: value });
};

const handleJournalModalSave = async (patch: Partial<DayEntry>) => {
  await journalData.upsertDay(todayKey, patch);
  patchHomeJournal({
    summary: patch.text,
    journalEntry: patch.journalEntry,
    color: patch.color,
    mediaCount: patch.mediaCount
  });
  await refreshHome({ force: true, silent: true });
};

const handleJournalModalClose = async () => {
  journalModalOpen.value = false;
  isEditingSummary.value = false;
  await Promise.allSettled([
    journalData.loadData({ silent: true, force: true, range: { from: todayKey, to: todayKey } }),
    refreshHome({ force: true, silent: true })
  ]);
};

const ensureMilestonesLoaded = async () => {
  if (milestonesReady.value) return;
  await loadMilestones({ silent: true });
};

const openAddMemory = async () => {
  await ensureMilestonesLoaded();
  eventModalOpen.value = true;
};

const handleCreateMemory = async (payload: {
  id?: string;
  create?: { title: string; eventDate: string; colorKey: string; description: string | null; phaseId: string | null };
  patch?: { title?: string; eventDate?: string; colorKey?: string; description?: string | null; phaseId?: string | null };
}) => {
  if (!payload.create) return;
  await createEvent(payload.create);
  await Promise.allSettled([
    loadMilestones({ silent: true }),
    refreshHome({ force: true, silent: true })
  ]);
};

const openResurfacingSource = async (sourceKind: string) => {
  if (sourceKind === 'habit-milestone') {
    await navigateTo('/app/habits');
    return;
  }
  if (sourceKind === 'milestone-event' || sourceKind === 'phase-start' || sourceKind === 'phase-end') {
    await navigateTo('/app/milestones');
    return;
  }
  await navigateTo('/app/journal');
};
</script>

<template>
  <section class="px-3 pt-7 pb-8 sm:px-8 lg:px-10">
    <div v-if="homeError && !homePayload" class="mx-auto max-w-6xl">
      <UAlert color="error" variant="soft" :title="homeError" />
    </div>

    <div v-else-if="!homePayload" class="mx-auto max-w-6xl space-y-4">
      <div class="h-12 w-72 animate-pulse rounded-full bg-default/70" />
      <div class="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(20rem,0.8fr)]">
        <div class="h-[20rem] animate-pulse rounded-[1.75rem] border border-default/70 bg-default/60" />
        <div class="space-y-4">
          <div class="h-[15rem] animate-pulse rounded-[1.75rem] border border-default/70 bg-default/60" />
          <div class="h-[10rem] animate-pulse rounded-[1.75rem] border border-default/70 bg-default/60" />
        </div>
      </div>
    </div>

    <div v-else class="mx-auto max-w-6xl space-y-5">
      <header class="flex flex-wrap items-start justify-between gap-3">
        <div class="space-y-1.5">
          <div class="text-xs font-semibold uppercase tracking-[0.18em] text-muted">Do today</div>
          <h1 class="font-display text-[clamp(1.9rem,3.6vw,2.85rem)] leading-none tracking-tight text-highlighted">
            {{ greetingPhrase }}, {{ greetingName }}
          </h1>
        </div>

        <button
          v-if="homePayload.activePhase"
          type="button"
          class="rounded-full border px-3.5 py-2 text-sm font-semibold transition-opacity hover:opacity-80"
          :style="activePhaseStyle"
          @click="navigateTo('/app/milestones')"
        >
          {{ homePayload.activePhase.title }}
        </button>
      </header>

      <div v-if="showWideJournal" class="space-y-4">
        <HomeJournalCard
          :journal="homePayload.journal"
          :summary-draft="summaryDraft"
          :saving="quickSavePending"
          wide
          @update:summary-draft="handleSummaryDraftUpdate"
          @save-summary="handleSummarySave"
          @select-mood="handleMoodSelect"
          @open-photos="journalModalOpen = true"
          @open-journal="journalModalOpen = true"
          @go-to-journal="navigateTo('/app/journal')"
        />

        <div class="grid items-start gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(17rem,0.72fr)]">
          <HomeHabitsCard
            :summary="homePayload.habits"
            wide
            @open-habits="navigateTo('/app/habits')"
          />

          <HomeAddMemoryCard @open="openAddMemory" />
        </div>
      </div>

      <div v-else-if="showBottomHabitsRow" class="grid items-start gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.82fr)]">
        <HomeJournalCard
          :journal="homePayload.journal"
          :summary-draft="summaryDraft"
          :saving="quickSavePending"
          @update:summary-draft="handleSummaryDraftUpdate"
          @save-summary="handleSummarySave"
          @select-mood="handleMoodSelect"
          @open-photos="journalModalOpen = true"
          @open-journal="journalModalOpen = true"
          @go-to-journal="navigateTo('/app/journal')"
        />

        <div class="space-y-4">
          <HomeResurfacingCard
            :card="homePayload.resurfacing!"
            @open-source="openResurfacingSource"
          />
          <HomeAddMemoryCard @open="openAddMemory" />
        </div>

        <div class="lg:col-span-2">
          <HomeHabitsCard
            :summary="homePayload.habits"
            wide
            @open-habits="navigateTo('/app/habits')"
          />
        </div>
      </div>

      <div v-else class="grid items-start gap-4 xl:gap-4" :class="homeGridClass">
        <div class="space-y-4">
          <HomeJournalCard
            :journal="homePayload.journal"
            :summary-draft="summaryDraft"
            :saving="quickSavePending"
            @update:summary-draft="handleSummaryDraftUpdate"
            @save-summary="handleSummarySave"
            @select-mood="handleMoodSelect"
            @open-photos="journalModalOpen = true"
            @open-journal="journalModalOpen = true"
            @go-to-journal="navigateTo('/app/journal')"
          />

          <HomeHabitsCard
            :summary="homePayload.habits"
            @open-habits="navigateTo('/app/habits')"
          />
        </div>

        <div class="space-y-4">
          <HomeResurfacingCard
            v-if="homePayload.resurfacing"
            :card="homePayload.resurfacing"
            @open-source="openResurfacingSource"
          />

          <HomeAddMemoryCard @open="openAddMemory" />
        </div>
      </div>
    </div>

    <JournalModal
      v-if="homePayload"
      v-model:is-open="journalModalOpen"
      :date-key="todayKey"
      :entry="entryForToday"
      @close="handleJournalModalClose"
      @save="handleJournalModalSave"
    />

    <EventModal
      v-if="homePayload"
      v-model:open="eventModalOpen"
      mode="create"
      :event="null"
      :phases="milestonePhases"
      :default-date="todayKey"
      @save="handleCreateMemory"
      @delete="() => {}"
    />
  </section>
</template>
