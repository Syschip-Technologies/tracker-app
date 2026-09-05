<script setup lang="ts">
import { useToast } from '@nuxt/ui/composables/useToast';
import { useTodayKeyState } from '~/composables/useTodayState';
import { ref, computed, watch, nextTick, onMounted } from 'vue';
import { z } from 'zod';
import { habitCountPresetCatalog, habitMeasuredUnitCatalog } from '~~/lib/domain/habits';

defineEmits<{ save: [habit: any] }>();
const { isOpen, close, mode, targetHabit, hasEntries } = useAddHabit();
const { map: habitEntriesMap, fetchEntries } = useHabitEntries();
const { weekStartsOn } = useUserPreferences();

const modalOpen = computed({
  get: () => isOpen.value,
  set: (value: boolean) => {
    if (!value) requestClose();
  }
});

// Reset form when modal closes
watch(isOpen, (v) => { if (!v) resetForm(); });

const todayDateKey = useTodayKeyState();

const hydrateFromHabit = (habit: any) => {
  if (!habit) return;
  initialHabit.value = habit;
  applyScope.value = 'future';

  title.value = habit.title || '';
  description.value = habit.description || '';
  startDate.value = habit.startDate || todayDateKey.value;
  endDate.value = habit.endDate ?? null;
  missedEntryMode.value = habit.missedEntryMode || 'neutral';

	  const cfg = habit.currentConfig;
	  if (!cfg) return;

	  const cfgMode = (cfg.trackingMode === 'completion' ? 'boolean' : cfg.trackingMode);
	  trackingMode.value = cfgMode === 'measured' ? 'measured' : 'boolean';
	  goalDirection.value = cfg.direction || 'at-least';

	  if (cfgMode === 'boolean' && cfg.boolean) {
	    frequencyCount.value = cfg.boolean.count || 1;
	    frequencyInterval.value = cfg.boolean.interval || 1;
	    frequencyUnit.value = cfg.boolean.unit || 'day';
	    booleanOncePerDay.value =
	      cfg.trackingMode === 'completion'
	        ? true
	        : !!(cfg.boolean as any).oncePerDay;
	  }

  if (cfg.trackingMode === 'measured' && cfg.measured) {
    measurementCategory.value = cfg.measured.category || 'time';
    measurementUnit.value = cfg.measured.goalUnit || cfg.measured.unit || '';
    measurementEveryInterval.value = cfg.measured.cadenceInterval || 1;
    measurementEveryUnit.value = cfg.measured.cadenceUnit || 'day';

    if (cfg.measured.category === 'time') {
      const fmt = cfg.measured.timeFormat || 'minutes';
      timeFormat.value = fmt as any;
      if (fmt === 'minutes' || fmt === 'hours') {
        goalValueTime.value = cfg.measured.goalValue ?? 0;
        measurementUnit.value = fmt === 'hours' ? 'hr' : 'min';
      } else {
        const parts = cfg.measured.goalParts || { hh: 0, mm: 0, ss: 0 };
        timeHours.value = parts.hh ?? 0;
        timeMinutes.value = parts.mm ?? 0;
        timeSeconds.value = parts.ss ?? 0;
      }
    } else if (cfg.measured.category === 'count') {
      measurementEveryCount.value = cfg.measured.everyCount || 1;
      customCountLabel.value = cfg.measured.customCountLabel || false;
      customCountSingular.value = cfg.measured.countLabelSingular || '';
      customCountPlural.value = cfg.measured.countLabelPlural || '';

      // Derive preset for the Quantity UI.
      suspendQuantityPresetEffects.value = true;
      const s = (customCountSingular.value || '').trim().toLowerCase();
      const p = (customCountPlural.value || '').trim().toLowerCase();
      if (!customCountLabel.value) {
        // "Times" is handled via Log Completion. For Quantity (measured count),
        // default to a common unit preset.
        quantityPreset.value = 'steps';
      } else if (s === 'step' && p === 'steps') {
        quantityPreset.value = 'steps';
      } else if (s === 'rep' && p === 'reps') {
        quantityPreset.value = 'reps';
      } else if (s === 'page' && p === 'pages') {
        quantityPreset.value = 'pages';
      } else if (s === 'serving' && p === 'servings') {
        quantityPreset.value = 'servings';
      } else {
        quantityPreset.value = 'custom';
      }
      suspendQuantityPresetEffects.value = false;
    } else {
      goalValue.value = cfg.measured.goalValue ?? null;
      measurementUnit.value = cfg.measured.goalUnit || cfg.measured.unit || '';
    }
  }

};

const syncEditForm = async (m: 'create' | 'edit', habit: any, open: boolean) => {
  if (open && m === 'edit' && habit) {
    hydratingForm.value = true;
    resetForm();
    hydrateFromHabit(habit);
    await nextTick();
    hydratingForm.value = false;
    snapshotEditBaseline();
    currentStep.value = 5;
    furthestStep.value = 5;
    try {
      await refreshEntryStats();
    } catch (err) {
      console.error('[AddHabitModal] Failed to preload entries for edit habit', err);
    }
  }
  if (!open) {
    initialHabit.value = null;
    applyScope.value = 'future';
    entryStatsLoaded.value = false;
    return;
  }

  if (m !== 'edit') {
    hydratingForm.value = true;
    resetForm();
    await nextTick();
    hydratingForm.value = false;
    snapshotFormBaseline();
    entryStatsLoaded.value = false;
  }
};

watch([mode, targetHabit, isOpen], ([m, habit, open]) => syncEditForm(m, habit, open));

const isEditMode = computed(() => mode.value === 'edit');
const initialHabit = ref<any | null>(null);
const applyScope = ref<'future' | 'history'>('future');

const initialConfigSignature = ref('');
const initialFormSignature = ref('');
const hydratingForm = ref(false);

const snapshotEditBaseline = () => {
  initialConfigSignature.value = currentConfigSignature.value;
  snapshotFormBaseline();
};

const earliestEntryDate = computed<string | null>(() => {
  const id = initialHabit.value?.id;
  if (!id) return null;
  const list = habitEntriesMap.value[id] || [];
  if (!list.length) return null;
  const first = list[0];
  if (!first) return null;
  return list.reduce((min, e) => (e.entryDate < min ? e.entryDate : min), first.entryDate);
});

const maxEntryCount = computed<number>(() => {
  const id = initialHabit.value?.id;
  if (!id) return 0;
  const list = habitEntriesMap.value[id] || [];
  return list.reduce((max, e) => Math.max(max, Number(e.valueCount ?? 0)), 0);
});

const entryStatsLoading = ref(false);
const entryStatsLoaded = ref(false);

const refreshEntryStats = async () => {
  const id = initialHabit.value?.id;
  if (!id || !isEditMode.value || !hasEntries.value) {
    entryStatsLoaded.value = false;
    return;
  }
  entryStatsLoading.value = true;
  try {
    await fetchEntries([id], {}, { force: true });
    entryStatsLoaded.value = true;
  } finally {
    entryStatsLoading.value = false;
  }
};

const canEnableOncePerDay = computed(() => {
  if (!isEditMode.value) return true;
  if (!hasEntries.value) return true;
  if (!entryStatsLoaded.value) return false;
  return maxEntryCount.value <= 1;
});

const oncePerDayDisabled = computed(() => !booleanOncePerDay.value && !canEnableOncePerDay.value);

		// Form state
const title = ref('');
const description = ref('');
		type NumericInputModel = number | string;
	const frequencyCount = ref<NumericInputModel>(1);
	const frequencyInterval = ref<NumericInputModel>(1);
const frequencyCountInput = computed<string>({
  get: () => String(frequencyCount.value ?? ''),
  set: (value) => {
    frequencyCount.value = value;
  }
});
const frequencyIntervalInput = computed<string>({
  get: () => String(frequencyInterval.value ?? ''),
  set: (value) => {
    frequencyInterval.value = value;
  }
});
	const frequencyUnit = ref<'day' | 'week' | 'month'>('day');
