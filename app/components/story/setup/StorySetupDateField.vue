<!--
  Invariants:
  Compact, non-stretching shared popover picker first, with the Day/Month specificity control to its right (wrapping below when narrow). Year-only is not supported: a hintYear (a year Life Setup heard without a month) only opens an empty field in Month at that year, never sets a value. Required labels are marked; no separate Clear date action.
  data-story-invalid on the fieldset is the hook focusStoryInvalidField uses.
-->
<script setup lang="ts">
import type { StoryDateInput, StoryDatePrecision } from '~~/lib/domain/storyDates';
import { createStorySetupDateFieldController } from '~/utils/storySetupDateField';

const model = defineModel<StoryDateInput | null>({ required: true });
const props = withDefaults(defineProps<{
  label: string;
  maxDate?: string | null;
  invalid?: boolean;
  required?: boolean;
  disabled?: boolean;
  mobile?: boolean;
  weekStartsOn?: number;
  labelClass?: string;
  hintYear?: number | null;
}>(), {
  maxDate: null,
  invalid: false,
  required: false,
  disabled: false,
  mobile: false,
  weekStartsOn: 1,
  labelClass: undefined,
  hintYear: null
});

const dateField = createStorySetupDateFieldController(model, props.hintYear ? 'month' : 'day');
const { selectedPrecision, localMonth, localDay, onDateInput, onPrecisionChange } = dateField;

watch(model, dateField.syncFromModel);

const pickerValue = computed({
  get: () => selectedPrecision.value === 'month' ? localMonth.value : localDay.value,
  set: (value: string) => onDateInput(value)
});
const calendarInitialDate = computed(() => localDay.value || (localMonth.value ? `${localMonth.value}-01` : props.hintYear ? `${props.hintYear}-01-01` : ''));
const precisionOptions: ReadonlyArray<{ label: string; value: StoryDatePrecision }> = [
  { label: 'Day', value: 'day' },
  { label: 'Month', value: 'month' }
];
</script>

<template>
  <fieldset class="min-w-0" :data-story-invalid="props.invalid || undefined" :class="props.labelClass ? 'space-y-2' : ''">
    <legend :class="[props.labelClass ?? (props.mobile ? 'mb-2 block text-[13px] font-semibold text-[color:var(--mobile-ledger-heading)]' : 'mb-2 block text-sm font-medium text-highlighted'), props.invalid ? '!text-error' : '']">
      {{ props.label }}
      <span v-if="props.required" class="text-error" aria-hidden="true">*</span>
      <span v-if="props.required" class="sr-only">(Required)</span>
    </legend>
    <slot name="after-label" />
    <div class="flex min-w-0 flex-wrap items-center gap-2" :class="props.disabled ? 'opacity-50 pointer-events-none' : ''">
      <div class="w-48 max-w-full shrink-0">
        <DatePopoverPicker
          v-model="pickerValue"
          :precision="selectedPrecision"
          :max="props.maxDate ?? undefined"
          :invalid="props.invalid"
          :disabled="props.disabled"
          :calendar-initial-date="calendarInitialDate"
          :week-starts-on="props.weekStartsOn"
          :input-ui-base-class="props.mobile ? 'min-h-11' : undefined"
          :aria-label="`Select ${props.label.toLowerCase()}`"
        />
      </div>

      <div
        class="inline-flex shrink-0 items-stretch gap-0.5 rounded-lg p-1"
        :class="props.mobile
          ? 'min-h-11 bg-[var(--mobile-segmented-bg)]'
          : 'min-h-9 bg-elevated ring-1 ring-default'"
        role="radiogroup"
        :aria-label="`${props.label} specificity`"
      >
        <button
          v-for="option in precisionOptions"
          :key="option.value"
          type="button"
          role="radio"
          :disabled="props.disabled"
          :aria-checked="selectedPrecision === option.value"
          class="min-w-12 rounded-md px-2 font-semibold transition-[background-color,color,box-shadow] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          :class="[
            props.mobile ? 'min-h-9 text-caption' : 'min-h-7 text-xs',
            selectedPrecision === option.value
              ? props.mobile
                ? 'bg-[var(--mobile-segmented-selected-bg)] text-[var(--mobile-segmented-selected-text)] shadow-xs'
                : 'bg-primary text-inverted shadow-xs'
              : props.mobile
                ? 'text-[color:var(--mobile-ledger-muted)]'
                : 'text-muted hover:text-highlighted'
          ]"
          @click="onPrecisionChange(option.value)"
        >
          {{ option.label }}
        </button>
      </div>
    </div>

    <span v-if="props.invalid" class="sr-only">Required date</span>
  </fieldset>
</template>
