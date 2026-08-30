<script setup lang="ts">
import type { HomeJournalCard as HomeJournalCardModel } from '~~/lib/domain/home';
import type { JournalStatusSelections, JournalStatusSeries, JournalSwatch } from '~~/lib/domain/journal';
import { journalSelectedStyle, journalSwatchColorValue } from '~~/app/utils/journalUi';
import { resolveHomeJournalAccent } from '~/utils/homeAccent';

const props = defineProps<{
  journal: HomeJournalCardModel;
  summaryDraft: string;
  draftStatusSelections: JournalStatusSelections;
  visibleStatusSeries: JournalStatusSeries[];
  hiddenStatusSeriesCount: number;
  hasSavedCardState: boolean;
  isSaving: boolean;
  pageTo: string;
  wide?: boolean;
}>();

const emit = defineEmits<{
  'update:summaryDraft': [value: string];
  selectStatus: [seriesId: string, optionId: string | null];
  save: [];
  reset: [];
  openDetails: [];
}>();

const statusGrid = ref<HTMLElement | null>(null);
const statusGridHasPairedColumns = ref(false);
let statusGridResizeObserver: ResizeObserver | null = null;

const { journalCardStatusColoringMode, journalCardTintStatusSeriesId, journalStatusSeries } = useUserPreferences();
const savedButtonClass = computed(() => {
  return props.isSaving
    ? 'text-[color:var(--home-journal-saving-text)]'
    : 'text-[color:var(--home-journal-saved-text)]';
});

const canSaveQuickEntry = computed(() => {
  return props.summaryDraft.trim().length > 0 || Object.keys(props.draftStatusSelections).length > 0;
});

const activeStatusTint = computed(() => resolveHomeJournalAccent({
  color: props.journal.color,
  statusSeries: journalStatusSeries.value,
  statusSelections: props.draftStatusSelections,
  preferredSeriesId: journalCardTintStatusSeriesId.value
}));
const journalAccent = computed(() => {
  if (journalCardStatusColoringMode.value !== 'tint' && journalCardStatusColoringMode.value !== 'both') {
    return 'transparent';
  }
  return activeStatusTint.value?.colorValue ?? 'transparent';
});
const journalCardStyle = computed<Record<string, string>>(() => {
  return {
    '--home-journal-accent': journalAccent.value,
    '--home-card-accent': journalAccent.value
  };
});

const handleStatusClick = (seriesId: string, optionId: string) => {
  emit('selectStatus', seriesId, props.draftStatusSelections[seriesId] === optionId ? null : optionId);
};

const detailsButtonLabel = computed(() => 'Add Details');

const journalOptionStyle = (swatch: JournalSwatch) => ({
  '--home-journal-status-bg': `color-mix(in srgb, ${journalSwatchColorValue(swatch)} 8%, transparent)`,
  '--home-journal-status-border': `color-mix(in srgb, ${journalSwatchColorValue(swatch)} 40%, transparent)`,
  '--home-journal-status-text': `color-mix(in srgb, ${journalSwatchColorValue(swatch)} 78%, var(--ui-text))`,
  '--home-journal-status-hover-bg': `color-mix(in srgb, ${journalSwatchColorValue(swatch)} 24%, var(--home-panel-input-bg))`,
  '--home-journal-status-hover-border': `color-mix(in srgb, ${journalSwatchColorValue(swatch)} 56%, var(--ui-border))`,
  '--home-journal-status-hover-text': `color-mix(in srgb, ${journalSwatchColorValue(swatch)} 90%, var(--ui-text))`
});

const updateStatusGridColumns = () => {
  const groups = statusGrid.value?.querySelectorAll<HTMLElement>('.home-journal-status-group');
  statusGridHasPairedColumns.value = Boolean(
    groups
    && groups.length > 1
    && groups[0]?.offsetTop === groups[1]?.offsetTop
  );
};

onMounted(() => {
  if (!statusGrid.value) return;
  statusGridResizeObserver = new ResizeObserver(updateStatusGridColumns);
  statusGridResizeObserver.observe(statusGrid.value);
  nextTick(updateStatusGridColumns);
});

watch(
  () => props.visibleStatusSeries.map((series) => `${series.id}:${series.options.length}`).join('|'),
  () => nextTick(updateStatusGridColumns),
  { flush: 'post' }
);