const trackingMode = ref<'boolean' | 'measured'>('boolean');
const booleanOncePerDay = ref(true);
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
const defaultMissedEntryModeForDirection = (direction: 'at-least' | 'at-most') => direction === 'at-least' ? 'not-done' : 'neutral';
const missedEntryMode = ref<'neutral' | 'not-done'>(defaultMissedEntryModeForDirection('at-least'));
const missedEntryModeTouched = ref(false);
const startDate = ref(todayDateKey.value);
const endDate = ref<string | null>(null);
const habitsApi = useHabitsApi();
const { addHabit: persistHabit, updateHabit } = useHabitsManager();

const endDateModel = computed<string>({
  get: () => endDate.value ?? '',
  set: (value) => {
    const next = value?.trim() ?? '';
    endDate.value = next ? next : null;
  }
});

// UI state
const saving = ref(false);
const showValidation = ref(false);
const focusedField = ref<string | null>(null);
const duplicateTitleError = ref<string | null>(null);
const currentStep = ref(1);
const furthestStep = ref(1);
const discardOpen = ref(false);

const editorSteps = [
  { id: 1, label: 'Details', icon: 'i-lucide-pencil-line' },
  { id: 2, label: 'Tracking', icon: 'i-lucide-list-checks' },
  { id: 3, label: 'Goal', icon: 'i-lucide-target' },
  { id: 4, label: 'Schedule', icon: 'i-lucide-calendar-range' },
  { id: 5, label: 'Review', icon: 'i-lucide-check' }
] as const;

const stepCopy = computed(() => {
  if (currentStep.value === 1) {
    return { title: 'Name your habit', description: 'Give it a short name you will recognise.' };
  }
  if (currentStep.value === 2) {
    return { title: 'How will you track it?', description: 'Choose whether you will check it off or enter a number.' };
  }
  if (currentStep.value === 3) {
    return trackingMode.value === 'boolean'
      ? { title: 'How often?', description: 'Choose one daily outcome or count toward a schedule.' }
      : { title: 'What is the goal?', description: 'Choose what to measure, the target, and its schedule.' };
  }
  if (currentStep.value === 4) {
    return { title: 'When is it active?', description: 'Set what blank days mean and when this habit should appear.' };
  }
  return {
    title: isEditMode.value ? 'Review your changes' : 'Everything look right?',
    description: isEditMode.value ? 'Check the updated habit before saving.' : 'Check the details before creating your habit.'
  };
});

// Numeric helpers
const clamp = (n: number, min = 0, max = Number.POSITIVE_INFINITY) => Math.min(Math.max(n, min), max);
const toInt = (n: unknown, fallback = 0) => Number.isFinite(Number(n)) ? Math.trunc(Number(n)) : fallback;
const toNum = (n: unknown, fallback = 0) => Number.isFinite(Number(n)) ? Number(n) : fallback;
	const roundTo = (n: number, places = 2) => Math.round(n * Math.pow(10, places)) / Math.pow(10, places);
const toOptionalInt = (n: unknown): number | null => {
  if (n == null || n === '') return null;
  const num = Number(n);
  if (!Number.isFinite(num)) return null;
  return Math.trunc(num);
};

const showInvalidHighlight = (key: string, isInvalid: boolean) =>
  showValidation.value && isInvalid && focusedField.value !== key;

// Dropdown content defaults; per-select can override via composable
const dropdownContent = { align: 'start' as const, style: { width: 'fit-content', minWidth: 'var(--reka-select-trigger-width)', maxWidth: 'min(90vw, 28rem)' } };

// Options
const cadenceIntervalMaxFor = (unit: 'day' | 'week' | 'month') => {
  if (unit === 'day') return 31;
  if (unit === 'week') return 4;
  return 1;
};

	const unitOptions = computed(() => {
	  const interval = toOptionalInt(frequencyInterval.value) ?? 1;
	  return [
	    { label: interval === 1 ? 'day' : 'days', value: 'day' },
	    { label: interval === 1 ? 'week' : 'weeks', value: 'week' },
	    { label: interval === 1 ? 'month' : 'months', value: 'month' }
	  ];
	});

const measurementPeriodOptions = computed(() => [
  { label: measurementEveryInterval.value === 1 ? 'day' : 'days', value: 'day' },
  { label: measurementEveryInterval.value === 1 ? 'week' : 'weeks', value: 'week' },
  { label: measurementEveryInterval.value === 1 ? 'month' : 'months', value: 'month' }
]);

const measurementIntervalMax = computed(() => cadenceIntervalMaxFor(measurementEveryUnit.value));
const measurementIntervalOptions = computed(() =>
  Array.from({ length: measurementIntervalMax.value }, (_, i) => ({ label: String(i + 1), value: i + 1 }))
);

// Boolean (Log Completion) bounds
const booleanIntervalMax = computed(() => cadenceIntervalMaxFor(frequencyUnit.value));

const isDailyOncePerDay = computed(() => {
  const interval = toOptionalInt(frequencyInterval.value) ?? 1;
  return booleanOncePerDay.value && frequencyUnit.value === 'day' && interval === 1;
});

const showBinaryPolarity = computed(() => trackingMode.value === 'boolean' && isDailyOncePerDay.value);
const booleanDirectionOptions = computed(() => showBinaryPolarity.value
  ? [
      { label: 'Do', value: 'at-least' },
      { label: 'Avoid', value: 'at-most' }
    ]
  : directionOptions);

const oncePerDayCopy = computed(() => booleanOncePerDay.value
  ? {
      title: 'One check per day',
      description: 'The day is simply marked done or not done.',
      example: 'For example: Sleep by 11'
    }
  : {
      title: 'Count each time',
      description: 'Each check counts toward the target.',
      example: 'For example: Drink water'
    });

watch(showBinaryPolarity, (enabled) => {
  if (!enabled) return;
  // Keep the underlying completion-count config consistent with a binary habit.
  frequencyCount.value = 1;
});

const measurementCategoryItems = [
  { label: 'Time', value: 'time' },
  { label: 'Distance', value: 'distance' },
  { label: 'Volume', value: 'volume' },
  { label: 'Weight', value: 'weight' },
  { label: 'Energy', value: 'energy' },
  { label: 'Money', value: 'money' },
  { type: 'separator' },
  { label: 'Quantity (Custom)', value: 'count' }
] as any[];

type QuantityPreset = 'steps' | 'reps' | 'pages' | 'servings' | 'custom';
const quantityPreset = ref<QuantityPreset>('steps');
const quantityPresetOptions = [
  { label: 'Steps', value: 'steps' },
  { label: 'Reps', value: 'reps' },
  { label: 'Pages', value: 'pages' },
  { label: 'Servings', value: 'servings' },
  { type: 'separator' },
  { label: 'Custom', value: 'custom' }
] as any[];

const suspendQuantityPresetEffects = ref(false);

const applyQuantityPreset = (preset: QuantityPreset) => {
  customCountLabel.value = true;
  if (preset === 'custom') {
    return;
  }

  const next = habitCountPresetCatalog[preset as Exclude<QuantityPreset, 'custom'>];
  if (next) {
    customCountSingular.value = next.singular;
    customCountPlural.value = next.plural;
  }
};

watch(quantityPreset, (preset) => {
  if (suspendQuantityPresetEffects.value || hydratingForm.value) return;
  if (trackingMode.value !== 'measured') return;
  if (measurementCategory.value !== 'count') return;
  // Switching into custom should start empty (but keep values when editing an
  // existing custom habit; those are set while effects are suspended).
  if (preset === 'custom') {
    customCountLabel.value = true;
    customCountSingular.value = '';
    customCountPlural.value = '';
    return;
  }
  applyQuantityPreset(preset);
});

const measurementUnitOptions = computed(() => {
  if (measurementCategory.value === 'count') return [];
  return habitMeasuredUnitCatalog[measurementCategory.value] ?? [];
});

// (moved below after options are declared)

// Time format selector for Time category
type TimeFormat = 'hh:mm' | 'mm:ss' | 'hh:mm:ss' | 'minutes' | 'hours';
const timeFormat = ref<TimeFormat>('minutes');
const timeFormatOptions = [
  { label: 'minutes', value: 'minutes' },
  { label: 'hours', value: 'hours' },
  { type: 'separator' },
  { label: 'hh:mm', value: 'hh:mm' },
  { label: 'mm:ss', value: 'mm:ss' },
  { label: 'hh:mm:ss', value: 'hh:mm:ss' }
] as any[];
const goalValueTime = ref<number | null>(1);
const timeHours = ref<number | null>(null);
const timeMinutes = ref<number | null>(null);
const timeSeconds = ref<number | null>(null);

