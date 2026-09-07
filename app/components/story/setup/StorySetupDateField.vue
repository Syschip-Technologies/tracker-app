<script setup lang="ts">
import { isValidStoryDateValue, type StoryDateInput, type StoryDatePrecision } from '~~/lib/domain/storyDates';

const model = defineModel<StoryDateInput | null>({ required: true });
const props = withDefaults(defineProps<{ label: string; allowUnknown?: boolean; maxDate?: string | null }>(), { allowUnknown: true, maxDate: null });
const precisionOptions = [
  { label: 'Day', value: 'day' }, { label: 'Month', value: 'month' }, { label: 'Year', value: 'year' }
] as const;

const selectedPrecision = ref<StoryDatePrecision>(model.value?.precision ?? 'year');
const selectedApproximate = ref(model.value?.approximate ?? false);
const localYear = ref(model.value?.precision === 'year' ? model.value.value : '');
const localMonth = ref(model.value?.precision === 'month' ? model.value.value : '');
const localDay = ref(model.value?.precision === 'day' ? model.value.value : '');
const fieldIssue = ref<string | null>(null);

let internalSync = false;

watch(model, (next) => {
  if (internalSync) return;
  if (next) {
    selectedPrecision.value = next.precision;
    selectedApproximate.value = next.approximate;
    if (next.precision === 'year') localYear.value = next.value;
    else if (next.precision === 'month') localMonth.value = next.value;
    else if (next.precision === 'day') localDay.value = next.value;
    fieldIssue.value = null;
  } else {
    // Only clear local text if no local text was entered
    if (!localYear.value && !localMonth.value && !localDay.value) {
      fieldIssue.value = null;
    }
  }
});

function emitModel(val: string | null, prec: StoryDatePrecision, approx: boolean) {
  internalSync = true;
  if (val && isValidStoryDateValue(val, prec)) {
    model.value = { value: val, precision: prec, approximate: approx };
  } else {
    model.value = null;
  }
  queueMicrotask(() => { internalSync = false; });
}

function onYearInput(raw: unknown) {
  const val = String(raw ?? '').trim();
  localYear.value = val;
  if (!val) {
    fieldIssue.value = null;
    emitModel(null, 'year', selectedApproximate.value);
    return;
  }
  if (isValidStoryDateValue(val, 'year')) {
    fieldIssue.value = null;
    emitModel(val, 'year', selectedApproximate.value);
  } else {
    fieldIssue.value = val.length < 4 ? 'Enter a 4-digit year' : 'Invalid year';
    emitModel(null, 'year', selectedApproximate.value);
  }
}

function onMonthInput(raw: unknown) {
  const val = String(raw ?? '').trim();
  localMonth.value = val;
  if (!val) {
    fieldIssue.value = null;
    emitModel(null, 'month', selectedApproximate.value);
    return;
  }
  if (isValidStoryDateValue(val, 'month')) {
    fieldIssue.value = null;
    emitModel(val, 'month', selectedApproximate.value);
  } else {
    fieldIssue.value = 'Incomplete month';
    emitModel(null, 'month', selectedApproximate.value);
  }
}

function onDayInput(raw: unknown) {
  const val = String(raw ?? '').trim();
  localDay.value = val;
  if (!val) {
    fieldIssue.value = null;
    emitModel(null, 'day', selectedApproximate.value);
    return;
  }
  if (isValidStoryDateValue(val, 'day')) {
    fieldIssue.value = null;
    emitModel(val, 'day', selectedApproximate.value);
  } else {
    fieldIssue.value = 'Incomplete date';
    emitModel(null, 'day', selectedApproximate.value);
  }
}

