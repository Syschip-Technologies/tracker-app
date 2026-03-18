<script setup lang="ts">
import type { DayColor } from '~~/lib/domain/appData';
import type { HomeJournalCard as HomeJournalCardModel } from '~~/lib/domain/home';

const props = defineProps<{
  journal: HomeJournalCardModel;
  summaryDraft: string;
  draftColor: DayColor;
  saveState: 'saved' | 'unsaved' | 'saving';
  wide?: boolean;
}>();

const emit = defineEmits<{
  'update:summaryDraft': [value: string];
  selectMood: [value: DayColor];
  save: [];
  openDetails: [];
}>();

const moodOptions: Array<{
  value: DayColor;
  label: string;
  bg: string;
  text: string;
}> = [
  { value: 'green', label: 'Great', bg: 'bg-[var(--journal-green-bg)]', text: 'text-[var(--journal-green-text)]' },
  { value: 'yellow', label: 'Okay', bg: 'bg-[var(--journal-yellow-bg)]', text: 'text-[var(--journal-yellow-text)]' },
  { value: 'red', label: 'Challenging', bg: 'bg-[var(--journal-red-bg)]', text: 'text-[var(--journal-red-text)]' }
];

const saveStatus = computed(() => {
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
</script>

<template>
  <UCard
    :ui="{
      root: 'overflow-hidden rounded-[0.95rem] border-default/55 bg-[color-mix(in_srgb,var(--ui-bg)_94%,rgb(255_255_255_/_0.5))] shadow-[0_1px_0_rgb(255_255_255_/_0.42)]',
      header: 'border-b border-default/50 px-5 py-3.5 sm:px-6',
      body: 'px-5 py-4 sm:px-6'
    }"
  >
    <template #header>
      <div class="flex items-center justify-between gap-4">
        <h2 class="text-sm font-semibold tracking-wide text-default">Journal</h2>
        <span class="inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-medium tracking-wide" :class="saveStatus.chipClass">
          {{ saveStatus.label }}
        </span>
      </div>
    </template>

    <div class="space-y-4">
      <div class="flex justify-center">
        <div class="grid w-full max-w-[24rem] grid-cols-3 gap-2">
          <button
            v-for="option in moodOptions"
            :key="option.value"
            type="button"
            class="rounded-[0.9rem] border px-2 py-2.5 text-sm font-semibold transition-all duration-150"
            :class="draftColor === option.value
              ? [option.bg, option.text, 'border-transparent shadow-sm']
              : 'border-default bg-default/65 text-toned hover:bg-default/90 hover:text-default'"
            @click="emit('selectMood', option.value)"
          >
            {{ option.label }}
          </button>
        </div>
      </div>

      <div
        class="grid gap-3"
        :class="wide ? 'lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end' : ''"
      >
        <UTextarea
          id="home-summary-input"
          :model-value="summaryDraft"
          :rows="1"
          autoresize
          placeholder="What mattered today?"
          :ui="{ base: 'min-h-[3.55rem] rounded-[0.95rem] border-default/60 bg-default/35 px-4 py-3 text-base leading-relaxed shadow-none focus:border-default/80' }"
          @update:model-value="emit('update:summaryDraft', String($event ?? ''))"
          @keydown.enter.meta.prevent="emit('save')"
        />

        <div v-if="wide" class="flex flex-col gap-2">
          <UButton
            color="primary"
            variant="solid"
            size="sm"
            class="justify-center"
            :disabled="saveState === 'saving'"
            @click="emit('save')"
          >
            Enter
          </UButton>
          <UButton
            color="neutral"
            variant="ghost"
            size="sm"
            class="justify-center"
            trailing-icon="i-lucide-arrow-up-right"
            @click="emit('openDetails')"
          >
            Add Details
          </UButton>
        </div>
      </div>

      <div class="flex items-center justify-between gap-3">
        <div class="flex items-center gap-2">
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

        <div v-if="!wide" class="flex items-center gap-2">
          <UButton
            color="primary"
            variant="solid"
            size="sm"
            :disabled="saveState === 'saving'"
            @click="emit('save')"
          >
            Enter
          </UButton>
          <UButton
            color="neutral"
            variant="ghost"
            size="sm"
            trailing-icon="i-lucide-arrow-up-right"
            @click="emit('openDetails')"
          >
            Add Details
          </UButton>
        </div>
      </div>
    </div>
  </UCard>
</template>
