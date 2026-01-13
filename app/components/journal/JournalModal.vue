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
const journalEntry = ref('');
const color = ref<DayColor>('neutral');
const suppressCloseSave = ref(false);

const hasChanges = () => {
  const entry = props.entry;
  const baseText = entry?.text ?? '';
  const baseJournal = entry?.journalEntry ?? '';
  const baseColor = entry?.color ?? 'neutral';

  return (
    summary.value !== baseText ||
    journalEntry.value !== baseJournal ||
    color.value !== baseColor
  );
};

const emitSaveIfChanged = () => {
  if (!hasChanges()) return;

  emit('save', {
    text: summary.value,
    journalEntry: journalEntry.value,
    color: color.value
  });
};

const selectColor = (value: DayColor) => {
  color.value = (color.value === value ? 'neutral' : value);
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

// Mood options mapped to journal design tokens (see main.css: --journal-*-bg/fg and --journal-*-badge)
const moodOptions: Array<{ value: DayColor; label: string }> = [
  { value: 'red', label: 'Challenging' },
  { value: 'yellow', label: 'Okay' },
  { value: 'green', label: 'Great' }
];

// Build class strings using Tailwind arbitrary values so Nuxt UI forwards them
const selectedClass = (v: DayColor) => {
  // Keep the same background on hover/focus/active to avoid Nuxt UI default white/neutral hover overlay in dark mode.
  // Use !important Tailwind utilities to ensure our bg overrides internal variant styles.
  if (v === 'neutral') {
    return [
      'bg-[var(--journal-neutral-bg)] text-[var(--journal-neutral-fg)]',
      'hover:!bg-[var(--journal-neutral-bg)] focus:!bg-[var(--journal-neutral-bg)] active:!bg-[var(--journal-neutral-bg)]',
      'hover:brightness-95'
    ].join(' ');
  }
  if (v === 'red') {
    return [
      'bg-[var(--journal-red-badge)] text-[var(--journal-red-fg)]',
      'hover:!bg-[var(--journal-red-badge)] focus:!bg-[var(--journal-red-badge)] active:!bg-[var(--journal-red-badge)]',
      'hover:brightness-95'
    ].join(' ');
  }
  if (v === 'yellow') {
    return [
      'bg-[var(--journal-yellow-badge)] text-[var(--journal-yellow-fg)]',
      'hover:!bg-[var(--journal-yellow-badge)] focus:!bg-[var(--journal-yellow-badge)] active:!bg-[var(--journal-yellow-badge)]',
      'hover:brightness-95'
    ].join(' ');
  }
  if (v === 'green') {
    return [
      'bg-[var(--journal-green-badge)] text-[var(--journal-green-fg)]',
      'hover:!bg-[var(--journal-green-badge)] focus:!bg-[var(--journal-green-badge)] active:!bg-[var(--journal-green-badge)]',
      'hover:brightness-95'
    ].join(' ');
  }
  return '';
};

const outlineClass = (v: DayColor) => {
  if (v === 'neutral') {
    return 'text-[var(--journal-neutral-fg)] ring-1 ring-inset ring-[var(--journal-neutral-bg)] bg-transparent';
  }
  if (v === 'red') return 'text-[var(--journal-red-fg)] ring-1 ring-inset ring-[var(--journal-red-badge)] bg-transparent';
  if (v === 'yellow') return 'text-[var(--journal-yellow-fg)] ring-1 ring-inset ring-[var(--journal-yellow-badge)] bg-transparent';
  if (v === 'green') return 'text-[var(--journal-green-fg)] ring-1 ring-inset ring-[var(--journal-green-badge)] bg-transparent';
  return '';
};

// Sync local state whenever entry, date, or open state changes
watch(
  [() => props.entry, () => props.dateKey, () => props.isOpen],
  ([entry, _dateKey, openNow]) => {
    if (!openNow) return;

    const entryText = entry?.text ?? '';
    if (entryText !== summary.value) {
      summary.value = entryText;
    }

    const entryJournal = entry?.journalEntry ?? '';
    if (entryJournal !== journalEntry.value) {
      journalEntry.value = entryJournal;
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
              :variant="color === option.value ? 'solid' : 'ghost'"
              color="neutral"
              size="sm"
              class="rounded-full transition-colors"
              :class="color === option.value ? selectedClass(option.value) : outlineClass(option.value)"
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

          <!-- Journal Entry -->
          <div>
            <label class="block text-sm font-medium text-default mb-2">Journal Entry</label>
            <UTextarea
              v-model="journalEntry"
              placeholder="Write your full journal entry here... You can use **markdown** for formatting."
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
