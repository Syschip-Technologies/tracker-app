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

const metrics = computed(() => ([
  { label: 'Captures', value: props.overview.capturedDays, icon: 'i-lucide-calendar-heart' },
  { label: 'Journal', value: props.overview.journalDays, icon: 'i-lucide-notebook-pen' },
  { label: 'Memories', value: props.overview.memoryDays, icon: 'i-lucide-image' }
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
  <div class="grid w-full grid-cols-[2rem_minmax(0,1fr)_2rem] items-center gap-2">
    <button
      v-if="!props.disabled"
      type="button"
      class="group flex h-8 w-8 items-center justify-center rounded-full bg-muted/35 text-muted transition-colors duration-200 hover:bg-muted/55 hover:text-default focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      :aria-expanded="expanded"
      @click="handleClick"
    >
      <UIcon name="i-lucide-chevron-down" class="h-4 w-4 transition-transform duration-200" :class="expanded ? 'rotate-180' : ''" />
    </button>
    <span v-else aria-hidden="true" class="block h-8 w-8" />

    <UPopover
      v-if="!isEmpty"
      class="justify-self-center"
      mode="hover"
      :open-delay="90"
      :close-delay="120"
      :content="{ side: 'bottom', align: 'center', sideOffset: 8 }"
      :ui="{ content: 'w-[min(28rem,calc(100vw-1rem))] overflow-hidden rounded-xl border-0 bg-[color:var(--home-panel-elevated-bg)] ring-1 ring-[color:var(--home-panel-divider)] shadow-lg' }"
    >
      <button
        type="button"
        class="group/title inline-flex justify-self-center min-w-0 flex-col items-center gap-1 rounded-xl px-3 py-1.5 text-center transition-colors hover:bg-[color:var(--state-neutral-surface)] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        :aria-label="`Open ${label} details`"
      >
        <span
          class="truncate text-[1.02rem] font-semibold tracking-[0.01em]"
          :class="[
            isCurrent ? 'text-default' : 'text-default',
            props.isEmpty ? 'text-muted' : 'text-default'
          ]"
        >
          {{ label }}
        </span>
        <span class="flex items-center gap-1 opacity-60 transition-opacity group-hover/title:opacity-100 group-focus-visible/title:opacity-100">
          <span class="h-1.5 w-1.5 rounded-full bg-[color:var(--home-panel-divider)]" />
          <span class="h-px w-5 bg-[color:var(--home-panel-divider)]" />
          <UIcon name="i-lucide-chart-column" class="h-3 w-3 text-muted" />
        </span>
      </button>

      <template #content>
        <div class="flex flex-col px-4 py-4">
          <div class="grid grid-cols-3 gap-2">
            <div
              v-for="metric in metrics"
              :key="metric.label"
              class="rounded-xl bg-[color:var(--state-neutral-surface)] px-3 py-3"
            >
              <div class="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                <UIcon :name="metric.icon" class="h-3.5 w-3.5" />
                <span>{{ metric.label }}</span>
              </div>
              <div class="mt-1 text-lg font-semibold tracking-tight text-default">{{ metric.value }}</div>
            </div>
          </div>

          <div
            v-if="visibleStatusSeries.length > 0"
            class="mt-4 space-y-2.5 border-t border-[color:var(--home-panel-divider)] pt-4"
          >
            <div
              v-for="series in visibleStatusSeries"
              :key="series.id"
              class="flex flex-wrap items-start gap-x-3 gap-y-1 text-[11px]"
            >
              <span class="min-w-[4.5rem] pt-0.5 font-medium text-default">{{ series.label }}</span>
              <div class="flex flex-1 flex-wrap gap-1.5">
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
            class="mt-4 space-y-2 border-t border-[color:var(--home-panel-divider)] pt-4"
          >
            <div class="flex flex-wrap items-start gap-x-3 gap-y-1 text-[11px]">
              <span class="min-w-[4.5rem] pt-0.5 font-medium text-default">Tags</span>
              <div class="flex flex-1 flex-wrap gap-1.5">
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
        </div>
      </template>
    </UPopover>
    <div v-else class="justify-self-center min-w-0">
      <span
        class="block truncate text-center text-[1.02rem] font-semibold tracking-[0.01em]"
        :class="[props.isEmpty ? 'text-muted' : 'text-default']"
      >
        {{ label }}
      </span>
    </div>

    <span aria-hidden="true" class="block h-8 w-8" />
  </div>
</template>
