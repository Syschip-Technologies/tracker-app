<script setup lang="ts">
import { useMilestonesData } from '~~/app/composables/useMilestonesData';

definePageMeta({
  middleware: 'auth',
  appView: 'milestones'
});

const {
  milestonesBirthDate,
  milestonesExpectedLifespanYears,
  milestonesTimeZone,
  setMilestonesBirthDate,
  setMilestonesExpectedLifespanYears,
  setMilestonesTimeZone
} = useUserPreferences();

const { phases, events, loading, dataReady, load } = useMilestonesData();

const setupOpen = ref(false);
const birthDateDraft = ref<string | null>(milestonesBirthDate.value);
const lifespanDraft = ref<number>(milestonesExpectedLifespanYears.value);
const timeZoneDraft = ref<string | null>(milestonesTimeZone.value);
const setupAccordion = ref<string | undefined>(timeZoneDraft.value ? 'advanced' : undefined);

watch(milestonesBirthDate, (value) => {
  birthDateDraft.value = value;
});
watch(milestonesExpectedLifespanYears, (value) => {
  lifespanDraft.value = value;
});
watch(milestonesTimeZone, (value) => {
  timeZoneDraft.value = value;
});
watch(timeZoneDraft, (value) => {
  if (value && value.trim().length > 0) {
    setupAccordion.value = 'advanced';
  }
});

const saveSetup = () => {
  if (!birthDateDraft.value) return;
  setMilestonesBirthDate(birthDateDraft.value);
  setMilestonesExpectedLifespanYears(lifespanDraft.value);
  setMilestonesTimeZone(timeZoneDraft.value);
  setupOpen.value = false;
};

onMounted(() => {
  load({ silent: dataReady.value });
});

const birthDateReady = computed(() => !!milestonesBirthDate.value);
const birthDateForCanvas = computed(() => milestonesBirthDate.value ?? '1970-01-01');

const hoveredPhaseId = ref<string | null>(null);
const hoveredWeekKey = ref<string | null>(null);
</script>

<template>
  <section class="-mt-6 pb-6 sm:-mt-8">
    <ClientOnly>
      <template #fallback>
        <div class="px-4 sm:px-6 lg:px-8 py-8">
          <div class="space-y-4">
            <USkeleton class="h-6 w-40" />
            <USkeleton class="h-24 w-full" />
            <USkeleton class="h-24 w-2/3" />
          </div>
        </div>
      </template>

      <div v-if="loading && !dataReady" class="px-4 sm:px-6 lg:px-8 py-8">
        <div class="space-y-4">
          <USkeleton class="h-6 w-40" />
          <USkeleton class="h-24 w-full" />
          <USkeleton class="h-24 w-2/3" />
        </div>
      </div>

      <div v-else class="px-3 sm:px-8 lg:px-12 py-6">
        <div v-if="!birthDateReady" class="max-w-xl">
          <UCard>
            <template #header>
              <h1 class="font-display text-xl font-semibold tracking-tight">Milestones</h1>
            </template>

            <p class="text-sm text-muted leading-relaxed">
              Add your birth date to generate your life-weeks view.
            </p>

            <div class="mt-5 flex items-center gap-2">
              <UButton color="primary" variant="solid" @click="setupOpen = true">
                Set up
              </UButton>
            </div>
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

      <UModal v-model:open="setupOpen">
        <UCard class="w-full max-w-lg">
          <template #header>
            <h2 class="font-display text-lg font-semibold tracking-tight">Milestones Setup</h2>
          </template>

          <div class="space-y-4">
            <div class="space-y-2">
              <div class="text-sm font-medium text-default">Birth date</div>
              <UInput v-model="birthDateDraft" type="date" />
            </div>

            <div class="space-y-2">
              <div class="text-sm font-medium text-default">Expected lifespan</div>
              <UInput v-model.number="lifespanDraft" type="number" :min="40" :max="120" />
            </div>

            <UAccordion
              v-model="setupAccordion"
              :items="[{ label: 'Advanced', value: 'advanced' }]"
              variant="ghost"
            >
              <template #content="{ item }">
                <div v-if="item.value === 'advanced'" class="space-y-2">
                  <div class="text-sm font-medium text-default">Timezone (optional)</div>
                  <UInput v-model="timeZoneDraft" placeholder="IANA timezone, e.g. Asia/Kolkata" />
                  <p class="text-xs text-muted">Leave empty to use your browser/device timezone.</p>
                </div>
              </template>
            </UAccordion>
          </div>

          <template #footer>
            <div class="flex items-center justify-end gap-2">
              <UButton variant="ghost" color="neutral" @click="setupOpen = false">Cancel</UButton>
              <UButton color="primary" variant="solid" :disabled="!birthDateDraft" @click="saveSetup">
                Save
              </UButton>
            </div>
          </template>
        </UCard>
      </UModal>
    </ClientOnly>
  </section>
</template>
