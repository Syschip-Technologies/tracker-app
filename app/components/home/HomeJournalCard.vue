<script setup lang="ts">
import type { HomeJournalCard as HomeJournalCardModel } from '~~/lib/domain/home';
import type { JournalStatusSelections, JournalStatusSeries, JournalSwatch } from '~~/lib/domain/journal';
import { resolveJournalStatusTint } from '~~/lib/domain/journal';
import { journalSelectedStyle, journalSwatchColorValue } from '~~/app/utils/journalUi';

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

const {
  journalCardStatusColoringMode,
  journalCardTintStatusSeriesId,
  journalStatusSeries
} = useUserPreferences();

const savedButtonClass = computed(() => {
  return props.isSaving
    ? 'border-default/65 bg-default/55 text-muted'
    : 'border-[color:var(--home-journal-saved-border)] bg-[color:var(--home-journal-saved-bg)] text-[var(--home-journal-saved-text)]';
});

const canSaveQuickEntry = computed(() => {
  return props.summaryDraft.trim().length > 0 || Object.keys(props.draftStatusSelections).length > 0;
});

const useStatusTint = computed(() => journalCardStatusColoringMode.value === 'tint' || journalCardStatusColoringMode.value === 'both');
const tintStatus = computed(() => resolveJournalStatusTint({
  statusSeries: journalStatusSeries.value,
  statusSelections: props.draftStatusSelections,
  preferredSeriesId: journalCardTintStatusSeriesId.value
}));
const journalAccent = computed(() => {
  if (!useStatusTint.value || !tintStatus.value) return 'transparent';
  return journalSwatchColorValue(tintStatus.value.swatch);
});

const journalCardStyle = computed<Record<string, string>>(() => {
  const hasAccent = journalAccent.value !== 'transparent';
  const readableAccent = hasAccent
    ? `color-mix(in srgb, ${journalAccent.value} var(--home-journal-card-tint-strength), transparent)`
    : 'transparent';
  const style: Record<string, string> = {
    '--home-journal-accent': readableAccent,
    '--home-card-accent': 'transparent',
    '--home-card-accent-top-strength': '0%',
    '--home-card-accent-bottom-strength': '0%',
    '--home-journal-card-bg': 'var(--home-panel-bg)'
  };

  if (hasAccent) {
    style['--home-journal-card-bg'] = `
        linear-gradient(
          180deg,
          color-mix(in srgb, ${journalAccent.value} var(--home-journal-card-tint-strength), transparent) 0%,
          color-mix(in srgb, ${journalAccent.value} calc(var(--home-journal-card-tint-strength) * 0.62), transparent) 100%
        ),
        var(--home-panel-bg)
      `;
  }

  return style;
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
</script>

<template>
  <UCard
    :style="journalCardStyle"
    :ui="{
      root: 'home-dashboard-card home-journal-card overflow-hidden rounded-md border border-transparent ring-0 shadow-none',
      header: 'relative px-5 py-3 sm:px-6',
      body: '-mt-0'
    }"
  >
    <template #header>
      <NuxtLink
        :to="pageTo"
        class="home-section-link focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        aria-label="Open Journal page"
      >
        <UIcon name="i-lucide-notebook-pen" class="size-4 mr-1" />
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
        :ui="{ base: 'home-dashboard-input w-full min-h-[3.5rem] rounded-sm px-4 py-3 text-base leading-relaxed shadow-none focus:ring-1 focus:ring-default/15' }"
        @update:model-value="emit('update:summaryDraft', String($event ?? ''))"
        @keydown.enter.meta.prevent="canSaveQuickEntry && emit('save')"
      />

      <div
        v-if="visibleStatusSeries.length > 0"
        class="grid gap-y-4 px-1 sm:grid-cols-2 sm:gap-x-0 sm:[&>*]:min-w-0 sm:[&>*]:pr-4 sm:[&>*:nth-child(2n)]:border-l-2 sm:[&>*:nth-child(2n)]:border-[color:var(--home-panel-input-bg)] sm:[&>*:nth-child(2n)]:pl-4 sm:[&>*:nth-child(2n)]:pr-0"
      >
        <div
          v-for="series in visibleStatusSeries"
          :key="series.id"
          class="grid grid-cols-[auto_minmax(0,1fr)] justify-center gap-x-2 gap-y-1.5"
          :class="visibleStatusSeries.length === 1 ? 'sm:col-span-2 sm:justify-self-center sm:w-fit sm:max-w-full' : ''"
        >
          <div class="flex h-full items-center shrink-0 text-[12px] justify-center font-semibold uppercase tracking-[0.12em] text-muted">{{ series.label }}</div>

          <div class="flex min-w-0 flex-wrap gap-1.5">
            <button
              v-for="option in series.options"
              :key="option.id"
              type="button"
              class="inline-flex min-h-6 items-center justify-center whitespace-nowrap rounded-sm border border-[color:var(--home-journal-status-border)] bg-[color:var(--home-journal-status-bg)] px-2.5 text-[12px] font-semibold leading-none text-[color:var(--home-journal-status-text)] transition-colors hover:bg-[color:var(--home-journal-status-hover-bg)] hover:border-[color:var(--home-journal-status-hover-border)] hover:text-[color:var(--home-journal-status-hover-text)] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              :style="draftStatusSelections[series.id] === option.id ? journalSelectedStyle(option.swatch) : journalOptionStyle(option.swatch)"
              @click="handleStatusClick(series.id, option.id)"
            >
              {{ option.label }}
            </button>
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
            <UIcon name="i-lucide-notebook-pen" class="size-3.5" />
          </span>
        </div>

        <template v-if="hasSavedCardState">
          <button
            type="button"
            disabled
            class="inline-flex h-9 min-w-[6.3rem] items-center justify-center gap-2 rounded-lg border px-4 text-xs font-semibold leading-none whitespace-nowrap opacity-100 sm:min-w-[6.9rem]"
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
            class="home-secondary-action inline-flex h-9 min-w-[6.3rem] items-center justify-center rounded-lg px-4 text-xs font-semibold leading-none whitespace-nowrap sm:min-w-[6.9rem]"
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
          class="app-soft-primary-action inline-flex h-9 min-w-[6.3rem] items-center justify-center gap-2 rounded-lg px-4 text-xs font-semibold leading-none whitespace-nowrap sm:min-w-[6.9rem]"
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
          class="home-secondary-action inline-flex h-9 min-w-[6.3rem] items-center justify-center rounded-lg px-4 text-xs font-semibold leading-none whitespace-nowrap sm:min-w-[6.9rem]"
          :ui="{ base: '!border-0 !ring-0 !shadow-none outline-none focus:outline-none focus-visible:!ring-0 focus-visible:outline-none', trailingIcon: 'shrink-0' }"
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
