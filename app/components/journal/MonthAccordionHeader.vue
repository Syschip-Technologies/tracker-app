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

const detailsOpen = ref(false);

const metrics = computed(() => ([
  { label: 'Captures', value: props.overview.capturedDays, icon: 'i-lucide-calendar-heart' },
  { label: 'Journal Entries', value: props.overview.journalDays, icon: 'i-lucide-notebook-pen' },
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
  <div class="relative flex min-h-8 w-full items-center justify-center">
    <button
      v-if="!props.disabled"
      type="button"
      class="group absolute left-0 flex h-8 w-8 items-center justify-center rounded-full bg-muted/35 text-muted transition-colors duration-200 hover:bg-muted/55 hover:text-default focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      :aria-expanded="expanded"
      @click="handleClick"
    >
      <UIcon name="i-lucide-chevron-down" class="h-4 w-4 transition-transform duration-200" :class="expanded ? 'rotate-180' : ''" />
    </button>
    <span v-else aria-hidden="true" class="absolute left-0 block h-8 w-8" />

    <UPopover
      v-if="!isEmpty"
      v-model:open="detailsOpen"
      mode="hover"
      :open-delay="110"
      :close-delay="140"
      :content="{ side: 'bottom', align: 'center', sideOffset: -38 }"
      :ui="{ content: 'z-20 w-[min(25rem,calc(100vw-1rem))] overflow-hidden rounded-2xl border-0 bg-[color:var(--home-panel-elevated-bg)] ring-1 ring-[color:var(--home-panel-divider)] shadow-lg' }"
    >
      <button
        type="button"
        class="group/title inline-flex min-w-0 flex-col items-center gap-1 rounded-2xl px-5 py-2 text-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        :aria-label="`Open ${label} details`"
      >
        <span
          class="truncate text-[1.16rem] font-semibold tracking-[0.02em] text-primary/85"
          :class="[
            props.isEmpty ? 'text-muted' : ''
          ]"
        >
          {{ label }}
        </span>
        <span class="h-px w-14 bg-primary/35 transition-all duration-200 group-hover/title:w-16 group-hover/title:bg-primary/55 group-focus-visible/title:w-16 group-focus-visible/title:bg-primary/55" />
      </button>

      <template #content>
        <div class="flex flex-col px-4 pb-4 pt-0">
          <div class="flex flex-col items-center px-5 pb-3 pt-2 text-center">
            <span class="truncate text-[1.16rem] font-semibold tracking-[0.02em] text-primary/85">
              {{ label }}
            </span>
            <span class="mt-1 h-px w-14 bg-primary/35" />
          </div>

          <div class="grid grid-cols-3 gap-1.5">
            <div
              v-for="metric in metrics"
              :key="metric.label"
              class="rounded-xl bg-[color:var(--state-neutral-surface)] px-2.5 py-3"
            >
              <div class="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-[0.11em] text-muted">
                <UIcon :name="metric.icon" class="h-3.5 w-3.5" />
                <span>{{ metric.label }}</span>
              </div>
              <div class="mt-1 text-lg font-semibold tracking-tight text-default">{{ metric.value }}</div>
            </div>
          </div>

          <div v-if="visibleStatusSeries.length > 0" class="mt-4 space-y-3 border-t border-[color:var(--home-panel-divider)] pt-4">
            <div
              v-for="series in visibleStatusSeries"
              :key="series.id"
              class="grid grid-cols-[max-content_minmax(0,1fr)] items-center gap-3"
            >
              <span class="text-sm font-semibold tracking-[0.01em] text-default">{{ series.label }}</span>
              <div class="min-w-0 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <div class="flex min-w-max items-center gap-1.5 whitespace-nowrap">
                  <span
                    v-for="option in series.options.filter((option) => option.count > 0)"
                    :key="option.id"
                    class="inline-flex items-center gap-1.5 rounded-full bg-[color:var(--state-neutral-surface)] px-2.5 py-1 text-[12px] text-muted"
                  >
                    <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="journalDotStyle(option.swatch)" />
                    <span class="text-default/90">{{ option.label }}</span>
                    <span class="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[color:var(--home-panel-elevated-bg)] px-1.5 text-[10px] font-semibold text-default">{{ option.count }}</span>
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div v-if="props.overview.topTags.length > 0" class="mt-4 border-t border-[color:var(--home-panel-divider)] pt-4">
            <div class="grid grid-cols-[max-content_minmax(0,1fr)] items-center gap-3">
              <span class="text-sm font-semibold tracking-[0.01em] text-default">Tags</span>
              <div class="min-w-0 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <div class="flex min-w-max items-center gap-1.5 whitespace-nowrap">
                  <span
                    v-for="tag in props.overview.topTags"
                    :key="tag.id"
                    class="inline-flex items-center gap-1.5 rounded-full bg-[color:var(--state-neutral-surface)] px-2.5 py-1 text-[12px] text-muted"
                  >
                    <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="journalDotStyle(tag.swatch)" />
                    <span class="text-default/90">{{ tag.label }}</span>
                    <span class="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[color:var(--home-panel-elevated-bg)] px-1.5 text-[10px] font-semibold text-default">{{ tag.count }}</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </template>
    </UPopover>
    <div v-else class="min-w-0">
      <span class="block truncate text-center text-[1.16rem] font-semibold tracking-[0.02em] text-primary/85" :class="[props.isEmpty ? 'text-muted' : '']">
        {{ label }}
      </span>
      <span aria-hidden="true" class="mx-auto mt-1 block h-px w-14 bg-primary/35" />
    </div>

    <span aria-hidden="true" class="absolute right-0 block h-8 w-8" />
  </div>
</template>
