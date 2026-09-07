<script setup lang="ts">
import type { StoryDateInput, StoryDatePrecision } from '~~/lib/domain/storyDates';

const model = defineModel<StoryDateInput | null>({ required: true });
const props = withDefaults(defineProps<{ label: string; allowUnknown?: boolean; maxDate?: string | null }>(), { allowUnknown: true, maxDate: null });
const precisionOptions = [
  { label: 'Day', value: 'day' }, { label: 'Month', value: 'month' }, { label: 'Year', value: 'year' }
] as const;
const selectedPrecision = ref<StoryDatePrecision>(model.value?.precision ?? 'year');
const selectedApproximate = ref(model.value?.approximate ?? false);
watch(model, (next) => {
  if (next) {
    selectedPrecision.value = next.precision;
    selectedApproximate.value = next.approximate;
  }
});
const precision = computed<StoryDatePrecision>({
  get: () => selectedPrecision.value,
  set: (value) => {
    const current = model.value;
    selectedPrecision.value = value;
    if (!current) return;
    const requiredLength = value === 'year' ? 4 : value === 'month' ? 7 : 10;
    model.value = current.value.length >= requiredLength
      ? { value: current.value.slice(0, requiredLength), precision: value, approximate: current.approximate }
      : null;
  }
});
const value = computed({
  get: () => model.value?.value ?? '',
  set: (next: string) => { model.value = next ? { value: next, precision: precision.value, approximate: selectedApproximate.value } : null; }
});
const approximate = computed({
  get: () => selectedApproximate.value,
  set: (next: boolean) => {
    selectedApproximate.value = next;
    if (model.value) model.value = { ...model.value, approximate: next };
  }
});
const maxValue = computed(() => props.maxDate?.slice(0, precision.value === 'year' ? 4 : precision.value === 'month' ? 7 : 10));
</script>

<template>
  <fieldset class="space-y-2">
    <legend class="text-xs font-semibold text-default">{{ props.label }}</legend>
    <div class="flex flex-wrap items-center gap-2">
      <USelect v-model="precision" :items="precisionOptions" value-key="value" label-key="label" class="w-24" aria-label="Date precision" />
      <UInput v-if="precision === 'day'" v-model="value" type="date" :max="maxValue" class="min-w-40 flex-1" :aria-label="props.label" />
      <UInput v-else-if="precision === 'month'" v-model="value" type="month" :max="maxValue" class="min-w-36 flex-1" :aria-label="props.label" />
      <UInput v-else v-model="value" type="number" min="1" :max="maxValue ?? '9999'" inputmode="numeric" placeholder="Year" class="min-w-28 flex-1" :aria-label="props.label" />
      <label class="flex min-h-11 items-center gap-2 text-sm text-muted">
        <UCheckbox v-model="approximate" :disabled="!model" /> Approximate
      </label>
      <UButton v-if="props.allowUnknown && model" type="button" color="neutral" variant="ghost" size="xs" class="min-h-11" @click="model = null">Unknown</UButton>
    </div>
  </fieldset>
</template>
