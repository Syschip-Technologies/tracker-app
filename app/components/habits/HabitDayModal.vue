<script setup lang="ts">
			import { useToast } from '@nuxt/ui/composables/useToast';
			import { useTodayKeyState } from '~/composables/useTodayState';
		import { computed, ref, watch } from 'vue';
		import type { HabitEntry, Habit, HabitEntryInput } from '~~/lib/domain/habits';
		import { formatNumberTrim, formatTimePartsSmart, formatTimeSecondsSmart, formatTimeValueShort } from '~~/lib/domain/timeDisplay';
		import { useHabitEntries } from '~/composables/useHabitEntries';
		import { useHabitChartCache } from '~/composables/useHabitChartCache';

const props = defineProps<{
  open: boolean
  habit: Habit | null
  date: string | null
  mobile?: boolean
}>();

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'update:date', value: string | null): void
  (e: 'optimistic' | 'saved'): void
}>();

const saving = ref(false);
const toast = useToast();
const appApi = useAppApi();
const saveTokens = new Map<string, string>();
const MAX_ENTRIES_PER_DAY = 10;
const entries = ref<number[]>([0]);
const entriesParts = ref<Array<{ hh?: number; mm?: number; ss?: number }>>([{ hh: 0, mm: 0, ss: 0 }]);
const showAnimation = ref(false);
const today = useTodayKeyState();
const haptics = useNativeHaptics();
const mobileSheetElement = ref<HTMLElement | null>(null);
let mobileSheetPreviousFocus: HTMLElement | null = null;
const mobileSheetDragY = ref(0);
let mobileSheetDragStartY: number | null = null;
let mobileStepDelay: ReturnType<typeof setTimeout> | null = null;
let mobileStepInterval: ReturnType<typeof setInterval> | null = null;

function handleCloseAutoFocus(event: Event) {
  event.preventDefault();
}

const habitTitle = computed(() => (props.habit?.title || 'Habit').trim() || 'Habit');

const formatTimeValueLong = (value: number, unit?: string | null): string => {
  const u = String(unit ?? '').trim().toLowerCase();
  const n = formatNumberTrim(value, 2);

  const isMinute = u === 'm' || u === 'min' || u === 'mins' || u === 'minute' || u === 'minutes';
  const isHour = u === 'h' || u === 'hr' || u === 'hrs' || u === 'hour' || u === 'hours';
  const isSecond = u === 's' || u === 'sec' || u === 'secs' || u === 'second' || u === 'seconds';

  if (isMinute) return `${n} ${value === 1 ? 'minute' : 'minutes'}`;
  if (isHour) return `${n} ${value === 1 ? 'hour' : 'hours'}`;
  if (isSecond) return `${n} ${value === 1 ? 'second' : 'seconds'}`;

  return formatTimeValueShort(value, unit);
};

const numberInputStyle = (value: unknown, minChars = 2) => {
  const raw = value == null ? '' : String(value);
  const ch = Math.max(minChars, raw.length || 1);
  // Extra room accounts for input padding + native number spinners.
  return { width: `calc(${ch}ch + 3rem)` };
};
const dayMonthLabel = computed(() => {
  if (!props.date) return '';
  try {
    const [y, m, d] = props.date.split('-').map(n => Number.parseInt(n, 10));
    const dt = new Date(y || 1970, (m || 1) - 1, d || 1);
    return dt.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  } catch {
    return '';
  }
});
const dayMonthPillLabel = computed(() => {
  if (!props.date) return '';
  try {
    const [y, m, d] = props.date.split('-').map(n => Number.parseInt(n, 10));
    const dt = new Date(y || 1970, (m || 1) - 1, d || 1);
    const day = dt.getDate();
    const mon = dt.toLocaleDateString(undefined, { month: 'short' });
    return `${day} ${mon}`;
  } catch {
    return '';
  }
});
const modalDescription = computed(() => {
  const label = dayMonthPillLabel.value || 'selected day';
  return `Update ${habitTitle.value} for ${label}.`;
});

const mobileDateLabel = computed(() => {
  if (!props.date) return '';
  const [year, month, day] = props.date.split('-').map((value) => Number.parseInt(value, 10));
  const date = new Date(year || 1970, (month || 1) - 1, day || 1);
  return new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
});

const mobileRelativeDateLabel = computed(() => {
  if (!props.date) return '';
  if (props.date === today.value) return 'Today';
  const [year, month, day] = today.value.split('-').map((value) => Number.parseInt(value, 10));
  const yesterday = new Date(year || 1970, (month || 1) - 1, day || 1);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = [yesterday.getFullYear(), String(yesterday.getMonth() + 1).padStart(2, '0'), String(yesterday.getDate()).padStart(2, '0')].join('-');
  return props.date === yesterdayKey ? 'Yesterday' : mobileDateLabel.value;
});

const canMoveForward = computed(() => Boolean(props.date && props.date < today.value));

function moveDate(days: number) {
  if (!props.date || (days > 0 && !canMoveForward.value)) return;
  const [year, month, day] = props.date.split('-').map((value) => Number.parseInt(value, 10));
  const date = new Date(year || 1970, (month || 1) - 1, day || 1);
  date.setDate(date.getDate() + days);
  const next = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
  if (next > today.value) return;
  emit('update:date', next);
  void haptics.selection();
}

function startMobileSheetDrag(event: PointerEvent) {
  mobileSheetDragStartY = event.clientY;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
}

function moveMobileSheetDrag(event: PointerEvent) {
  if (mobileSheetDragStartY === null) return;
  mobileSheetDragY.value = Math.max(0, event.clientY - mobileSheetDragStartY);
}

function finishMobileSheetDrag() {
  if (mobileSheetDragY.value > 90) emit('update:open', false);
  mobileSheetDragStartY = null;
  mobileSheetDragY.value = 0;
}

