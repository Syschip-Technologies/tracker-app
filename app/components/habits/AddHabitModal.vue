<script setup lang="ts">
import { useToast } from '@nuxt/ui/composables/useToast';
import { useTodayKeyState } from '~/composables/useTodayState';
import { ref, computed, watch, watchEffect, nextTick, onMounted } from 'vue';
import { z } from 'zod';
import { habitCountPresetCatalog, habitMeasuredUnitCatalog } from '~~/lib/domain/habits';

defineEmits<{ save: [habit: any] }>();
const { isOpen, close, mode, targetHabit, hasEntries } = useAddHabit();
const { map: habitEntriesMap, fetchEntries } = useHabitEntries();
const { weekStartsOn } = useUserPreferences();
const { useMobileShell } = useMobileShellRuntime();
const billingPaywall = useBillingPaywall();

// Safer modal model: simple mirror
const modalOpen = computed({
  get: () => isOpen.value,
  set: (value: boolean) => { isOpen.value = value; }
});

// Reset form when modal closes
watch(isOpen, (v) => { if (!v) resetForm(); });

const tooltipUi = { content: 'z-[200]' };
const multilineTooltipUi = {
  content: 'z-[200] h-auto items-start py-2',
  text: 'whitespace-normal'
};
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
    hydrateFromHabit(habit);
    await nextTick();
    snapshotEditBaseline();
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
    entryStatsLoaded.value = false;
  }
};

watch([mode, targetHabit, isOpen], ([m, habit, open]) => syncEditForm(m, habit, open));

const isEditMode = computed(() => mode.value === 'edit');
const initialHabit = ref<any | null>(null);
const applyScope = ref<'future' | 'history'>('future');

// Snapshot goal/config values at modal open so change detection is stable even if
// the underlying habit object is mutated by optimistic updates.
const initialMeasuredGoalSignature = ref<string>('');
const initialBooleanSignature = ref<string>('');
const initialGoalDirection = ref<'at-least' | 'at-most'>('at-least');

const booleanSignatureFromForm = () => {
  const currentCount = toOptionalInt(frequencyCount.value) ?? 1;
  const currentOncePerDay = Boolean(booleanOncePerDay.value);
  return `${currentCount}|${currentOncePerDay ? 1 : 0}`;
};

