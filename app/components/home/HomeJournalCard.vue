<script setup lang="ts">
import type { HomeJournalCard as HomeJournalCardModel } from '~~/lib/domain/home';
import type { JournalStatusSelections, JournalStatusSeries } from '~~/lib/domain/journal';
import { deriveLegacyColorFromStatusSelections, findJournalStatusOption } from '~~/lib/domain/journal';
import { journalOutlineStyle, journalSelectedStyle } from '~~/app/utils/journalUi';

const props = defineProps<{
  journal: HomeJournalCardModel;
  summaryDraft: string;
  draftStatusSelections: JournalStatusSelections;
  visibleStatusSeries: JournalStatusSeries[];
  hiddenStatusSeriesCount: number;
  hasSavedCardState: boolean;
  isSaving: boolean;
  wide?: boolean;
}>();

const emit = defineEmits<{
  'update:summaryDraft': [value: string];
  selectStatus: [seriesId: string, optionId: string | null];
  save: [];
  reset: [];
  openDetails: [];
  openPage: [];
}>();

const { tintJournalCards } = useUserPreferences();

const savedButtonClass = computed(() => {
  return props.isSaving
    ? 'border-default/65 bg-default/55 text-muted'
    : 'border-[color:var(--home-journal-saved-border)] bg-[color:var(--home-journal-saved-bg)] text-[var(--home-journal-saved-text)]';
});

const canSaveQuickEntry = computed(() => {
  return props.summaryDraft.trim().length > 0 || Object.keys(props.draftStatusSelections).length > 0;
});

const activeMoodColor = computed(() => deriveLegacyColorFromStatusSelections(props.draftStatusSelections));

const journalAccent = computed(() => {
  if (!tintJournalCards.value) return 'transparent';
  if (activeMoodColor.value === 'red') return 'var(--journal-red-bg)';
  if (activeMoodColor.value === 'yellow') return 'var(--journal-amber-bg)';
  if (activeMoodColor.value === 'green') return 'var(--journal-green-bg)';
  return 'transparent';
});

const journalCardStyle = computed<Record<string, string>>(() => {
  return {
    '--home-journal-accent': journalAccent.value,
    '--home-card-accent': journalAccent.value,
    '--home-card-accent-top-strength': journalAccent.value === 'transparent' ? '0%' : '16%',
    '--home-card-accent-bottom-strength': journalAccent.value === 'transparent' ? '0%' : '9%'
  };
});

const selectedLabelForSeries = (series: JournalStatusSeries) => {
  const option = findJournalStatusOption(props.visibleStatusSeries, series.id, props.draftStatusSelections[series.id]);
  return option?.label ?? 'Unset';
};

const handleStatusClick = (seriesId: string, optionId: string) => {
  emit('selectStatus', seriesId, props.draftStatusSelections[seriesId] === optionId ? null : optionId);
};

const detailsButtonLabel = computed(() => props.hiddenStatusSeriesCount > 0 ? 'Edit all' : 'Add Details');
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

    <div class="space-y-4">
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

      <div class="space-y-3">
        <div
          v-for="series in visibleStatusSeries"
          :key="series.id"
          class="space-y-2 rounded-xl border border-default/70 bg-default/55 px-3 py-2.5"
        >
          <div class="flex items-center justify-between gap-3">
            <span class="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{{ series.label }}</span>
            <span class="text-[11px] text-muted">{{ selectedLabelForSeries(series) }}</span>
          </div>

          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="option in series.options"
              :key="option.id"
              type="button"
              class="inline-flex min-h-8 items-center justify-center rounded-full border px-3 text-xs font-semibold leading-none transition-transform hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              :style="draftStatusSelections[series.id] === option.id ? journalSelectedStyle(option.swatch) : journalOutlineStyle(option.swatch)"
              @click="handleStatusClick(series.id, option.id)"
            >
              {{ option.label }}
            </button>
          </div>
        </div>

        <div
          v-if="visibleStatusSeries.length === 0"
          class="rounded-xl border border-dashed border-default px-3 py-3 text-sm text-muted"
        >
          No active status series. Enable them from Settings to bring them onto Home.
        </div>

        <div v-if="hiddenStatusSeriesCount > 0" class="text-xs text-muted">
          +{{ hiddenStatusSeriesCount }} more active {{ hiddenStatusSeriesCount === 1 ? 'status series remains' : 'status series remain' }} in the full journal details view.
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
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
          {{ detailsButtonLabel }}
        </UButton>
      </div>
    </div>
  </UCard>
</template>