function onPrecisionChange(newPrecision: StoryDatePrecision) {
  const oldPrecision = selectedPrecision.value;
  selectedPrecision.value = newPrecision;

  if (oldPrecision === newPrecision) return;

  if (newPrecision === 'year') {
    // Reducing precision: preserve what is known
    const sourceVal = localDay.value || localMonth.value || localYear.value;
    const yearCandidate = sourceVal.slice(0, 4);
    localYear.value = yearCandidate;
    if (isValidStoryDateValue(yearCandidate, 'year')) {
      fieldIssue.value = null;
      emitModel(yearCandidate, 'year', selectedApproximate.value);
    } else {
      fieldIssue.value = 'Enter a 4-digit year';
      emitModel(null, 'year', selectedApproximate.value);
    }
  } else if (newPrecision === 'month') {
    if (oldPrecision === 'day') {
      // Reducing precision: preserve what is known
      const monthCandidate = localDay.value.slice(0, 7);
      localMonth.value = monthCandidate;
      if (isValidStoryDateValue(monthCandidate, 'month')) {
        fieldIssue.value = null;
        emitModel(monthCandidate, 'month', selectedApproximate.value);
      } else {
        fieldIssue.value = 'Incomplete month';
        emitModel(null, 'month', selectedApproximate.value);
      }
    } else {
      // Increasing precision from year: ask for missing information
      const yearPart = localYear.value.slice(0, 4);
      if (isValidStoryDateValue(yearPart, 'year')) {
        // Keep year part, prompt for month
        localMonth.value = `${yearPart}-01`;
        fieldIssue.value = null;
        emitModel(localMonth.value, 'month', selectedApproximate.value);
      } else {
        localMonth.value = '';
        fieldIssue.value = 'Choose a month';
        emitModel(null, 'month', selectedApproximate.value);
      }
    }
  } else if (newPrecision === 'day') {
    // Increasing precision: ask for missing information
    if (oldPrecision === 'month' && isValidStoryDateValue(localMonth.value, 'month')) {
      localDay.value = `${localMonth.value}-01`;
      fieldIssue.value = null;
      emitModel(localDay.value, 'day', selectedApproximate.value);
    } else if (oldPrecision === 'year' && isValidStoryDateValue(localYear.value, 'year')) {
      localDay.value = `${localYear.value}-01-01`;
      fieldIssue.value = null;
      emitModel(localDay.value, 'day', selectedApproximate.value);
    } else {
      localDay.value = '';
      fieldIssue.value = 'Choose a date';
      emitModel(null, 'day', selectedApproximate.value);
    }
  }
}

function onApproximateChange(approx: boolean) {
  selectedApproximate.value = approx;
  if (model.value) {
    internalSync = true;
    model.value = { ...model.value, approximate: approx };
    queueMicrotask(() => { internalSync = false; });
  }
}

function clearToUnknown() {
  localYear.value = '';
  localMonth.value = '';
  localDay.value = '';
  fieldIssue.value = null;
  internalSync = true;
  model.value = null;
  queueMicrotask(() => { internalSync = false; });
}

const maxValue = computed(() => props.maxDate?.slice(0, selectedPrecision.value === 'year' ? 4 : selectedPrecision.value === 'month' ? 7 : 10));
</script>

<template>
  <fieldset class="space-y-2">
    <legend class="text-xs font-semibold text-default">{{ props.label }}</legend>
    <div class="flex flex-wrap items-center gap-2">
      <USelect :model-value="selectedPrecision" :items="precisionOptions" value-key="value" label-key="label" class="w-24" aria-label="Date precision" @update:model-value="onPrecisionChange" />
      <UInput v-if="selectedPrecision === 'day'" :model-value="localDay" type="date" :max="maxValue" class="min-w-40 flex-1" :aria-label="props.label" @update:model-value="onDayInput" />
      <UInput v-else-if="selectedPrecision === 'month'" :model-value="localMonth" type="month" :max="maxValue" class="min-w-36 flex-1" :aria-label="props.label" @update:model-value="onMonthInput" />
      <UInput v-else :model-value="localYear" type="number" min="1" :max="maxValue ?? '9999'" inputmode="numeric" placeholder="Year" class="min-w-28 flex-1" :aria-label="props.label" @update:model-value="onYearInput" />
      <label class="flex min-h-11 items-center gap-2 text-sm text-muted">
        <UCheckbox :model-value="selectedApproximate" :disabled="!model" @update:model-value="onApproximateChange" /> Approximate
      </label>
      <UButton v-if="props.allowUnknown && (model || localYear || localMonth || localDay)" type="button" color="neutral" variant="ghost" size="xs" class="min-h-11" @click="clearToUnknown">Unknown</UButton>
    </div>
    <p v-if="fieldIssue" class="text-xs text-warning" aria-live="polite">{{ fieldIssue }}</p>
  </fieldset>
</template>