onBeforeUnmount(() => {
  statusGridResizeObserver?.disconnect();
  statusGridResizeObserver = null;
});
</script>

<template>
  <UCard
    :style="journalCardStyle"
    :ui="{
      root: 'home-dashboard-card overflow-hidden rounded-md border border-transparent ring-0 shadow-none',
      header: 'relative px-5 py-3 sm:px-6',
      body: '-mt-0'
    }"
  >
    <template #header>
      <NuxtLink
        :to="pageTo"
        class="-ml-1 inline-flex min-h-6 items-center gap-1.5 rounded-full px-1 py-0.5 text-left align-middle transition-colors duration-150 hover:text-[color:color-mix(in_srgb,var(--ui-text)_84%,transparent)] focus:outline-none focus-visible:text-[color:color-mix(in_srgb,var(--ui-text)_84%,transparent)] focus-visible:ring-2 focus-visible:ring-primary/30"
        aria-label="Open Journal page"
      >
        <UIcon name="i-lucide-book-marked" class="size-4 mr-1" />
        <h2 class="text-xs font-semibold uppercase tracking-[0.12em] text-default">Journal</h2>
      </NuxtLink>
    </template>

    <div class="space-y-6">
      <UTextarea
        id="home-summary-input"
        class="w-full"
        :model-value="summaryDraft"
        :rows="2"
        autoresize
        placeholder="What's on your mind..."
        :ui="{ base: 'min-h-[3.5rem] w-full rounded-sm border-transparent bg-[color:var(--home-panel-input-bg)] px-4 py-3 text-base leading-relaxed shadow-none outline-none ring-0 focus:border-transparent focus:outline-none focus:ring-0 focus-visible:border-transparent focus-visible:outline-none focus-visible:ring-0' }"
        @update:model-value="emit('update:summaryDraft', String($event ?? ''))"
        @keydown.enter.meta.prevent="canSaveQuickEntry && emit('save')"
      />

      <div v-if="visibleStatusSeries.length > 0" class="home-journal-status-container">
        <div
          ref="statusGrid"
          class="home-journal-status-grid"
          :class="[
            visibleStatusSeries.length === 1 ? 'home-journal-status-grid--single' : 'home-journal-status-grid--multiple',
            statusGridHasPairedColumns ? 'home-journal-status-grid--paired' : ''
          ]"
        >
          <div
            v-for="series in visibleStatusSeries"
            :key="series.id"
            class="home-journal-status-group grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-1.5"
          >
            <div class="flex h-full shrink-0 items-center justify-start text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">{{ series.label }}</div>

            <div class="flex min-w-0 flex-wrap gap-1.5">
              <button
                v-for="option in series.options"
                :key="option.id"
                type="button"
                class="inline-flex min-h-6 items-center justify-center whitespace-nowrap rounded-md border border-[color:var(--home-journal-status-border)] bg-[color:var(--home-journal-status-bg)] px-2.5 text-[12px] font-semibold leading-none text-[color:var(--home-journal-status-text)] outline-none ring-0 shadow-none transition-colors hover:border-[color:var(--home-journal-status-hover-border)] hover:bg-[color:var(--home-journal-status-hover-bg)] hover:text-[color:var(--home-journal-status-hover-text)] focus:outline-none focus-visible:ring-0"
                :style="draftStatusSelections[series.id] === option.id ? journalSelectedStyle(option.swatch) : journalOptionStyle(option.swatch)"
                @click="handleStatusClick(series.id, option.id)"
              >
                {{ option.label }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="flex flex-wrap justify-end gap-2">
        <div
          v-if="journal.mediaCount > 0 || journal.hasJournalEntry"
          class="mr-auto flex flex-wrap items-center gap-2"
        >
          <span
            v-if="journal.mediaCount > 0"
            class="inline-flex h-9 min-w-[3.9rem] items-center justify-center gap-1.5 rounded-full border border-default/60 bg-default/45 px-3 text-xs font-semibold leading-none text-muted"
          >
            <UIcon name="i-lucide-image" class="size-3.5" />
            <span>{{ journal.mediaCount }}</span>
          </span>
          <span
            v-if="journal.hasJournalEntry"
            class="inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-full border border-default/60 bg-default/45 px-3 text-xs font-semibold leading-none text-muted"
            aria-label="Long journal entry saved"
          >
            <UIcon name="i-lucide-book-marked" class="size-3.5" />
          </span>
        </div>

        <template v-if="hasSavedCardState">
          <button
            type="button"
            disabled
            class="inline-flex h-9 min-w-[6.3rem] items-center justify-center gap-2 whitespace-nowrap rounded-md border-0 bg-[color:var(--home-panel-secondary-action-bg)] px-4 text-xs font-semibold leading-none opacity-100 shadow-none outline-none sm:min-w-[6.9rem]"
            :class="savedButtonClass"
          >
            <span>{{ isSaving ? 'Saving' : 'Saved' }}</span>
            <span
              class="inline-flex size-4 items-center justify-center rounded-full"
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
            class="inline-flex h-9 min-w-[6.3rem] items-center justify-center whitespace-nowrap rounded-md border-0 bg-[color:var(--home-panel-secondary-action-bg)] px-4 text-xs font-semibold leading-none text-muted shadow-none outline-none transition-colors duration-[160ms] hover:bg-[color:var(--home-panel-secondary-action-hover)] hover:text-default focus:bg-[color:var(--home-panel-secondary-action-hover)] focus:text-default focus:outline-none focus-visible:bg-[color:var(--home-panel-secondary-action-hover)] focus-visible:text-default focus-visible:outline-none focus-visible:ring-0 sm:min-w-[6.9rem]"
            :ui="{ trailingIcon: 'shrink-0' }"
            trailing-icon="i-lucide-rotate-ccw"
            :disabled="isSaving"
            @click="emit('reset')"
          >
            Reset
          </UButton>
        </template>

        <UButton
          v-else
          color="neutral"
          variant="ghost"
          size="sm"
          class="inline-flex h-9 min-w-[6.3rem] items-center justify-center gap-2 whitespace-nowrap rounded-md border-0 bg-[color:var(--home-panel-secondary-action-bg)] px-4 text-xs font-semibold leading-none text-[color:var(--home-journal-save-text)] shadow-none outline-none transition-colors duration-[160ms] hover:bg-[color:var(--home-panel-secondary-action-hover)] hover:text-[color:var(--home-journal-save-text)] focus:bg-[color:var(--home-panel-secondary-action-hover)] focus:text-[color:var(--home-journal-save-text)] focus:outline-none focus-visible:bg-[color:var(--home-panel-secondary-action-hover)] focus-visible:text-[color:var(--home-journal-save-text)] focus-visible:outline-none focus-visible:ring-0 sm:min-w-[6.9rem]"
          :class="{ 'text-[color:var(--home-journal-saving-text)] hover:text-[color:var(--home-journal-saving-text)] focus:text-[color:var(--home-journal-saving-text)] focus-visible:text-[color:var(--home-journal-saving-text)]': isSaving }"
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
          class="inline-flex h-9 min-w-[6.3rem] items-center justify-center whitespace-nowrap rounded-md border-0 bg-[color:var(--home-panel-secondary-action-bg)] px-4 text-xs font-semibold leading-none text-muted shadow-none outline-none transition-colors duration-[160ms] hover:bg-[color:var(--home-panel-secondary-action-hover)] hover:text-default focus:bg-[color:var(--home-panel-secondary-action-hover)] focus:text-default focus:outline-none focus-visible:bg-[color:var(--home-panel-secondary-action-hover)] focus-visible:text-default focus-visible:outline-none focus-visible:ring-0 sm:min-w-[6.9rem]"
          :ui="{ trailingIcon: 'shrink-0' }"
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

<style scoped>
.home-journal-status-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, max(16rem, 50%)), 1fr));
  gap: 1rem 0;
  padding-inline: 0.25rem;
}

.home-journal-status-grid--single .home-journal-status-group {
  width: fit-content;
  max-width: 100%;
  justify-self: center;
}

.home-journal-status-grid--multiple .home-journal-status-group {
  justify-self: stretch;
}

.home-journal-status-grid--multiple.home-journal-status-grid--paired .home-journal-status-group:nth-child(odd) {
  padding-right: 0.75rem;
}

.home-journal-status-grid--multiple.home-journal-status-grid--paired .home-journal-status-group:nth-child(even) {
  border-left: 2px solid var(--home-panel-input-bg);
  padding-left: 0.75rem;
}
</style>