type TimePartsModel = { hh?: number; mm?: number; ss?: number };
const goalTimeParts = computed<TimePartsModel>({
  get() {
    return {
      hh: timeHours.value ?? 0,
      mm: timeMinutes.value ?? 0,
      ss: timeSeconds.value ?? 0
    };
  },
  set(next) {
    timeHours.value = next.hh ?? 0;
    timeMinutes.value = next.mm ?? 0;
    timeSeconds.value = next.ss ?? 0;
  }
});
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
  { label: 'Leave it neutral', description: 'A blank day stays unmarked until you log it.', value: 'neutral' },
  { label: 'Count it as not done', description: 'A blank day counts against the goal.', value: 'not-done' }
];

const applyScopeOptions = [
  { label: 'From today onward (recommended)', value: 'future' },
  { label: 'Entire history (advanced)', value: 'history' }
];

// Trigger should fit content; menus expand to longest. Use a shared content config per select.


const countLabelSingularResolved = computed(() => customCountLabel.value && customCountSingular.value.trim() ? customCountSingular.value.trim() : 'time');
const countLabelPluralResolved = computed(() => customCountLabel.value && customCountPlural.value.trim() ? customCountPlural.value.trim() : 'times');
const countLabelDisplay = computed(() => measurementEveryCount.value === 1 ? countLabelSingularResolved.value : countLabelPluralResolved.value);

// Derived bounds for measured value (non-time)
const measuredBounds = computed(() => {
  if (measurementCategory.value === 'money') return { min: 0, max: 1_000_000_000, step: 0.01, decimals: 2, integerOnly: false };
  if (measurementCategory.value === 'energy') return { min: 0, max: 1_000_000, step: 1, decimals: 0, integerOnly: true };
  if (measurementCategory.value === 'weight') return { min: 0, max: 1_000_000, step: 0.01, decimals: 2, integerOnly: false };
  if (measurementCategory.value === 'volume') return { min: 0, max: 1_000_000, step: 0.01, decimals: 2, integerOnly: false };
  if (measurementCategory.value === 'distance') return { min: 0, max: 100_000_000, step: 0.001, decimals: 3, integerOnly: false };
  // Fallback for others
  return { min: 0, max: 1_000_000_000, step: 1, decimals: 0, integerOnly: true };
});

const currentConfigSignature = computed(() => JSON.stringify(
  trackingMode.value === 'boolean'
    ? {
        mode: 'boolean',
        direction: goalDirection.value,
        oncePerDay: booleanOncePerDay.value,
        count: toOptionalInt(frequencyCount.value),
        interval: toOptionalInt(frequencyInterval.value),
        unit: frequencyUnit.value
      }
    : {
        mode: 'measured',
        direction: goalDirection.value,
        category: measurementCategory.value,
        quantityPreset: measurementCategory.value === 'count' ? quantityPreset.value : undefined,
        amount: measurementCategory.value === 'count' ? measurementEveryCount.value : undefined,
        labels: measurementCategory.value === 'count'
          ? [customCountSingular.value.trim(), customCountPlural.value.trim()]
          : undefined,
        timeFormat: measurementCategory.value === 'time' ? timeFormat.value : undefined,
        goal: measurementCategory.value === 'time'
          ? (timeFormat.value === 'minutes' || timeFormat.value === 'hours'
              ? goalValueTime.value
              : [timeHours.value ?? 0, timeMinutes.value ?? 0, timeSeconds.value ?? 0])
          : goalValue.value,
        unit: measurementCategory.value === 'count' ? undefined : measurementUnit.value,
        cadence: [measurementEveryInterval.value, measurementEveryUnit.value]
      }
));

const currentFormSignature = computed(() => JSON.stringify({
  title: title.value,
  description: description.value,
  config: currentConfigSignature.value,
  missedEntryMode: missedEntryMode.value,
  startDate: startDate.value,
  endDate: endDate.value,
  applyScope: applyScope.value
}));

const snapshotFormBaseline = () => {
  initialFormSignature.value = currentFormSignature.value;
};

const isDirty = computed(() => (
  isOpen.value && !!initialFormSignature.value && currentFormSignature.value !== initialFormSignature.value
));

const configChangeRequiresScope = computed(() => (
  isEditMode.value && currentConfigSignature.value !== initialConfigSignature.value
));
const primaryButtonLabel = computed(() => isEditMode.value ? 'Save Changes' : 'Create Habit');

const scopeSelectorVisible = computed(() => isEditMode.value && hasEntries.value && configChangeRequiresScope.value);

	// Guards to keep dependent fields valid
watch(measurementCategory, (category) => {
  if (hydratingForm.value) return;
  if (category === 'count') {
    measurementUnit.value = '';
    goalUnit.value = '';
    goalValue.value = null;
    if (!quantityPreset.value) quantityPreset.value = 'steps';
    applyQuantityPreset(quantityPreset.value);
    return;
  }
  const next = measurementUnitOptions.value[0]?.value || '';
  measurementUnit.value = next;
  goalUnit.value = next;
});

watch(timeFormat, (fmt) => {
  if (hydratingForm.value) return;
  if (measurementCategory.value !== 'time') return;
  if (fmt === 'minutes') {
    measurementUnit.value = 'min';
  } else if (fmt === 'hours') {
    measurementUnit.value = 'hr';
  }
});

watch(measurementUnitOptions, (options) => {
  if (hydratingForm.value) return;
  if (measurementCategory.value === 'count') return;
  if (!options.find((o) => o.value === measurementUnit.value)) {
    const next = options[0]?.value || '';
    measurementUnit.value = next;
    goalUnit.value = next;
  }
});

watch(measurementUnit, (unit) => {
  if (hydratingForm.value) return;
  if (measurementCategory.value === 'count') return;
  goalUnit.value = unit;
});

// Clamp watchers for time inputs
watch([timeFormat, goalValueTime], ([fmt, v]) => {
  if (measurementCategory.value !== 'time') return;
  if (fmt === 'minutes') {
    if (v == null) return;
    const clamped = clamp(toInt(v, 0), 0, 1440);
    if (clamped !== v) goalValueTime.value = clamped;
  } else if (fmt === 'hours') {
    if (v == null) return;
    const num = toNum(v, 0);
    const clamped = clamp(roundTo(num, 2), 0, 1000);
    if (clamped !== v) goalValueTime.value = clamped;
  }
});

watch(timeHours, (v) => {
  if (measurementCategory.value !== 'time') return;
  if (timeFormat.value !== 'hh:mm' && timeFormat.value !== 'hh:mm:ss') return;
  if (v == null) return;
  const newV = clamp(toInt(v, 0), 0, 999);
  if (newV !== v) timeHours.value = newV;
});

watch(timeMinutes, (v) => {
  if (measurementCategory.value !== 'time') return;
  if (timeFormat.value === 'mm:ss') {
    // minutes can be large for mm:ss durations
    if (v == null) return;
    const newV = clamp(toInt(v, 0), 0, 9999);
    if (newV !== v) timeMinutes.value = newV;
  } else {
    if (v == null) return;
    const newV = clamp(toInt(v, 0), 0, 59);
    if (newV !== v) timeMinutes.value = newV;
  }
});

watch(timeSeconds, (v) => {
  if (measurementCategory.value !== 'time') return;
  if (timeFormat.value === 'minutes' || timeFormat.value === 'hours') return;
  if (v == null) return;
  const newV = clamp(toInt(v, 0), 0, 59);
  if (newV !== v) timeSeconds.value = newV;
});

// Clamp watcher for non-time measured numeric goal
watch([goalValue, measurementCategory], ([v]) => {
  if (trackingMode.value !== 'measured') return;
  if (measurementCategory.value === 'count' || measurementCategory.value === 'time') return;
  if (v == null || Number.isNaN(Number(v))) return;
  const b = measuredBounds.value;
  let n = toNum(v, 0);
  n = clamp(n, b.min, b.max);
  n = b.integerOnly ? Math.trunc(n) : roundTo(n, b.decimals);
  if (n !== v) goalValue.value = n;
});

	// UI toast for validation errors
	const toast = useToast();

