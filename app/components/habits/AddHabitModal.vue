<script setup lang="ts">
import { useToast } from '@nuxt/ui/composables/useToast';
import { useTodayKeyState } from '~/composables/useTodayState';
import { ref, computed, watch, nextTick, onMounted } from 'vue';
import { z } from 'zod';
import { habitCountPresetCatalog, habitMeasuredUnitCatalog } from '~~/lib/domain/habits';

defineEmits<{ save: [habit: any] }>();
const { isOpen, close, mode, targetHabit, hasEntries, suspended, resuming, suspendForManagement } = useAddHabit();
const { map: habitEntriesMap, fetchEntries } = useHabitEntries();
const { weekStartsOn } = useUserPreferences();
const billingPaywall = useBillingPaywall();
const reminderEditor = useHabitReminderEditor(computed(() => isOpen.value || suspended.value));

const modalOpen = computed({
  get: () => isOpen.value,
  set: (value: boolean) => {
    if (!value) requestClose();
  }
});

// Reset form when modal closes
watch(isOpen, (v) => { if (!v && !suspended.value) resetForm(); });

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
    void reminderEditor.load(habit.id);
    try {
      await refreshEntryStats();
    } catch {
      console.error('[AddHabitModal] preload_entries_failed');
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
    void reminderEditor.load(null);
    entryStatsLoaded.value = false;
  }
};

watch([mode, targetHabit, isOpen], ([m, habit, open]) => {
  if (suspended.value || resuming.value) return;
  void syncEditForm(m, habit, open);
});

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
  { id: 4, label: 'Dates & reminders', icon: 'i-lucide-calendar-range' },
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
    return { title: 'When does it start?', description: '' };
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
      description: 'The day is marked as done or not done.',
      example: 'e.g. Sleep by 11'
    }
  : {
      title: 'Count each time',
      description: 'Each time you do it counts toward your goal.',
      example: 'e.g. Drink water'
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
  isOpen.value && (reminderEditor.dirty.value || !!reminderEditor.savedHabit.value
    || (!!initialFormSignature.value && currentFormSignature.value !== initialFormSignature.value))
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
    goalValue.value = null;
    if (!quantityPreset.value) quantityPreset.value = 'steps';
    applyQuantityPreset(quantityPreset.value);
    return;
  }
  const next = measurementUnitOptions.value[0]?.value || '';
  measurementUnit.value = next;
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
  }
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
  const currentHabitId = reminderEditor.savedHabit.value?.id ?? (isEditMode.value ? initialHabit.value?.id ?? null : null);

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
  if (startDateInvalid.value || endDateInvalid.value || reminderEditor.validationError.value) return 4;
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
  if (step === 4 && reminderEditor.validationError.value) return false;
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
  if (saving.value || currentStep.value === 5) return;
  if (!validateStep(currentStep.value)) return;
  const next = Math.min(5, currentStep.value + 1);
  currentStep.value = next;
  furthestStep.value = Math.max(furthestStep.value, next);
  showValidation.value = false;
};

