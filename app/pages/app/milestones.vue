<script setup lang="ts">
import { z } from 'zod';
import { dateKeySchema } from '~~/lib/domain/appData';
import { CalendarDate } from '@internationalized/date';

definePageMeta({
  middleware: 'auth',
  appView: 'milestones'
});

const {
  milestonesBirthDate,
  milestonesExpectedLifespanYears,
  milestonesTimeZone,
  setMilestonesBirthDate,
  setMilestonesExpectedLifespanYears
} = useUserPreferences();

const { phases, events, loading, dataReady, load, createPhase, updatePhase, deletePhase, createEvent, updateEvent, deleteEvent } = useMilestonesData();

const birthDateReady = computed(() => !!milestonesBirthDate.value);
const birthDateForCanvas = computed(() => milestonesBirthDate.value ?? '1970-01-01');

const hoveredPhaseId = ref<string | null>(null);
const hoveredWeekKey = ref<string | null>(null);

const phaseModalOpen = ref(false);
const phaseModalMode = ref<'create' | 'edit'>('create');
const editingPhaseId = ref<string | null>(null);

const eventModalOpen = ref(false);
const eventModalMode = ref<'create' | 'edit'>('create');
const editingEventId = ref<string | null>(null);
const eventModalDefaultDate = ref<string | null>(null);

const editingPhase = computed(() => phases.value.find((p) => p.id === editingPhaseId.value) ?? null);
const editingEvent = computed(() => events.value.find((e) => e.id === editingEventId.value) ?? null);

const openCreatePhase = () => {
  editingPhaseId.value = null;
  phaseModalMode.value = 'create';
  phaseModalOpen.value = true;
};
const openEditPhase = (id: string) => {
  editingPhaseId.value = id;
  phaseModalMode.value = 'edit';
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
  eventModalOpen.value = true;
};

const handleSaveEvent = async (payload: any) => {
  if (payload?.id && payload?.patch) {
    await updateEvent(payload.id, payload.patch);
    return;
  }
  if (payload?.create) {
    await createEvent(payload.create);
  }
};
const handleDeleteEvent = async (id: string) => {
  await deleteEvent(id);
};

const handleCanvasSelectWeek = (payload: { defaultEventDate: string }) => {
  openCreateEvent(payload.defaultEventDate);
};

// Setup form (only shown until birthdate is set)
const formBirthDate = ref<string>('');
const formLifespanYears = ref<number>(milestonesExpectedLifespanYears.value ?? 80);
const formError = ref<string | null>(null);
const didAttemptSubmit = ref(false);
const birthDatePickerOpen = ref(false);

const maxBirthDate = computed(() => {
  const now = new Date();
  return new CalendarDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
});

const minBirthDate = new CalendarDate(1900, 1, 1);

const formBirthDateCalendar = computed<CalendarDate | null>({
  get: () => {
    const s = formBirthDate.value;
    if (!s) return null;
    const [y, m, d] = s.split('-').map((n) => Number.parseInt(n, 10));
    if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
    if (y <= 0 || m <= 0 || d <= 0) return null;
    return new CalendarDate(y, m, d);
  },
  set: (v) => {
    if (!v) {
      formBirthDate.value = '';
      return;
    }
    const y = String(v.year).padStart(4, '0');
    const m = String(v.month).padStart(2, '0');
    const d = String(v.day).padStart(2, '0');
    formBirthDate.value = `${y}-${m}-${d}`;
    birthDatePickerOpen.value = false;
  }
});

const birthDateDisplay = computed(() => {
  const s = formBirthDate.value;
  if (!s) return '';
  const [y, m, d] = s.split('-');
  if (!y || !m || !d) return '';
  return `${d}-${m}-${y}`;
});

const calendarPlaceholder = ref<CalendarDate>(maxBirthDate.value);

watch(birthDatePickerOpen, (open) => {
  if (!open) return;
  calendarPlaceholder.value = formBirthDateCalendar.value ?? maxBirthDate.value;
});

const monthItems = [
  { label: 'January', value: 1 },
  { label: 'February', value: 2 },
  { label: 'March', value: 3 },
  { label: 'April', value: 4 },
  { label: 'May', value: 5 },
  { label: 'June', value: 6 },
  { label: 'July', value: 7 },
  { label: 'August', value: 8 },
  { label: 'September', value: 9 },
  { label: 'October', value: 10 },
  { label: 'November', value: 11 },
  { label: 'December', value: 12 }
];

