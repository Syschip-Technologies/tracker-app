<script setup lang="ts">
import type { DayColor } from '~~/lib/domain/appData';
import type { HomeJournalCard as HomeJournalCardModel } from '~~/lib/domain/home';

const props = defineProps<{
  journal: HomeJournalCardModel;
  summaryDraft: string;
  saving?: boolean;
  wide?: boolean;
}>();

const emit = defineEmits<{
  'update:summaryDraft': [value: string];
  selectMood: [value: DayColor];
  saveSummary: [];
  openPhotos: [];
  openJournal: [];
  goToJournal: [];
}>();

const moodOptions: Array<{ value: DayColor; label: string; activeClass: string }> = [
  { value: 'green', label: 'Great', activeClass: 'border-transparent bg-[var(--journal-green-bg)] text-[var(--journal-green-text)]' },
  { value: 'yellow', label: 'Okay', activeClass: 'border-transparent bg-[var(--journal-yellow-bg)] text-[var(--journal-yellow-text)]' },
  { value: 'red', label: 'Challenging', activeClass: 'border-transparent bg-[var(--journal-red-bg)] text-[var(--journal-red-text)]' }
];

const statusText = computed(() => {
  if (props.saving) return 'Saving';
  if (props.journal.mediaCount > 0 && props.journal.hasJournalEntry) return 'Fully logged';
  if (props.journal.mediaCount > 0 || props.journal.hasJournalEntry || props.journal.summary.trim().length > 0) return 'Saved';
  return 'Not started';
});
</script>

<template>
  <UCard
    :ui="{
      root: 'rounded-[1.2rem] border-default/70 bg-[color-mix(in_srgb,var(--ui-bg)_90%,rgb(255_255_255_/_0.48))] shadow-sm',
      header: 'px-5 pt-5 pb-2.5 sm:px-6',
      body: 'px-5 pb-5 sm:px-6',
    }"
  >
    <template #header>
      <div class="flex items-center justify-between gap-4">
        <div class="space-y-0.5">
          <div class="text-xs font-semibold uppercase tracking-[0.18em] text-muted">Journal</div>
          <div class="text-sm text-toned">{{ journal.dateLabel }}</div>
        </div>

        <div class="flex items-center gap-2">
          <div class="rounded-full border border-default/70 bg-default/70 px-2.5 py-1 text-[11px] font-medium text-muted">
            {{ statusText }}
          </div>
          <UButton
            icon="i-lucide-arrow-up-right"
            color="neutral"
            variant="ghost"
            size="sm"
            aria-label="Open Journal"
            @click="emit('goToJournal')"
          />
        </div>
      </div>
    </template>

    <div class="space-y-4">
      <div class="flex flex-wrap items-center gap-2">
        <button
          v-for="option in moodOptions"
          :key="option.value"
          type="button"
          class="rounded-full border px-3 py-1.5 text-sm font-medium transition"
          :class="journal.color === option.value
            ? option.activeClass
            : 'border-default/80 bg-default/70 text-muted hover:border-default hover:text-default'"
          @click="emit('selectMood', option.value)"
        >
          {{ option.label }}
        </button>
      </div>

      <div
        class="grid gap-2 md:gap-3"
        :class="wide
          ? 'md:grid-cols-[auto_minmax(0,1fr)_auto_auto] md:items-center'
          : 'md:grid-cols-[auto_minmax(0,1fr)] md:items-center'"
      >
        <label class="text-sm font-medium text-default md:whitespace-nowrap" for="home-summary-input">Day Summary</label>
        <UTextarea
          id="home-summary-input"
          :model-value="summaryDraft"
          :rows="1"
          autoresize
          placeholder="What mattered today?"
          :ui="{ base: 'min-h-[3.6rem] rounded-[0.95rem] border-default/80 bg-default/65 px-4 py-2.5 text-base shadow-none' }"
          @update:model-value="emit('update:summaryDraft', String($event ?? ''))"
          @blur="emit('saveSummary')"
          @keydown.enter.meta.prevent="emit('saveSummary')"
        />
        <template v-if="wide">
          <UButton color="neutral" variant="soft" size="sm" @click="emit('openJournal')">
            {{ journal.hasJournalEntry ? 'Edit Journal' : 'Add Journal' }}
          </UButton>
          <UButton color="neutral" variant="soft" size="sm" @click="emit('openPhotos')">
            {{ journal.mediaCount > 0 ? `Photos ${journal.mediaCount}` : 'Add Photos' }}
          </UButton>
        </template>
      </div>

      <div v-if="!wide" class="flex flex-wrap items-center gap-3">
        <UButton color="neutral" variant="soft" size="sm" @click="emit('openPhotos')">
          {{ journal.mediaCount > 0 ? `Photos ${journal.mediaCount}` : 'Add Photos' }}
        </UButton>
        <UButton color="neutral" variant="soft" size="sm" @click="emit('openJournal')">
          {{ journal.hasJournalEntry ? 'Edit Journal' : 'Add Journal' }}
        </UButton>
      </div>
    </div>
  </UCard>
</template>
