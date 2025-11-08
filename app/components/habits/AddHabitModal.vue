<script setup lang="ts">
import { ref, computed, watch } from 'vue';

const emit = defineEmits<{ save: [habit: any] }>();
const { isOpen, close } = useAddHabit();

// Safer modal model: simple mirror
const modalOpen = computed({
  get: () => isOpen.value,
  set: (value: boolean) => { isOpen.value = value; }
});

// Reset form when modal closes
watch(isOpen, (v) => { if (!v) resetForm(); });

// Form state
const title = ref('');
const frequencyCount = ref(1);
const frequencyInterval = ref(1);
const frequencyUnit = ref<'day' | 'week' | 'month'>('day');
const trackingMode = ref<'boolean' | 'measured'>('boolean');
const goalDirection = ref<'at-least' | 'at-most'>('at-least');
const goalValue = ref<number | null>(null);
const goalUnit = ref('');
const measurementCategory = ref<'count' | 'time' | 'distance' | 'volume' | 'weight' | 'energy' | 'money'>('time');
const measurementUnit = ref('');
const measurementEveryCount = ref(1);
const measurementEveryInterval = ref(1);
const measurementEveryUnit = ref<'day' | 'week' | 'month'>('day');
const customCountLabel = ref(false);
const customCountSingular = ref('');
const customCountPlural = ref('');
const missedEntryMode = ref<'neutral' | 'not-done'>('neutral');
const startDate = ref(todayKey());
const endDate = ref<string | null>(null);

// Dropdown content defaults; per-select can override via composable
const selectContent = { align: 'start' as const, style: { width: 'max-content', maxWidth: 'min(90vw, 28rem)' } };

// Options
const countOptions = Array.from({ length: 10 }, (_, i) => ({ label: String(i + 1), value: i + 1 }));
const intervalOptions = Array.from({ length: 7 }, (_, i) => ({ label: String(i + 1), value: i + 1 }));

const unitOptions = computed(() => [
  { label: frequencyInterval.value === 1 ? 'day' : 'days', value: 'day' },
  { label: frequencyInterval.value === 1 ? 'week' : 'weeks', value: 'week' },
  { label: frequencyInterval.value === 1 ? 'month' : 'months', value: 'month' }
]);

const measurementPeriodOptions = computed(() => [
  { label: measurementEveryInterval.value === 1 ? 'day' : 'days', value: 'day' },
  { label: measurementEveryInterval.value === 1 ? 'week' : 'weeks', value: 'week' },
  { label: measurementEveryInterval.value === 1 ? 'month' : 'months', value: 'month' }
]);

// For Report daily: free selection up to 10 for numeric dropdowns
const booleanIntervalOptions = computed(() => Array.from({ length: 10 }, (_, i) => ({ label: String(i + 1), value: i + 1 })));

const booleanFrequencyBadge = computed(() => {
  const interval = frequencyInterval.value;
  const unit = frequencyUnit.value;
  if (interval === 1 && unit === 'day') return 'Daily';
  if (interval === 1 && unit === 'week') return 'Weekly';
  if (interval === 1 && unit === 'month') return 'Monthly';
  if (unit === 'week' && interval === 2) return 'Fortnightly';
  // Fallbacks
  if (interval === 2 && unit === 'month') return 'Every 2 months';
  return `Every ${interval} ${unit}${interval > 1 ? 's' : ''}`;
});

type MeasurementCategory = 'count' | 'time' | 'distance' | 'volume' | 'weight' | 'energy' | 'money';

const measurementCategoryItems: Array<{ label: string; value: MeasurementCategory }> = [
  { label: 'Time', value: 'time' },
  { label: 'Count', value: 'count' },
  { label: 'Distance', value: 'distance' },
  { label: 'Volume', value: 'volume' },
  { label: 'Weight', value: 'weight' },
  { label: 'Energy', value: 'energy' },
  { label: 'Money', value: 'money' }
];