const goalDirection = computed(() => props.habit?.currentConfig?.direction ?? 'at-least');
const trackingMode = computed(() => props.habit?.currentConfig?.trackingMode ?? 'boolean');
const isOncePerDay = computed(() => {
  const cfg = props.habit?.currentConfig;
  return cfg?.trackingMode === 'boolean' && Boolean(cfg.boolean?.oncePerDay);
});
const isAvoidOncePerDay = computed(() => isOncePerDay.value && goalDirection.value === 'at-most');
const oncePerDayUiLabel = computed(() => (
  isAvoidOncePerDay.value
    ? (oncePerDayDone.value ? 'Did it' : 'Avoided')
    : (oncePerDayDone.value ? 'Done' : 'Not done')
));
const oncePerDayIcon = computed(() => (
  isAvoidOncePerDay.value && oncePerDayDone.value
    ? 'i-lucide-x'
    : 'i-lucide-check'
));

const measuredUnit = computed(() => props.habit?.currentConfig?.measured?.goalUnit || props.habit?.currentConfig?.measured?.unit || '');
const measuredFormat = computed(() => props.habit?.currentConfig?.measured?.timeFormat || null);
const measuredFormatLower = computed(() => (measuredFormat.value || '').toLowerCase());
const measuredCategory = computed(() => props.habit?.currentConfig?.measured?.category || null);
const isCountCategory = computed(() => measuredCategory.value === 'count');
const isTimePartsFormat = computed(() => {
  if (measuredCategory.value !== 'time') return false;
  const fmt = (measuredFormat.value || '').toLowerCase();
  return fmt === 'hh:mm:ss' || fmt === 'hh:mm' || fmt === 'mm:ss';
});

const { map: entriesMap, upsertLocal, removeLocal } = useHabitEntries();
const { noteEntry: noteChartEntry } = useHabitChartCache();

const oncePerDayStatus = ref<'done' | 'not-done'>('not-done');
const oncePerDayDone = computed<boolean>({
  get: () => oncePerDayStatus.value === 'done',
  set: (v) => {
    oncePerDayStatus.value = v ? 'done' : 'not-done';
  }
});

const habitTickCheckboxUi = {
  base: 'rounded-xs ring ring-inset ring-accented overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary p-[2.5px]',
  indicator: 'flex items-center justify-center size-full bg-transparent text-primary rounded-xs',
  icon: 'size-3.5'
} as const;

function countLabelFor(value: number): string {
  const m = props.habit?.currentConfig?.measured;
  if (!m || m.category !== 'count') return '';
  const v = Math.max(0, Math.round(Number(value) || 0));
  const singular = m.countLabelSingular || 'time';
  const plural = m.countLabelPlural || 'times';
  return v === 1 ? singular : plural;
}

function timesLabelFor(value: number): string {
  const v = Math.max(0, Math.round(Number(value) || 0));
  return v === 1 ? 'time' : 'times';
}

const currentEntry = computed<HabitEntry | null>(() => {
  if (!props.habit || !props.date) return null;
  const list = entriesMap.value[props.habit.id] || [];
  return list.find((e) => e.entryDate === props.date) || null;
});

	function partsToSeconds(parts: { hh?: number; mm?: number; ss?: number }, fmt?: string | null) {
	  const hh = Number(parts.hh ?? 0);
	  const mm = Number(parts.mm ?? 0);
	  const ss = Number(parts.ss ?? 0);
  const f = (fmt || '').toLowerCase();
  if (f === 'mm:ss') return mm * 60 + ss;
  return hh * 3600 + mm * 60 + ss;
}

function secondsToParts(totalSeconds: number, fmt?: string | null) {
  const f = (fmt || '').toLowerCase();
  if (!Number.isFinite(totalSeconds)) totalSeconds = 0;
  totalSeconds = Math.max(0, totalSeconds);
  if (f === 'mm:ss') {
    const mm = Math.floor(totalSeconds / 60);
    const ss = totalSeconds % 60;
    return { hh: 0, mm, ss };
  }
  // default hh:mm or hh:mm:ss
  const hh = Math.floor(totalSeconds / 3600);
  const rem = totalSeconds - hh * 3600;
  const mm = Math.floor(rem / 60);
  const ss = rem - mm * 60;
  return { hh, mm, ss };
}

const entryCount = computed(() => isTimePartsFormat.value ? entriesParts.value.length : entries.value.length);
const entryIndices = computed(() => {
  const n = entryCount.value;
  return Array.from({ length: n }, (_, i) => n - 1 - i);
});