const titleInvalid = computed(() => !title.value.trim() || title.value.trim().length > 60);
const descriptionInvalid = computed(() => description.value.length > 240);
const titleHasError = computed(() => (
  !!duplicateTitleError.value || showInvalidHighlight('title', titleInvalid.value)
));
	const booleanCountInvalid = computed(() => {
	  if (trackingMode.value !== 'boolean') return false;
	  const count = toOptionalInt(frequencyCount.value);
	  return count == null || count < 1 || count > 100;
	});
const booleanIntervalInvalid = computed(() => {
  if (trackingMode.value !== 'boolean') return false;
  const interval = toOptionalInt(frequencyInterval.value);
  const max = booleanIntervalMax.value;
  return interval == null || interval < 1 || interval > max;
});
const measuredGoalValueInvalid = computed(() => {
  if (trackingMode.value !== 'measured') return false;
  if (measurementCategory.value === 'count') return false;
  if (measurementCategory.value === 'time') return false;
  return !goalValue.value;
});
const measuredQuantityGoalInvalid = computed(() => {
  if (trackingMode.value !== 'measured') return false;
  if (measurementCategory.value !== 'count') return false;
  const n = Number(measurementEveryCount.value);
  return !Number.isFinite(n) || n <= 0;
});
const measuredGoalTimeValueInvalid = computed(() => {
  if (trackingMode.value !== 'measured') return false;
  if (measurementCategory.value !== 'time') return false;
  if (timeFormat.value !== 'minutes' && timeFormat.value !== 'hours') return false;
  return !goalValueTime.value;
});
const startDateInvalid = computed(() => !startDate.value);
const endDateInvalid = computed(() => {
  const s = startDate.value;
  const e = endDate.value;
  if (!e) return false;
  if (!s) return true;
  return e < s;
});
const frequencyCountLabel = computed(() => (toOptionalInt(frequencyCount.value) ?? 1) === 1 ? 'time' : 'times');
const cadenceLabel = (interval: number, unit: 'day' | 'week' | 'month') => interval === 1
  ? `per ${unit}`
  : `every ${interval} ${unit}s`;

const trackingMethodSummary = computed(() => trackingMode.value === 'boolean'
  ? 'Check it off'
  : 'Track a number');

const trackingSummary = computed(() => {
  if (trackingMode.value === 'boolean') {
    if (showBinaryPolarity.value) return goalDirection.value === 'at-most' ? 'Avoid each day' : 'Do each day';
    const count = toOptionalInt(frequencyCount.value) ?? 1;
    const interval = toOptionalInt(frequencyInterval.value) ?? 1;
    return `${goalDirection.value === 'at-most' ? 'Limit to' : 'At least'} ${count} ${count === 1 ? 'time' : 'times'} ${cadenceLabel(interval, frequencyUnit.value)}`;
  }

  let goal = '';
  if (measurementCategory.value === 'time') {
    if (timeFormat.value === 'minutes' || timeFormat.value === 'hours') {
      goal = `${goalValueTime.value ?? 0} ${timeUnitLabel.value}`;
    } else if (timeFormat.value === 'mm:ss') {
      goal = `${timeMinutes.value ?? 0}:${String(timeSeconds.value ?? 0).padStart(2, '0')}`;
    } else if (timeFormat.value === 'hh:mm:ss') {
      goal = `${timeHours.value ?? 0}:${String(timeMinutes.value ?? 0).padStart(2, '0')}:${String(timeSeconds.value ?? 0).padStart(2, '0')}`;
    } else {
      goal = `${timeHours.value ?? 0}:${String(timeMinutes.value ?? 0).padStart(2, '0')}`;
    }
  } else if (measurementCategory.value === 'count') {
    goal = `${measurementEveryCount.value} ${countLabelDisplay.value}`;
  } else {
    goal = `${goalValue.value ?? 0} ${measurementUnit.value}`;
  }

  return `${goalDirection.value === 'at-most' ? 'Limit to' : 'At least'} ${goal} ${cadenceLabel(measurementEveryInterval.value, measurementEveryUnit.value)}`;
});

const blankDaySummary = computed(() => missedEntryMode.value === 'neutral'
  ? 'Leave blank days neutral'
  : 'Count blank days as not done');

const reviewDateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC'
});

