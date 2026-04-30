<script setup lang="ts">
import { useTodayKeyState } from '~/composables/useTodayState';
import { z } from 'zod';
import { dateKeySchema } from '~~/lib/domain/appData';

definePageMeta({
  middleware: 'auth',
  appView: 'story'
});

const {
  storyBirthDate,
  storyExpectedLifespanYears,
  storyTimeZone,
  weekStartsOn,
  setStoryBirthDate,
  setStoryExpectedLifespanYears,
  persistNow,
  loading: prefsLoading
} = useUserPreferences();

const {
  phases,
  events,
  plans,
  loading,
  dataReady,
  createPhase,
  updatePhase,
  deletePhase,
  createEvent,
  updateEvent,
  deleteEvent,
  createPlan,
  updatePlan,
  deletePlan
} = useStoryData();
const route = useRoute();
const router = useRouter();
const {
  memoryDetailsDraft,
  clearMemoryDetailsDraft
} = useHomeComposerDrafts();

const birthDateReady = computed(() => !!storyBirthDate.value);
const birthDateForCanvas = computed(() => storyBirthDate.value ?? '1970-01-01');
const todayDateKey = useTodayKeyState().value;

useStoryPageData(storyBirthDate);

const hoveredPhaseId = ref<string | null>(null);
const hoveredMonthKey = ref<string | null>(null);

const rightPanelOpen = useState<boolean>('story.rightPanelOpen', () => true);
const rightPanelWidthPx = useState<number>('story.rightPanelWidthPx', () => 260);
const canvasReservedRight = computed(() => {
  if (!birthDateReady.value) return '0px';
  if (!rightPanelOpen.value) return '0px';
  // Reserve the full panel width so the story gutters never sit under the panel.
  return `${Math.max(0, rightPanelWidthPx.value)}px`;
});

const phaseModalOpen = ref(false);
const phaseModalMode = ref<'create' | 'edit'>('create');
const editingPhaseId = ref<string | null>(null);
const phaseModalDefaultStartDate = ref<string | null>(null);

const eventModalOpen = ref(false);
const eventModalMode = ref<'create' | 'edit'>('create');
const editingEventId = ref<string | null>(null);
const eventModalDefaultDate = ref<string | null>(null);
const eventModalDraft = ref<{ title?: string; eventDate?: string | null; description?: string | null } | null>(null);
const handledHomeComposeKey = ref<string | null>(null);

const planModalOpen = ref(false);
const planModalMode = ref<'create' | 'edit'>('create');
const editingPlanId = ref<string | null>(null);
const planModalDefaultDate = ref<string | null>(null);

const editingPhase = computed(() => phases.value.find((p) => p.id === editingPhaseId.value) ?? null);
const editingEvent = computed(() => events.value.find((e) => e.id === editingEventId.value) ?? null);
const editingPlan = computed(() => plans.value.find((it) => it.id === editingPlanId.value) ?? null);

const openCreatePhase = (startDate?: string | null) => {
  editingPhaseId.value = null;
  phaseModalMode.value = 'create';
  phaseModalDefaultStartDate.value = startDate ?? todayDateKey;
  phaseModalOpen.value = true;
};
const openEditPhase = (id: string) => {
  editingPhaseId.value = id;
  phaseModalMode.value = 'edit';
  phaseModalDefaultStartDate.value = null;
  phaseModalOpen.value = true;
};

const handleSavePhase = async (payload: any) => {
  if (payload?.id && payload?.patch) {
    await updatePhase(payload.id, payload.patch);
    return;
  }
  if (payload?.create) {
    await createPhase(payload.create);
  }
};
const handleDeletePhase = async (id: string) => {
  await deletePhase(id);
};

const openCreateEvent = (dateKey?: string) => {
  editingEventId.value = null;
  eventModalMode.value = 'create';
  eventModalDefaultDate.value = dateKey ?? null;
  eventModalOpen.value = true;
};
const openEditEvent = (id: string) => {
  editingEventId.value = id;
  eventModalMode.value = 'edit';
  eventModalDefaultDate.value = null;
  eventModalDraft.value = null;
  eventModalOpen.value = true;
};

