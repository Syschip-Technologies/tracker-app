<script setup lang="ts">
import type { StoryDateInput, StoryDatePrecision } from '~~/lib/domain/storyDates';
import { createStorySetupDateFieldController } from '~/utils/storySetupDateField';

const model = defineModel<StoryDateInput | null>({ required: true });
const props = withDefaults(defineProps<{ label: string; allowUnknown?: boolean; maxDate?: string | null }>(), { allowUnknown: true, maxDate: null });
const precisionOptions: Array<{ label: string; value: StoryDatePrecision }> = [
  { label: 'Day', value: 'day' }, { label: 'Month', value: 'month' }, { label: 'Year', value: 'year' }
];

const dateField = createStorySetupDateFieldController(model);
const {
  selectedPrecision, selectedApproximate, localYear, localMonth, localDay, fieldIssue,
  onYearInput, onMonthInput, onDayInput, onPrecisionChange, onApproximateChange, clearToUnknown
} = dateField;

watch(model, dateField.syncFromModel);

const maxValue = computed(() => props.maxDate?.slice(0, selectedPrecision.value === 'year' ? 4 : selectedPrecision.value === 'month' ? 7 : 10));

function updatePrecision(value: unknown) {
  if (value === 'day' || value === 'month' || value === 'year') onPrecisionChange(value);
}

function updateApproximate(value: boolean | 'indeterminate') {
  onApproximateChange(value === true);
}
</script>

<template>
  <fieldset class="space-y-2">
    <legend class="text-xs font-semibold text-default">{{ props.label }}</legend>
    <div class="flex flex-wrap items-center gap-2">
      <USelect :model-value="selectedPrecision" :items="precisionOptions" value-key="value" label-key="label" class="w-24" aria-label="Date precision" @update:model-value="updatePrecision" />
      <UInput v-if="selectedPrecision === 'day'" :model-value="localDay" type="date" :max="maxValue" class="min-w-40 flex-1" :aria-label="props.label" @update:model-value="onDayInput" />
      <UInput v-else-if="selectedPrecision === 'month'" :model-value="localMonth" type="month" :max="maxValue" class="min-w-36 flex-1" :aria-label="props.label" @update:model-value="onMonthInput" />
      <UInput v-else :model-value="localYear" type="number" min="1" :max="maxValue ?? '9999'" inputmode="numeric" placeholder="Year" class="min-w-28 flex-1" :aria-label="props.label" @update:model-value="onYearInput" />
      <label class="flex min-h-11 items-center gap-2 text-sm text-muted">
        <UCheckbox :model-value="selectedApproximate" :disabled="!model" @update:model-value="updateApproximate" /> Approximate
      </label>
      <UButton v-if="props.allowUnknown && (model || localYear || localMonth || localDay)" type="button" color="neutral" variant="ghost" size="xs" class="min-h-11" @click="clearToUnknown">Unknown</UButton>
    </div>
    <p v-if="fieldIssue" class="text-xs text-warning" aria-live="polite">{{ fieldIssue }}</p>
  </fieldset>
</template>
