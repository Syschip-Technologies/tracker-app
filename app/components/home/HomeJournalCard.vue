<script setup lang="ts">
import type { DayColor } from '~~/lib/domain/appData';
import type { HomeJournalCard as HomeJournalCardModel } from '~~/lib/domain/home';

const props = defineProps<{
  journal: HomeJournalCardModel;
  summaryDraft: string;
  draftColor: DayColor;
  hasSavedCardState: boolean;
  isSaving: boolean;
  wide?: boolean;
}>();

const emit = defineEmits<{
  'update:summaryDraft': [value: string];
  selectMood: [value: DayColor];
  save: [];
  reset: [];
  openDetails: [];
  openPage: [];
}>();

const moodOptions: Array<{
  value: DayColor;
  label: string;
}> = [
  { value: 'green', label: 'Great' },
  { value: 'yellow', label: 'Okay' },
  { value: 'red', label: 'Challenging' }
];

const savedButtonClass = computed(() => {
  return props.isSaving
    ? 'border-default/65 bg-default/55 text-muted'
    : 'border-[color:var(--home-journal-saved-border)] bg-[color:var(--home-journal-saved-bg)] text-[var(--home-journal-saved-text)]';
});

const selectedClass = (v: DayColor) => {
  if (v === 'red') {
    return [
      'bg-[var(--journal-red-badge)] text-[var(--journal-red-fg)]',
      'hover:!bg-[var(--journal-red-badge)] focus:!bg-[var(--journal-red-badge)] active:!bg-[var(--journal-red-badge)]',
      'hover:brightness-90'
    ].join(' ');
  }
  if (v === 'yellow') {
    return [
      'bg-[var(--journal-amber-badge)] text-[var(--journal-amber-fg)]',
      'hover:!bg-[var(--journal-amber-badge)] focus:!bg-[var(--journal-amber-badge)] active:!bg-[var(--journal-amber-badge)]',
      'hover:brightness-90'
    ].join(' ');
  }
  if (v === 'green') {
    return [
      'bg-[var(--journal-green-badge)] text-[var(--journal-green-fg)]',
      'hover:!bg-[var(--journal-green-badge)] focus:!bg-[var(--journal-green-badge)] active:!bg-[var(--journal-green-badge)]',
      'hover:brightness-90'
    ].join(' ');
  }
  return '';
};

const outlineClass = (v: DayColor) => {
  if (v === 'red') return 'text-[var(--journal-red-fg)] ring-1 ring-inset ring-[var(--journal-red-badge)] bg-transparent';
  if (v === 'yellow') return 'text-[var(--journal-amber-fg)] ring-1 ring-inset ring-[var(--journal-amber-badge)] bg-transparent';
  if (v === 'green') return 'text-[var(--journal-green-fg)] ring-1 ring-inset ring-[var(--journal-green-badge)] bg-transparent';
  return '';
};

const canSaveQuickEntry = computed(() => {
  return props.summaryDraft.trim().length > 0 || props.draftColor !== 'neutral';
});

const activeMood = computed<DayColor>(() => {
  if (props.draftColor !== 'neutral') return props.draftColor;
  return props.journal.color;
});

const journalAccent = computed(() => {
  if (activeMood.value === 'red') return 'var(--journal-red-bg)';
  if (activeMood.value === 'yellow') return 'var(--journal-amber-bg)';
  if (activeMood.value === 'green') return 'var(--journal-green-bg)';
  return 'transparent';
});

const journalCardStyle = computed<Record<string, string>>(() => {
  return {
    '--home-journal-accent': journalAccent.value,
    '--home-card-accent': journalAccent.value,
    '--home-card-accent-top-strength': journalAccent.value === 'transparent' ? '0%' : '19%',
    '--home-card-accent-bottom-strength': journalAccent.value === 'transparent' ? '0%' : '10%'
  };
});

const handleMoodClick = (value: DayColor) => {
  emit('selectMood', props.draftColor === value ? 'neutral' : value);
};
</script>

