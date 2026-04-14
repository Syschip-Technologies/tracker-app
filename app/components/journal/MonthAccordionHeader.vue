<script setup lang="ts">
import type { JournalSwatch } from '~~/lib/domain/journal';
import { journalDotStyle } from '~~/app/utils/journalUi';

type MonthStatusOptionSummary = {
  id: string;
  label: string;
  swatch: JournalSwatch;
  count: number;
};

type MonthStatusSeriesSummary = {
  id: string;
  label: string;
  total: number;
  options: MonthStatusOptionSummary[];
};

type MonthTagSummary = {
  id: string;
  label: string;
  swatch: JournalSwatch;
  count: number;
};

type MonthOverview = {
  capturedDays: number;
  journalDays: number;
  memoryDays: number;
  tagVariety: number;
  topTags: MonthTagSummary[];
  statusSeries: MonthStatusSeriesSummary[];
};

const props = defineProps<{
  label: string;
  overview: MonthOverview;
  isEmpty: boolean;
  expanded: boolean;
  isCurrent?: boolean;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  (event: 'toggle'): void;
}>();

const summaryLabel = computed(() => {
  const count = props.overview.capturedDays;
  return `${count} ${count === 1 ? 'captured' : 'captured'}`;
});

const metrics = computed(() => ([
  { label: 'Captured', value: props.overview.capturedDays },
  { label: 'Journal', value: props.overview.journalDays },
  { label: 'Memories', value: props.overview.memoryDays },
  { label: 'Tags used', value: props.overview.tagVariety }
]));

const visibleStatusSeries = computed(() => props.overview.statusSeries.filter((series) => series.total > 0));

const handleClick = () => {
  if (props.disabled) {
    return;
  }
  emit('toggle');
};
</script>

<template>
  <div class="flex w-full items-center justify-between gap-3 sm:gap-4">
    <button
      type="button"
      class="group flex min-w-0 flex-1 items-center gap-3 rounded-xl py-1.5 transition-colors sm:gap-3.5"
      :class="[
        props.disabled
          ? 'cursor-default opacity-95'
          : 'hover:bg-muted/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40'
      ]"
      :aria-expanded="expanded"
      :aria-disabled="props.disabled"
      :tabindex="props.disabled ? -1 : 0"
      @click="handleClick"
    >
      <span
        v-if="!props.disabled"
        class="flex h-6 w-6 items-center justify-center rounded-full bg-muted/40 text-muted transition-transform duration-200 group-focus-visible:ring-1 group-focus-visible:ring-primary/40"
        :class="expanded && !props.disabled ? 'rotate-180' : ''"
      >
        <UIcon name="i-lucide-chevron-down" class="h-4 w-4" />
      </span>

      <span
        class="truncate text-base font-semibold tracking-tight"
        :class="[
          isEmpty ? 'text-muted' : 'text-default',
          isCurrent ? 'text-default' : ''
        ]"
      >
        {{ label }}
      </span>
    </button>

    <UPopover
      v-if="!isEmpty"
      :content="{ side: 'bottom', align: 'end', sideOffset: 8 }"
      :ui="{ content: 'w-[min(28rem,calc(100vw-1rem))] overflow-hidden rounded-xl border-0 bg-[color:var(--home-panel-elevated-bg)] ring-1 ring-[color:var(--home-panel-divider)] shadow-lg' }"
    >
      <button
        type="button"
        class="inline-flex h-8 shrink-0 items-center gap-2 rounded-full bg-[color:var(--home-panel-elevated-bg)] px-3 text-[11px] font-semibold text-default ring-1 ring-[color:var(--home-panel-divider)] transition-colors hover:bg-[color:var(--state-neutral-fill)] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        :aria-label="`Open ${label} details`"
      >
        <span class="inline-flex h-2.5 w-2.5 rounded-full bg-primary/50" />
        <span>{{ summaryLabel }}</span>
        <UIcon name="i-lucide-chevron-down" class="h-3.5 w-3.5 text-muted" />
      </button>

      <template #content>
        <div class="flex flex-col">
          <div class="flex items-start justify-between gap-3 px-4 py-3">
            <div class="min-w-0">
              <div class="truncate text-sm font-semibold text-default">{{ label }}</div>
              <div class="text-[11px] text-muted">Monthly overview</div>
            </div>
            <div class="rounded-full bg-[color:var(--state-neutral-surface)] px-2.5 py-1 text-[11px] font-medium text-muted">
              {{ summaryLabel }}
            </div>
          </div>

          <div class="grid grid-cols-2 gap-px bg-[color:var(--home-panel-divider)]">
            <div
              v-for="metric in metrics"
              :key="metric.label"
              class="bg-[color:var(--home-panel-bg)] px-4 py-3"
            >
              <div class="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">{{ metric.label }}</div>
              <div class="mt-1 text-lg font-semibold tracking-tight text-default">{{ metric.value }}</div>
            </div>
          </div>

          <div
            v-if="visibleStatusSeries.length > 0"
            class="space-y-3 border-t border-[color:var(--home-panel-divider)] px-4 py-3"
          >
            <div class="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Status Pulse</div>

            <div
              v-for="series in visibleStatusSeries"
              :key="series.id"
              class="space-y-1.5"
            >
              <div class="flex items-center justify-between gap-2 text-[11px]">
                <span class="font-medium text-default">{{ series.label }}</span>
                <span class="text-muted">{{ series.total }}</span>
              </div>

              <div class="flex flex-wrap gap-1.5">
                <span
                  v-for="option in series.options.filter((option) => option.count > 0)"
                  :key="option.id"
                  class="inline-flex items-center gap-1.5 rounded-full bg-[color:var(--state-neutral-surface)] px-2.5 py-1 text-[11px] text-muted"
                >
                  <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="journalDotStyle(option.swatch)" />
                  <span>{{ option.label }}</span>
                  <span class="font-semibold text-default">{{ option.count }}</span>
                </span>
              </div>
            </div>
          </div>

          <div
            v-if="props.overview.topTags.length > 0"
            class="space-y-2 border-t border-[color:var(--home-panel-divider)] px-4 py-3"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Top Tags</div>
              <div class="text-[11px] text-muted">{{ props.overview.tagVariety }} used</div>
            </div>

            <div class="flex flex-wrap gap-1.5">
              <span
                v-for="tag in props.overview.topTags"
                :key="tag.id"
                class="inline-flex items-center gap-1.5 rounded-full bg-[color:var(--state-neutral-surface)] px-2.5 py-1 text-[11px] text-muted"
              >
                <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="journalDotStyle(tag.swatch)" />
                <span>{{ tag.label }}</span>
                <span class="font-semibold text-default">{{ tag.count }}</span>
              </span>
            </div>
          </div>
        </div>
      </template>
    </UPopover>
  </div>
</template>
