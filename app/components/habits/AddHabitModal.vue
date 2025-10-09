<script setup lang="ts">
import { ref, computed } from 'vue';
import { useAddHabit } from '~/composables/useAddHabit';
import { todayKey } from '~/utils/dates';

const emit = defineEmits<{
  save: [habit: any]
}>();

const { isOpen, close } = useAddHabit();

const modalOpen = computed({
  get: () => isOpen.value,
  set: (value: boolean) => {
    if (!value) {
      // When closing, save if form is valid
      if (canSave.value) {
        handleSave();
      } else {
        close();
        resetForm();
      }
    }
  }
});

// Form state
const title = ref('');
const frequencyCount = ref(1);
const frequencyInterval = ref(1);
const frequencyUnit = ref<'day' | 'week' | 'month'>('day');
const trackingMode = ref<'boolean' | 'measured'>('boolean');
const goalDirection = ref<'at-least' | 'at-most'>('at-least');
const goalValue = ref<number | null>(null);
const goalUnit = ref('');
const missedEntryMode = ref<'neutral' | 'not-done'>('neutral');
const startDate = ref(todayKey());
const endDate = ref<string | null>(null);

// Computed frequency label
const frequencyLabel = computed(() => {
  const count = frequencyCount.value;
  const interval = frequencyInterval.value;
  const unit = frequencyUnit.value;

  if (count === 1 && interval === 1 && unit === 'day') return 'Daily';
  if (count === 1 && interval === 1 && unit === 'week') return 'Weekly';
  if (count === 1 && interval === 2 && unit === 'week') return 'Fortnightly';
  
  return `${count}x/${interval === 1 ? unit : interval + ' ' + unit + 's'}`;
});

// Frequency options
const countOptions = Array.from({ length: 10 }, (_, i) => ({ label: String(i + 1), value: i + 1 }));
const intervalOptions = Array.from({ length: 7 }, (_, i) => ({ label: String(i + 1), value: i + 1 }));

// Frequency unit options with pluralization
const unitOptions = computed(() => [
  { label: frequencyInterval.value === 1 ? 'day' : 'days', value: 'day' },
  { label: frequencyInterval.value === 1 ? 'week' : 'weeks', value: 'week' },
  { label: frequencyInterval.value === 1 ? 'month' : 'months', value: 'month' }
]);

// Goal direction options
const directionOptions = [
  { label: 'At least', value: 'at-least' },
  { label: 'At most', value: 'at-most' }
];

// Missed entry options
const missedOptions = [
  { label: 'Neutral', value: 'neutral' },
  { label: 'Not done', value: 'not-done' }
];

const canSave = computed(() => {
  if (!title.value.trim()) return false;
  if (trackingMode.value === 'measured' && (!goalValue.value || !goalUnit.value.trim())) return false;
  return true;
});

const handleSave = () => {
  if (!canSave.value) return;

  const habit = {
    title: title.value.trim(),
    frequency: {
      count: frequencyCount.value,
      interval: frequencyInterval.value,
      unit: frequencyUnit.value
    },
    tracking: {
      mode: trackingMode.value,
      ...(trackingMode.value === 'measured' && {
        goal: {
          direction: goalDirection.value,
          value: goalValue.value,
          unit: goalUnit.value.trim()
        }
      })
    },
    missedEntryMode: missedEntryMode.value,
    startDate: startDate.value,
    endDate: endDate.value
  };

  emit('save', habit);
  close();
  resetForm();
};

const resetForm = () => {
  title.value = '';
  frequencyCount.value = 1;
  frequencyInterval.value = 1;
  frequencyUnit.value = 'day';
  trackingMode.value = 'boolean';
  goalDirection.value = 'at-least';
  goalValue.value = null;
  goalUnit.value = '';
  missedEntryMode.value = 'neutral';
  startDate.value = todayKey();
  endDate.value = null;
};
</script>