<template>
  <UCard
    :style="journalCardStyle"
    :ui="{
      root: 'home-dashboard-card overflow-hidden rounded-md border border-transparent ring-0 shadow-none',
      header: 'relative px-5 py-3.5 sm:px-6',
      body: '-my-2 -mx-1'
    }"
  >
    <template #header>
      <button
        type="button"
        class="inline-flex min-h-6 items-center self-center gap-1.5 rounded-full -ml-1 px-1 py-0.5 text-left align-middle transition-colors hover:text-default/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        aria-label="Open Journal page"
        @click="emit('openPage')"
      >
        <UIcon name="i-lucide-notebook-pen" class="size-4 mr-1" />
        <h2 class="text-xs font-semibold uppercase tracking-[0.12em] text-default">Journal</h2>
      </button>
    </template>

    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-center gap-3">
        <span class="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Day Mood:</span>
        <div class="flex flex-wrap items-center justify-center gap-2">
          <UButton
            v-for="option in moodOptions"
            :key="option.value"
            color="neutral"
            :variant="draftColor === option.value ? 'solid' : 'ghost'"
            size="sm"
            class="h-9 min-w-[5.9rem] justify-center rounded-full px-4 text-xs font-semibold leading-none transition-colors"
            :class="draftColor === option.value ? selectedClass(option.value) : outlineClass(option.value)"
            @click="handleMoodClick(option.value)"
          >
            {{ option.label }}
          </UButton>
        </div>
      </div>

      <UTextarea
        id="home-summary-input"
        class="w-full"
        :model-value="summaryDraft"
        :rows="2"
        autoresize
        placeholder="What's on your mind..."
        :ui="{ base: 'home-dashboard-input w-full min-h-[3.5rem] rounded-sm px-4 py-3 text-base leading-relaxed shadow-none focus:ring-1 focus:ring-default/15' }"
        @update:model-value="emit('update:summaryDraft', String($event ?? ''))"
        @keydown.enter.meta.prevent="canSaveQuickEntry && emit('save')"
      />

      <div class="flex flex-wrap justify-end gap-2">
        <template v-if="hasSavedCardState">
          <button
            type="button"
            disabled
            class="inline-flex h-9 min-w-[6.3rem] items-center justify-center gap-2 rounded-full border px-4 text-xs font-semibold leading-none whitespace-nowrap opacity-100 sm:min-w-[6.9rem]"
            :class="savedButtonClass"
          >
            <span>{{ isSaving ? 'Saving' : 'Saved' }}</span>
            <span
              class="inline-flex size-4 items-center justify-center rounded-full"
              :class="isSaving ? 'bg-default/70 text-default' : 'bg-[color:var(--home-journal-saved-icon-bg)] text-[var(--home-journal-saved-text)]'"
              aria-hidden="true"
            >
              <UIcon v-if="isSaving" name="i-lucide-loader-circle" class="size-3 animate-spin" />
              <UIcon v-else name="i-lucide-check" class="size-3" />
            </span>
          </button>

          <UButton
            color="neutral"
            variant="ghost"
            size="sm"
            class="home-secondary-action inline-flex h-9 min-w-[6.3rem] items-center justify-center rounded-full px-4 text-xs font-semibold leading-none whitespace-nowrap sm:min-w-[6.9rem]"
            icon="i-lucide-rotate-ccw"
            :disabled="isSaving"
            @click="emit('reset')"
          >
            Reset
          </UButton>
        </template>

        <UButton
          v-else
          color="neutral"
          variant="outline"
          size="sm"
          class="app-soft-primary-action home-primary-action inline-flex h-9 min-w-[6.3rem] items-center justify-center gap-2 rounded-full px-4 text-xs font-semibold leading-none whitespace-nowrap sm:min-w-[6.9rem]"
          :disabled="isSaving || !canSaveQuickEntry"
          @click="emit('save')"
        >
          <span>{{ isSaving ? 'Saving' : 'Save' }}</span>
          <UIcon v-if="isSaving" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
        </UButton>

        <UButton
          color="neutral"
          variant="ghost"
          size="sm"
          class="home-secondary-action inline-flex h-9 min-w-[6.3rem] items-center justify-center rounded-full px-4 text-xs font-semibold leading-none whitespace-nowrap sm:min-w-[6.9rem]"
          trailing-icon="i-lucide-arrow-up-right"
          :disabled="isSaving"
          @click="emit('openDetails')"
        >
          Add Details
        </UButton>
      </div>

      <div
        v-if="journal.mediaCount > 0 || journal.hasJournalEntry"
        class="flex flex-wrap items-center justify-center gap-2"
      >
        <span
          v-if="journal.mediaCount > 0"
          class="inline-flex items-center gap-1 rounded-full border border-default/60 bg-default/45 px-2.5 py-1 text-[11px] text-muted"
        >
          <UIcon name="i-lucide-image" class="size-3.5" />
          {{ journal.mediaCount }}
        </span>
        <span
          v-if="journal.hasJournalEntry"
          class="inline-flex items-center rounded-full border border-default/60 bg-default/45 px-2.5 py-1 text-[11px] text-muted"
        >
          Long entry
        </span>
      </div>
    </div>
  </UCard>
</template>