const retreatStep = () => {
  if (saving.value || currentStep.value === 1) return;
  currentStep.value -= 1;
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
      if (reminderEditor.validationError.value) { currentStep.value = 4; return; }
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
    } catch {
      console.error('[AddHabitModal] validation_entries_fetch_failed');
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
                unit: measurementUnit.value.trim()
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
    console.error('[AddHabitModal] validation_failed');
    if (toast && toast.add) toast.add({ title: 'Please correct invalid inputs', description: 'One or more fields are out of bounds.', color: 'error' });
    currentStep.value = firstInvalidStep.value ?? 3;
    saving.value = false;
    return;
  }

  const isEditing = isEditMode.value && !!initialHabit.value;
	  const original = initialHabit.value;
	  const applyScopeValue = configChangeRequiresScope.value ? applyScope.value : 'future';

    if (hasLocalDuplicateTitle(parsed.data.title)) {
      duplicateTitleError.value = 'A habit with this name already exists.';
      focusedField.value = 'title';
      currentStep.value = 1;
      saving.value = false;
      return;
    }

    try {
      await reminderEditor.save(currentFormSignature.value, async (previous) => {
        const existing = previous ?? (isEditing ? original : null);
        return existing
          ? await updateHabit(existing.id, parsed.data, { applyScope: applyScopeValue, original: existing })
          : await persistHabit(parsed.data);
      });
      close();
    } catch (e: any) {
      if (reminderEditor.savedHabit.value) {
        currentStep.value = 4;
        toast?.add({ title: 'Habit saved', description: reminderEditor.error.value || 'Your remaining changes could not be saved. Retry without creating another habit.', color: 'warning' });
        return;
      }
      console.error('[AddHabit] save_failed');
      const billingProblem = billingPaywall.handleMutationError(e, {
        action: 'create_habit', onFree: suspendForManagement, onUnlocked: handleSave
      });
      if (billingProblem) {
        if (billingProblem.code === 'billing_unavailable') toast?.add({ title: 'Billing check unavailable', description: billingProblem.message, color: 'error' });
        return;
      }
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
          reminderEditor.reset();
		  title.value = '';
		  description.value = '';
		  frequencyCount.value = 1;
  frequencyInterval.value = 1;
  frequencyUnit.value = 'day';
  trackingMode.value = 'boolean';
  booleanOncePerDay.value = true;
  goalDirection.value = 'at-least';
  goalValue.value = null;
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
      content: 'z-[90] w-[min(48rem,calc(100vw-2rem))] max-w-[48rem] overflow-hidden rounded-2xl border-0 bg-default ring-1 ring-default shadow-xl'
    }"
  >
    <template #content>
      <div class="flex h-[min(35rem,calc(100dvh-2rem))] min-h-0 flex-col overflow-hidden tracking-tight md:flex-row">
        <nav
          class="grid shrink-0 grid-cols-5 border-b border-default bg-elevated/60 px-4 py-3 md:w-44 md:grid-cols-1 md:content-start md:border-r md:border-b-0 md:px-3 md:pb-4 md:pt-6"
          aria-label="Habit setup steps"
        >
          <div class="contents md:mx-auto md:flex md:w-fit md:flex-col md:items-start">
            <template v-for="(item, idx) in editorSteps" :key="item.id">
              <!-- Vertical connecting line between steps on desktop -->
              <div
                v-if="idx > 0"
                class="hidden h-7 w-7 justify-center md:flex"
                aria-hidden="true"
              >
                <div
                  class="w-0.5 h-full transition-colors"
                  :class="item.id <= currentStep ? 'bg-primary/60' : 'bg-default'"
                />
              </div>

              <button
                type="button"
                class="group flex min-w-0 items-center justify-center gap-4 rounded-lg px-2 py-1 text-left transition-colors md:justify-start md:px-0"
                :disabled="saving || (!isEditMode && item.id > furthestStep)"
                :aria-current="currentStep === item.id ? 'step' : undefined"
                :aria-label="`Step ${item.id}: ${item.label}`"
                @click="goToStep(item.id)"
              >
                <span
                  class="grid size-7 shrink-0 place-items-center rounded-full border text-xs font-bold tabular-nums transition-all"
                  :class="currentStep === item.id
                    ? 'border-primary bg-primary text-inverted ring-4 ring-primary/15'
                    : item.id < furthestStep && item.id !== currentStep
                      ? 'border-primary/60 bg-primary/20 text-primary'
                      : 'border-default bg-elevated text-muted group-hover:border-default group-hover:text-default'"
                >
                  {{ item.id }}
                </span>
                <span
                  class="hidden min-w-0 text-sm font-medium transition-colors md:block"
                  :class="currentStep === item.id
                    ? 'font-semibold text-highlighted'
                    : item.id < furthestStep && item.id !== currentStep
                      ? 'text-default'
                      : 'text-muted group-hover:text-default'"
                >
                  {{ item.label }}
                </span>
              </button>
            </template>
          </div>
        </nav>

        <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
          <header class="flex shrink-0 items-center justify-between gap-4 border-b border-default px-5 py-4 sm:px-7 sm:py-5">
            <div class="min-w-0">
              <h3 class="text-xl font-semibold text-highlighted text-balance">
                {{ stepCopy.title }}
              </h3>
              <p v-if="stepCopy.description" class="mt-1 max-w-prose text-sm leading-6 text-muted">
                {{ stepCopy.description }}
              </p>
            </div>

            <UButton
              type="button"
              color="error"
              variant="ghost"
              size="sm"
              square
              icon="i-lucide-x"
              class="web-close-x shrink-0 rounded-full"
              aria-label="Close habit editor"
              :disabled="saving"
              @click="requestClose"
            />
          </header>

          <main class="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div class="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col overflow-y-auto overscroll-contain px-5 py-5 sm:px-7 sm:py-6">
              <section v-if="currentStep === 1" class="space-y-4">
                <div class="space-y-5 rounded-md bg-elevated p-5 ring-1 ring-default">
                  <div class="space-y-2">
                    <div class="flex items-center justify-between gap-2">
                      <label for="habit-name-input" class="text-sm font-semibold text-highlighted after:ms-0.5 after:text-error after:content-['*']">
                        Habit name
                      </label>
                      <span class="text-xs tabular-nums text-dimmed">{{ title.length }}/60</span>
                    </div>
                    <UInput
                      id="habit-name-input"
                      v-model="title"
                      size="md"
                      maxlength="60"
                      placeholder="Drink water"
                      class="w-full"
                      :highlight="showInvalidHighlight('title', titleInvalid) || !!duplicateTitleError"
                      :color="titleHasError ? 'error' : undefined"
                      @focusin="focusedField = 'title'"
                      @focusout="focusedField = null"
                      @keydown.enter.prevent="advanceStep"
                    />
                    <p v-if="duplicateTitleError || (showValidation && titleInvalid)" class="text-xs text-error">
                      {{ duplicateTitleError || 'Enter a name for this habit.' }}
                    </p>
                  </div>

                  <div class="space-y-2">
                    <div class="flex items-center justify-between gap-2">
                      <label for="habit-description-input" class="text-sm font-semibold text-highlighted">
                        Description
                      </label>
                      <span class="text-xs text-dimmed">Optional</span>
                    </div>
                    <UTextarea
                      id="habit-description-input"
                      v-model="description"
                      :rows="3"
                      maxlength="240"
                      placeholder="Add a note that will help you remember why this matters."
                      class="w-full"
                    />
                  </div>
                </div>
              </section>

              <section v-else-if="currentStep === 2" class="my-auto w-full py-4">
                <div class="relative grid grid-cols-1 items-stretch gap-6 md:grid-cols-2 md:gap-0">
                  <!-- Check it off -->
                  <div class="flex flex-col md:pr-6 lg:pr-8">
                    <button
                      type="button"
                      class="group relative flex h-full w-full flex-col items-start rounded-md p-5 text-left ring-1 transition-all"
                      :class="trackingMode === 'boolean'
                        ? 'bg-primary/10 ring-2 ring-primary shadow-xs'
                        : 'bg-elevated ring-default hover:bg-muted/40 hover:ring-muted'"
                      :aria-pressed="trackingMode === 'boolean'"
                      @click="trackingMode = 'boolean'"
                    >
                      <span
                        v-if="trackingMode === 'boolean'"
                        class="absolute right-3.5 top-3.5 grid size-5 place-items-center rounded-full bg-primary text-inverted shadow-xs"
                      >
                        <UIcon name="i-lucide-check" class="size-3 stroke-[3]" />
                      </span>
                      <span
                        v-else
                        class="absolute right-3.5 top-3.5 size-5 rounded-full border border-default bg-muted/30"
                      />

                      <div
                        class="grid size-10 place-items-center rounded-md transition-colors"
                        :class="trackingMode === 'boolean'
                          ? 'bg-primary text-inverted'
                          : 'bg-primary/10 text-primary group-hover:bg-primary/20'"
                      >
                        <UIcon name="i-lucide-square-check-big" class="size-5" />
                      </div>

                      <strong class="mt-3.5 text-base font-semibold text-highlighted">Check it off</strong>
                      <p class="mt-1 text-sm leading-relaxed text-muted">
                        Tap when you do it. You can count repeats too.
                      </p>

                      <p class="mt-3 text-xs text-dimmed">
                        e.g. Sleep by 11
                      </p>
                    </button>
                  </div>

                  <!-- Center divider with OR text -->
                  <div class="pointer-events-none absolute -bottom-5 -top-5 left-1/2 hidden -translate-x-1/2 flex-col items-center justify-center md:flex" aria-hidden="true">
                    <div class="w-0 flex-1 border-r border-dotted border-default" />
                    <span class="my-2 bg-default px-1.5 text-[10px] font-semibold uppercase tracking-widest text-muted">OR</span>
                    <div class="w-0 flex-1 border-r border-dotted border-default" />
                  </div>

                  <!-- Track a number -->
                  <div class="flex flex-col md:pl-6 lg:pl-8">
                    <button
                      type="button"
                      class="group relative flex h-full w-full flex-col items-start rounded-md p-5 text-left ring-1 transition-all"
                      :class="trackingMode === 'measured'
                        ? 'bg-primary/10 ring-2 ring-primary shadow-xs'
                        : 'bg-elevated ring-default hover:bg-muted/40 hover:ring-muted'"
                      :aria-pressed="trackingMode === 'measured'"
                      @click="trackingMode = 'measured'"
                    >
                      <span
                        v-if="trackingMode === 'measured'"
                        class="absolute right-3.5 top-3.5 grid size-5 place-items-center rounded-full bg-primary text-inverted shadow-xs"
                      >
                        <UIcon name="i-lucide-check" class="size-3 stroke-[3]" />
                      </span>
                      <span
                        v-else
                        class="absolute right-3.5 top-3.5 size-5 rounded-full border border-default bg-muted/30"
                      />

                      <div
                        class="grid size-10 place-items-center rounded-md transition-colors"
                        :class="trackingMode === 'measured'
                          ? 'bg-primary text-inverted'
                          : 'bg-primary/10 text-primary group-hover:bg-primary/20'"
                      >
                        <UIcon name="i-lucide-ruler" class="size-5" />
                      </div>

                      <strong class="mt-3.5 text-base font-semibold text-highlighted">Track a number</strong>
                      <p class="mt-1 text-sm leading-relaxed text-muted">
                        Enter time, steps, distance, or another amount.
                      </p>

                      <p class="mt-3 text-xs text-dimmed">
                        e.g. 10,000 steps
                      </p>
                    </button>
                  </div>
                </div>
              </section>

              <section v-else-if="currentStep === 3" class="space-y-4">
                <template v-if="trackingMode === 'boolean'">
                  <div class="rounded-md bg-elevated p-5 ring-1 ring-default">
                    <div class="flex items-center justify-between gap-5">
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
                    <p v-if="oncePerDayDisabled" class="mt-3 text-xs leading-5 text-warning">
                      {{ entryStatsLoading ? 'Checking existing entries…' : 'One check per day cannot be enabled because an existing day contains more than one check.' }}
                    </p>
                  </div>

                  <div class="py-2">
                    <hr class="border-t border-default" aria-hidden="true" />
                  </div>

                  <div class="rounded-md bg-elevated p-5 ring-1 ring-default">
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
                  </div>
                  <p v-if="showValidation && goalStepInvalid" class="text-sm text-error">
                    Complete the target details before continuing.
                  </p>
                </template>

                <template v-else>
                  <!-- Measure Card -->
                  <div class="space-y-4 rounded-md bg-elevated p-5 ring-1 ring-default">
                    <div>
                      <p class="font-semibold text-highlighted">Measure</p>
                      <p class="mt-0.5 text-xs text-dimmed">What will you enter?</p>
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

                  <div class="py-2">
                    <hr class="border-t border-default" aria-hidden="true" />
                  </div>

                  <!-- Target Card -->
                  <div class="space-y-4 rounded-md bg-elevated p-5 ring-1 ring-default">
                    <div>
                      <p class="font-semibold text-highlighted">Target</p>
                      <p class="mt-0.5 text-xs text-dimmed">The amount to aim for or limit.</p>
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

                  <div class="py-2">
                    <hr class="border-t border-default" aria-hidden="true" />
                  </div>

                  <!-- Repeat target -->
                  <div class="space-y-3 rounded-md bg-elevated p-5 ring-1 ring-default">
                    <div>
                      <p class="font-semibold text-highlighted">Repeat target</p>
                      <p class="mt-0.5 text-xs text-dimmed">When the target starts again.</p>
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
                        aria-label="Repeat target interval"
                      />
                      <USelect
                        v-model="measurementEveryUnit"
                        :items="measurementPeriodOptions"
                        value-key="value"
                        label-key="label"
                        :content="dropdownContent"
                        class="w-auto min-w-24"
                        aria-label="Repeat target period"
                      />
                    </div>
                  </div>
                  <p v-if="showValidation && goalStepInvalid" class="text-sm text-error">
                    Complete the target details before continuing.
                  </p>
                </template>
                <div class="py-2">
                  <hr class="border-t border-default" aria-hidden="true" />
                </div>

                <div class="space-y-2">
                  <p class="text-sm font-semibold text-highlighted">If you do not log anything</p>
                  <div class="relative grid grid-cols-1 items-stretch gap-4 md:grid-cols-2 md:gap-0" role="radiogroup" aria-label="If you do not log anything">
                    <!-- Leave it neutral -->
                    <div class="flex flex-col md:pr-5 lg:pr-6">
                      <button
                        type="button"
                        role="radio"
                        :aria-checked="missedEntryMode === 'neutral'"
                        class="group relative flex h-full w-full flex-col items-start rounded-md p-4 text-left ring-1 transition-all"
                        :class="missedEntryMode === 'neutral'
                          ? 'bg-primary/10 ring-2 ring-primary shadow-xs'
                          : 'bg-elevated ring-default hover:bg-muted/40 hover:ring-muted'"
                        @click="missedEntryMode = 'neutral'; missedEntryModeTouched = true"
                      >
                        <span
                          v-if="missedEntryMode === 'neutral'"
                          class="absolute right-3.5 top-3.5 grid size-5 place-items-center rounded-full bg-primary text-inverted shadow-xs"
                        >
                          <UIcon name="i-lucide-check" class="size-3 stroke-[3]" />
                        </span>
                        <span
                          v-else
                          class="absolute right-3.5 top-3.5 size-5 rounded-full border border-default bg-muted/30"
                        />

                        <strong class="text-sm font-semibold text-highlighted pr-6">Leave it neutral</strong>
                        <p class="mt-1 text-xs text-dimmed leading-relaxed">
                          A blank day stays unmarked until you log it.
                        </p>
                      </button>
                    </div>

                    <!-- Center divider with OR text -->
                    <div class="pointer-events-none absolute -bottom-2.5 -top-2.5 left-1/2 hidden -translate-x-1/2 flex-col items-center justify-center md:flex" aria-hidden="true">
                      <div class="w-0 flex-1 border-r border-dotted border-default" />
                      <span class="my-1 bg-default px-1.5 text-[10px] font-semibold uppercase tracking-widest text-muted">OR</span>
                      <div class="w-0 flex-1 border-r border-dotted border-default" />
                    </div>

                    <!-- Count it as not done -->
                    <div class="flex flex-col md:pl-5 lg:pl-6">
                      <button
                        type="button"
                        role="radio"
                        :aria-checked="missedEntryMode === 'not-done'"
                        class="group relative flex h-full w-full flex-col items-start rounded-md p-4 text-left ring-1 transition-all"
                        :class="missedEntryMode === 'not-done'
                          ? 'bg-primary/10 ring-2 ring-primary shadow-xs'
                          : 'bg-elevated ring-default hover:bg-muted/40 hover:ring-muted'"
                        @click="missedEntryMode = 'not-done'; missedEntryModeTouched = true"
                      >
                        <span
                          v-if="missedEntryMode === 'not-done'"
                          class="absolute right-3.5 top-3.5 grid size-5 place-items-center rounded-full bg-primary text-inverted shadow-xs"
                        >
                          <UIcon name="i-lucide-check" class="size-3 stroke-[3]" />
                        </span>
                        <span
                          v-else
                          class="absolute right-3.5 top-3.5 size-5 rounded-full border border-default bg-muted/30"
                        />

                        <strong class="text-sm font-semibold text-highlighted pr-6">Count it as not done</strong>
                        <p class="mt-1 text-xs text-dimmed leading-relaxed">
                          A blank day counts against the goal.
                        </p>
                      </button>
                    </div>
                  </div>
                </div>

                <div v-if="scopeSelectorVisible" class="space-y-4 rounded-md bg-elevated p-5 ring-1 ring-default">
                  <UFormField label="Which entries should use the new goal?">
                    <URadioGroup v-model="applyScope" :items="applyScopeOptions" />
                  </UFormField>
                </div>
              </section>

              <section v-else-if="currentStep === 4" class="space-y-4">
                <div class="grid gap-5 rounded-md bg-elevated p-5 ring-1 ring-default sm:grid-cols-2">
                  <UFormField label="Start date" required>
                    <DatePopoverPicker
                      v-model="startDate"
                      :week-starts-on="weekStartsOn"
                      size="md"
                      fit-content
                      :invalid="showValidation && startDateInvalid"
                    />
                  </UFormField>
                  <UFormField label="End date" hint="Optional" :ui="{ hint: 'text-dimmed' }">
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

                <div class="py-2">
                  <hr class="border-t border-default" aria-hidden="true" />
                </div>

                <div class="rounded-md bg-elevated p-5 ring-1 ring-default">
                  <HabitReminderControl :editor="reminderEditor" :disabled="saving" />
                </div>
              </section>

              <section v-else class="space-y-4">
                <div class="overflow-hidden rounded-md bg-elevated ring-1 ring-default">
                  <!-- Identity Header -->
                  <button
                    type="button"
                    class="group relative flex w-full items-center justify-center border-b border-default bg-primary/5 px-5 py-4 text-center transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
                    @click="goToStep(1)"
                  >
                    <div class="min-w-0 max-w-md">
                      <h4 class="font-display text-lg font-bold text-highlighted break-words">{{ title }}</h4>
                      <p v-if="description" class="mt-0.5 text-xs leading-relaxed text-muted break-words">{{ description }}</p>
                    </div>
                    <span class="absolute right-5 inline-flex shrink-0 items-center gap-1 text-xs font-medium text-dimmed group-hover:text-primary transition-colors">
                      Edit
                      <UIcon name="i-lucide-chevron-right" class="size-3.5" />
                    </span>
                  </button>

                  <!-- Details Rows -->
                  <div class="divide-y divide-default">
                    <!-- Goal -->
                    <button
                      type="button"
                      class="group flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
                      @click="goToStep(3)"
                    >
                      <span class="w-28 shrink-0 text-xs font-semibold text-muted sm:w-32">Goal</span>
                      <span class="min-w-0 flex-1 text-sm font-semibold text-highlighted text-left break-words">{{ trackingSummary }}</span>
                      <UIcon name="i-lucide-chevron-right" class="size-4 shrink-0 text-dimmed opacity-40 transition-opacity group-hover:opacity-100 group-hover:text-primary" />
                    </button>

                    <!-- Blank days -->
                    <button
                      type="button"
                      class="group flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
                      @click="goToStep(3)"
                    >
                      <span class="w-28 shrink-0 text-xs font-semibold text-muted sm:w-32">Blank days</span>
                      <span class="min-w-0 flex-1 text-sm font-semibold text-highlighted text-left break-words">{{ blankDaySummary }}</span>
                      <UIcon name="i-lucide-chevron-right" class="size-4 shrink-0 text-dimmed opacity-40 transition-opacity group-hover:opacity-100 group-hover:text-primary" />
                    </button>

                    <!-- Dates -->
                    <button
                      type="button"
                      class="group flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
                      @click="goToStep(4)"
                    >
                      <span class="w-28 shrink-0 text-xs font-semibold text-muted sm:w-32">Dates</span>
                      <span class="min-w-0 flex-1 text-sm font-semibold text-highlighted text-left break-words">{{ scheduleSummary }}</span>
                      <UIcon name="i-lucide-chevron-right" class="size-4 shrink-0 text-dimmed opacity-40 transition-opacity group-hover:opacity-100 group-hover:text-primary" />
                    </button>

                    <!-- Reminder -->
                    <button type="button" class="group flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset" @click="goToStep(4)">
                      <span class="w-28 shrink-0 text-xs font-semibold text-muted sm:w-32">Reminder</span>
                      <span class="min-w-0 flex-1 text-sm font-semibold text-highlighted text-left break-words">
                        <template v-for="(segment, index) in reminderEditor.summarySegments.value" :key="index">
                          <span v-if="index" aria-hidden="true" class="px-2 text-muted select-none">·</span>
                          <span>{{ segment }}</span>
                        </template>
                      </span>
                      <UIcon name="i-lucide-chevron-right" class="size-4 shrink-0 text-dimmed opacity-40 transition-opacity group-hover:opacity-100 group-hover:text-primary" />
                    </button>

                    <button
                      v-if="scopeSelectorVisible"
                      type="button"
                      class="group flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
                      @click="goToStep(3)"
                    >
                      <span class="w-28 shrink-0 text-xs font-semibold text-muted sm:w-32">Apply changes</span>
                      <span class="min-w-0 flex-1 text-sm font-semibold text-highlighted text-left break-words">{{ applyScope === 'history' ? 'All existing entries' : 'From today onward' }}</span>
                      <UIcon name="i-lucide-chevron-right" class="size-4 shrink-0 text-dimmed opacity-40 transition-opacity group-hover:opacity-100 group-hover:text-primary" />
                    </button>
                  </div>
                </div>
              </section>
            </div>

            <!-- Keep navigation stable while the active step owns any overflow. -->
            <footer class="mt-auto flex shrink-0 items-center justify-between border-t border-default bg-default px-5 py-4 sm:px-7 sm:py-5">
              <AppButton
                v-if="currentStep > 1"
                type="button"
                tone="secondary"
                icon="i-lucide-chevron-left"
                :disabled="saving"
                @click="retreatStep"
              >
                Back
              </AppButton>
              <div v-else />

              <div v-if="currentStep < 5" class="flex min-w-0 flex-wrap items-center justify-end gap-2">
                <AppButton
                  v-if="isEditMode"
                  type="button"
                  tone="secondary"
                  :disabled="saving"
                  @click="goToStep(5)"
                >
                  Review changes
                </AppButton>
                <AppButton
                  type="button"
                  trailing-icon="i-lucide-chevron-right"
                  :disabled="saving"
                  @click="advanceStep"
                >
                  Next
                </AppButton>
              </div>

              <AppButton
                v-else
                type="button"
                :loading="saving"
                :disabled="saving"
                @click.prevent="handleSave"
              >
                {{ primaryButtonLabel }}
              </AppButton>
            </footer>
          </main>
        </div>
      </div>
    </template>
  </UModal>

  <UModal
    v-model:open="discardOpen"
    :title="isEditMode ? 'Discard changes?' : 'Discard this habit?'"
    :description="reminderEditor.savedHabit.value ? 'The habit is already saved. Only your remaining unsaved changes will be discarded.' : isEditMode ? 'Your unsaved changes will be lost.' : 'Your unfinished habit will not be saved.'"
    :ui="{ overlay: 'z-[100]', content: 'z-[110] max-w-sm rounded-xl' }"
  >
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" label="Keep editing" @click="() => { discardOpen = false; }" />
        <UButton color="error" variant="solid" label="Discard" @click="discardChanges" />
      </div>
    </template>
  </UModal>
</template>
