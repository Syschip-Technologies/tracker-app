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

const moodOptions: Array<{
  value: DayColor;
  label: string;
  bg: string;
  text: string;
}> = [
  { value: 'green',  label: 'Great',       bg: 'bg-[var(--journal-green-bg)]',  text: 'text-[var(--journal-green-text)]' },
  { value: 'yellow', label: 'Okay',        bg: 'bg-[var(--journal-yellow-bg)]', text: 'text-[var(--journal-yellow-text)]' },
  { value: 'red',    label: 'Challenging', bg: 'bg-[var(--journal-red-bg)]',    text: 'text-[var(--journal-red-text)]' },
];

const saveStatus = computed(() => {
  if (props.saving) return { label: 'Saving…', cls: 'text-muted' };
  if (props.journal.hasJournalEntry && props.journal.mediaCount > 0) return { label: 'Fully logged', cls: 'text-[var(--journal-green-text)]' };
  if (props.journal.hasJournalEntry || props.journal.mediaCount > 0 || props.journal.summary.trim()) return { label: 'Saved', cls: 'text-muted' };
  return null;
});

const photosLabel = computed(() => props.journal.mediaCount > 0 ? `Photos · ${props.journal.mediaCount}` : 'Photos');
const journalLabel = computed(() => props.journal.hasJournalEntry ? 'Edit journal' : 'Journal');
</script>

<template>
  <UCard
    :ui="{
      root: 'overflow-hidden rounded-[0.95rem] border-default/55 bg-[color-mix(in_srgb,var(--ui-bg)_94%,rgb(255_255_255_/_0.5))] shadow-[0_1px_0_rgb(255_255_255_/_0.42)]',
      header: 'border-b border-default/50 px-5 py-3.5 sm:px-6',
      body: 'px-5 py-4 sm:px-6',
    }"
  >
    <template #header>
      <div class="flex items-center justify-between gap-4">
        <div class="text-sm">
          <span class="font-semibold text-default">{{ journal.weekdayLabel }}</span>
          <span class="text-toned">, {{ journal.dateLabel.slice(journal.dateLabel.indexOf(',') + 2) }}</span>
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
    </template>

    <div class="space-y-3.5">
      <!-- Mood selector: 3 equal buttons -->
      <div class="grid grid-cols-3 gap-1.5">
        <button
          v-for="option in moodOptions"
          :key="option.value"
          type="button"
          class="rounded-xl border py-2.5 text-sm font-semibold transition-all duration-150"
          :class="journal.color === option.value
            ? [option.bg, option.text, 'border-transparent shadow-sm']
            : 'border-default bg-default/60 text-toned hover:bg-default/90 hover:text-default'"
          @click="emit('selectMood', option.value)"
        >
          {{ option.label }}
        </button>
      </div>

      <!-- Summary textarea — wide mode gets side-by-side action buttons -->
      <div
        class="grid gap-2"
        :class="wide ? 'lg:grid-cols-[1fr_auto] lg:items-end' : ''"
      >
        <UTextarea
          id="home-summary-input"
          :model-value="summaryDraft"
          :rows="1"
          autoresize
          placeholder="What mattered today?"
          :ui="{ base: 'min-h-[3.4rem] rounded-xl border-default/60 bg-default/40 px-4 py-3 text-base leading-relaxed shadow-none focus:border-default/80' }"
          @update:model-value="emit('update:summaryDraft', String($event ?? ''))"
          @blur="emit('saveSummary')"
          @keydown.enter.meta.prevent="emit('saveSummary')"
        />
        <div v-if="wide" class="flex flex-col gap-1.5">
          <UButton color="neutral" variant="soft" size="sm" class="justify-center" @click="emit('openJournal')">
            {{ journalLabel }}
          </UButton>
          <UButton color="neutral" variant="soft" size="sm" class="justify-center" @click="emit('openPhotos')">
            {{ photosLabel }}
          </UButton>
        </div>
      </div>

      <!-- Footer: icon buttons (narrow) + status -->
      <div class="flex items-center justify-between gap-3">
        <div v-if="!wide" class="flex items-center gap-0.5">
          <button
            type="button"
            class="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-muted transition hover:bg-default/60 hover:text-default"
            @click="emit('openJournal')"
          >
            <UIcon name="i-lucide-notebook-pen" class="size-3.5 shrink-0" />
            {{ journalLabel }}
          </button>
          <button
            type="button"
            class="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-muted transition hover:bg-default/60 hover:text-default"
            @click="emit('openPhotos')"
          >
            <UIcon name="i-lucide-image" class="size-3.5 shrink-0" />
            {{ photosLabel }}
          </button>
        </div>
        <div v-else class="flex-1" />
        <span v-if="saveStatus" class="text-[11px] tracking-wide" :class="saveStatus.cls">
          {{ saveStatus.label }}
        </span>
      </div>
    </div>
  </UCard>
</template>
