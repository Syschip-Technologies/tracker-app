<script setup lang="ts">
import { z } from 'zod';
import { dateKeySchema } from '~~/lib/domain/appData';

definePageMeta({
  middleware: 'auth',
  appView: 'milestones'
});

const {
  milestonesBirthDate,
  milestonesExpectedLifespanYears,
  setMilestonesBirthDate,
  setMilestonesExpectedLifespanYears
} = useUserPreferences();

const { phases, events, loading, dataReady, load } = useMilestonesData();

const birthDateReady = computed(() => !!milestonesBirthDate.value);
const birthDateForCanvas = computed(() => milestonesBirthDate.value ?? '1970-01-01');

const hoveredPhaseId = ref<string | null>(null);
const hoveredWeekKey = ref<string | null>(null);

// Setup form (only shown until birthdate is set)
const formBirthDate = ref<string>('');
const formLifespanYears = ref<number>(milestonesExpectedLifespanYears.value ?? 80);
const formError = ref<string | null>(null);
const didAttemptSubmit = ref(false);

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
  <section class="-mt-6 pb-6 sm:-mt-8">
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

      <div v-else class="px-3 sm:px-8 lg:px-12 py-6">
        <div
          v-if="!birthDateReady"
          class="flex items-center justify-center px-3 sm:px-8 lg:px-12"
          style="min-height: calc(100vh - var(--app-header-h, 48px));"
        >
          <UCard class="w-full max-w-xl">
            <template #header>
              <div class="space-y-2">
                <h1 class="font-display text-lg font-semibold tracking-tight">Info for this View</h1>
                <p class="text-sm text-muted leading-relaxed">
                  Add your birthday and expected lifespan to start visualizing your milestones.
                </p>
              </div>
            </template>

            <div class="space-y-4">
              <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div class="space-y-2">
                  <div class="text-sm font-medium text-default">Date of Birth</div>
                  <UInput
                    v-model="formBirthDate"
                    type="date"
                    :ui="birthDateInvalid ? { base: 'ring-2 ring-error' } : undefined"
                  />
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
            :time-zone="null"
            :phases="phases"
            :events="events"
            :hovered-phase-id="hoveredPhaseId"
            :hovered-week-key="hoveredWeekKey"
            class="min-h-[60vh]"
            @hover-phase="hoveredPhaseId = $event"
            @hover-week="hoveredWeekKey = $event"
          />

          <MilestonesRightPanel
            :phases="phases"
            :events="events"
            :hovered-phase-id="hoveredPhaseId"
            :hovered-week-key="hoveredWeekKey"
            @hover-phase="hoveredPhaseId = $event"
            @hover-week="hoveredWeekKey = $event"
          />
        </div>
      </div>
    </ClientOnly>
  </section>
</template>
