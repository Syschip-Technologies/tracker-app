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
    ? 'home-dashboard-pill bg-[var(--home-panel-secondary-bg)] text-[var(--home-panel-secondary-text)]'
    : 'home-dashboard-pill bg-[color:color-mix(in_srgb,var(--home-panel-green)_18%,var(--home-panel-secondary-bg))] text-[color:color-mix(in_srgb,var(--home-panel-green)_70%,white)]';
});

const selectedClass = (v: DayColor) => {
  if (v === 'red') {
    return [
      'bg-[color:color-mix(in_srgb,var(--home-panel-red)_78%,black)] text-white',
      'hover:!bg-[color:color-mix(in_srgb,var(--home-panel-red)_88%,black)] focus:!bg-[color:color-mix(in_srgb,var(--home-panel-red)_88%,black)] active:!bg-[color:color-mix(in_srgb,var(--home-panel-red)_88%,black)]',
      'hover:brightness-90'
    ].join(' ');
  }
  if (v === 'yellow') {
    return [
      'bg-[color:color-mix(in_srgb,var(--home-panel-orange)_82%,black)] text-white',
      'hover:!bg-[color:color-mix(in_srgb,var(--home-panel-orange)_90%,black)] focus:!bg-[color:color-mix(in_srgb,var(--home-panel-orange)_90%,black)] active:!bg-[color:color-mix(in_srgb,var(--home-panel-orange)_90%,black)]',
      'hover:brightness-90'
    ].join(' ');
  }
  if (v === 'green') {
    return [
      'bg-[color:color-mix(in_srgb,var(--home-panel-green)_78%,black)] text-white',
      'hover:!bg-[color:color-mix(in_srgb,var(--home-panel-green)_88%,black)] focus:!bg-[color:color-mix(in_srgb,var(--home-panel-green)_88%,black)] active:!bg-[color:color-mix(in_srgb,var(--home-panel-green)_88%,black)]',
      'hover:brightness-90'
    ].join(' ');
  }
  return '';
};

const outlineClass = (v: DayColor) => {
  if (v === 'red') return 'bg-[var(--home-panel-secondary-bg)] text-[color:color-mix(in_srgb,var(--home-panel-red)_88%,white)]';
  if (v === 'yellow') return 'bg-[var(--home-panel-secondary-bg)] text-[color:color-mix(in_srgb,var(--home-panel-orange)_88%,white)]';
  if (v === 'green') return 'bg-[var(--home-panel-secondary-bg)] text-[color:color-mix(in_srgb,var(--home-panel-green)_88%,white)]';
  return '';
};

const canSaveQuickEntry = computed(() => {
  return props.summaryDraft.trim().length > 0 || props.draftColor !== 'neutral';
});

const journalCardStyle = computed<Record<string, string>>(() => {
  return {
    '--home-card-accent': 'transparent'
  };
});
</script>

<template>
  <UCard
    :style="journalCardStyle"
    :ui="{
      root: 'home-dashboard-card overflow-hidden rounded-[0.8rem] border border-transparent ring-0 shadow-none',
      header: 'px-5 py-3.5 sm:px-6',
      body: '-my-2 -mx-1'
    }"
  >
    <template #header>
      <div class="flex items-center gap-1.5">
        <UIcon name="i-lucide-notebook-pen" class="size-4 mr-1" />
        <h2 class="text-xs font-semibold uppercase tracking-[0.12em] text-default">Journal</h2>
        <UButton
          icon="i-lucide-arrow-up-right"
          color="neutral"
          variant="ghost"
          size="xs"
          class="home-dashboard-secondary-button rounded-full"
          aria-label="Open Journal page"
          @click="emit('openPage')"
        />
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
            class="home-dashboard-pill h-9 min-w-[5.9rem] justify-center rounded-full px-4 text-xs font-semibold leading-none transition-colors"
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
        :ui="{ base: 'home-dashboard-input w-full min-h-[3.5rem] rounded-[0.8rem] px-4 py-3 text-base leading-relaxed shadow-none focus:ring-1 focus:ring-[color:color-mix(in_srgb,var(--home-panel-primary)_42%,transparent)]' }"
        @update:model-value="emit('update:summaryDraft', String($event ?? ''))"
        @keydown.enter.meta.prevent="canSaveQuickEntry && emit('save')"
      />

      <div class="flex flex-wrap justify-end gap-2">
        <template v-if="hasSavedCardState">
          <button
            type="button"
            disabled
            class="inline-flex h-9 min-w-[6.3rem] items-center justify-center gap-2 rounded-full px-4 text-xs font-semibold leading-none whitespace-nowrap opacity-100 sm:min-w-[6.9rem]"
            :class="savedButtonClass"
          >
            <span>{{ isSaving ? 'Saving' : 'Saved' }}</span>
            <span
              class="inline-flex size-4 items-center justify-center rounded-full"
              :class="isSaving ? 'bg-default/70 text-default' : 'bg-[color:color-mix(in_srgb,var(--home-panel-green)_24%,transparent)] text-[color:color-mix(in_srgb,var(--home-panel-green)_75%,white)]'"
              aria-hidden="true"
            >
              <UIcon v-if="isSaving" name="i-lucide-loader-circle" class="size-3 animate-spin" />
              <UIcon v-else name="i-lucide-check" class="size-3" />
            </span>
          </button>

          <UButton
            color="neutral"
            variant="soft"
            size="sm"
            class="home-dashboard-secondary-button inline-flex h-9 min-w-[6.3rem] items-center justify-center rounded-full px-4 text-xs font-semibold leading-none whitespace-nowrap sm:min-w-[6.9rem]"
            icon="i-lucide-rotate-ccw"
            :disabled="isSaving"
            @click="emit('reset')"
          >
            Reset
          </UButton>
        </template>

        <UButton
          v-else
          color="primary"
          variant="solid"
          size="sm"
          class="home-dashboard-primary-button inline-flex h-9 min-w-[6.3rem] items-center justify-center gap-2 rounded-full px-4 text-xs font-semibold leading-none whitespace-nowrap sm:min-w-[6.9rem]"
          :disabled="isSaving || !canSaveQuickEntry"
          @click="emit('save')"
        >
          <span>{{ isSaving ? 'Saving' : 'Save' }}</span>
          <UIcon v-if="isSaving" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
        </UButton>

        <UButton
          color="neutral"
          variant="soft"
          size="sm"
          class="home-dashboard-secondary-button inline-flex h-9 min-w-[6.3rem] items-center justify-center rounded-full px-4 text-xs font-semibold leading-none whitespace-nowrap sm:min-w-[6.9rem]"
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
          class="home-dashboard-pill inline-flex items-center gap-1 rounded-full bg-[var(--home-panel-secondary-bg)] px-2.5 py-1 text-[11px] text-muted"
        >
          <UIcon name="i-lucide-image" class="size-3.5" />
          {{ journal.mediaCount }}
        </span>
        <span
          v-if="journal.hasJournalEntry"
          class="home-dashboard-pill inline-flex items-center rounded-full bg-[var(--home-panel-secondary-bg)] px-2.5 py-1 text-[11px] text-muted"
        >
          Long entry
        </span>
      </div>
    </div>
  </UCard>
</template>
