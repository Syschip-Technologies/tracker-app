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

const moodOptions: Array<{ value: DayColor; label: string; icon: string; activeClass: string }> = [
  { value: 'green', label: 'Great', icon: '✦', activeClass: 'border-transparent bg-[var(--journal-green-bg)] text-[var(--journal-green-text)]' },
  { value: 'yellow', label: 'Okay', icon: '◐', activeClass: 'border-transparent bg-[var(--journal-yellow-bg)] text-[var(--journal-yellow-text)]' },
  { value: 'red', label: 'Challenging', icon: '◈', activeClass: 'border-transparent bg-[var(--journal-red-bg)] text-[var(--journal-red-text)]' }
];

const statusText = computed(() => {
  if (props.saving) return 'Saving';
  if (props.journal.mediaCount > 0 && props.journal.hasJournalEntry) return 'Fully logged';
  if (props.journal.mediaCount > 0 || props.journal.hasJournalEntry || props.journal.summary.trim().length > 0) return 'Saved';
  return 'Not started';
});

const actionButtons = computed(() => ([
  {
    key: 'journal',
    label: props.journal.hasJournalEntry ? 'Edit Journal' : 'Add Journal',
    onClick: () => emit('openJournal')
  },
  {
    key: 'photos',
    label: props.journal.mediaCount > 0 ? `Photos ${props.journal.mediaCount}` : 'Add Photos',
    onClick: () => emit('openPhotos')
  }
]));
</script>

<template>
  <UCard
    :ui="{
      root: 'overflow-hidden rounded-[0.95rem] border-default/55 bg-[color-mix(in_srgb,var(--ui-bg)_94%,rgb(255_255_255_/_0.52))] shadow-[0_1px_0_rgb(255_255_255_/_0.45)]',
      header: 'border-b border-default/60 px-5 py-4 sm:px-6',
      body: 'px-5 py-4 sm:px-6',
    }"
  >
    <template #header>
      <div class="flex items-center justify-between gap-4">
        <div class="space-y-1">
          <div class="text-xs font-semibold uppercase tracking-[0.18em] text-muted">Journal</div>
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-toned">
            <span>{{ journal.dateLabel }}</span>
            <span class="hidden h-3 w-px bg-default/60 sm:block" />
            <span
              class="text-[11px] font-semibold uppercase tracking-[0.14em]"
              :class="statusText === 'Not started' ? 'text-muted/70' : statusText === 'Fully logged' ? 'text-[var(--journal-green-text)]' : 'text-muted'"
            >{{ statusText }}</span>
          </div>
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

    <div class="space-y-4">
      <div class="flex flex-wrap items-center gap-2">
        <button
          v-for="option in moodOptions"
          :key="option.value"
          type="button"
          class="flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition"
          :class="journal.color === option.value
            ? option.activeClass
            : 'border-default/80 bg-default/70 text-muted hover:border-default hover:text-default'"
          @click="emit('selectMood', option.value)"
        >
          <span class="text-[10px] leading-none opacity-80">{{ option.icon }}</span>
          {{ option.label }}
        </button>
      </div>

      <div
        class="grid gap-3"
        :class="wide
          ? 'lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end'
          : ''"
      >
        <div class="space-y-2">
          <label class="text-xs font-semibold uppercase tracking-[0.16em] text-muted" for="home-summary-input">Day Summary</label>
          <UTextarea
            id="home-summary-input"
            :model-value="summaryDraft"
            :rows="1"
            autoresize
            placeholder="What mattered today?"
            :ui="{ base: 'min-h-[3.35rem] rounded-[0.8rem] border-default/70 bg-default/55 px-4 py-2.5 text-base shadow-none' }"
            @update:model-value="emit('update:summaryDraft', String($event ?? ''))"
            @blur="emit('saveSummary')"
            @keydown.enter.meta.prevent="emit('saveSummary')"
          />
        </div>

        <div
          v-if="wide"
          class="flex flex-wrap gap-2"
          :class="'lg:flex-col lg:items-stretch'"
        >
          <UButton
            v-for="action in actionButtons"
            :key="action.key"
            color="neutral"
            variant="soft"
            size="sm"
            class="justify-center"
            @click="action.onClick"
          >
            {{ action.label }}
          </UButton>
        </div>
      </div>

      <div v-if="wide" class="flex items-center justify-end">
        <div class="text-[11px] uppercase tracking-[0.16em] text-muted">Quick capture</div>
      </div>

      <div v-else class="flex items-center justify-between gap-3 border-t border-default/55 pt-3">
        <div class="text-[11px] uppercase tracking-[0.16em] text-muted">Quick capture</div>
        <div class="flex items-center gap-2">
          <UButton color="neutral" variant="soft" size="sm" @click="emit('openJournal')">
            {{ actionButtons[0]?.label }}
          </UButton>
          <UButton color="neutral" variant="soft" size="sm" @click="emit('openPhotos')">
            {{ actionButtons[1]?.label }}
          </UButton>
        </div>
      </div>
    </div>
  </UCard>
</template>