const recordedDidText = computed(() => {
  const cfg = props.habit?.currentConfig;
  if (!cfg) return '';

  if (cfg.trackingMode === 'boolean' && cfg.boolean) {
    if (cfg.boolean.oncePerDay) {
      if (isAvoidOncePerDay.value) {
        if (oncePerDayStatus.value === 'done') return 'Did it';
        if (oncePerDayStatus.value === 'not-done') return 'Avoided';
      } else {
        if (oncePerDayStatus.value === 'done') return 'Done';
        if (oncePerDayStatus.value === 'not-done') return 'Not done';
      }
    }
    const actual = Math.max(0, Math.round(Number(total.value) || 0));
    const label = actual === 1 ? 'time' : 'times';
    return `${actual} ${label}`;
  }

  if (cfg.trackingMode === 'measured' && cfg.measured) {
    const m = cfg.measured;

    // Actual
    const actualText = (() => {
      if (m.category === 'count') {
        const v = Math.max(0, Math.round(Number(total.value) || 0));
        const singular = m.countLabelSingular || 'time';
        const plural = m.countLabelPlural || 'times';
        const label = v === 1 ? singular : plural;
        return `${v} ${label}`;
      }
      if (m.category === 'time') {
        return isTimePartsFormat.value
          ? formatTimeSecondsSmart(total.value, m.timeFormat)
          : formatTimeValueLong(total.value, m.goalUnit || m.unit || '');
      }
      return `${total.value}${measuredUnit.value ? ` ${measuredUnit.value}` : ''}`;
    })();

    return actualText;
  }

  return '';
});

		const recordedSentenceParts = computed(() => {
		  const date = dayMonthLabel.value;
		  const hasDate = !!date;
		  const title = habitTitle.value;

		  const asParts = (pre: string, post: string) => ({ pre, title, post });

			if (trackingMode.value === 'boolean' && isOncePerDay.value) {
			  if (oncePerDayStatus.value === 'done') {
			    return asParts('', hasDate ? ` done on ${date}.` : ' done.');
			  }
			  if (oncePerDayStatus.value === 'not-done') {
			    return asParts('', hasDate ? ` not done on ${date}.` : ' not done.');
			  }
			}

			if (trackingMode.value === 'boolean') {
			  const actual = Math.max(0, Math.round(Number(total.value) || 0));
			  if (actual === 0) {
			    return asParts('No ', hasDate ? ` recorded on ${date}.` : ' recorded.');
			  }
			  const timesLabel = actual === 1 ? 'time' : 'times';
			  return asParts('', hasDate ? ` ${actual} ${timesLabel} on ${date}.` : ` ${actual} ${timesLabel}.`);
			}

			// Measured
		  const did = recordedDidText.value || '0';
		  if (!did || total.value <= 0) {
		    return asParts('No ', hasDate ? ` recorded on ${date}.` : ' recorded.');
		  }
		  return asParts(`${did} of `, hasDate ? ` on ${date}.` : '.');
		});

		const goalSummary = computed(() => {
		  const cfg = props.habit?.currentConfig;
		  if (!cfg) return '';

		  const formatCadenceSlash = (interval: number, unit: string) => {
		    const n = Number.isFinite(interval) && interval > 0 ? Math.trunc(interval) : 1;
		    const base = unit === 'week' ? 'week' : unit === 'month' ? 'month' : 'day';
		    if (n === 1) return `/ ${base}`;
		    return `/ ${n} ${base}s`;
		  };
		  const dirText = goalDirection.value === 'at-least' ? 'At least' : 'At most';

		  if (cfg.trackingMode === 'boolean' && cfg.boolean) {
		    const count = cfg.boolean.count ?? 1;
		    const unit = cfg.boolean.unit;
		    const interval = cfg.boolean.interval ?? 1;
	    const cadence = formatCadenceSlash(interval, unit);
	    return `${dirText} ${count}× ${cadence}`;
	  }

		  if (cfg.trackingMode === 'measured' && cfg.measured) {
		    const m = cfg.measured;
		    const cadence = formatCadenceSlash(m.cadenceInterval, m.cadenceUnit);

		    let goalText = '';
		    if (m.category === 'count') {
		      const goal = Number(m.everyCount ?? 0);
		      const singular = (m.countLabelSingular || 'unit').trim();
		      const plural = (m.countLabelPlural || 'units').trim();
		      const label = goal === 1 ? singular : plural;
		      goalText = goal ? `${goal} ${label}` : `0 ${plural}`;
		    } else if (m.category === 'time') {
		      if (m.goalParts) {
		        goalText = formatTimePartsSmart(m.goalParts, m.timeFormat);
		      } else if (m.goalValue != null) {
		        goalText = formatTimeValueShort(m.goalValue, m.goalUnit || m.unit || '');
		      } else {
		        goalText = 'time';
		      }
		    } else if (m.goalValue != null) {
		      goalText = `${m.goalValue} ${m.goalUnit || m.unit || ''}`.trim();
		    } else {
		      goalText = m.category;
		    }
		    return `${dirText} ${goalText} ${cadence}`;
		  }

	  return '';
	});

watch(() => [props.open, props.date] as const, ([open]) => {
  if (open) initDefaults();
}, { immediate: true });

function initDefaults() {
  showAnimation.value = false;
  if (!props.habit || !props.date) {
    entries.value = [0];
    entriesParts.value = [{ hh: 0, mm: 0, ss: 0 }];
    return;
  }
  const existing = currentEntry.value;
	  if (trackingMode.value === 'boolean') {
	    if (isOncePerDay.value) {
	      if (existing && existing.valueCount != null) {
	        oncePerDayStatus.value = existing.valueCount > 0 ? 'done' : 'not-done';
	      } else {
	        oncePerDayStatus.value = 'not-done';
	      }
	      entries.value = [0];
	      entriesParts.value = [{ hh: 0, mm: 0, ss: 0 }];
	      return;
	    }
	
	    if (existing && existing.valueCount != null) {
	      entries.value = [existing.valueCount];
	      entriesParts.value = [{ hh: 0, mm: 0, ss: 0 }];
	      return;
    }
    // For days with no existing entry, always start from 0 regardless
    // of goal direction or target frequency.
    entries.value = [0];
    entriesParts.value = [{ hh: 0, mm: 0, ss: 0 }];
  } else {
    const m = props.habit.currentConfig?.measured;
    if (existing && m) {
      if (isTimePartsFormat.value && m.category === 'time') {
        const parts = existing.valueParts ?? secondsToParts(existing.valueNumber ?? 0, m.timeFormat);
        entriesParts.value = [parts || { hh: 0, mm: 0, ss: 0 }];
        entries.value = [partsToSeconds(parts, m.timeFormat)];
      } else if (m.category === 'count') {
        const base = existing.valueCount ?? 0;
        entries.value = [base];
        entriesParts.value = [{ hh: 0, mm: 0, ss: 0 }];
      } else {
        const base = existing.valueNumber ?? 0;
        entries.value = [base];
        entriesParts.value = [{ hh: 0, mm: 0, ss: 0 }];
      }
      return;
    }
    if (isTimePartsFormat.value) {
      // For time-based goals, default to 0 duration for untouched days.
      const zeroParts = secondsToParts(0, measuredFormat.value || 'hh:mm:ss');
      entriesParts.value = [zeroParts];
      entries.value = [0];
    } else {
      // For other measured categories, default to 0 for untouched days.
      entries.value = [0];
      entriesParts.value = [{ hh: 0, mm: 0, ss: 0 }];
    }
  }
}