const formatReviewDate = (dateKey: string) => reviewDateFormatter.format(new Date(`${dateKey}T12:00:00Z`));
const scheduleSummary = computed(() => endDate.value
  ? `${formatReviewDate(startDate.value)} – ${formatReviewDate(endDate.value)}`
  : `From ${formatReviewDate(startDate.value)}`);

		// Save enablement
		const canSave = computed(() => {
		  if (!title.value.trim()) return false;
		  if (titleInvalid.value || descriptionInvalid.value) return false;
		  if (startDateInvalid.value) return false;
		  if (endDateInvalid.value) return false;
		  if (trackingMode.value === 'boolean') {
		    if (booleanCountInvalid.value) return false;
		    if (booleanIntervalInvalid.value) return false;
		  }
	  if (trackingMode.value === 'measured' && measurementCategory.value === 'count') {
	    if (measuredQuantityGoalInvalid.value) return false;
	    if (customCountLabel.value) {
	      if (!customCountSingular.value.trim() || !customCountPlural.value.trim()) return false;
	    }
	  }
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

// Zod schemas for final validation (defensive)
const frequencySchema = z.union([
  z.object({ count: z.number().int().min(1).max(100), interval: z.number().int().min(1).max(31), unit: z.literal('day') }),
  z.object({ count: z.number().int().min(1).max(100), interval: z.number().int().min(1).max(4), unit: z.literal('week') }),
  z.object({ count: z.number().int().min(1).max(100), interval: z.number().int().min(1).max(1), unit: z.literal('month') })
]);

const cadenceSchema = z.union([
  z.object({ interval: z.number().int().min(1).max(31), unit: z.literal('day') }),
  z.object({ interval: z.number().int().min(1).max(4), unit: z.literal('week') }),
  z.object({ interval: z.number().int().min(1).max(1), unit: z.literal('month') })
]);

const timeSchema = z.discriminatedUnion('format', [
  z.object({ format: z.literal('minutes'), goal: z.object({ value: z.number().int().min(0).max(1440), unit: z.literal('min') }), cadence: cadenceSchema }),
  z.object({ format: z.literal('hours'), goal: z.object({ value: z.number().min(0).max(1000), unit: z.literal('hr') }), cadence: cadenceSchema }),
  z.object({ format: z.literal('mm:ss'), parts: z.object({ mm: z.number().int().min(0).max(9999), ss: z.number().int().min(0).max(59) }), cadence: cadenceSchema }),
  z.object({ format: z.literal('hh:mm'), parts: z.object({ hh: z.number().int().min(0).max(999), mm: z.number().int().min(0).max(59) }), cadence: cadenceSchema }),
  z.object({ format: z.literal('hh:mm:ss'), parts: z.object({ hh: z.number().int().min(0).max(999), mm: z.number().int().min(0).max(59), ss: z.number().int().min(0).max(59) }), cadence: cadenceSchema })
]);

const measuredGoalSchema = z.object({
  direction: z.enum(['at-least','at-most']),
  value: z.number().min(0),
  unit: z.string().min(1)
});

const measurementSchema = z.union([
  z.object({ category: z.literal('count'), count: z.object({ amount: z.number().int().min(1).max(1_000_000_000), interval: z.number().int().min(1).max(31), unit: z.enum(['day','week','month']), labels: z.object({ singular: z.string().min(1), plural: z.string().min(1) }) }).superRefine((value, ctx) => {
    const max = cadenceIntervalMaxFor(value.unit);
    if (value.interval > max) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Interval must be <= ${max} for ${value.unit}`
      });
    }
  }) }),
  z.object({ category: z.literal('time') }).and(timeSchema),
  z.object({ category: z.enum(['distance','volume','weight','energy','money']), goal: measuredGoalSchema, unit: z.string().min(1), cadence: cadenceSchema })
]);

const habitSchema = z.object({
  title: z.string().trim().min(1).max(60),
  description: z.string().trim().max(240).optional().nullable(),
	  frequency: frequencySchema,
	  tracking: z.object({
	    mode: z.enum(['boolean','measured']),
	    measurement: z.nullable(measurementSchema),
	    direction: z.enum(['at-least','at-most']).optional(),
      oncePerDay: z.boolean().optional()
	  }),
  missedEntryMode: z.enum(['neutral','not-done']),
  startDate: z.string(),
  endDate: z.string().nullable()
});

	// Clamp boolean frequency inputs
	watch(frequencyCount, (v) => {
	  const parsed = toOptionalInt(v);
	  if (parsed == null) return;
	  const n = clamp(parsed, 1, 100);
	  if (n !== parsed || typeof v === 'string') frequencyCount.value = n;
	});
watch([frequencyUnit, frequencyInterval], () => {
	  const max = booleanIntervalMax.value;
	  const raw = frequencyInterval.value;
	  const parsed = toOptionalInt(raw);
	  if (parsed == null) return;
	  const n = clamp(parsed, 1, max);
	  if (n !== parsed || typeof raw === 'string') frequencyInterval.value = n;
	});

watch([measurementEveryUnit, measurementEveryInterval], () => {
  const max = measurementIntervalMax.value;
  const raw = measurementEveryInterval.value;
  const parsed = Number.isFinite(Number(raw)) ? Math.trunc(Number(raw)) : 1;
  const next = clamp(parsed, 1, max);
  if (next !== raw) measurementEveryInterval.value = next;
});

watch(goalDirection, (direction) => {
  if (mode.value !== 'create' || missedEntryModeTouched.value) return;
  missedEntryMode.value = defaultMissedEntryModeForDirection(direction);
});

watch(isDailyOncePerDay, (v) => {
  if (v) frequencyCount.value = 1;
});

watch(title, () => {
  if (duplicateTitleError.value) duplicateTitleError.value = null;
});

const getErrorStatus = (error: any) =>
  Number(error?.response?.status ?? error?.statusCode ?? error?.status ?? 0);

const getErrorMessage = (error: any) => {
  const rawData = error?.data;
  if (typeof rawData === 'string' && rawData.trim()) return rawData.trim();

  const responseDataMessage = error?.response?._data?.statusMessage;
  if (typeof responseDataMessage === 'string' && responseDataMessage.trim()) return responseDataMessage.trim();

  if (typeof error?.statusMessage === 'string' && error.statusMessage.trim()) return error.statusMessage.trim();
  if (typeof error?.message === 'string' && error.message.trim()) return error.message.trim();
  return '';
};

const isDuplicateTitleError = (error: any) =>
  getErrorStatus(error) === 409 && /already exists/i.test(getErrorMessage(error));

const normalizeHabitTitle = (value: string) => value.trim().toLocaleLowerCase();

const hasLocalDuplicateTitle = (candidateTitle: string) => {
  const normalizedCandidate = normalizeHabitTitle(candidateTitle);
  if (!normalizedCandidate) return false;
  const currentHabitId = isEditMode.value ? initialHabit.value?.id ?? null : null;

  return (habitsApi.items.value || []).some((habit) => {
    if (currentHabitId && habit.id === currentHabitId) return false;
    return normalizeHabitTitle(habit.title || '') === normalizedCandidate;
  });
};

const goalStepInvalid = computed(() => {
  if (trackingMode.value === 'boolean') {
    return booleanCountInvalid.value || booleanIntervalInvalid.value;
  }
  if (measurementCategory.value === 'count') {
    return measuredQuantityGoalInvalid.value
      || (customCountLabel.value && (!customCountSingular.value.trim() || !customCountPlural.value.trim()));
  }
  if (measurementCategory.value === 'time') {
    if (timeFormat.value === 'minutes' || timeFormat.value === 'hours') {
      return measuredGoalTimeValueInvalid.value;
    }
    return ((timeHours.value ?? 0) + (timeMinutes.value ?? 0) + (timeSeconds.value ?? 0)) <= 0;
  }
  return measuredGoalValueInvalid.value || !measurementUnit.value;
});

const firstInvalidStep = computed(() => {
  if (titleInvalid.value || descriptionInvalid.value || hasLocalDuplicateTitle(title.value)) return 1;
  if (goalStepInvalid.value) return 3;
  if (startDateInvalid.value || endDateInvalid.value) return 4;
  return null;
});

const validateStep = (step: number) => {
  showValidation.value = true;
  duplicateTitleError.value = null;

  if (step === 1) {
    if (titleInvalid.value) {
      focusedField.value = 'title';
      return false;
    }
    if (descriptionInvalid.value) return false;
    if (hasLocalDuplicateTitle(title.value)) {
      duplicateTitleError.value = 'A habit with this name already exists.';
      focusedField.value = 'title';
      return false;
    }
  }
  if (step === 3 && goalStepInvalid.value) return false;
  if (step === 4 && (startDateInvalid.value || endDateInvalid.value)) return false;
  return true;
};

const goToStep = (target: number) => {
  if (saving.value || target === currentStep.value || target < 1 || target > 5) return;

  if (isEditMode.value) {
    if (target === 5 && currentStep.value !== 5 && !validateStep(currentStep.value)) return;
    currentStep.value = target;
    showValidation.value = false;
    return;
  }

  if (target <= furthestStep.value) {
    currentStep.value = target;
    showValidation.value = false;
    return;
  }

  if (target === currentStep.value + 1 && validateStep(currentStep.value)) {
    currentStep.value = target;
    furthestStep.value = Math.max(furthestStep.value, target);
    showValidation.value = false;
  }
};

const advanceStep = () => {
  if (!validateStep(currentStep.value)) return;
  if (isEditMode.value) {
    currentStep.value = 5;
    showValidation.value = false;
    return;
  }
  const next = Math.min(5, currentStep.value + 1);
  currentStep.value = next;
  furthestStep.value = Math.max(furthestStep.value, next);
  showValidation.value = false;
};

const retreatStep = () => {
  if (saving.value || currentStep.value === 1) return;
  currentStep.value = isEditMode.value ? 5 : currentStep.value - 1;
  showValidation.value = false;
};

function requestClose() {
  if (saving.value) return;
  if (isDirty.value) {
    discardOpen.value = true;
    return;
  }
  close();
}

function discardChanges() {
  discardOpen.value = false;
  close();
}

		const handleSave = async () => {
		  if (saving.value) return;
      duplicateTitleError.value = null;
		  showValidation.value = true;
		  if (!canSave.value) {
		    currentStep.value = firstInvalidStep.value ?? 1;
		    return;
	  }
	  saving.value = true;

	  const freqCount = toOptionalInt(frequencyCount.value) ?? 1;
	  const freqInterval = toOptionalInt(frequencyInterval.value) ?? 1;

	  const editingExisting = isEditMode.value && !!initialHabit.value;
	  if (editingExisting && hasEntries.value && initialHabit.value?.id) {
	    try {
	      await fetchEntries([initialHabit.value.id]);
    } catch (err) {
      console.error('[AddHabitModal] Failed to fetch entries before validating start date', err);
    }
    const earliest = earliestEntryDate.value;
    if (earliest && startDate.value > earliest) {
      saving.value = false;
      if (toast && toast.add) {
        toast.add({
          title: 'Start date must be on or before first entry',
          description: `The first recorded day for this habit is ${earliest}. Choose a start date on or before this.`,
          color: 'error'
        });
      }
      currentStep.value = 4;
      return;
    }
  }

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
	    description: description.value.trim() ? description.value.trim() : null,
	    frequency: { count: freqCount, interval: freqInterval, unit: frequencyUnit.value },
	    // Always carry direction for both boolean and measured tracking so
	    // downstream mapping can reliably persist it.
	    tracking: {
        mode: trackingMode.value,
        measurement: measurementConfig,
        direction: goalDirection.value,
        oncePerDay: trackingMode.value === 'boolean' ? booleanOncePerDay.value : undefined
      },
	    missedEntryMode: missedEntryMode.value,
    startDate: startDate.value,
    endDate: endDate.value
  };

  // Final validation: ensure safe for persistence
  const parsed = habitSchema.safeParse(habit);
  if (!parsed.success) {
    console.error('Habit validation failed', parsed.error);
    if (toast && toast.add) toast.add({ title: 'Please correct invalid inputs', description: 'One or more fields are out of bounds.', color: 'error' });
    currentStep.value = firstInvalidStep.value ?? 3;
    saving.value = false;
    return;
  }

  const isEditing = isEditMode.value && !!initialHabit.value;
	  const original = initialHabit.value;
	  const habitId = original?.id;
	  const applyScopeValue = configChangeRequiresScope.value ? applyScope.value : 'future';

    if (hasLocalDuplicateTitle(parsed.data.title)) {
      duplicateTitleError.value = 'A habit with this name already exists.';
      focusedField.value = 'title';
      currentStep.value = 1;
      saving.value = false;
      return;
    }

    try {
      if (isEditing && habitId) {
        await updateHabit(habitId, parsed.data, { applyScope: applyScopeValue, original });
        close();
      } else {
        await persistHabit(parsed.data);
        close();
      }
    } catch (e: any) {
      console.error('[AddHabit] save failed', e);
      if (isDuplicateTitleError(e)) {
        duplicateTitleError.value = 'A habit with this name already exists.';
        focusedField.value = 'title';
        currentStep.value = 1;
        return;
      }
      if (toast?.add) {
        toast.add({
          title: 'Save failed',
          description: getErrorMessage(e) || String(e),
          color: 'error'
        });
      }
    } finally {
      saving.value = false;
    }
	};

		function resetForm() {
		  title.value = '';
		  description.value = '';
		  frequencyCount.value = 1;
  frequencyInterval.value = 1;
  frequencyUnit.value = 'day';
  trackingMode.value = 'boolean';
  booleanOncePerDay.value = true;
  goalDirection.value = 'at-least';
  goalValue.value = null;
  goalUnit.value = '';
  measurementCategory.value = 'time';
  measurementUnit.value = '';
  measurementEveryCount.value = 1;
  measurementEveryInterval.value = 1;
  measurementEveryUnit.value = 'day';
  customCountLabel.value = false;
  customCountSingular.value = '';
  customCountPlural.value = '';
  quantityPreset.value = 'steps';
  timeFormat.value = 'minutes';
  goalValueTime.value = 1;
  timeHours.value = 0;
  timeMinutes.value = 0;
  timeSeconds.value = 0;
  missedEntryMode.value = defaultMissedEntryModeForDirection('at-least');
  missedEntryModeTouched.value = false;
  startDate.value = todayDateKey.value;
	  endDate.value = null;
	  applyScope.value = 'future';
	  initialHabit.value = null;
	  initialConfigSignature.value = '';
	  initialFormSignature.value = '';
	  currentStep.value = 1;
	  furthestStep.value = 1;
	  discardOpen.value = false;
		  showValidation.value = false;
		  focusedField.value = null;
    duplicateTitleError.value = null;
		}

onMounted(() => {
  void syncEditForm(mode.value, targetHabit.value, isOpen.value);
});
</script>

<template>
  <UModal
    v-model:open="modalOpen"
    :title="isEditMode ? 'Edit Habit' : 'New Habit'"
    :description="isEditMode ? 'Review and update this habit.' : 'Set up a habit step by step.'"
    :ui="{
      overlay: 'z-[80]',
      content: 'z-[90] w-[min(56rem,calc(100vw-2rem))] max-w-[56rem] overflow-hidden rounded-2xl border-0 bg-default ring-1 ring-default shadow-xl'
    }"
  >
    <template #content>
      <div class="flex h-[min(46rem,calc(100dvh-2rem))] min-h-0 flex-col overflow-hidden tracking-tight">
        <header class="flex shrink-0 items-center justify-between gap-4 border-b border-default px-5 py-4 sm:px-6">
          <div class="min-w-0">
            <h2 class="truncate text-xl font-semibold text-highlighted">
              {{ isEditMode ? 'Edit Habit' : 'New Habit' }}
            </h2>
            <p class="mt-0.5 text-sm text-muted">
              {{ isEditMode ? 'Update the details that need changing.' : 'Five short steps, then you are ready to begin.' }}
            </p>
          </div>
          <UButton
            type="button"
            color="neutral"
            variant="soft"
            size="sm"
            square
            icon="i-lucide-x"
            class="shrink-0 rounded-full"
            aria-label="Close habit editor"
            :disabled="saving"
            @click="requestClose"
          />
        </header>

        <div class="flex min-h-0 flex-1 flex-col md:flex-row">
          <nav
            class="grid shrink-0 grid-cols-5 gap-2 border-b border-default bg-elevated/60 px-4 py-3 md:w-52 md:grid-cols-1 md:content-start md:gap-1.5 md:border-r md:border-b-0 md:p-4"
            aria-label="Habit setup steps"
          >
            <button
              v-for="item in editorSteps"
              :key="item.id"
              type="button"
              class="group flex min-w-0 items-center justify-center gap-3 rounded-lg px-2 py-2 text-left transition-colors md:justify-start md:px-3"
              :class="currentStep === item.id
                ? 'bg-primary/10 text-primary'
                : 'text-muted hover:bg-muted/60 hover:text-default disabled:hover:bg-transparent disabled:opacity-45'"
              :disabled="saving || (!isEditMode && item.id > furthestStep)"
              :aria-current="currentStep === item.id ? 'step' : undefined"
              :aria-label="`Step ${item.id}: ${item.label}`"
              @click="goToStep(item.id)"
            >
              <span
                class="grid size-7 shrink-0 place-items-center rounded-full border text-xs font-semibold tabular-nums"
                :class="currentStep === item.id
                  ? 'border-primary bg-primary text-inverted'
                  : item.id < furthestStep && item.id !== currentStep
                    ? 'border-primary/50 bg-primary/10 text-primary'
                    : 'border-default bg-default text-muted'"
              >
                <UIcon v-if="item.id < furthestStep && item.id !== currentStep" name="i-lucide-check" class="size-3.5" />
                <span v-else>{{ item.id }}</span>
              </span>
              <span class="hidden min-w-0 text-sm font-medium md:block">{{ item.label }}</span>
            </button>
          </nav>

          <main class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-7 sm:py-6">
            <div class="mx-auto w-full max-w-2xl">
              <div class="mb-6 border-b border-default pb-5">
                <h3 class="text-2xl font-semibold text-highlighted text-balance">
                  {{ stepCopy.title }}
                </h3>
                <p class="mt-1.5 max-w-prose text-sm leading-6 text-muted">
                  {{ stepCopy.description }}
                </p>
              </div>

              <section v-if="currentStep === 1" class="space-y-5">
                <div class="space-y-5 rounded-xl bg-elevated p-5 ring-1 ring-default">
                  <UFormField
                    label="Habit name"
                    required
                    :error="duplicateTitleError || (showValidation && titleInvalid ? 'Enter a name for this habit.' : undefined)"
                  >
                    <UInput
                      v-model="title"
                      size="lg"
                      maxlength="60"
                      placeholder="Drink water"
                      class="w-full"
                      :highlight="showInvalidHighlight('title', titleInvalid) || !!duplicateTitleError"
                      :color="titleHasError ? 'error' : undefined"
                      @focusin="focusedField = 'title'"
                      @focusout="focusedField = null"
                      @keydown.enter.prevent="advanceStep"
                    >
                      <template #trailing>
                        <span class="text-xs tabular-nums text-muted">{{ title.length }}/60</span>
                      </template>
                    </UInput>
                  </UFormField>

                  <UFormField label="Description" hint="Optional">
                    <UTextarea
                      v-model="description"
                      :rows="3"
                      maxlength="240"
                      placeholder="Add a note that will help you remember why this matters."
                      class="w-full"
                    />
                  </UFormField>
                </div>
              </section>

              <section v-else-if="currentStep === 2" class="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  class="flex min-h-32 items-start gap-4 rounded-xl p-5 text-left ring-1 transition-colors"
                  :class="trackingMode === 'boolean'
                    ? 'bg-primary/10 text-default ring-primary'
                    : 'bg-elevated text-default ring-default hover:bg-muted/60'"
                  :aria-pressed="trackingMode === 'boolean'"
                  @click="trackingMode = 'boolean'"
                >
                  <span class="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                    <UIcon name="i-lucide-square-check-big" class="size-5" />
                  </span>
                  <span class="min-w-0">
                    <strong class="block text-base font-semibold text-highlighted">Check it off</strong>
                    <span class="mt-1 block text-sm leading-5 text-muted">Mark it done, or count each time you do it.</span>
                  </span>
                </button>

                <button
                  type="button"
                  class="flex min-h-32 items-start gap-4 rounded-xl p-5 text-left ring-1 transition-colors"
                  :class="trackingMode === 'measured'
                    ? 'bg-primary/10 text-default ring-primary'
                    : 'bg-elevated text-default ring-default hover:bg-muted/60'"
                  :aria-pressed="trackingMode === 'measured'"
                  @click="trackingMode = 'measured'"
                >
                  <span class="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                    <UIcon name="i-lucide-ruler" class="size-5" />
                  </span>
                  <span class="min-w-0">
                    <strong class="block text-base font-semibold text-highlighted">Track a number</strong>
                    <span class="mt-1 block text-sm leading-5 text-muted">Enter time, steps, distance, money, or another amount.</span>
                  </span>
                </button>
              </section>

              <section v-else-if="currentStep === 3" class="space-y-4">
                <template v-if="trackingMode === 'boolean'">
                  <div class="divide-y divide-default rounded-xl bg-elevated ring-1 ring-default">
                    <div class="flex items-center justify-between gap-5 p-5">
                      <div class="min-w-0">
                        <p class="font-semibold text-highlighted">{{ oncePerDayCopy.title }}</p>
                        <p class="mt-1 text-sm leading-5 text-muted">{{ oncePerDayCopy.description }}</p>
                        <p class="mt-1 text-xs text-dimmed">{{ oncePerDayCopy.example }}</p>
                      </div>
                      <USwitch
                        v-model="booleanOncePerDay"
                        class="shrink-0"
                        aria-label="Use one check per day"
                        :disabled="oncePerDayDisabled"
                      />
                    </div>

                    <div class="p-5">
                      <p class="mb-3 text-sm font-medium text-default">Your target</p>
                      <div class="flex flex-wrap items-center gap-2 text-sm text-default">
                        <USelect
                          v-model="goalDirection"
                          :items="booleanDirectionOptions"
                          value-key="value"
                          label-key="label"
                          :content="dropdownContent"
                          class="w-auto min-w-28"
                          aria-label="Goal direction"
                        />
                        <template v-if="!isDailyOncePerDay">
                          <UInput
                            v-model="frequencyCountInput"
                            type="number"
                            inputmode="numeric"
                            class="w-20"
                            :min="1"
                            :max="100"
                            :highlight="showInvalidHighlight('booleanCount', booleanCountInvalid)"
                            :color="showInvalidHighlight('booleanCount', booleanCountInvalid) ? 'error' : undefined"
                            aria-label="Number of times"
                            @focusin="focusedField = 'booleanCount'"
                            @focusout="focusedField = null"
                          />
                          <span>{{ frequencyCountLabel }}</span>
                        </template>
                        <span>{{ isDailyOncePerDay ? 'this habit every' : 'every' }}</span>
                        <UInput
                          v-model="frequencyIntervalInput"
                          type="number"
                          inputmode="numeric"
                          class="w-20"
                          :min="1"
                          :max="booleanIntervalMax"
                          :highlight="showInvalidHighlight('booleanInterval', booleanIntervalInvalid)"
                          :color="showInvalidHighlight('booleanInterval', booleanIntervalInvalid) ? 'error' : undefined"
                          aria-label="Schedule interval"
                          @focusin="focusedField = 'booleanInterval'"
                          @focusout="focusedField = null"
                        />
                        <USelect
                          v-model="frequencyUnit"
                          :items="unitOptions"
                          value-key="value"
                          label-key="label"
                          :content="dropdownContent"
                          class="w-auto min-w-24"
                          aria-label="Schedule period"
                        />
                      </div>
                      <p v-if="oncePerDayDisabled" class="mt-3 text-xs leading-5 text-warning">
                        {{ entryStatsLoading ? 'Checking existing entries…' : 'One check per day cannot be enabled because an existing day contains more than one check.' }}
                      </p>
                    </div>
                  </div>
                  <p v-if="showValidation && goalStepInvalid" class="text-sm text-error">
                    Complete the target details before continuing.
                  </p>
                </template>

                <template v-else>
                  <div class="divide-y divide-default rounded-xl bg-elevated ring-1 ring-default">
                    <div class="grid gap-4 p-5 sm:grid-cols-[10rem_minmax(0,1fr)] sm:items-start">
                      <div>
                        <p class="font-semibold text-highlighted">Measure</p>
                        <p class="mt-1 text-sm leading-5 text-muted">What will you enter?</p>
                      </div>
                      <div class="grid gap-3 sm:grid-cols-2">
                        <USelectMenu
                          v-model="measurementCategory"
                          :items="measurementCategoryItems"
                          value-key="value"
                          label-key="label"
                          :search-input="false"
                          :content="dropdownContent"
                          class="w-full"
                          aria-label="Measurement type"
                        />
                        <USelectMenu
                          v-if="measurementCategory === 'count'"
                          v-model="quantityPreset"
                          :items="quantityPresetOptions"
                          value-key="value"
                          label-key="label"
                          :search-input="false"
                          :content="dropdownContent"
                          class="w-full"
                          aria-label="Quantity type"
                        />
                        <template v-if="measurementCategory === 'count' && quantityPreset === 'custom'">
                          <UInput v-model="customCountSingular" placeholder="One item, e.g. cup" aria-label="Singular label" />
                          <UInput v-model="customCountPlural" placeholder="More than one, e.g. cups" aria-label="Plural label" />
                        </template>
                      </div>
                    </div>

                    <div class="grid gap-4 p-5 sm:grid-cols-[10rem_minmax(0,1fr)] sm:items-start">
                      <div>
                        <p class="font-semibold text-highlighted">Target</p>
                        <p class="mt-1 text-sm leading-5 text-muted">The amount to aim for or limit.</p>
                      </div>
                      <div class="space-y-3">
                        <UFormField v-if="measurementCategory === 'time'" label="Time format">
                          <USelect
                            v-model="timeFormat"
                            :items="timeFormatOptions"
                            value-key="value"
                            label-key="label"
                            :content="dropdownContent"
                            class="w-full sm:max-w-56"
                          />
                        </UFormField>

                        <div class="flex flex-wrap items-center gap-2 text-sm text-default">
                          <USelect
                            v-model="goalDirection"
                            :items="directionOptions"
                            value-key="value"
                            label-key="label"
                            :content="dropdownContent"
                            class="w-auto min-w-28"
                            aria-label="Goal direction"
                          />
                          <template v-if="measurementCategory === 'count'">
                            <UInput
                              v-model.number="measurementEveryCount"
                              type="number"
                              inputmode="numeric"
                              class="w-28"
                              :min="1"
                              :max="1_000_000_000"
                              :highlight="showInvalidHighlight('measuredQuantityGoal', measuredQuantityGoalInvalid)"
                              :color="showInvalidHighlight('measuredQuantityGoal', measuredQuantityGoalInvalid) ? 'error' : undefined"
                              aria-label="Target amount"
                              @focusin="focusedField = 'measuredQuantityGoal'"
                              @focusout="focusedField = null"
                            />
                            <span>{{ countLabelDisplay }}</span>
                          </template>
                          <template v-else-if="measurementCategory === 'time'">
                            <template v-if="timeFormat === 'minutes' || timeFormat === 'hours'">
                              <UInput
                                v-model.number="goalValueTime"
                                type="number"
                                inputmode="decimal"
                                class="w-28"
                                :step="timeFormat === 'hours' ? 0.25 : 1"
                                :min="0"
                                :max="timeFormat === 'hours' ? 1000 : 1440"
                                :highlight="showInvalidHighlight('measuredGoalTimeValue', measuredGoalTimeValueInvalid)"
                                :color="showInvalidHighlight('measuredGoalTimeValue', measuredGoalTimeValueInvalid) ? 'error' : undefined"
                                :aria-label="`Target in ${timeUnitLabel}`"
                                @focusin="focusedField = 'measuredGoalTimeValue'"
                                @focusout="focusedField = null"
                              />
                              <span>{{ timeUnitLabel }}</span>
                            </template>
                            <TimePartsInput v-else v-model="goalTimeParts" :format="timeFormat" />
                          </template>
                          <template v-else>
                            <UInput
                              v-model.number="goalValue"
                              type="number"
                              inputmode="decimal"
                              class="w-28"
                              :min="measuredBounds.min"
                              :max="measuredBounds.max"
                              :step="measuredBounds.step"
                              :highlight="showInvalidHighlight('measuredGoalValue', measuredGoalValueInvalid)"
                              :color="showInvalidHighlight('measuredGoalValue', measuredGoalValueInvalid) ? 'error' : undefined"
                              aria-label="Target amount"
                              @focusin="focusedField = 'measuredGoalValue'"
                              @focusout="focusedField = null"
                            />
                            <USelect
                              v-model="measurementUnit"
                              :items="measurementUnitOptions"
                              value-key="value"
                              label-key="label"
                              :content="dropdownContent"
                              class="w-auto min-w-32"
                              aria-label="Measurement unit"
                            />
                          </template>
                        </div>
                      </div>
                    </div>

                    <div class="grid gap-4 p-5 sm:grid-cols-[10rem_minmax(0,1fr)] sm:items-center">
                      <div>
                        <p class="font-semibold text-highlighted">Schedule</p>
                        <p class="mt-1 text-sm leading-5 text-muted">When the target starts again.</p>
                      </div>
                      <div class="flex flex-wrap items-center gap-2 text-sm text-default">
                        <span>Every</span>
                        <USelect
                          v-model="measurementEveryInterval"
                          :items="measurementIntervalOptions"
                          value-key="value"
                          label-key="label"
                          :content="dropdownContent"
                          class="w-auto min-w-20"
                          aria-label="Schedule interval"
                        />
                        <USelect
                          v-model="measurementEveryUnit"
                          :items="measurementPeriodOptions"
                          value-key="value"
                          label-key="label"
                          :content="dropdownContent"
                          class="w-auto min-w-24"
                          aria-label="Schedule period"
                        />
                      </div>
                    </div>
                  </div>
                  <p v-if="showValidation && goalStepInvalid" class="text-sm text-error">
                    Complete the target details before continuing.
                  </p>
                </template>
              </section>

              <section v-else-if="currentStep === 4" class="space-y-4">
                <div class="space-y-4 rounded-xl bg-elevated p-5 ring-1 ring-default">
                  <UFormField label="If you do not log anything">
                    <URadioGroup
                      v-model="missedEntryMode"
                      :items="missedOptions"
                      @update:model-value="missedEntryModeTouched = true"
                    />
                  </UFormField>
                </div>

                <div class="grid gap-5 rounded-xl bg-elevated p-5 ring-1 ring-default sm:grid-cols-2">
                  <UFormField label="Start date" required>
                    <DatePopoverPicker
                      v-model="startDate"
                      :week-starts-on="weekStartsOn"
                      size="md"
                      fit-content
                      :invalid="showValidation && startDateInvalid"
                    />
                  </UFormField>
                  <UFormField label="End date" hint="Optional">
                    <DatePopoverPicker
                      v-model="endDateModel"
                      :week-starts-on="weekStartsOn"
                      size="md"
                      fit-content
                      placeholder="Never"
                      :min="startDate || undefined"
                      :invalid="showValidation && endDateInvalid"
                    />
                  </UFormField>
                </div>

                <div v-if="scopeSelectorVisible" class="space-y-4 rounded-xl bg-elevated p-5 ring-1 ring-default">
                  <UFormField label="Which entries should use the new setup?">
                    <URadioGroup v-model="applyScope" :items="applyScopeOptions" />
                  </UFormField>
                </div>
              </section>

              <section v-else class="space-y-4">
                <div class="overflow-hidden rounded-xl bg-elevated ring-1 ring-default">
                  <div class="flex items-start justify-between gap-4 border-b border-default p-5">
                    <div class="min-w-0">
                      <h4 class="break-words text-lg font-semibold text-highlighted">{{ title }}</h4>
                      <p v-if="description" class="mt-1 whitespace-pre-wrap break-words text-sm leading-5 text-muted">{{ description }}</p>
                    </div>
                    <UButton color="neutral" variant="ghost" size="sm" label="Change" @click="goToStep(1)" />
                  </div>

                  <dl class="divide-y divide-default">
                    <div class="grid gap-2 p-5 sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:items-center">
                      <dt class="text-sm font-medium text-muted">Tracking</dt>
                      <dd class="min-w-0 text-sm font-medium text-default">{{ trackingMethodSummary }}</dd>
                      <UButton color="neutral" variant="ghost" size="sm" label="Change" class="justify-self-start sm:justify-self-end" @click="goToStep(2)" />
                    </div>
                    <div class="grid gap-2 p-5 sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:items-center">
                      <dt class="text-sm font-medium text-muted">Goal</dt>
                      <dd class="min-w-0 break-words text-sm text-default">{{ trackingSummary }}</dd>
                      <UButton color="neutral" variant="ghost" size="sm" label="Change" class="justify-self-start sm:justify-self-end" @click="goToStep(3)" />
                    </div>
                    <div class="grid gap-2 p-5 sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:items-center">
                      <dt class="text-sm font-medium text-muted">Blank days</dt>
                      <dd class="min-w-0 break-words text-sm text-default">{{ blankDaySummary }}</dd>
                      <UButton color="neutral" variant="ghost" size="sm" label="Change" class="justify-self-start sm:justify-self-end" @click="goToStep(4)" />
                    </div>
                    <div class="grid gap-2 p-5 sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:items-center">
                      <dt class="text-sm font-medium text-muted">Active dates</dt>
                      <dd class="min-w-0 break-words text-sm text-default">{{ scheduleSummary }}</dd>
                      <UButton color="neutral" variant="ghost" size="sm" label="Change" class="justify-self-start sm:justify-self-end" @click="goToStep(4)" />
                    </div>
                    <div v-if="scopeSelectorVisible" class="grid gap-2 p-5 sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:items-center">
                      <dt class="text-sm font-medium text-muted">Apply changes</dt>
                      <dd class="min-w-0 text-sm text-default">{{ applyScope === 'history' ? 'All existing entries' : 'From today onward' }}</dd>
                      <UButton color="neutral" variant="ghost" size="sm" label="Change" class="justify-self-start sm:justify-self-end" @click="goToStep(4)" />
                    </div>
                  </dl>
                </div>
              </section>
            </div>
          </main>
        </div>

        <footer class="flex min-h-16 shrink-0 items-center gap-3 border-t border-default bg-default px-5 py-3 sm:px-6">
          <UButton
            v-if="currentStep > 1 && (!isEditMode || currentStep < 5)"
            type="button"
            color="neutral"
            variant="soft"
            size="md"
            icon="i-lucide-chevron-left"
            :label="isEditMode ? 'Back to review' : 'Back'"
            :disabled="saving"
            class="rounded-full"
            @click="retreatStep"
          />

          <AppButton
            v-if="currentStep < 5"
            type="button"
            size="md"
            trailing-icon="i-lucide-chevron-right"
            :label="isEditMode ? 'Review changes' : 'Next'"
            class="ml-auto min-w-28 justify-center rounded-full px-5"
            :disabled="saving"
            @click="advanceStep"
          />

          <AppButton
            v-else
            type="button"
            size="md"
            class="ml-auto min-w-36 justify-center rounded-full px-5"
            :loading="saving"
            :disabled="saving"
            @click.prevent="handleSave"
          >
            {{ primaryButtonLabel }}
          </AppButton>
        </footer>
      </div>
    </template>
  </UModal>

  <UModal
    v-model:open="discardOpen"
    :title="isEditMode ? 'Discard changes?' : 'Discard this habit?'"
    :description="isEditMode ? 'Your unsaved changes will be lost.' : 'Your unfinished habit will not be saved.'"
    :ui="{ overlay: 'z-[100]', content: 'z-[110] max-w-sm rounded-xl' }"
  >
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" label="Keep editing" @click="discardOpen = false" />
        <UButton color="error" variant="solid" label="Discard" @click="discardChanges" />
      </div>
    </template>
  </UModal>
</template>
