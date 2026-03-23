<script setup lang="ts">
import type { DayColor } from '~~/lib/domain/appData';
import type { HomeJournalCard as HomeJournalCardModel } from '~~/lib/domain/home';

const props = defineProps<{
  journal: HomeJournalCardModel;
  summaryDraft: string;
  draftColor: DayColor;
  saveState: 'saved' | 'unsaved' | 'saving' | null;
  wide?: boolean;
}>();

const emit = defineEmits<{
  'update:summaryDraft': [value: string];
  selectMood: [value: DayColor];
  save: [];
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

const saveStatus = computed(() => {
  if (!props.saveState) return null;
  if (props.saveState === 'saving') {
    return {
      label: 'Saving',
      chipClass: 'border-default/60 bg-default/65 text-muted'
    };
  }

  if (props.saveState === 'unsaved') {
    return {
      label: 'Unsaved',
      chipClass:
        'border-[color:color-mix(in_srgb,var(--journal-yellow-text)_22%,transparent)] bg-[color:color-mix(in_srgb,var(--journal-yellow-bg)_70%,var(--ui-bg))] text-[var(--journal-yellow-text)]'
    };
  }

  return {
    label: 'Saved',
    chipClass:
      'border-[color:color-mix(in_srgb,var(--journal-green-text)_20%,transparent)] bg-[color:color-mix(in_srgb,var(--journal-green-bg)_76%,var(--ui-bg))] text-[var(--journal-green-text)]'
  };
});

const selectedClass = (v: DayColor) => {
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
  if (v === 'red') return 'text-[var(--journal-red-fg)] ring-1 ring-inset ring-[var(--journal-red-badge)] bg-transparent';
  if (v === 'yellow') return 'text-[var(--journal-yellow-fg)] ring-1 ring-inset ring-[var(--journal-yellow-badge)] bg-transparent';
  if (v === 'green') return 'text-[var(--journal-green-fg)] ring-1 ring-inset ring-[var(--journal-green-badge)] bg-transparent';
  return '';
};

const canSaveQuickEntry = computed(() => {
  return props.summaryDraft.trim().length > 0 || props.draftColor !== 'neutral';
});
</script>

<template>
  <UCard
    :ui="{
      root: 'overflow-hidden rounded-[1rem] border border-[color:color-mix(in_srgb,var(--ui-border)_70%,transparent)] bg-[color:color-mix(in_srgb,var(--ui-bg)_90%,var(--ui-bg-muted))] shadow-[0_8px_18px_rgb(15_23_42_/_0.04)] ring-1 ring-[color:color-mix(in_srgb,var(--ui-border)_28%,transparent)]',
      header: 'relative px-5 py-3.5 sm:px-6 after:pointer-events-none after:absolute after:inset-x-5 after:bottom-0 after:h-px after:bg-gradient-to-r after:from-transparent after:via-default/75 after:to-transparent sm:after:inset-x-6',
      body: 'px-5 py-5 sm:px-6'
    }"
  >
    <template #header>
      <div class="flex items-center justify-between gap-4">
        <div class="flex items-center gap-1.5">
          <UIcon name="i-lucide-notebook-pen" class="size-4 text-primary" />
          <h2 class="text-xs font-semibold uppercase tracking-[0.12em] text-default">Journal</h2>
          <UButton
            icon="i-lucide-arrow-up-right"
            color="neutral"
            variant="ghost"
            size="xs"
            aria-label="Open Journal page"
            @click="emit('openPage')"
          />
        </div>
        <span
          v-if="saveStatus"
          class="inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-medium tracking-wide"
          :class="saveStatus.chipClass"
        >
          {{ saveStatus.label }}
        </span>
      </div>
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
            @click="emit('selectMood', option.value)"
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
        placeholder="What mattered today?"
        :ui="{ base: 'w-full min-h-[3.5rem] rounded-[0.95rem] border-default/60 bg-default/35 px-4 py-3 text-base leading-relaxed shadow-none focus:border-default/80' }"
        @update:model-value="emit('update:summaryDraft', String($event ?? ''))"
        @keydown.enter.meta.prevent="canSaveQuickEntry && emit('save')"
      />

      <div class="flex justify-end gap-2">
        <UButton
          color="primary"
          variant="solid"
          size="sm"
          class="inline-flex h-9 w-[6.3rem] items-center justify-center rounded-full px-4 text-xs font-semibold leading-none whitespace-nowrap sm:w-[6.9rem]"
          :disabled="saveState === 'saving' || !canSaveQuickEntry"
          @click="emit('save')"
        >
          Save
        </UButton>
        <UButton
          color="neutral"
          variant="soft"
          size="sm"
          class="inline-flex h-9 w-[6.3rem] items-center justify-center rounded-full px-4 text-xs font-semibold leading-none whitespace-nowrap sm:w-[6.9rem]"
          trailing-icon="i-lucide-arrow-up-right"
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