const total = computed(() => {
  if (isTimePartsFormat.value) {
    return entriesParts.value.reduce((acc, p) => acc + partsToSeconds(p, measuredFormat.value || 'hh:mm:ss'), 0);
  }
  return entries.value.reduce((a, b) => a + (Number(b) || 0), 0);
});

const mobileMeasuredGoal = computed(() => {
  const boolean = props.habit?.currentConfig?.boolean;
  if (trackingMode.value === 'boolean' && boolean) return Number(boolean.count ?? 1);
  const measured = props.habit?.currentConfig?.measured;
  if (!measured) return 0;
  if (measured.category === 'count') return Number(measured.everyCount ?? 0);
  if (measured.category === 'time' && measured.goalParts) return partsToSeconds(measured.goalParts, measured.timeFormat);
  return Number(measured.goalValue ?? 0);
});

const mobileProgress = computed(() => {
  const goal = mobileMeasuredGoal.value;
  if (goal <= 0) return 0;
  return Math.min(100, Math.max(0, (total.value / goal) * 100));
});

const mobileValueLabel = computed(() => {
  const measured = props.habit?.currentConfig?.measured;
  if (!measured) return String(Math.max(0, Math.round(total.value)));
  if (measured.category === 'time') {
    if (isTimePartsFormat.value) return formatTimeSecondsSmart(total.value, measured.timeFormat);
    const unit = (measured.goalUnit || measured.unit || '').toLowerCase();
    if (['min', 'mins', 'minute', 'minutes', 'm'].includes(unit)) return formatTimeSecondsSmart(total.value * 60, 'hh:mm');
    if (['hr', 'hrs', 'hour', 'hours', 'h'].includes(unit)) return formatTimeSecondsSmart(total.value * 3600, 'hh:mm');
  }
  return `${formatNumberTrim(total.value, 2)}${measuredUnit.value ? ` ${measuredUnit.value}` : ''}`;
});

const mobileGoalLabel = computed(() => {
  if (!mobileMeasuredGoal.value) return goalSummary.value;
  if (trackingMode.value === 'boolean') return `${mobileMeasuredGoal.value} ${mobileMeasuredGoal.value === 1 ? 'time' : 'times'}`;
  const measured = props.habit?.currentConfig?.measured;
  if (measured?.category === 'count') {
    return `${formatNumberTrim(mobileMeasuredGoal.value, 0)} ${countLabelFor(mobileMeasuredGoal.value)}`;
  }
  if (measured?.category === 'time' && isTimePartsFormat.value) {
    return formatTimeSecondsSmart(mobileMeasuredGoal.value, measured.timeFormat);
  }
  return formatTimeValueShort(mobileMeasuredGoal.value, measuredUnit.value);
});

const mobileGoalSummary = computed(() => {
  const config = props.habit?.currentConfig;
  if (!config) return '';
  const cadenceUnit = config.trackingMode === 'boolean'
    ? config.boolean?.unit
    : config.measured?.cadenceUnit;
  const cadenceInterval = config.trackingMode === 'boolean'
    ? config.boolean?.interval
    : config.measured?.cadenceInterval;
  const cadence = cadenceInterval === 1
    ? cadenceUnit === 'week' ? 'Weekly' : cadenceUnit === 'month' ? 'Monthly' : 'Daily'
    : `Every ${cadenceInterval || 1} ${cadenceUnit || 'day'}s`;

  if (config.trackingMode === 'boolean' && config.boolean) {
    const count = Number(config.boolean.count ?? 1);
    return `${cadence} goal · ${count} ${count === 1 ? 'day' : 'days'}`;
  }
  return `${cadence} goal · ${mobileGoalLabel.value}`;
});

const mobileValueContextLabel = computed(() => {
  const measured = props.habit?.currentConfig?.measured;
  if (measured?.category === 'count') return `${countLabelFor(total.value)} ${props.date === today.value ? 'today' : 'this day'}`;
  return props.date === today.value ? 'Logged today' : 'Logged this day';
});

const mobilePrimaryValueLabel = computed(() => {
  if (measuredCategory.value === 'count') return formatNumberTrim(total.value, 0);
  return mobileValueLabel.value;
});

const mobileCountQuickAdds = computed(() => {
  const goal = mobileMeasuredGoal.value;
  if (goal <= 10) return [1, 2, 4];
  if (goal <= 100) return [5, 10, 25];
  if (goal <= 1000) return [50, 100, 250];
  return [250, 500, 1000];
});

const mobileStepAmount = computed(() => {
  const measured = props.habit?.currentConfig?.measured;
  if (!measured) return 1;
  if (measured.category === 'time' && isTimePartsFormat.value) return 15 * 60;
  if (measured.category === 'time') {
    const unit = (measured.goalUnit || measured.unit || '').toLowerCase();
    return ['hr', 'hrs', 'hour', 'hours', 'h'].includes(unit) ? 0.25 : 15;
  }
  return 1;
});

function setMobileTotal(value: number) {
  const safe = Math.max(0, Math.min(1_000_000, value));
  if (isTimePartsFormat.value) {
    entriesParts.value = [secondsToParts(safe, measuredFormat.value || 'hh:mm:ss')];
    entries.value = [safe];
    return;
  }
  entries.value = [safe];
}

function changeMobileValue(direction: -1 | 1, multiplier = 1) {
  setMobileTotal(total.value + (mobileStepAmount.value * direction * multiplier));
  void haptics.selection();
}

function stopMobileStep() {
  if (mobileStepDelay) clearTimeout(mobileStepDelay);
  if (mobileStepInterval) clearInterval(mobileStepInterval);
  mobileStepDelay = null;
  mobileStepInterval = null;
}

function startMobileStep(direction: -1 | 1) {
  stopMobileStep();
  changeMobileValue(direction);
  mobileStepDelay = setTimeout(() => {
    let repeats = 0;
    mobileStepInterval = setInterval(() => {
      repeats += 1;
      changeMobileValue(direction, repeats > 10 ? 4 : repeats > 5 ? 2 : 1);
    }, 130);
  }, 420);
}