const measurementUnitsMap: Record<Exclude<MeasurementCategory, 'count'>, Array<{ label: string; value: string; description: string }>> = {
  time: [
    { label: 'min', value: 'min', description: 'Minutes' },
    { label: 'hr', value: 'hr', description: 'Hours' }
  ],
  distance: [
    { label: 'km', value: 'km', description: 'Kilometers' },
    { label: 'm', value: 'm', description: 'Meters' },
    { label: 'cm', value: 'cm', description: 'Centimeters' },
    { label: 'mi', value: 'mi', description: 'Miles' },
    { label: 'ft', value: 'ft', description: 'Feet' }
  ],
  volume: [
    { label: 'ml', value: 'ml', description: 'Milliliters' },
    { label: 'l', value: 'l', description: 'Liters' },
    { label: 'fl oz', value: 'fl oz', description: 'Fluid ounces' },
    { label: 'cups', value: 'cups', description: 'Cups' },
    { label: 'pt', value: 'pt', description: 'Pints' },
    { label: 'qt', value: 'qt', description: 'Quarts' },
    { label: 'gal', value: 'gal', description: 'Gallons' }
  ],
  weight: [
    { label: 'mg', value: 'mg', description: 'Milligrams' },
    { label: 'g', value: 'g', description: 'Grams' },
    { label: 'kg', value: 'kg', description: 'Kilograms' },
    { label: 'oz', value: 'oz', description: 'Ounces' },
    { label: 'lb', value: 'lb', description: 'Pounds' }
  ],
  energy: [
    { label: 'kcal', value: 'kcal', description: 'Calories' },
    { label: 'cal', value: 'cal', description: 'Calories (small c)' },
    { label: 'kJ', value: 'kJ', description: 'Kilojoules' }
  ],
  money: [
    { label: 'USD', value: 'USD', description: 'US Dollar ($)' },
    { label: 'EUR', value: 'EUR', description: 'Euro (€)' },
    { label: 'GBP', value: 'GBP', description: 'British Pound (£)' },
    { label: 'JPY', value: 'JPY', description: 'Japanese Yen (¥)' },
    { label: 'AUD', value: 'AUD', description: 'Australian Dollar (A$)' },
    { label: 'CAD', value: 'CAD', description: 'Canadian Dollar (C$)' },
    { label: 'INR', value: 'INR', description: 'Indian Rupee (₹)' },
    { label: 'CNY', value: 'CNY', description: 'Chinese Yuan (¥)' }
  ]
};

const measurementUnitOptions = computed(() => {
  if (measurementCategory.value === 'count') return [];
  return measurementUnitsMap[measurementCategory.value] ?? [];
});

// (moved below after options are declared)

// Time format selector for Time category
type TimeFormat = 'hh:mm' | 'mm:ss' | 'hh:mm:ss' | 'minutes' | 'hours';
const timeFormat = ref<TimeFormat>('minutes');
const timeFormatOptions = [
  { label: 'hh:mm', value: 'hh:mm' },
  { label: 'mm:ss', value: 'mm:ss' },
  { label: 'hh:mm:ss', value: 'hh:mm:ss' },
  { label: 'minutes', value: 'minutes' },
  { label: 'hours', value: 'hours' }
];
const goalValueTime = ref<number | null>(null);
const timeHours = ref<number | null>(null);
const timeMinutes = ref<number | null>(null);
const timeSeconds = ref<number | null>(null);
const timeUnitLabel = computed(() => {
  if (timeFormat.value === 'hours') return (goalValueTime.value ?? 0) === 1 ? 'hr' : 'hrs';
  // minutes default
  return (goalValueTime.value ?? 0) === 1 ? 'min' : 'mins';
});

// Radio items
const directionOptions = [
  { label: 'At least', value: 'at-least' },
  { label: 'Limit to', value: 'at-most' }
];

const missedOptions = [
  { label: 'Neutral', value: 'neutral' },
  { label: 'Not done', value: 'not-done' }
];

const trackMethodOptions = [
  { label: 'Report daily', value: 'boolean', info: 'Log once per day as done/not done.' },
  { label: 'Track a number', value: 'measured', info: 'Capture a quantity like time, distance, money, etc.' }
];

// Auto-width helpers for selects/menus
const autoCategory = useAutoWidthSelect(computed(() => measurementCategoryItems), { min: 160, max: 360 });
const autoFormat = useAutoWidthSelect(computed(() => timeFormatOptions), { min: 160, max: 360 });
const autoDir = useAutoWidthSelect(computed(() => directionOptions), { min: 160, max: 360 });
const autoCount = useAutoWidthSelect(computed(() => countOptions), { min: 96, max: 200 });
const autoBoolInterval = useAutoWidthSelect(computed(() => booleanIntervalOptions), { min: 96, max: 200 });
const autoUnit = useAutoWidthSelect(unitOptions, { min: 144, max: 320 });
const autoPeriod = useAutoWidthSelect(measurementPeriodOptions, { min: 160, max: 320 });
const autoMeasurementUnit = useAutoWidthSelect(measurementUnitOptions, { min: 160, max: 448, padding: 56 });