const snapshotEditBaseline = () => {
  initialGoalDirection.value = goalDirection.value;
  initialMeasuredGoalSignature.value = currentGoalSignature.value;
  initialBooleanSignature.value = booleanSignatureFromForm();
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
const booleanOncePerDay = ref(false);
const goalDirection = ref<'at-least' | 'at-most'>('at-least');
const binaryPolarity = ref<'do' | 'avoid'>('do');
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

watchEffect(() => {
  if (!showBinaryPolarity.value) return;
  const next = goalDirection.value === 'at-most' ? 'avoid' : 'do';
  if (binaryPolarity.value !== next) binaryPolarity.value = next;
});

watch(binaryPolarity, (next) => {
  if (!showBinaryPolarity.value) return;
  const dir = next === 'avoid' ? 'at-most' : 'at-least';
  if (goalDirection.value !== dir) goalDirection.value = dir;
});

watch(showBinaryPolarity, (enabled) => {
  if (!enabled) return;
  // Keep the underlying completion-count config consistent with a binary habit.
  frequencyCount.value = 1;
});

const binaryPolarityHint = computed(() => (
  binaryPolarity.value === 'avoid'
    ? 'Avoid: leave unchecked for success.'
    : ''
));

	const booleanFrequencyBadge = computed(() => {
	  const interval = toOptionalInt(frequencyInterval.value) ?? 1;
	  const unit = frequencyUnit.value;
	  if (interval === 1 && unit === 'day') return 'Daily';
	  if (interval === 1 && unit === 'week') return 'Weekly';
	  if (interval === 1 && unit === 'month') return 'Monthly';
  if (unit === 'week' && interval === 2) return 'Fortnightly';
	  // Fallbacks
	  if (interval === 2 && unit === 'month') return 'Every 2 months';
	  return `Every ${interval} ${unit}${interval > 1 ? 's' : ''}`;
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
  if (suspendQuantityPresetEffects.value) return;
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
const goalValueTime = ref<number | null>(null);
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
  { label: 'Neutral', value: 'neutral' },
  { label: 'Not done', value: 'not-done' }
];

const trackMethodOptions = [
  { label: 'Log Completion', value: 'boolean', info: 'Track “done / not done”, and optionally allow multiple logs per day.' },
  { label: 'Track a number', value: 'measured', info: 'Capture a measure like time, distance, money, etc.' }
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

const measuredSignature = (opts: {
  category?: string;
  timeFormat?: string;
  goalValue?: number | null;
  goalParts?: any;
  goalUnit?: string;
  unit?: string;
  everyCount?: number | null;
}) => {
  const fmtSig = opts.timeFormat || '';
  const unitSig = opts.goalUnit || opts.unit || '';

  let valueSig = '';
  let partsSig = '';

  if (opts.category === 'count') {
    valueSig = opts.everyCount != null ? `${opts.everyCount}` : '';
  } else {
    valueSig = opts.goalValue != null ? `${opts.goalValue}` : '';
    partsSig = opts.goalParts ? JSON.stringify(opts.goalParts) : '';
  }

  return [opts.category || '', fmtSig, valueSig, unitSig, partsSig].join('|');
};

const currentGoalSignature = computed(() => {
  if (trackingMode.value !== 'measured') return '';
  if (measurementCategory.value === 'time') {
    if (timeFormat.value === 'minutes' || timeFormat.value === 'hours') {
      return measuredSignature({
        category: 'time',
        timeFormat: timeFormat.value,
        goalValue: goalValueTime.value ?? 0,
        goalUnit: timeFormat.value === 'hours' ? 'hr' : 'min',
        unit: measurementUnit.value || (timeFormat.value === 'hours' ? 'hr' : 'min')
      });
    }
    const parts = { hh: timeHours.value ?? 0, mm: timeMinutes.value ?? 0, ss: timeSeconds.value ?? 0 };
    return measuredSignature({
      category: 'time',
      timeFormat: timeFormat.value,
      goalParts: parts,
      goalUnit: measurementUnit.value
    });
  }

  if (measurementCategory.value === 'count') {
    return measuredSignature({
      category: 'count',
      everyCount: measurementEveryCount.value ?? null,
      unit: measurementEveryUnit.value
    });
  }

  return measuredSignature({
    category: measurementCategory.value,
    goalValue: goalValue.value ?? null,
    goalUnit: goalUnit.value || measurementUnit.value,
    unit: measurementUnit.value
  });
});

const currentDirection = computed(() => goalDirection.value);

const goalChanged = computed(() => {
  if (!isEditMode.value) return false;
  if (trackingMode.value !== 'measured') return false;
  return (
    currentGoalSignature.value !== initialMeasuredGoalSignature.value ||
    currentDirection.value !== initialGoalDirection.value
  );
});

	const booleanGoalChanged = computed(() => {
	  if (!isEditMode.value) return false;
	  if (trackingMode.value !== 'boolean') return false;
	  return booleanSignatureFromForm() !== initialBooleanSignature.value;
	});

const configChangeRequiresScope = computed(() => goalChanged.value || booleanGoalChanged.value);
const lockedStructure = computed(() => isEditMode.value && hasEntries.value);
const primaryButtonLabel = computed(() => isEditMode.value ? 'Save Changes' : 'Create Habit');

const scopeSelectorVisible = computed(() => isEditMode.value && hasEntries.value && configChangeRequiresScope.value);

	// Guards to keep dependent fields valid
watch(measurementCategory, (category) => {
  if (category === 'count') {
    measurementUnit.value = '';
    goalUnit.value = '';
    goalValue.value = null;
    if (!quantityPreset.value) quantityPreset.value = 'steps';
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

	const titleInvalid = computed(() => !title.value.trim());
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

		// Save enablement
		const canSave = computed(() => {
		  if (!title.value.trim()) return false;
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

		const handleSave = async () => {
		  if (saving.value) return;
      duplicateTitleError.value = null;
		  showValidation.value = true;
		  if (!canSave.value) {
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
      saving.value = false;
      return;
    }

    try {
      if (isEditing && habitId) {
        await updateHabit(habitId, parsed.data, { applyScope: applyScopeValue, original });
        close();
        resetForm();
      } else {
        await persistHabit(parsed.data);
        close();
        resetForm();
      }
    } catch (e: any) {
      console.error('[AddHabit] save failed', e);
      const billingProblem = billingPaywall.handleMutationError(e);
      if (billingProblem) {
        toast?.add({
          title: billingProblem.code === 'quota_exceeded' ? 'Plan allowance reached' : 'Billing check unavailable',
          description: billingProblem.message,
          color: billingProblem.code === 'quota_exceeded' ? 'warning' : 'error'
        });
        return;
      }
      if (isEditing && isDuplicateTitleError(e)) {
        duplicateTitleError.value = 'A habit with this name already exists.';
        focusedField.value = 'title';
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
  booleanOncePerDay.value = false;
  goalDirection.value = 'at-least';
  binaryPolarity.value = 'do';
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
  missedEntryMode.value = defaultMissedEntryModeForDirection('at-least');
  missedEntryModeTouched.value = false;
  startDate.value = todayDateKey.value;
	  endDate.value = null;
	  applyScope.value = 'future';
	  initialHabit.value = null;
	  initialMeasuredGoalSignature.value = '';
	  initialBooleanSignature.value = '';
	  initialGoalDirection.value = 'at-least';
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
    :fullscreen="useMobileShell"
    size="lg"
    :title="isEditMode ? 'Edit Habit' : 'New Habit'"
    :description="isEditMode ? 'Update habit details and tracking settings.' : 'Create a habit and choose how progress should be tracked.'"
    :ui="{
      overlay: 'z-[80]',
      content: useMobileShell
        ? '!fixed !inset-0 h-dvh max-h-dvh w-screen max-w-none !translate-x-0 !translate-y-0 overflow-hidden rounded-none z-[90] border-0 ring-0 shadow-none sm:rounded-none'
        : 'max-w-2xl z-[90] border-0 ring-0 shadow-none'
    }"
  >
    <template #content>
      <UCard
        :ui="{
        root: useMobileShell ? 'h-dvh min-h-0 overflow-y-auto rounded-none border-0 ring-0 shadow-none' : 'min-h-0 max-h-[calc(100dvh-4rem)] overflow-y-auto border-0 ring-0 shadow-none',
        body: useMobileShell ? 'min-h-dvh flex flex-col px-4 py-4' : undefined
      }">
        <div :class="useMobileShell ? 'flex min-h-[calc(100dvh-2rem)] flex-1 flex-col gap-4 tracking-tight' : 'space-y-4 tracking-tight'">
          <!-- Header -->
          <div>
            <div class="flex items-start justify-between gap-3">
              <h2 class="text-xl font-semibold tracking-tight text-default">
                {{ isEditMode ? 'Edit Habit' : 'New Habit' }}
              </h2>
              <UButton
                type="button"
                color="neutral"
                variant="ghost"
                size="sm"
                square
                icon="i-lucide-x"
                aria-label="Close habit modal"
                :disabled="saving"
                @click="close"
              />
            </div>
            <div class="mt-2 border-b border-default/60" />
          </div>

          <!-- Habit Name -->
              <section class="pb-4 border-b border-default/20">
                <div class="space-y-2.5">
                  <div class="text-xs font-semibold uppercase tracking-[0.15em] text-primary">Habit Name</div>
	                    <UInput
	                      v-model="title"
	                      size="lg"
	                      maxlength="60"
	                      class="w-full"
	                      :highlight="showInvalidHighlight('title', titleInvalid) || !!duplicateTitleError"
	                      :color="titleHasError ? 'error' : undefined"
	                      autofocus
	                      @focusin="focusedField = 'title'"
	                      @focusout="focusedField = null"
	                    >
	                    <template #trailing>
	                      <span class="text-xs text-muted">{{ title.length }}/60</span>
	                    </template>
	                  </UInput>
                    <p v-if="duplicateTitleError" class="text-sm text-error">
                      {{ duplicateTitleError }}
                    </p>

	                  <div class="mt-4 flex flex-col gap-2">
                    <div class="text-xs font-semibold uppercase tracking-[0.15em] text-primary leading-none">Description</div>
                    <UTextarea
                      v-model="description"
                      size="md"
                      :rows="2"
                      maxlength="240"
                      placeholder="Optional notes…"
                      class="w-full"
                    />
                  </div>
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
                  :disabled="lockedStructure"
                  :ui="{
                    wrapper: 'flex gap-2',
                    item: 'w-full',
                    container: 'h-full flex items-center gap-2',
                    label: 'w-fit'
                  }"
                  label-key="label"
                  value-key="value"
                >
                  <template #label="{ item }">
                    <div class="flex items-center justify-between gap-2 w-full min-w-0">
                      <span class="text-sm text-default font-medium leading-none">{{ item.label }}</span>
                      <UTooltip v-if="item.info" :text="item.info" :ui="tooltipUi">
                        <span class="pointer-events-auto flex items-center" @click.stop>
                          <UIcon name="i-lucide-info" class="size-4 text-muted shrink-0 pointer-events-auto" />
                        </span>
                      </UTooltip>
                    </div>
                  </template>
                </URadioGroup>

	              <div class="space-y-3">
	                <div v-if="trackingMode === 'boolean'" class="text-sm text-default rounded-md border border-default/25 bg-neutral-500/10 p-3">
	                  <div class="flex w-full flex-wrap items-center gap-1.5 sm:gap-2">
                        <UFieldGroup v-if="showBinaryPolarity" size="md" class="w-auto min-w-0 shrink-0">
                          <UButton
                            type="button"
                            :color="binaryPolarity === 'do' ? 'primary' : 'neutral'"
                            :variant="binaryPolarity === 'do' ? 'subtle' : 'outline'"
                            label="Do"
                            :disabled="isEditMode"
                            @click="binaryPolarity = 'do'"
                          />
                          <UButton
                            type="button"
                            :color="binaryPolarity === 'avoid' ? 'primary' : 'neutral'"
                            :variant="binaryPolarity === 'avoid' ? 'subtle' : 'outline'"
                            label="Avoid"
                            :disabled="isEditMode"
                            @click="binaryPolarity = 'avoid'"
                          />
                        </UFieldGroup>

	                      <USelectMenu
                          v-else
	                        v-model="goalDirection"
	                        :items="directionOptions"
                        value-key="value"
                        label-key="label"
                        size="md"
                        :search-input="false"
                        :content="dropdownContent"
                        :disabled="isEditMode"
                        class="w-auto min-w-0 shrink-0"
                      >
                      <template #item-label="{ item }">
                        <span class="flex items-center gap-1.5">
                          <span>{{ item.label }}</span>
                          <UTooltip :text="item.value==='at-least' ? 'Aim to meet or exceed your target.' : 'Stay at or below your target.'" :ui="tooltipUi">
                            <UIcon name="i-lucide-info" class="size-4 text-muted" />
                          </UTooltip>
                        </span>
                      </template>
                        </USelectMenu>
                          <UInput
                            v-model="frequencyCountInput"
                            type="number"
                            size="md"
                            class="w-16 sm:w-20 shrink-0"
                            :highlight="showInvalidHighlight('booleanCount', booleanCountInvalid)"
                            :color="showInvalidHighlight('booleanCount', booleanCountInvalid) ? 'error' : undefined"
                            :min="1"
                            :max="100"
                            :step="1"
                            inputmode="numeric"
                            :disabled="isDailyOncePerDay"
                          @focusin="focusedField = 'booleanCount'"
                          @focusout="focusedField = null"
                        />
                      <span class="text-sm text-default font-medium shrink-0">{{ frequencyCountLabel }}</span>
                      <span class="text-sm text-default font-medium shrink-0">every</span>
                          <UInput
                            v-model="frequencyIntervalInput"
                            type="number"
                            size="md"
                            class="w-16 sm:w-20 shrink-0"
                            :highlight="showInvalidHighlight('booleanInterval', booleanIntervalInvalid)"
                            :color="showInvalidHighlight('booleanInterval', booleanIntervalInvalid) ? 'error' : undefined"
                            :min="1"
                            :max="booleanIntervalMax"
                            :step="1"
                            inputmode="numeric"
                            :disabled="isEditMode"
                          @focusin="focusedField = 'booleanInterval'"
                          @focusout="focusedField = null"
                        />
                      <USelect
                        v-model="frequencyUnit"
                        :items="unitOptions"
                        value-key="value"
                        label-key="label"
                        size="md"
                        :content="dropdownContent"
                        :disabled="isEditMode"
                        class="w-auto min-w-0 shrink-0"
                      />
                    <span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary ml-1.5 shrink-0">
                      {{ booleanFrequencyBadge }}
                    </span>
                  </div>

                  <div v-if="showBinaryPolarity && binaryPolarityHint" class="mt-2 text-xs text-muted whitespace-normal">
                    {{ binaryPolarityHint }}
                  </div>
                </div>

                <div v-else class="space-y-3 rounded-md border border-default/25 bg-neutral-500/10 p-3 text-sm text-default">
                  <!-- Row 1: Measure {dimension} with Format (for time) -->
                  <div class="flex items-center gap-1.5 sm:gap-2 w-full">
                    <div class="flex items-center gap-1.5">
                      <span>Measure:</span>
                      <USelectMenu
                        v-model="measurementCategory"
                        :items="measurementCategoryItems"
                        value-key="value"
                        :search-input="false"
                        :disabled="lockedStructure"
                        :content="dropdownContent"
                        class="w-auto min-w-24"
                      >
                        <template #item-label="{ item }">
                          <span v-if="item.type !== 'separator'" class="flex items-center gap-1.5">
                            <span>{{ item.label }}</span>
                          </span>
                        </template>
                      </USelectMenu>
                    </div>
                    <template v-if="measurementCategory === 'count'">
                      <USelectMenu
                        v-model="quantityPreset"
                        :items="quantityPresetOptions"
                        value-key="value"
                        label-key="label"
                        size="md"
                        :search-input="false"
                        :disabled="lockedStructure"
                        :content="dropdownContent"
                        class="w-auto"
                      />
                      <template v-if="quantityPreset === 'custom'">
                        <UInput
                          v-model="customCountSingular"
                          :disabled="lockedStructure"
                          placeholder="singular form, e.g. cup"
                          class="w-fit"
                        />
                        <UInput
                          v-model="customCountPlural"
                          :disabled="lockedStructure"
                          placeholder="plural form, e.g. cups"
                          class="w-fit"
                        />
                      </template>
                    </template>
                    <div v-if="measurementCategory === 'time'" class="flex items-center gap-1.5 ml-auto">
                      <span>Format:</span>
                      <USelect
                        v-model="timeFormat"
                        :items="timeFormatOptions"
                        value-key="value"
                        label-key="label"
                        :disabled="lockedStructure"
                        :content="dropdownContent"
                        class="w-auto min-w-24"
                      />
                    </div>
                  </div>

                  <!-- Row 2: Remaining selectors based on dimension -->
                  <div class="flex w-full flex-wrap items-center gap-1.5 sm:gap-2">
                    <USelectMenu
                      v-model="goalDirection"
                      :items="directionOptions"
                      value-key="value"
                      label-key="label"
                      size="md"
                      :search-input="false"
                      :disabled="lockedStructure"
                      :content="dropdownContent"
                      class="w-auto min-w-0"
                    >
                      <template #item-label="{ item }">
                        <span class="flex items-center gap-1.5">
                          <span>{{ item.label }}</span>
                          <UTooltip :text="item.value==='at-least' ? 'Aim to meet or exceed your target.' : 'Stay at or below your target.'" :ui="tooltipUi">
                            <UIcon name="i-lucide-info" class="size-4 text-muted" />
                          </UTooltip>
                        </span>
                      </template>
                    </USelectMenu>
                    <template v-if="measurementCategory === 'count'">
                      <UInput
                        v-model.number="measurementEveryCount"
                        type="number"
                        inputmode="numeric"
                        size="md"
                        class="w-24 sm:w-32 shrink-0"
                        :min="1"
                        :max="1_000_000_000"
                        :step="1"
                        :highlight="showInvalidHighlight('measuredQuantityGoal', measuredQuantityGoalInvalid)"
                        :color="showInvalidHighlight('measuredQuantityGoal', measuredQuantityGoalInvalid) ? 'error' : undefined"
                        @focusin="focusedField = 'measuredQuantityGoal'"
                        @focusout="focusedField = null"
                      />
                      <span class="text-sm text-default font-medium shrink-0">{{ countLabelDisplay }}</span>
                      <span class="text-sm text-default font-medium shrink-0">every</span>
                      <USelect v-model="measurementEveryInterval" :disabled="lockedStructure" :items="measurementIntervalOptions" value-key="value" label-key="label" size="md" :content="dropdownContent" class="w-auto min-w-0" />
                      <USelect v-model="measurementEveryUnit" :disabled="lockedStructure" :items="measurementPeriodOptions" value-key="value" label-key="label" size="md" :content="dropdownContent" class="w-auto min-w-0" />
                    </template>
                    <template v-else-if="measurementCategory === 'time'">
                      <template v-if="timeFormat === 'minutes' || timeFormat === 'hours'">
                          <UInput
                            v-model.number="goalValueTime"
                            type="number"
                            placeholder="0"
                            size="md"
                            class="w-20 sm:w-24"
                            :highlight="showInvalidHighlight('measuredGoalTimeValue', measuredGoalTimeValueInvalid)"
                            :color="showInvalidHighlight('measuredGoalTimeValue', measuredGoalTimeValueInvalid) ? 'error' : undefined"
                            :step="timeFormat === 'hours' ? 0.25 : 1"
                            :min="0"
                            :max="timeFormat === 'hours' ? 1000 : 1440"
                            @focusin="focusedField = 'measuredGoalTimeValue'"
                            @focusout="focusedField = null"
                          />
                        <span class="text-sm shrink-0">{{ timeUnitLabel }}</span>
                      </template>
                      <template v-else>
                        <TimePartsInput
                          v-model="goalTimeParts"
                          :format="timeFormat"
                        />
                      </template>
                      <span class="text-sm text-default font-medium shrink-0">every</span>
                      <USelect v-model="measurementEveryInterval" :disabled="lockedStructure" :items="measurementIntervalOptions" value-key="value" label-key="label" size="md" :content="dropdownContent" class="w-auto min-w-0" />
                      <USelect v-model="measurementEveryUnit" :disabled="lockedStructure" :items="measurementPeriodOptions" value-key="value" label-key="label" size="md" :content="dropdownContent" class="w-auto min-w-0" />
                    </template>
                    <template v-else>
                        <UInput
                          v-model.number="goalValue"
                          type="number"
                          placeholder="0"
                          size="md"
                          class="w-16 sm:w-20"
                          :highlight="showInvalidHighlight('measuredGoalValue', measuredGoalValueInvalid)"
                          :color="showInvalidHighlight('measuredGoalValue', measuredGoalValueInvalid) ? 'error' : undefined"
                          :min="measuredBounds.min"
                          :max="measuredBounds.max"
                          :step="measuredBounds.step"
                          :disabled="false"
                          @focusin="focusedField = 'measuredGoalValue'"
                          @focusout="focusedField = null"
                        />
                      <USelect
                        v-model="measurementUnit"
                        :items="measurementUnitOptions"
                        value-key="value"
                        label-key="label"
                        size="md"
                        :disabled="lockedStructure"
                        :content="dropdownContent"
                        class="w-auto min-w-0"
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
                      <USelect v-model="measurementEveryInterval" :items="measurementIntervalOptions" value-key="value" label-key="label" size="md" :content="dropdownContent" class="w-auto min-w-0" />
                      <USelect v-model="measurementEveryUnit" :items="measurementPeriodOptions" value-key="value" label-key="label" size="md" :content="dropdownContent" class="w-auto min-w-0" />
                    </template>
                  </div>
                </div>
              </div>
            </div>

              <div v-if="trackingMode === 'boolean'" class="mt-3 flex items-center justify-end gap-2">
                  <UCheckbox
                    v-model="booleanOncePerDay"
                    :disabled="oncePerDayDisabled"
                    indicator="end"
                    class="w-fit"
                    :ui="{
                      base: 'rounded-xs ring ring-inset ring-accented overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary p-[2.5px]',
                      indicator: 'flex items-center justify-center size-full text-inverted rounded-xs',
                      icon: 'hidden'
                    }"
                  >
                    <template #label>
                      <span class="text-sm text-default font-medium leading-none truncate">Mark as done once a day</span>
                    </template>
                  </UCheckbox>

                  <UTooltip :ui="multilineTooltipUi">
                    <template #content>
                      <div class="flex flex-col space-y-1 whitespace-normal">
                        <div>Habit is either done or not done for the day (e.g., “Sleep by 11”)</div>
                        <div>NOT for habits logged multiple times (e.g., “Drink water”)</div>
                      </div>
                    </template>
                    <span class="pointer-events-auto flex items-center" @click.stop>
                      <UIcon name="i-lucide-info" class="size-4 text-muted shrink-0 pointer-events-auto" />
                    </span>
                  </UTooltip>
              </div>
          </section>

          <!-- Other options -->
          <section>
            <UCollapsible class="flex flex-col gap-2">
              <template #default="{ open }">
                <UButton
                  type="button"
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
                      <URadioGroup v-model="missedEntryMode" :items="missedOptions" @update:model-value="missedEntryModeTouched = true" />
                    </UFormField>
                  </div>

	                  <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
	                    <UFormField label="Start Date">
	                      <DatePopoverPicker
	                        v-model="startDate"
	                        :week-starts-on="weekStartsOn"
	                        size="md"
	                        fit-content
	                        :invalid="showValidation && startDateInvalid"
	                      />
	                    </UFormField>
	                    <UFormField label="End Date (optional)">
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
	                </div>
	              </template>
            </UCollapsible>
          </section>

          <section
            v-if="scopeSelectorVisible"
            class="pt-2"
          >
            <UFormField label="How should the new goal apply?">
              <URadioGroup
                v-model="applyScope"
                :items="applyScopeOptions"
                :ui="{ label: 'text-sm text-default', description: 'text-xs text-muted' }"
              />
            </UFormField>
          </section>

            <!-- Actions -->
            <div :class="useMobileShell ? 'sticky bottom-0 z-10 -mx-4 mt-auto flex justify-end border-t border-default/40 bg-default px-4 py-3' : 'flex justify-end gap-3 pt-6 border-t border-default/40'">
              <AppButton
                type="button"
                size="md"
                :block="useMobileShell"
                :class="useMobileShell ? 'min-h-11 w-full' : undefined"
                :disabled="saving"
                :aria-disabled="!canSave"
                :ui="{ base: !canSave ? 'opacity-70 cursor-not-allowed' : '' }"
                @click.prevent="handleSave"
              >
                {{ primaryButtonLabel }}
              </AppButton>
            </div>
          </div>
        </UCard>
    </template>
  </UModal>
</template>