const yearItems = computed(() => {
  const maxY = maxBirthDate.value.year;
  const minY = minBirthDate.year;
  const out: Array<{ label: string; value: number }> = [];
  for (let y = maxY; y >= minY; y--) out.push({ label: String(y), value: y });
  return out;
});

const { sizerText: monthSelectSizerText, labelForModelValue: monthLabelForModelValue } = useSelectWidestTrigger(monthItems);
const { sizerText: yearSelectSizerText, labelForModelValue: yearLabelForModelValue } = useSelectWidestTrigger(yearItems);

const calendarMonthModel = computed<number>({
  get: () => calendarPlaceholder.value.month,
  set: (m) => {
    if (!Number.isFinite(m) || m < 1 || m > 12) return;
    calendarPlaceholder.value = new CalendarDate(calendarPlaceholder.value.year, m, 1);
  }
});

const calendarYearModel = computed<number>({
  get: () => calendarPlaceholder.value.year,
  set: (y) => {
    if (!Number.isFinite(y) || y < minBirthDate.year || y > maxBirthDate.value.year) return;
    calendarPlaceholder.value = new CalendarDate(y, calendarPlaceholder.value.month, 1);
  }
});

const stepCalendarMonth = (delta: 1 | -1) => {
  calendarPlaceholder.value = delta === 1
    ? calendarPlaceholder.value.add({ months: 1 })
    : calendarPlaceholder.value.subtract({ months: 1 });
};

const stepCalendarYear = (delta: 1 | -1) => {
  calendarPlaceholder.value = delta === 1
    ? calendarPlaceholder.value.add({ years: 1 })
    : calendarPlaceholder.value.subtract({ years: 1 });
};

const setupSchema = z.object({
  birthDate: dateKeySchema.refine((d) => d <= new Date().toISOString().slice(0, 10), {
    message: 'Birth date cannot be in the future'
  }),
  lifespanYears: z.number().int().min(40).max(120)
});