const countLabelSingularResolved = computed(() => customCountLabel.value && customCountSingular.value.trim() ? customCountSingular.value.trim() : 'time');
const countLabelPluralResolved = computed(() => customCountLabel.value && customCountPlural.value.trim() ? customCountPlural.value.trim() : 'times');
const countLabelDisplay = computed(() => measurementEveryCount.value === 1 ? countLabelSingularResolved.value : countLabelPluralResolved.value);

// Guards to keep dependent fields valid
watch(measurementCategory, (category) => {
  if (category === 'count') {
    measurementUnit.value = '';
    goalUnit.value = '';
    goalValue.value = null;
    return;
  }
  const next = measurementUnitOptions.value[0]?.value || '';
  measurementUnit.value = next;
  goalUnit.value = next;
});

watch(timeFormat, (fmt) => {
  if (measurementCategory.value !== 'time') return;
  if (fmt === 'minutes') {
    measurementUnit.value = 'min';
  } else if (fmt === 'hours') {
    measurementUnit.value = 'hr';
  }
});

watch(measurementUnitOptions, (options) => {
  if (measurementCategory.value === 'count') return;
  if (!options.find((o) => o.value === measurementUnit.value)) {
    const next = options[0]?.value || '';
    measurementUnit.value = next;
    goalUnit.value = next;
  }
});

watch(measurementUnit, (unit) => {
  if (measurementCategory.value === 'count') return;
  goalUnit.value = unit;
});

// Save enablement
const canSave = computed(() => {
  if (!title.value.trim()) return false;
  if (trackingMode.value === 'measured' && measurementCategory.value !== 'count') {
    if (measurementCategory.value === 'time') {
      if (timeFormat.value === 'minutes' || timeFormat.value === 'hours') {
        if (!goalValueTime.value) return false;
      } else {
        const hh = timeHours.value ?? 0;
        const mm = timeMinutes.value ?? 0;
        const ss = timeSeconds.value ?? 0;
        if ((hh + mm + ss) <= 0) return false;
      }
    } else {
      if (!goalValue.value || !measurementUnit.value) return false;
    }
  }
  return true;
});

const handleSave = () => {
  if (!canSave.value) return;

  const measurementConfig = trackingMode.value === 'measured'
    ? (
      measurementCategory.value === 'count'
        ? { category: 'count', count: {
            amount: measurementEveryCount.value,
            interval: measurementEveryInterval.value,
            unit: measurementEveryUnit.value,
            labels: { singular: countLabelSingularResolved.value, plural: countLabelPluralResolved.value }
          } }
        : (
            measurementCategory.value === 'time'
            ? (
                (timeFormat.value === 'minutes' || timeFormat.value === 'hours')
                  ? { category: 'time', format: timeFormat.value, goal: {
                      direction: goalDirection.value,
                      value: goalValueTime.value,
                      unit: timeFormat.value === 'hours' ? 'hr' : 'min'
                    }, unit: (timeFormat.value === 'hours' ? 'hr' : 'min'), cadence: {
                      interval: measurementEveryInterval.value,
                      unit: measurementEveryUnit.value
                    } }
                  : { category: 'time', format: timeFormat.value, parts: {
                      hh: timeHours.value ?? 0,
                      mm: timeMinutes.value ?? 0,
                      ss: timeSeconds.value ?? 0
                    }, cadence: {
                      interval: measurementEveryInterval.value,
                      unit: measurementEveryUnit.value
                    } }
              )
            : { category: measurementCategory.value, goal: {
                direction: goalDirection.value,
                value: goalValue.value,
                unit: goalUnit.value.trim()
              }, unit: measurementUnit.value, cadence: {
                interval: measurementEveryInterval.value,
                unit: measurementEveryUnit.value
              } }
          )
    )
    : null;

  const habit = {
    title: title.value.trim(),
    frequency: { count: frequencyCount.value, interval: frequencyInterval.value, unit: frequencyUnit.value },
    tracking: { mode: trackingMode.value, ...(measurementConfig ? { measurement: measurementConfig } : {}) },
    missedEntryMode: missedEntryMode.value,
    startDate: startDate.value,
    endDate: endDate.value
  };

  emit('save', habit);
  close();
  resetForm();
};