const clearHomeEventComposeQuery = async () => {
  const nextQuery = { ...route.query };
  delete nextQuery.compose;
  delete nextQuery.modal;
  await router.replace({ query: nextQuery });
};

watch(
  () => [route.query.compose, route.query.modal] as const,
  async ([compose, modal]) => {
    if (compose !== 'home' || (modal !== 'event' && modal !== 'phase')) {
      handledHomeComposeKey.value = null;
      return;
    }

    const key = `${compose}:${modal}`;
    if (handledHomeComposeKey.value === key) return;
    handledHomeComposeKey.value = key;

    if (modal === 'event') {
      eventModalDraft.value = memoryDetailsDraft.value
        ? {
            title: memoryDetailsDraft.value.title,
            eventDate: memoryDetailsDraft.value.eventDate,
            description: memoryDetailsDraft.value.description ?? null
          }
        : {
            eventDate: todayDateKey
          };
      openCreateEvent(eventModalDraft.value.eventDate ?? todayDateKey);
    } else {
      eventModalDraft.value = null;
      clearMemoryDetailsDraft();
      openCreatePhase(todayDateKey);
    }
    await clearHomeEventComposeQuery();
  },
  { immediate: true }
);

const openCreatePlan = (targetDate?: string | null) => {
  editingPlanId.value = null;
  planModalMode.value = 'create';
  planModalDefaultDate.value = targetDate ?? null;
  planModalOpen.value = true;
};
const openEditPlan = (id: string) => {
  editingPlanId.value = id;
  planModalMode.value = 'edit';
  planModalDefaultDate.value = null;
  planModalOpen.value = true;
};

const handleSaveEvent = async (payload: any) => {
  if (payload?.id && payload?.patch) {
    await updateEvent(payload.id, payload.patch);
    clearMemoryDetailsDraft();
    eventModalDraft.value = null;
    return;
  }
  if (payload?.create) {
    await createEvent(payload.create);
    clearMemoryDetailsDraft();
    eventModalDraft.value = null;
  }
};
const handleDeleteEvent = async (id: string) => {
  await deleteEvent(id);
};

watch(eventModalOpen, (isOpen) => {
  if (isOpen) return;
  eventModalDraft.value = null;
  clearMemoryDetailsDraft();
});

const handleSavePlan = async (payload: any) => {
  if (payload?.id && payload?.patch) {
    await updatePlan(payload.id, payload.patch);
    return;
  }
  if (payload?.create) {
    await createPlan(payload.create);
  }
};
const handleDeletePlan = async (id: string) => {
  await deletePlan(id);
};

const handleCanvasSelectMonth = (payload: { defaultEventDate: string }) => {
  openCreateEvent(payload.defaultEventDate);
};