watch(birthDateReady, (ready) => {
  if (!ready) return;
  // When setup completes, load milestones data once.
  load({ silent: dataReady.value });
}, { immediate: true });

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

  setMilestonesBirthDate(parsed.data.birthDate);
  setMilestonesExpectedLifespanYears(parsed.data.lifespanYears);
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

      <div v-if="loading && !dataReady" class="px-4 sm:px-6 lg:px-8 py-8">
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

      <div :class="birthDateReady ? 'px-4 sm:px-6 lg:px-8 py-6' : 'px-4 sm:px-6 lg:px-8'">
        <div
          v-if="!birthDateReady"
          class="flex items-center justify-center"
          style="min-height: calc(100dvh - var(--app-header-h, 56px) - 1.5rem);"
        >
          <UCard class="w-full max-w-xl">
            <template #header>
              <div class="space-y-2">
                <h1 class="font-display text-lg font-semibold tracking-tight">Info for this View</h1>
                <p class="text-sm text-muted leading-relaxed">
                  Add your birth date and expected lifespan to start visualizing your milestones.
                </p>
              </div>
            </template>

            <div class="space-y-4">
              <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div class="space-y-2">
                  <div class="text-sm font-medium text-default">Date of Birth</div>
                  <UPopover v-model:open="birthDatePickerOpen" :content="{ side: 'bottom', align: 'start', sideOffset: 6 }">
                    <UButton
                      color="neutral"
                      variant="outline"
                      size="md"
                      icon="i-lucide-calendar"
                      trailing
                      class="w-fit tabular-nums font-normal"
                      :class="birthDateInvalid ? 'ring-2 ring-error' : ''"
                      :label="birthDateDisplay || 'dd-mm-yyyy'"
                      aria-label="Select date of birth"
                    />

                    <template #content>
                      <div class="w-fit">
                        <div class="flex items-center gap-2 p-2 pb-0">
                          <div class="flex shrink-0 items-center gap-1">
                            <UButton
                              icon="i-lucide-chevrons-left"
                              color="neutral"
                              variant="ghost"
                              size="xs"
                              aria-label="Previous year"
                              @click="stepCalendarYear(-1)"
                            />
                            <UButton
                              icon="i-lucide-chevron-left"
                              color="neutral"
                              variant="ghost"
                              size="xs"
                              aria-label="Previous month"
                              @click="stepCalendarMonth(-1)"
                            />
                          </div>
                          <div class="flex min-w-0 flex-1 items-center justify-center gap-2">
                            <USelect
                              v-model="calendarMonthModel"
                              :items="monthItems"
                              size="md"
                              class="w-fit min-w-0 font-medium"
                              :ui="{
                                content: 'min-w-fit',
                                value: 'truncate pointer-events-none text-left',
                                placeholder: 'truncate text-dimmed text-left'
                              }"
                            >
                              <template #default="{ modelValue, ui }">
                                <SelectWidestTrigger
                                  :model-value="modelValue"
                                  :ui="ui"
                                  placeholder=""
                                  :label="monthLabelForModelValue(modelValue)"
                                  :sizer-text="monthSelectSizerText"
                                />
                              </template>
                            </USelect>
                            <USelect
                              v-model="calendarYearModel"
                              :items="yearItems"
                              size="md"
                              class="w-fit min-w-0 font-medium"
                              :ui="{
                                content: 'min-w-fit',
                                value: 'truncate pointer-events-none text-left',
                                placeholder: 'truncate text-dimmed text-left'
                              }"
                            >
                              <template #default="{ modelValue, ui }">
                                <SelectWidestTrigger
                                  :model-value="modelValue"
                                  :ui="ui"
                                  placeholder=""
                                  :label="yearLabelForModelValue(modelValue)"
                                  :sizer-text="yearSelectSizerText"
                                />
                              </template>
                            </USelect>
                          </div>
                          <div class="flex shrink-0 items-center gap-1">
                            <UButton
                              icon="i-lucide-chevron-right"
                              color="neutral"
                              variant="ghost"
                              size="xs"
                              aria-label="Next month"
                              @click="stepCalendarMonth(1)"
                            />
                            <UButton
                              icon="i-lucide-chevrons-right"
                              color="neutral"
                              variant="ghost"
                              size="xs"
                              aria-label="Next year"
                              @click="stepCalendarYear(1)"
                            />
                          </div>
                        </div>
                        <UCalendar
                          v-model="formBirthDateCalendar"
                          v-model:placeholder="calendarPlaceholder"
                          :min-value="minBirthDate"
                          :max-value="maxBirthDate"
                          :month-controls="false"
                          :year-controls="false"
                          :ui="{ header: 'hidden' }"
                          class="p-2 pt-1"
                        />
                      </div>
                    </template>
                  </UPopover>
                </div>

                <div class="space-y-2">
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
              <div class="flex justify-end">
                <UButton color="primary" variant="solid" @click="handleConfirm">
                  Confirm
                </UButton>
              </div>
            </template>
          </UCard>
        </div>

        <div v-else class="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
          <MilestonesCanvas
            :birth-date="birthDateForCanvas"
            :lifespan-years="milestonesExpectedLifespanYears"
            :time-zone="milestonesTimeZone"
            :phases="phases"
            :events="events"
            :hovered-phase-id="hoveredPhaseId"
            :hovered-week-key="hoveredWeekKey"
            class="min-h-[60vh]"
            @hover-phase="hoveredPhaseId = $event"
            @hover-week="hoveredWeekKey = $event"
            @select-week="handleCanvasSelectWeek"
          />

          <MilestonesRightPanel
            :phases="phases"
            :events="events"
            :hovered-phase-id="hoveredPhaseId"
            :hovered-week-key="hoveredWeekKey"
            @hover-phase="hoveredPhaseId = $event"
            @hover-week="hoveredWeekKey = $event"
            @create-phase="openCreatePhase"
            @edit-phase="openEditPhase"
            @create-event="openCreateEvent"
            @edit-event="openEditEvent"
          />
        </div>
      </div>

      <PhaseModal
        v-model:open="phaseModalOpen"
        :mode="phaseModalMode"
        :phase="editingPhase"
        @save="handleSavePhase"
        @delete="handleDeletePhase"
      />

      <EventModal
        v-model:open="eventModalOpen"
        :mode="eventModalMode"
        :event="editingEvent"
        :phases="phases"
        :default-date="eventModalDefaultDate"
        @save="handleSaveEvent"
        @delete="handleDeleteEvent"
      />
    </ClientOnly>
  </section>
</template>