<template>
  <UModal v-model:open="modalOpen" size="lg" :ui="{ content: 'max-w-2xl max-h-[80vh] overflow-y-auto' }">
    <template #content>
      <div class="max-h-[80vh] overflow-y-auto">
        <UCard>
          <div class="space-y-4">
          <!-- Header -->
          <div>
            <h2 class="text-xl font-semibold tracking-tight text-default">New Habit</h2>
            <div class="mt-2 border-b border-default/60" />
          </div>

          <!-- Habit Name -->
          <section class="pb-4 border-b border-default/20">
            <div class="space-y-2.5">
              <div class="text-sm font-semibold text-[var(--ui-text-section-title)]">Habit Name</div>
              <UInput
                v-model="title"
                placeholder="e.g., Morning Exercise, Read for 30 minutes"
                size="lg"
                maxlength="60"
                class="w-full"
                autofocus
              >
                <template #trailing>
                  <span class="text-xs text-muted">{{ title.length }}/60</span>
                </template>
              </UInput>
            </div>
          </section>

          <!-- How often? -->
          <section class="pb-4 border-b border-default/20">
            <div class="space-y-2.5">
              <div class="text-sm font-semibold text-[var(--ui-text-section-title)]">How often?</div>
              <div class="flex items-center gap-3 flex-wrap">
                <USelect
                  v-model="frequencyCount"
                  :items="countOptions"
                  option-attribute="label"
                  value-attribute="value"
                  size="md"
                  class="w-20"
                />
                <span class="text-sm text-default font-medium">{{ frequencyCount === 1 ? 'time' : 'times' }}</span>
                <span class="text-sm text-default font-medium">every</span>
                <USelect
                  v-model="frequencyInterval"
                  :items="intervalOptions"
                  option-attribute="label"
                  value-attribute="value"
                  size="md"
                  class="w-20"
                />
                <USelect
                  v-model="frequencyUnit"
                  :items="unitOptions"
                  option-attribute="label"
                  value-attribute="value"
                  size="md"
                  class="w-28"
                />
                <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary ml-2">
                  {{ frequencyLabel }}
                </span>
              </div>
            </div>
          </section>

          <!-- How do you track this habit? -->
          <section class="pb-4 border-b border-default/20">
            <div class="space-y-2.5">
              <div class="text-sm font-semibold text-[var(--ui-text-section-title)]">How do you track this habit?</div>
              <URadioGroup
                v-model="trackingMode"
                :items="[
                  { label: 'Done | Not Done', value: 'boolean' },
                  { label: 'Measured', value: 'measured' }
                ]"
              />

              <!-- Goal fields (shown when Measured is selected) -->
              <div v-if="trackingMode === 'measured'" class="flex items-center gap-2 rounded-md bg-default/20 ml-6">
                <USelect
                  v-model="goalDirection"
                  :items="directionOptions"
                  option-attribute="label"
                  value-attribute="value"
                  size="md"
                  class="w-40"
                />
                <UInput
                  v-model.number="goalValue"
                  type="number"
                  placeholder="0"
                  size="md"
                  class="w-20"
                  min="0"
                />
                <UInput
                  v-model="goalUnit"
                  placeholder="e.g., mins, pages, kms"
                  size="md"
                  class="w-44"
                />
              </div>
            </div>
          </section>

          <!-- Other options -->
          <section>
            <div class="space-y-4">
              <div class="text-sm font-semibold text-[var(--ui-text-section-title)]">Other Options</div>

              <!-- Missed entry handling -->
              <div class="space-y-3">
                <UFormField label="Mark days where you've missed an entry as:">
                  <URadioGroup
                    v-model="missedEntryMode"
                    :items="missedOptions"
                  />
                </UFormField>
              </div>

              <!-- Date range -->
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <UFormField label="Start Date">
                  <UInput
                    v-model="startDate"
                    type="date"
                    size="md"
                    class="w-full"
                  />
                </UFormField>
                <UFormField label="End Date (optional)">
                  <UInput
                    v-model="endDate"
                    type="date"
                    size="md"
                    class="w-full"
                    placeholder="Never"
                  />
                </UFormField>
              </div>
            </div>
          </section>

          <!-- Actions -->
          <div class="flex justify-end gap-3 pt-6 border-t border-gray-200 dark:border-gray-700">
            <UButton color="neutral" variant="ghost" size="md" @click="close">
              Cancel
            </UButton>
            <UButton color="primary" size="md" :disabled="!canSave" @click="handleSave">
              Create Habit
            </UButton>
          </div>
          </div>
        </UCard>
      </div>
    </template>
  </UModal>
</template>
