<script setup lang="ts">
import type { DayEntry, DayColor } from '../../../lib/domain/appData';

const props = defineProps<{
  isOpen: boolean;
  dateKey: string;
  entry?: DayEntry;
}>();

const emit = defineEmits<{
  'update:isOpen': [value: boolean];
  close: [];
  save: [patch: Partial<DayEntry>];
}>();

// Local state for entry data
const summary = ref('');
const diaryEntry = ref('');
const color = ref<DayColor>('neutral');
const suppressCloseSave = ref(false);

const hasChanges = () => {
  const entry = props.entry;
  const baseText = entry?.text ?? '';
  const baseDiary = entry?.diaryEntry ?? '';
  const baseColor = entry?.color ?? 'neutral';

  return (
    summary.value !== baseText ||
    diaryEntry.value !== baseDiary ||
    color.value !== baseColor
  );
};

const emitSaveIfChanged = () => {
  if (!hasChanges()) return;

  emit('save', {
    text: summary.value,
    diaryEntry: diaryEntry.value,
    color: color.value
  });
};

const selectColor = (value: DayColor) => {
  color.value = value;
};

// Local state for modal open/close
const open = computed({
  get: () => props.isOpen,
  set: (value) => {
    emit('update:isOpen', value);
  }
});

// Parse date for display
const dateInfo = computed(() => {
  const [year, month, day] = props.dateKey.split('-').map(v => parseInt(v, 10));
  const dateObj = new Date(year ?? 2024, (month ?? 1) - 1, day ?? 1);
  return {
    weekday: dateObj.toLocaleDateString('en-US', { weekday: 'long' }),
    monthName: dateObj.toLocaleDateString('en-US', { month: 'long' }),
    dayNum: day,
    year
  };
});

// Mood options mapped to diary design tokens (see main.css: --diary-*-bg/fg and --diary-*-badge)
const moodOptions: Array<{ value: DayColor; label: string }> = [
  { value: 'red', label: 'Challenging' },
  { value: 'yellow', label: 'Okay' },
  { value: 'green', label: 'Great' }
];

const tokenMap: Record<Exclude<DayColor, 'neutral'>, { bg: string; fg: string }> = {
  red: { bg: 'var(--diary-red-badge)', fg: 'var(--diary-red-fg)' },
  yellow: { bg: 'var(--diary-yellow-badge)', fg: 'var(--diary-yellow-fg)' },
  green: { bg: 'var(--diary-green-badge)', fg: 'var(--diary-green-fg)' }
} as const;

function selectedStyle(v: DayColor) {
  if (v === 'neutral') {
    return { backgroundColor: 'var(--diary-neutral-bg)', color: 'var(--diary-neutral-fg)' } as const;
  }
  const t = tokenMap[v];
  return { backgroundColor: t.bg, color: t.fg } as const;
}

function outlineStyle(v: DayColor) {
  if (v === 'neutral') {
    return { color: 'var(--diary-neutral-fg)', '--tw-ring-color': 'var(--diary-neutral-bg)' } as any;
  }
  const t = tokenMap[v];
  return { color: t.fg, '--tw-ring-color': t.bg } as any;
}

// Sync local state whenever entry, date, or open state changes
watch(
  [() => props.entry, () => props.dateKey, () => props.isOpen],
  ([entry, _dateKey, openNow]) => {
    if (!openNow) return;

    const entryText = entry?.text ?? '';
    if (entryText !== summary.value) {
      summary.value = entryText;
    }

    const entryDiary = entry?.diaryEntry ?? '';
    if (entryDiary !== diaryEntry.value) {
      diaryEntry.value = entryDiary;
    }

    const entryColor = entry?.color ?? 'neutral';
    if (entryColor !== color.value) {
      color.value = entryColor;
    }
  },
  { immediate: true }
);

const handleClose = () => {
  emitSaveIfChanged();
  emit('update:isOpen', false);
  emit('close');
};

watch(
  () => props.isOpen,
  (isOpen, wasOpen) => {
    if (isOpen) {
      suppressCloseSave.value = false;
      return;
    }

    if (wasOpen && !suppressCloseSave.value) {
      emitSaveIfChanged();
    }

    suppressCloseSave.value = false;
  }
);
</script>

<template>
  <UModal v-model:open="open">
    <template #content>
      <UCard>
        <!-- Date Preview Section -->
        <div class="pb-4 border-b border-default">
          <div class="flex items-center gap-4">
            <div class="flex items-center justify-center w-16 h-16 rounded-full bg-primary text-white text-2xl font-bold">
              {{ dateInfo.dayNum }}
            </div>
            <div>
              <h3 class="text-xl font-semibold text-default">{{ dateInfo.weekday }}</h3>
              <p class="text-sm text-muted">{{ dateInfo.monthName }} {{ dateInfo.dayNum }}, {{ dateInfo.year }}</p>
            </div>
          </div>
        </div>

        <!-- Mood Selector -->
        <div class="py-4 border-b border-default">
          <label class="block text-sm font-medium text-default mb-2">Day Mood</label>
          <div class="flex gap-2">
            <UButton
              v-for="option in moodOptions"
              :key="option.value"
              :variant="color === option.value ? 'solid' : 'outline'"
              color="neutral"
              size="sm"
              class="rounded-full"
              :style="color === option.value ? selectedStyle(option.value) : outlineStyle(option.value)"
              @click="selectColor(option.value)"
            >
              {{ option.label }}
            </UButton>
          </div>
        </div>

        <!-- Content Section -->
        <div class="pt-4 space-y-4">
          <!-- Day Summary -->
          <div>
            <label class="block text-sm font-medium text-default mb-2">Day Summary</label>
            <UTextarea
              v-model="summary"
              placeholder="How was your day in a few words..."
              :rows="3"
              autoresize
              autofocus
              class="w-full"
            />
          </div>

          <!-- Diary Entry -->
          <div>
            <label class="block text-sm font-medium text-default mb-2">Diary Entry</label>
            <UTextarea
              v-model="diaryEntry"
              placeholder="Write your full diary entry here... You can use **markdown** for formatting."
              :rows="10"
              autoresize
              class="w-full"
            />
          </div>
        </div>

        <template #footer>
          <div class="flex justify-end">
            <UButton color="primary" @click="handleClose">
              Done
            </UButton>
          </div>
        </template>
      </UCard>
    </template>
  </UModal>
</template>