function resetForm() {
  title.value = '';
  frequencyCount.value = 1;
  frequencyInterval.value = 1;
  frequencyUnit.value = 'day';
  trackingMode.value = 'boolean';
  goalDirection.value = 'at-least';
  goalValue.value = null;
  goalUnit.value = '';
  measurementCategory.value = 'count';
  measurementUnit.value = '';
  measurementEveryCount.value = 1;
  measurementEveryInterval.value = 1;
  measurementEveryUnit.value = 'day';
  customCountLabel.value = false;
  customCountSingular.value = '';
  customCountPlural.value = '';
  missedEntryMode.value = 'neutral';
  startDate.value = todayKey();
  endDate.value = null;
}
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
                <div class="text-xs font-semibold uppercase tracking-[0.15em] text-primary">Habit Name</div>
                <UInput v-model="title" placeholder="e.g., Morning Exercise, Read for 30 minutes" size="lg" maxlength="60" class="w-full" autofocus>
                  <template #trailing>
                    <span class="text-xs text-muted">{{ title.length }}/60</span>
                  </template>
                </UInput>
              </div>
            </section>

            <!-- Track method + flow options -->
            <section class="pb-4 border-b border-default/20">
              <div class="space-y-4">
                <div>
                  <p class="text-xs font-semibold uppercase tracking-[0.15em] text-primary">Tracking Method</p>
                </div>
                <URadioGroup
                  v-model="trackingMode"
                  :items="trackMethodOptions"
                  orientation="horizontal"
                  :ui="{ wrapper: 'grid grid-cols-2 gap-2', item: 'w-full', label: 'w-full' }"
                  label-key="label"
                  value-key="value"
                >
                  <template #label="{ item }">
                    <div class="flex items-center w-full">
                      <span class="text-sm text-default font-medium">{{ item.label }}</span>
                      <UTooltip :text="item.info">
                        <UIcon name="i-lucide-info" class="size-4 text-muted ml-1.5" />
                      </UTooltip>
                    </div>
                  </template>
                </URadioGroup>

                <div class="space-y-3">
                  <div v-if="trackingMode === 'boolean'" class="text-sm text-default rounded-md border border-default/25 bg-neutral-500/10 p-3">
                    <div class="flex items-center gap-2 sm:gap-3 flex-nowrap whitespace-nowrap w-full">
                      <USelectMenu
                        v-model="goalDirection"
                        :items="directionOptions"
                        value-key="value"
                        label-key="label"
                        size="md"
                        :search-input="false"
                        :content="autoDir.content"
                        :style="{ minWidth: autoDir.minWidthPx }"
                        class="w-24 sm:w-28 shrink-0"
                      >
                        <template #item-label="{ item }">
                          <span class="flex items-center gap-1.5">
                            <span>{{ item.label }}</span>
                            <UTooltip :text="item.value==='at-least' ? 'Aim to meet or exceed your target.' : 'Stay at or below your target.'">
                              <UIcon name="i-lucide-info" class="size-4 text-muted" />
                            </UTooltip>
                          </span>
                        </template>
                      </USelectMenu>
                      <USelect
                        v-model="frequencyCount"
                        :items="countOptions"
                        value-key="value"
                        label-key="label"
                        size="md"
                        :content="autoCount.content"
                        :style="{ minWidth: autoCount.minWidthPx }"
                        class="w-12 sm:w-14 shrink-0"
                      />
                      <span class="text-sm text-default font-medium shrink-0">{{ frequencyCount === 1 ? 'time' : 'times' }}</span>
                      <span class="text-sm text-default font-medium shrink-0">every</span>
                      <USelect
                        v-model="frequencyInterval"
                        :items="booleanIntervalOptions"
                        value-key="value"
                        label-key="label"
                        size="md"
                        :content="autoBoolInterval.content"
                        :style="{ minWidth: autoBoolInterval.minWidthPx }"
                        class="w-12 sm:w-14 shrink-0"
                      />
                      <USelect
                        v-model="frequencyUnit"
                        :items="unitOptions"
                        value-key="value"
                        label-key="label"
                        size="md"
                        :content="autoUnit.content"
                        :style="{ minWidth: autoUnit.minWidthPx }"
                        class="w-20 sm:w-24 shrink-0"
                      />
                      <span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary ml-1.5 shrink-0">
                        {{ booleanFrequencyBadge }}
                      </span>
                    </div>
                  </div>

                  <div v-else class="space-y-3 rounded-md border border-default/25 bg-neutral-500/10 p-3 text-sm text-default">
                    <!-- Row 1: Measure {dimension} with Format (for time) -->
                    <div class="flex items-center gap-2 sm:gap-3 flex-wrap w-full">
                      <div class="flex items-center gap-2">
                        <span>Measure</span>
                        <USelectMenu
                          v-model="measurementCategory"
                          :items="measurementCategoryItems"
                          value-key="value"
                          :search-input="false"
                          :content="autoCategory.content"
                          :style="{ minWidth: autoCategory.minWidthPx }"
                          class="min-w-30"
                        >
                          <template #item-label="{ item }">
                            <span class="flex items-center gap-1.5">
                              <span>{{ item.label }}</span>
                              <UTooltip v-if="item.value === 'count'" text="Count logs how many times something is done, not a measurement unit.">
                                <UIcon name="i-lucide-info" class="size-4 text-muted" />
                              </UTooltip>
                            </span>
                          </template>
                        </USelectMenu>
                      </div>
                      <div v-if="measurementCategory === 'time'" class="flex items-center gap-2 ml-auto">
                        <span>Format</span>
                        <USelect v-model="timeFormat" :items="timeFormatOptions" value-key="value" label-key="label" :content="autoFormat.content" :style="{ minWidth: autoFormat.minWidthPx }" />
                      </div>
                    </div>

                    <!-- Row 2: Remaining selectors based on dimension -->
                    <div class="flex items-center gap-2 sm:gap-3 flex-nowrap whitespace-nowrap w-full">
                      <USelectMenu
                        v-model="goalDirection"
                        :items="directionOptions"
                        value-key="value"
                        label-key="label"
                        size="md"
                        :search-input="false"
                        :content="autoDir.content"
                        :style="{ minWidth: autoDir.minWidthPx }"
                        class="min-w-24 sm:min-w-28"
                      >
                        <template #item-label="{ item }">
                          <span class="flex items-center gap-1.5">
                            <span>{{ item.label }}</span>
                            <UTooltip :text="item.value==='at-least' ? 'Aim to meet or exceed your target.' : 'Stay at or below your target.'">
                              <UIcon name="i-lucide-info" class="size-4 text-muted" />
                            </UTooltip>
                          </span>
                        </template>
                      </USelectMenu>
                      <template v-if="measurementCategory === 'count'">
                        <USelect v-model="measurementEveryCount" :items="countOptions" value-key="value" label-key="label" size="md" :content="autoCount.content" :style="{ minWidth: autoCount.minWidthPx }" class="w-14 sm:w-16" />
                        <span class="text-sm text-default font-medium shrink-0">{{ countLabelDisplay }}</span>
                        <span class="text-sm text-default font-medium shrink-0">every</span>
                        <USelect v-model="measurementEveryInterval" :items="intervalOptions" value-key="value" label-key="label" size="md" :content="autoBoolInterval.content" :style="{ minWidth: autoBoolInterval.minWidthPx }" class="w-12 sm:w-14" />
                        <USelect v-model="measurementEveryUnit" :items="measurementPeriodOptions" value-key="value" label-key="label" size="md" :content="autoPeriod.content" :style="{ minWidth: autoPeriod.minWidthPx }" class="w-20 sm:w-24" />
                      </template>
                      <template v-else-if="measurementCategory === 'time'">
                        <template v-if="timeFormat === 'minutes' || timeFormat === 'hours'">
                          <UInput v-model.number="goalValueTime" type="number" placeholder="0" size="md" class="w-20 sm:w-24" min="0" />
                          <span class="text-sm shrink-0">{{ timeUnitLabel }}</span>
                        </template>
                        <template v-else>
                          <template v-if="timeFormat === 'hh:mm' || timeFormat === 'hh:mm:ss'">
                            <UInput v-model.number="timeHours" type="number" placeholder="hh" size="md" class="w-12 sm:w-14" min="0" />
                            <span class="shrink-0">:</span>
                          </template>
                          <UInput v-model.number="timeMinutes" type="number" placeholder="mm" size="md" class="w-12 sm:w-14" min="0" max="59" />
                          <template v-if="timeFormat !== 'hh:mm'">
                            <span class="shrink-0">:</span>
                            <UInput v-model.number="timeSeconds" type="number" placeholder="ss" size="md" class="w-12 sm:w-14" min="0" max="59" />
                          </template>
                        </template>
                        <span class="text-sm text-default font-medium shrink-0">every</span>
                        <USelect v-model="measurementEveryInterval" :items="intervalOptions" value-key="value" label-key="label" size="md" :content="autoBoolInterval.content" :style="{ minWidth: autoBoolInterval.minWidthPx }" class="w-14 sm:w-16" />
                        <USelect v-model="measurementEveryUnit" :items="measurementPeriodOptions" value-key="value" label-key="label" size="md" :content="autoPeriod.content" :style="{ minWidth: autoPeriod.minWidthPx }" class="w-24 sm:w-28" />
                      </template>
                      <template v-else>
                        <UInput v-model.number="goalValue" type="number" placeholder="0" size="md" class="w-16 sm:w-20" min="0" />
                        <USelect
                          v-model="measurementUnit"
                          :items="measurementUnitOptions"
                          value-key="value"
                          label-key="label"
                          size="md"
                          :content="autoMeasurementUnit.content"
                          :style="{ minWidth: autoMeasurementUnit.minWidthPx }"
                          >
                          <!-- Show short code on first line, full name on second line (capitalized where relevant) -->
                          <template #item-label="{ item }">
                            <span class="whitespace-normal break-words">{{ item.label }}</span>
                          </template>
                          <template #item-description="{ item }">
                            <span class="text-muted whitespace-normal break-words">{{ item.description }}</span>
                          </template>
                        </USelect>
                        <span class="text-sm text-default font-medium shrink-0">every</span>
                        <USelect v-model="measurementEveryInterval" :items="intervalOptions" value-key="value" label-key="label" size="md" :content="autoBoolInterval.content" :style="{ minWidth: autoBoolInterval.minWidthPx }" class="w-12 sm:w-14" />
                        <USelect v-model="measurementEveryUnit" :items="measurementPeriodOptions" value-key="value" label-key="label" size="md" :content="autoPeriod.content" :style="{ minWidth: autoPeriod.minWidthPx }" class="w-20 sm:w-24" />
                      </template>
                    </div>
                    <div v-if="measurementCategory === 'count'" class="flex items-center gap-2">
                      <USwitch v-model="customCountLabel" size="sm" />
                      <span class="text-sm text-default">Custom Label</span>
                      <UTooltip text="rename “time/times” (e.g., set/sets, lap/laps).">
                        <UIcon name="i-lucide-info" class="size-4 text-muted" />
                      </UTooltip>
                    </div>
                    <div v-if="measurementCategory === 'count' && customCountLabel" class="flex flex-col sm:flex-row gap-3">
                      <UInput v-model="customCountSingular" placeholder="singular (e.g., set)" />
                      <UInput v-model="customCountPlural" placeholder="plural (e.g., sets)" />
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <!-- Other options -->
            <section>
              <UCollapsible class="flex flex-col gap-2">
                <template #default="{ open }">
                  <UButton
                    color="neutral"
                    variant="ghost"
                    size="xs"
                    class="justify-start gap-1.5 px-0 py-0 hover:bg-transparent w-full"
                  >
                    <div class="text-xs font-semibold uppercase tracking-[0.15em] text-primary leading-none">Other Options</div>
                    <UIcon :name="open ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="h-3.5 w-3.5 text-primary" />
                  </UButton>
                </template>

                <template #content>
                  <div class="space-y-4 mt-1">
                    <div class="space-y-3">
                      <UFormField label="Mark days where you've missed an entry as:">
                        <URadioGroup v-model="missedEntryMode" :items="missedOptions" />
                      </UFormField>
                    </div>

                    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <UFormField label="Start Date">
                        <UInput v-model="startDate" type="date" size="md" class="w-full" />
                      </UFormField>
                      <UFormField label="End Date (optional)">
                        <UInput v-model="endDate" type="date" size="md" class="w-full" placeholder="Never" />
                      </UFormField>
                    </div>
                  </div>
                </template>
              </UCollapsible>
            </section>

            <!-- Actions -->
            <div class="flex justify-end gap-3 pt-6 border-t border-default/40">
              <UButton color="neutral" variant="ghost" size="md" @click="close">Cancel</UButton>
              <UButton color="primary" size="md" :disabled="!canSave" @click="handleSave">Create Habit</UButton>
            </div>
          </div>
        </UCard>
      </div>
    </template>
  </UModal>
</template>