// Setup form (only shown until birthdate is set)
const formBirthDate = ref<string>('');
const formLifespanYears = ref<number>(storyExpectedLifespanYears.value ?? 80);
const formError = ref<string | null>(null);
const didAttemptSubmit = ref(false);
const maxBirthDateIso = computed(() => {
  const now = new Date();
  const y = String(now.getFullYear()).padStart(4, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
});
const minBirthDateIso = '1900-01-01';

const setupSchema = z.object({
  birthDate: dateKeySchema.refine((d) => d <= maxBirthDateIso.value, {
    message: 'Birth date cannot be in the future'
  }),
  lifespanYears: z.number().int().min(40).max(120)
});

const birthDateInvalid = computed(() => {
  if (!didAttemptSubmit.value) return false;
  return !setupSchema.shape.birthDate.safeParse(formBirthDate.value).success;
});
const lifespanInvalid = computed(() => {
  if (!didAttemptSubmit.value) return false;
  return !setupSchema.shape.lifespanYears.safeParse(formLifespanYears.value).success;
});

const handleConfirm = () => {
  didAttemptSubmit.value = true;
  formError.value = null;

  const parsed = setupSchema.safeParse({
    birthDate: formBirthDate.value,
    lifespanYears: formLifespanYears.value
  });
  if (!parsed.success) {
    formError.value = parsed.error.issues[0]?.message ?? 'Invalid values';
    return;
  }

  setStoryBirthDate(parsed.data.birthDate);
  setStoryExpectedLifespanYears(parsed.data.lifespanYears);
  void persistNow();
};
</script>

<template>
  <section>
    <ClientOnly>
      <template #fallback>
        <div class="px-4 sm:px-6 lg:px-8 py-8">
          <div class="space-y-4">
            <div class="flex items-center gap-3">
              <USkeleton class="app-skeleton h-6 w-36" />
              <USkeleton class="app-skeleton h-6 w-20" />
            </div>
            <USkeleton class="app-skeleton app-skeleton-card h-24 w-full rounded-xl" />
            <USkeleton class="app-skeleton app-skeleton-card h-24 w-full rounded-xl" />
            <USkeleton class="app-skeleton app-skeleton-card h-24 w-2/3 rounded-xl" />
          </div>
        </div>
      </template>

      <div v-if="loading && !dataReady" class="px-4 sm:px-6 lg:px-8 py-8">
        <div class="space-y-4">
          <div class="flex items-center gap-3">
            <USkeleton class="app-skeleton h-6 w-36" />
            <USkeleton class="app-skeleton h-6 w-20" />
          </div>
          <USkeleton class="app-skeleton app-skeleton-card h-24 w-full rounded-xl" />
          <USkeleton class="app-skeleton app-skeleton-card h-24 w-full rounded-xl" />
          <USkeleton class="app-skeleton app-skeleton-card h-24 w-2/3 rounded-xl" />
        </div>
      </div>

      <div :class="birthDateReady ? 'px-2 sm:px-4 lg:px-6 py-4' : 'px-2 sm:px-4 lg:px-6'">
        <div
          v-if="!birthDateReady"
          class="flex items-center justify-center"
          style="min-height: calc(100dvh - var(--app-header-h, 56px) - 1.5rem);"
        >
          <UCard v-if="prefsLoading" class="w-full max-w-xl">
            <template #header>
              <div class="space-y-2">
                <USkeleton class="app-skeleton h-6 w-44" />
                <USkeleton class="app-skeleton h-4 w-80 max-w-full" />
              </div>
            </template>
            <div class="space-y-4">
              <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div class="space-y-2">
                  <USkeleton class="app-skeleton h-4 w-28" />
                  <USkeleton class="app-skeleton h-9 w-36 rounded-lg" />
                </div>
                <div class="space-y-2">
                  <USkeleton class="app-skeleton h-4 w-36" />
                  <USkeleton class="app-skeleton h-9 w-full rounded-lg" />
                </div>
              </div>
            </div>
            <template #footer>
              <div class="flex justify-end">
                <USkeleton class="app-skeleton h-9 w-24 rounded-lg" />
              </div>
            </template>
          </UCard>

          <UCard
            v-else
            class="w-full max-w-xl text-center"
            :ui="{ root: 'home-dashboard-card overflow-hidden rounded-md border border-transparent ring-0 shadow-none', header: 'px-6 pt-6 pb-3 sm:px-7 sm:pt-7', body: 'px-6 py-4 sm:px-7', footer: 'px-6 pb-6 pt-2 sm:px-7 sm:pb-7' }"
          >
            <template #header>
              <div class="space-y-2">
                <h1 class="font-display text-2xl font-semibold tracking-tight text-highlighted">Set up My Story</h1>
                <p class="mx-auto max-w-md text-sm text-muted leading-relaxed">
                  Add your birth date and expected lifespan to start visualizing your story.
                </p>
              </div>
            </template>

            <div class="space-y-4">
              <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div class="flex flex-col items-center space-y-2">
                  <div class="text-sm font-medium text-default">Date of Birth</div>
                  <DatePopoverPicker
                    v-model="formBirthDate"
                    :week-starts-on="weekStartsOn"
                    size="md"
                    trigger-class="w-36"
                    :min="minBirthDateIso"
                    :max="maxBirthDateIso"
                    :invalid="birthDateInvalid"
                    aria-label="Select date of birth"
                  />
                </div>

                <div class="flex flex-col items-center space-y-2">
                  <div class="text-sm font-medium text-default">Expected lifespan</div>
                  <UInput
                    v-model.number="formLifespanYears"
                    type="number"
                    :min="40"
                    :max="120"
                    :ui="lifespanInvalid ? { base: 'ring-2 ring-error' } : undefined"
                  />
                </div>
              </div>

              <UAlert v-if="formError" color="error" variant="soft" :title="formError" />
            </div>

            <template #footer>
              <div class="flex justify-center">
                <UButton color="neutral" variant="outline" size="lg" class="app-soft-primary-action px-5" @click="handleConfirm">
                  Confirm
                </UButton>
              </div>
            </template>
          </UCard>
        </div>

        <div
            v-else
            class="relative transition-[margin-right] duration-300 ease"
            :style="{ marginRight: canvasReservedRight }"
          >
          <StoryCanvas
            :birth-date="birthDateForCanvas"
            :lifespan-years="storyExpectedLifespanYears"
            :time-zone="storyTimeZone"
            :phases="phases"
            :events="events"
            :plans="plans"
            :hovered-phase-id="hoveredPhaseId"
            :hovered-month-key="hoveredMonthKey"
            class="min-h-[calc(100dvh-var(--app-header-h,56px)-5.5rem)]"
            @hover-phase="hoveredPhaseId = $event"
            @hover-month="hoveredMonthKey = $event"
            @select-month="handleCanvasSelectMonth"
            @create-phase="openCreatePhase($event)"
            @create-event="openCreateEvent($event)"
            @create-plan="openCreatePlan($event)"
            @edit-phase="openEditPhase"
            @edit-event="openEditEvent"
            @edit-plan="openEditPlan"
          />
        </div>
      </div>

      <!-- Right-side My Story panel (sidebar-like) -->
        <Transition name="sidebar-slide-right">
          <div v-if="birthDateReady" v-show="rightPanelOpen" class="fixed right-0 top-[var(--app-header-h,56px)] bottom-0 z-40">
            <div
              class="h-full border-l border-default shadow-sm backdrop-blur-md overflow-hidden rounded-tl-lg rounded-tr-none rounded-br-none rounded-bl-none"
              :style="{
                width: rightPanelWidthPx + 'px',
                backgroundColor: 'var(--story-right-panel-bg)'
              }"
            >
              <div class="h-full flex flex-col">
                <div class="flex-1 overflow-y-auto">
                  <StoryRightPanel
                    :phases="phases"
                    :events="events"
                    :plans="plans"
                    :hovered-phase-id="hoveredPhaseId"
                    :hovered-month-key="hoveredMonthKey"
                    @hover-phase="hoveredPhaseId = $event"
                    @hover-month="hoveredMonthKey = $event"
                    @create-phase="openCreatePhase"
                    @edit-phase="openEditPhase"
                    @create-event="openCreateEvent"
                    @edit-event="openEditEvent"
                    @create-plan="openCreatePlan"
                    @edit-plan="openEditPlan"
                  />
                </div>
              </div>
            </div>
          </div>
        </Transition>

      <PhaseModal
        v-model:open="phaseModalOpen"
        :mode="phaseModalMode"
        :phase="editingPhase"
        :default-start-date="phaseModalDefaultStartDate"
        @save="handleSavePhase"
        @delete="handleDeletePhase"
      />

      <EventModal
        v-model:open="eventModalOpen"
        :mode="eventModalMode"
        :event="editingEvent"
        :phases="phases"
        :default-date="eventModalDefaultDate"
        :default-draft="eventModalDraft"
        @save="handleSaveEvent"
        @delete="handleDeleteEvent"
      />

      <PlanModal
        v-model:open="planModalOpen"
        :mode="planModalMode"
        :plan="editingPlan"
        :default-date="planModalDefaultDate"
        @save="handleSavePlan"
        @delete="handleDeletePlan"
      />
    </ClientOnly>
  </section>
</template>