function quickAddMobile(minutes: number) {
  const measured = props.habit?.currentConfig?.measured;
  if (!measured || measured.category !== 'time') return;
  if (isTimePartsFormat.value) setMobileTotal(total.value + (minutes * 60));
  else {
    const unit = (measured.goalUnit || measured.unit || '').toLowerCase();
    setMobileTotal(total.value + (['hr', 'hrs', 'hour', 'hours', 'h'].includes(unit) ? minutes / 60 : minutes));
  }
  void haptics.selection();
}

function quickAddMobileCount(amount: number) {
  if (!isCountCategory.value) return;
  setMobileTotal(total.value + amount);
  void haptics.selection();
}

function addMobileSession() {
  if (entryCount.value >= MAX_ENTRIES_PER_DAY) return;
  if (isTimePartsFormat.value) entriesParts.value = [...entriesParts.value, { hh: 0, mm: 0, ss: 0 }];
  else entries.value = [...entries.value, 0];
  void haptics.selection();
}

async function selectMobileBooleanState() {
  if (isAvoidOncePerDay.value) {
    oncePerDayStatus.value = 'not-done';
    showAnimation.value = !showAnimation.value;
  } else {
    oncePerDayDone.value = !oncePerDayDone.value;
    showAnimation.value = oncePerDayDone.value;
  }
  await haptics.impact('medium');
}

async function logMobileMiss() {
  oncePerDayStatus.value = 'not-done';
  await haptics.impact('light');
  await confirm();
}

async function skipMobileDay() {
  await haptics.impact('light');
  await resetDayToDefaults();
  emit('update:open', false);
}

watch(() => [props.open, props.mobile] as const, ([open, mobile]) => {
  if (!import.meta.client || !mobile) return;
  document.body.style.overflow = open ? 'hidden' : '';
  if (open) {
    mobileSheetPreviousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    void nextTick(() => mobileSheetElement.value?.focus({ preventScroll: true }));
  } else if (mobileSheetPreviousFocus) {
    mobileSheetPreviousFocus.focus({ preventScroll: true });
    mobileSheetPreviousFocus = null;
  }
});

onBeforeUnmount(() => {
  stopMobileStep();
  if (import.meta.client) document.body.style.overflow = '';
});

function handleMobileEscape(event: KeyboardEvent) {
  if (event.key === 'Escape' && props.mobile && props.open) emit('update:open', false);
}

onMounted(() => {
  if (import.meta.client) window.addEventListener('keydown', handleMobileEscape);
});

onBeforeUnmount(() => {
  if (import.meta.client) window.removeEventListener('keydown', handleMobileEscape);
});

function addEntry() {
  if (entryCount.value >= MAX_ENTRIES_PER_DAY) {
    toast?.add?.({ title: `Max ${MAX_ENTRIES_PER_DAY} entries`, description: 'This day already has the maximum number of entries.', color: 'warning' });
    return;
  }
  if (isTimePartsFormat.value) {
    const clone = entriesParts.value[0] || { hh: 0, mm: 0, ss: 0 };
    entriesParts.value = [...entriesParts.value, { ...clone }];
  } else {
    entries.value = [...entries.value, entries.value[0] ?? 0];
  }
}
function removeEntry(idx: number) {
  if (isTimePartsFormat.value) {
    if (entriesParts.value.length <= 1) return;
    const next = [...entriesParts.value];
    next.splice(idx, 1);
    entriesParts.value = next;
  } else {
    if (entries.value.length <= 1) return;
    const next = [...entries.value];
    next.splice(idx, 1);
    entries.value = next;
  }
}
function reset() {
  void resetDayToDefaults();
}

async function resetDayToDefaults() {
  if (!props.habit || !props.date) {
    initDefaults();
    return;
  }
  if (saving.value) return;

  const habitId = props.habit.id;
  const dateKey = props.date;
  const existing = currentEntry.value;
  if (!existing) {
    initDefaults();
    return;
  }

  const beforeEntries = (entriesMap.value[habitId] || []).slice();

  const token = (globalThis.crypto as any)?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  const key = `${habitId}:${dateKey}:reset`;
  saveTokens.set(key, token);

  // Optimistic remove + reset UI.
  removeLocal(habitId, dateKey);
  initDefaults();
  emit('optimistic');

  try {
    await appApi.fetchApi(`/api/habits/${habitId}/entries/by-date/${dateKey}`, { method: 'DELETE' });
    if (saveTokens.get(key) !== token) return;
    emit('saved');
  } catch (err) {
    if (saveTokens.get(key) !== token) return;
    entriesMap.value = { ...entriesMap.value, [habitId]: beforeEntries };
    initDefaults();
    emit('optimistic');
    console.error('[HabitDayModal] failed to reset entry', err);
    toast?.add?.({ title: 'Reset failed', description: 'Could not reset this day. Your previous entry was restored.', color: 'error' });
  } finally {
    if (saveTokens.get(key) === token) saveTokens.delete(key);
  }
}

async function confirm() {
  if (!props.habit || !props.date) return;
  if (saving.value) return;

  const habit = props.habit;
  const dateKey = props.date;
  const config = habit.currentConfig;
  if (!config) return;

  saving.value = true;

  const habitId = habit.id;
  const beforeEntries = (entriesMap.value[habitId] || []).slice();
  const existing = currentEntry.value;

  const basePayload: HabitEntryInput = {
    entryDate: dateKey,
    valueNumber: undefined,
    valueCount: undefined,
    valueParts: undefined,
    note: undefined
  };

  if (trackingMode.value === 'boolean') {
    if (isOncePerDay.value) {
      basePayload.valueCount = oncePerDayStatus.value === 'done' ? 1 : 0;
      basePayload.valueNumber = null;
      basePayload.valueParts = undefined;
    } else {
      const sum = entries.value.reduce((acc, v) => acc + (Number(v) || 0), 0);
      const clamped = Math.max(0, Math.min(999, Math.round(sum)));
      basePayload.valueCount = clamped;
      basePayload.valueNumber = null;
      basePayload.valueParts = undefined;
    }
  } else if (config.measured) {
    const m = config.measured;
    if (m.category === 'time' && isTimePartsFormat.value) {
      const totalSeconds = total.value;
      basePayload.valueNumber = totalSeconds;
      basePayload.valueCount = null;
      basePayload.valueParts = secondsToParts(totalSeconds, m.timeFormat);
    } else if (m.category === 'count') {
      const sum = entries.value.reduce((acc, v) => acc + (Number(v) || 0), 0);
      const clamped = Math.max(0, Math.min(1_000_000, Math.round(sum)));
      basePayload.valueCount = clamped;
      basePayload.valueNumber = null;
      basePayload.valueParts = undefined;
    } else {
      const sum = entries.value.reduce((acc, v) => acc + (Number(v) || 0), 0);
      const safe = isFinite(sum) ? sum : 0;
      basePayload.valueNumber = safe;
      basePayload.valueCount = null;
      basePayload.valueParts = undefined;
    }
  }

  const shouldClearEntry =
    !isOncePerDay.value
    && (
      (trackingMode.value === 'boolean' && (basePayload.valueCount ?? 0) <= 0)
      || (
        trackingMode.value === 'measured'
        && (
          (
            config.measured?.category === 'count'
            && (basePayload.valueCount ?? 0) <= 0
          )
          || (
            config.measured?.category !== 'count'
            && (basePayload.valueNumber ?? 0) <= 0
          )
        )
      )
    );

  const token = (globalThis.crypto as any)?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  const key = `${habitId}:${dateKey}`;
  saveTokens.set(key, token);

  if (shouldClearEntry) {
    if (existing) {
      removeLocal(habitId, dateKey);
      noteChartEntry(habitId, dateKey);
      emit('optimistic');
    }

    showAnimation.value = false;
    emit('update:open', false);
    saving.value = false;

    void (async () => {
      try {
        await appApi.fetchApi(`/api/habits/${habitId}/entries/by-date/${dateKey}`, { method: 'DELETE' });
        if (saveTokens.get(key) !== token) return;
        emit('saved');
      } catch (err) {
        if (saveTokens.get(key) !== token) return;
        if (existing) {
          upsertLocal(existing);
          emit('optimistic');
        }
        console.error('[HabitDayModal] failed to clear empty entry', err);
        toast?.add?.({ title: 'Save failed', description: 'Could not clear this day. Your previous entry was restored.', color: 'error' });
      } finally {
        if (saveTokens.get(key) === token) saveTokens.delete(key);
      }
    })();
    return;
  }

  // Build an optimistic entry for immediate UI feedback.
  const optimistic: HabitEntry = {
    id: existing?.id ?? `${habitId}:${dateKey}`,
    habitId,
    entryDate: dateKey,
    valueNumber: basePayload.valueNumber ?? null,
    valueCount: basePayload.valueCount ?? null,
    valueParts: basePayload.valueParts ?? null,
    note: basePayload.note ?? null,
    createdAt: existing?.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  // Track the latest mutation for this habit/day to avoid stale rollback
  // clobbering a newer save if the modal is reopened quickly.
  upsertLocal(optimistic);
  noteChartEntry(habitId, dateKey);
  emit('optimistic');

  // Close immediately; persistence continues in background.
  showAnimation.value = false;
  emit('update:open', false);
  saving.value = false;

  void (async () => {
    try {
      const saved = await appApi.fetchApi<HabitEntry>(`/api/habits/${habitId}/entries/by-date/${dateKey}`, {
        method: 'PUT',
        body: basePayload
      });

      if (saveTokens.get(key) !== token) return;

      if (saved) {
        upsertLocal(saved);
      } else {
        upsertLocal(optimistic);
      }

      emit('saved');
    } catch (err) {
      if (saveTokens.get(key) !== token) return;

      entriesMap.value = { ...entriesMap.value, [habitId]: beforeEntries };
      emit('optimistic');
      console.error('[HabitDayModal] failed to save entry', err);
      toast?.add?.({ title: 'Save failed', description: 'Could not save this entry. Your change was reverted.', color: 'error' });
    } finally {
      if (saveTokens.get(key) === token) saveTokens.delete(key);
    }
  })();
}
</script>

<template>
  <Teleport v-if="props.mobile" to="body">
    <Transition name="mobile-habit-sheet">
      <div v-if="props.open" class="mobile-habit-sheet-layer" role="presentation" @click.self="emit('update:open', false)">
        <section
          ref="mobileSheetElement"
          class="mobile-habit-sheet"
          role="dialog"
          aria-modal="true"
          :aria-label="modalDescription"
          tabindex="-1"
          :style="{ '--mobile-sheet-drag-y': `${mobileSheetDragY}px` }"
        >
          <div
            class="mobile-habit-sheet-handle"
            aria-hidden="true"
            @pointerdown="startMobileSheetDrag"
            @pointermove="moveMobileSheetDrag"
            @pointerup="finishMobileSheetDrag"
            @pointercancel="finishMobileSheetDrag"
          />
          <div class="mobile-habit-date-stepper">
            <button type="button" aria-label="Previous day" @click="moveDate(-1)"><UIcon name="i-lucide-chevron-left" class="size-4" /></button>
            <div><strong>{{ mobileRelativeDateLabel }}</strong><span v-if="mobileRelativeDateLabel !== mobileDateLabel">{{ mobileDateLabel }}</span></div>
            <button type="button" aria-label="Next day" :disabled="!canMoveForward" @click="moveDate(1)"><UIcon name="i-lucide-chevron-right" class="size-4" /></button>
          </div>

          <div class="mobile-habit-sheet-heading">
            <h2>{{ habitTitle }}</h2>
            <p>{{ mobileGoalSummary }}</p>
          </div>

          <template v-if="trackingMode === 'boolean' && isOncePerDay">
            <div v-if="props.habit?.currentConfig?.boolean?.count" class="mobile-habit-cadence">
              <span
                v-for="index in Math.min(7, Math.max(1, props.habit.currentConfig.boolean.count))"
                :key="index"
                :data-filled="oncePerDayDone && index === 1"
              />
              <p>{{ oncePerDayDone ? 1 : 0 }} of {{ props.habit.currentConfig.boolean.count }} done this {{ props.habit.currentConfig.boolean.unit }}</p>
            </div>
            <button
              type="button"
              class="mobile-habit-boolean-target"
              :data-complete="isAvoidOncePerDay ? showAnimation : oncePerDayDone"
              :disabled="saving"
              @click="selectMobileBooleanState"
            >
              <span><UIcon name="i-lucide-check" class="size-7" /></span>
              <span class="mobile-habit-boolean-copy">
                <strong>{{ isAvoidOncePerDay ? 'Avoid for today' : 'Complete for today' }}</strong>
                <small>Select this state, then save</small>
              </span>
            </button>
            <button type="button" class="mobile-habit-save" :disabled="saving" @click="confirm">
              <UIcon :name="saving ? 'i-lucide-loader-circle' : 'i-lucide-check'" :class="['size-5', { 'animate-spin': saving }]" />
              Save
            </button>
            <div class="mobile-habit-exceptions">
              <button type="button" @click="skipMobileDay"><UIcon name="i-lucide-skip-forward" class="size-4" /> Skip today</button>
              <button type="button" @click="logMobileMiss">Log a miss</button>
            </div>
          </template>

          <template v-else>
            <div class="mobile-habit-measured-control">
              <button
                type="button"
                aria-label="Decrease value"
                @pointerdown.prevent="startMobileStep(-1)"
                @pointerup="stopMobileStep"
                @pointercancel="stopMobileStep"
                @pointerleave="stopMobileStep"
              ><UIcon name="i-lucide-minus" class="size-5" /></button>
              <div><strong>{{ mobilePrimaryValueLabel }}</strong><span>{{ mobileValueContextLabel }}</span></div>
              <button
                type="button"
                aria-label="Increase value"
                @pointerdown.prevent="startMobileStep(1)"
                @pointerup="stopMobileStep"
                @pointercancel="stopMobileStep"
                @pointerleave="stopMobileStep"
              ><UIcon name="i-lucide-plus" class="size-5" /></button>
            </div>

            <div v-if="measuredCategory === 'time'" class="mobile-habit-quick-add">
              <button type="button" @click="quickAddMobile(15)">+15 min</button>
              <button type="button" @click="quickAddMobile(30)">+30 min</button>
              <button type="button" @click="quickAddMobile(60)">+1 hour</button>
            </div>
            <div v-else-if="isCountCategory" class="mobile-habit-quick-add">
              <button v-for="amount in mobileCountQuickAdds" :key="amount" type="button" @click="quickAddMobileCount(amount)">+{{ amount }}</button>
            </div>

            <div class="mobile-habit-goal-progress">
              <p><span>Daily progress</span><strong>{{ mobileValueLabel }} of {{ mobileGoalLabel }}</strong></p>
              <div><span :style="{ width: `${mobileProgress}%` }" :data-complete="mobileProgress >= 100" /></div>
            </div>

            <button type="button" class="mobile-habit-save" :disabled="saving" @click="confirm">
              <UIcon :name="saving ? 'i-lucide-loader-circle' : 'i-lucide-check'" :class="['size-5', { 'animate-spin': saving }]" />
              Save
            </button>
            <button v-if="measuredCategory === 'time'" type="button" class="mobile-habit-add-session" :disabled="entryCount >= MAX_ENTRIES_PER_DAY" @click="addMobileSession">+ Add another session</button>
            <button v-else-if="isCountCategory" type="button" class="mobile-habit-add-session" @click="setMobileTotal(0)">Reset to zero</button>
          </template>
        </section>
      </div>
    </Transition>
  </Teleport>

  <UModal
    v-else
    :open="props.open"
    :dismissible="true"
    :title="habitTitle"
    :description="modalDescription"
    :content="{ onCloseAutoFocus: handleCloseAutoFocus }"
    :ui="{ overlay: 'z-[80]', content: 'max-w-lg z-[90] border-0 ring-0 shadow-none' }"
    @update:open="emit('update:open', $event)"
  >
	    <template #content>
	      <UCard :ui="{ root: 'border-0 ring-0 shadow-none', body: 'p-5 sm:p-6 space-y-5' }">
	        <!-- Header -->
	        <div class="flex items-start justify-between gap-3 border-b border-default/60 pb-4">
	          <div class="flex items-center gap-4 min-w-0">
	            <div class="flex flex-col items-center justify-center shrink-0 self-stretch">
	              <div class="app-soft-primary-surface inline-flex h-full flex-col items-center justify-center rounded-lg font-semibold tracking-tight px-4 py-4 h-full">
	                <div class="text-lg sm:text-xl leading-none">
	                  {{ dayMonthPillLabel || '--' }}
	                </div>
	                <div v-if="props.date === today" class="mt-1 text-[10px] sm:text-[11px] font-semibold tracking-[0.18em] opacity-90 leading-none">
	                  TODAY
	                </div>
	              </div>
	            </div>
	            <div class="min-w-0">
	              <div class="flex items-center gap-2 min-w-0">
	                <h3 class="text-lg font-semibold text-default leading-tight truncate">
	                  {{ props.habit?.title || 'Habit' }}
	                </h3>
	              </div>

              <div v-if="goalSummary" class="mt-1 text-xs text-muted leading-snug truncate">
                {{ goalSummary }}
              </div>
            </div>
          </div>
          <div class="flex items-start gap-2 shrink-0">
            <UButton
              icon="i-lucide-x"
              color="neutral"
              variant="ghost"
              size="sm"
              @click="emit('update:open', false)"
            />
          </div>
        </div>
	
	        <div
            class="rounded-lg border border-transparent bg-[color:var(--habit-modal-flat-bg)] overflow-hidden shadow-none"
          >
	          <div class="grid grid-cols-1 divide-y divide-[color:var(--habit-modal-divider)]">
			            <!-- Summary -->
			            <div class="p-7 flex flex-col items-center justify-center text-center">
			              <p class="font-semibold tracking-[2px] text-md text-left">
			                <span>{{ recordedSentenceParts.pre }}</span><span class="underline underline-offset-6 decoration-dotted decoration-primary/50">{{ recordedSentenceParts.title }}</span><span>{{ recordedSentenceParts.post }}</span>
			              </p>
			            </div>

			            <!-- Entries -->
			            <div
			              :class="[
			                'p-4',
			                'flex flex-col'
			              ]"
			            >
				              <div
				                v-if="trackingMode !== 'boolean' || !isOncePerDay"
				                class="flex items-center gap-2"
				              >
				                <div class="text-xs font-semibold uppercase tracking-[0.12em] text-muted">
				                  Entries
				                </div>
				              </div>
	                  
					            <template v-if="trackingMode === 'boolean'">
			                    <div v-if="isOncePerDay" class="flex-1 flex items-center justify-center">
			                      <UCheckbox v-model="oncePerDayDone" :ui="habitTickCheckboxUi" :icon="oncePerDayIcon">
			                        <template #label>
			                          <span class="text-sm text-default font-medium leading-none">
			                            {{ oncePerDayUiLabel }}
			                          </span>
			                        </template>
			                      </UCheckbox>
			                    </div>

		                    <div v-else class="flex-1 flex items-center justify-center">
		                      <div class="w-fit space-y-2 text-md">
		                        <div
		                          v-for="idx in entryIndices"
		                          :key="idx"
		                          class="flex items-center justify-center gap-2"
		                      >
	                        <UInput
	                          v-model.number="entries[idx]"
	                          type="number"
                          inputmode="numeric"
                          class="w-fit text-right tabular-nums"
                          :style="numberInputStyle(entries[idx])"
                          :min="0"
                          :max="999"
                        />
                        <span class="text-sm text-default truncate">
                          {{ timesLabelFor(entries[idx] ?? 0) }}
                        </span>
                        <UButton
                          v-if="entryCount > 1"
                          icon="i-lucide-x"
                          color="neutral"
                          variant="ghost"
                          size="xs"
	                          @click="removeEntry(idx)"
		                        />
		                      </div>

		                        <div class="pt-2">
		                          <div class="border-t border-default/40 pt-2">
		                            <div class="flex flex-col items-center gap-2">
		                              <UButton
		                                color="neutral"
		                                variant="ghost"
	                                size="sm"
	                                :disabled="entryCount >= MAX_ENTRIES_PER_DAY"
	                                class="px-2"
	                                @click="addEntry"
	                              >
	                                + Add entry
	                              </UButton>
	                              <span v-if="entryCount >= MAX_ENTRIES_PER_DAY" class="text-xs text-muted">
	                                Max {{ MAX_ENTRIES_PER_DAY }}
	                              </span>
		                            </div>
		                          </div>
		                        </div>
		                      </div>
		                    </div>
					              </template>

				              <template v-else>
				                <div class="flex-1 flex items-center justify-center">
				                  <div class="w-fit space-y-2 text-md">
				                    <div
				                      v-for="idx in entryIndices"
			                      :key="idx"
		                      class="flex items-center justify-center gap-2"
		                    >
		                    <template v-if="isTimePartsFormat">
		                      <div class="flex items-center gap-2">
		                        <TimePartsInput
	                          v-model="entriesParts[idx]"
	                          :format="measuredFormatLower"
	                        />
	                      </div>
	                    </template>
		                    <template v-else>
		                      <UInput
		                        v-model.number="entries[idx]"
		                        type="number"
		                        :inputmode="isCountCategory ? 'numeric' : 'decimal'"
		                        class="w-fit text-right tabular-nums"
		                        :style="numberInputStyle(entries[idx])"
		                        :min="0"
		                        :max="1_000_000"
		                      />
	                      <span v-if="isCountCategory" class="text-sm text-default truncate">
	                        {{ countLabelFor(entries[idx] ?? 0) }}
	                      </span>
	                      <span v-else class="text-sm text-default truncate">{{ measuredUnit }}</span>
	                    </template>

	                    <UButton
	                      v-if="entryCount > 1"
	                      icon="i-lucide-x"
	                      color="neutral"
	                      variant="ghost"
	                      size="xs"
		                      @click="removeEntry(idx)"
			                    />
			                  </div>

				                    <div class="pt-2">
				                      <div class="border-t border-default/40 pt-2">
				                        <div class="flex flex-col items-center gap-2">
				                          <UButton
				                            v-if="trackingMode === 'measured'"
			                            color="neutral"
			                            variant="ghost"
			                            size="sm"
			                            :disabled="entryCount >= MAX_ENTRIES_PER_DAY"
			                            class="px-2"
			                            @click="addEntry"
			                          >
			                            + Add entry
			                          </UButton>
			                          <span v-if="entryCount >= MAX_ENTRIES_PER_DAY" class="text-xs text-muted">
			                            Max {{ MAX_ENTRIES_PER_DAY }}
			                          </span>
			                        </div>
			                      </div>
			                    </div>
			                  </div>
			                </div>
			              </template>
		            </div>
		          </div>
	        </div>

	        <div class="flex items-center justify-end gap-2 pt-3">
	          <UButton color="neutral" variant="outline" class="app-soft-secondary-action" :disabled="saving" @click="reset">
	            Reset
	          </UButton>
	          <UButton color="neutral" variant="outline" class="app-soft-primary-action" @click="confirm">
	            Confirm
	          </UButton>
	        </div>
      </UCard>
    </template>
  </UModal>
</template>
