<script setup lang="ts">
import type { JournalSwatch } from '~~/lib/domain/journal';
import { journalDotStyle, journalSwatchColorValue } from '~~/app/utils/journalUi';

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
let closeTimer: ReturnType<typeof setTimeout> | null = null;

const metrics = computed(() => ([
  { label: 'Entries', value: props.overview.capturedDays, icon: 'i-lucide-calendar-heart' },
  { label: 'Journal Logs', value: props.overview.journalDays, icon: 'i-lucide-notebook-pen' },
  { label: 'Memories', value: props.overview.memoryDays, icon: 'i-lucide-image' }
]));

const visibleStatusSeries = computed(() => props.overview.statusSeries.filter((series) => series.total > 0));

const statusCountStyle = (swatch: JournalSwatch) => ({
  backgroundColor: `color-mix(in srgb, ${journalSwatchColorValue(swatch)} 88%, var(--home-panel-elevated-bg))`,
  color: 'white'
});

const handleClick = () => {
  if (props.disabled) {
    return;
  }
  emit('toggle');
};

const openDetails = () => {
  if (closeTimer) {
    clearTimeout(closeTimer);
    closeTimer = null;
  }
  detailsOpen.value = true;
};

const closeDetails = () => {
  if (closeTimer) {
    clearTimeout(closeTimer);
  }
  closeTimer = setTimeout(() => {
    detailsOpen.value = false;
    closeTimer = null;
  }, 90);
};

onBeforeUnmount(() => {
  if (closeTimer) {
    clearTimeout(closeTimer);
  }
});
</script>

<template>
  <div class="relative flex h-5 mt-4 w-vh items-center justify-center">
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

    <div
      v-if="!isEmpty"
      class="relative z-[70] flex w-[min(24.5rem,calc(100vw-1rem))] items-center justify-center"
      @mouseenter="openDetails"
      @mouseleave="closeDetails"
    >
      <button
        type="button"
        class="group/title relative inline-flex w-full items-center justify-center pt-3 pb-4 text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        :aria-label="`Open ${label} details`"
      >
        <span
          class="truncate whitespace-nowrap text-[1.12rem] font-semibold uppercase tracking-[0.13em] text-primary/85"
          :class="[
            props.isEmpty ? 'text-muted' : ''
          ]"
        >
          {{ label }}
        </span>
      </button>

        <Transition
          enter-active-class="transition-[opacity,transform] duration-180 ease-out"
          enter-from-class="translate-y-1 opacity-0"
          enter-to-class="translate-y-0 opacity-100"
          leave-active-class="transition-[opacity,transform] duration-140 ease-in"
          leave-from-class="translate-y-0 opacity-100"
          leave-to-class="translate-y-1 opacity-0"
        >
          <div
            v-if="detailsOpen"
            class="absolute inset-x-0 top-0 z-[80] flex flex-col will-change-transform"
          >
            <div class="relative flex items-center justify-center rounded-t-md bg-[color:var(--state-neutral-surface)] py-3 text-center">
              <span class="truncate whitespace-nowrap text-[1.12rem] font-semibold uppercase tracking-[0.13em] text-primary/85">
                {{ label }}
              </span>
              <span
                aria-hidden="true"
                class="absolute bottom-0 left-4 right-4 h-px bg-[color:var(--home-panel-divider)]"
              />
            </div>

            <div class="flex flex-col rounded-b-md bg-[color:var(--state-neutral-surface)] p-4">
              <div class="flex justify-center gap-2 w-full">
                <div
                  v-for="metric in metrics"
                  :key="metric.label"
                  class="flex flex-col w-1/3 items-center justify-center rounded-md bg-[color:var(--app-soft-primary-bg)] px-2.5 py-3 gap-1 text-center"
                >
                  <div
                    class="flex items-center justify-center gap-1 whitespace-nowrap text-[11px] font-semibold uppercase tracking-widest"
                    style="color: color-mix(in srgb, var(--app-soft-primary-text) 78%, transparent)"
                  >
                    <span>{{ metric.label }}</span>
                  </div>
                  <div class="mt-1 text-lg font-semibold tracking-tight text-[color:var(--app-soft-primary-text)]">{{ metric.value }}</div>
                </div>
              </div>

              <div v-if="visibleStatusSeries.length > 0" class="mt-4 space-y-3 border-t border-[color:var(--home-panel-divider)] pt-4">
                <div
                  v-for="series in visibleStatusSeries"
                  :key="series.id"
                  class="grid grid-cols-[max-content_minmax(0,1fr)] items-center gap-3"
                >
                  <span class="inline-flex items-center px-1 uppercase text-[15px] tracking-wider font-medium text-muted">{{ series.label }}</span>
                  <div class="min-w-0 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    <div class="flex min-w-max items-center gap-1.5 whitespace-nowrap py-0.5">
                      <span
                        v-for="option in series.options.filter((option) => option.count > 0)"
                        :key="option.id"
                        class="inline-flex items-center gap-1.5 rounded-full bg-[color:var(--home-panel-elevated-bg)] px-2.5 py-1 text-[12px] font-medium uppercase tracking-wide text-muted"
                      >
                        <span class="text-default/90">{{ option.label }}</span>
                        <span class="inline-flex min-w-6 items-center justify-center rounded-sm px-1.5 text-[12px] font-semibold" :style="statusCountStyle(option.swatch)">{{ option.count }}</span>
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div v-if="props.overview.topTags.length > 0" class="mt-4 pt-4">
                <div class="grid grid-cols-[max-content_minmax(0,1fr)] items-center gap-3">
                  <span class="self-center text-[0.9rem] font-semibold tracking-[0.01em] text-default">Tags</span>
                  <div class="min-w-0 overflow-x-auto pb-1 pt-px [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    <div class="flex min-w-max items-center gap-1.5 whitespace-nowrap">
                      <span
                        v-for="tag in props.overview.topTags"
                        :key="tag.id"
                        class="inline-flex items-center gap-1.5 rounded-full bg-[color:var(--home-panel-elevated-bg)] px-2.5 py-1 text-[12px] text-muted"
                      >
                        <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="journalDotStyle(tag.swatch)" />
                        <span class="text-default/90">{{ tag.label }}</span>
                        <span class="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[color:var(--state-neutral-fill)] px-1.5 text-[10px] font-semibold text-default">{{ tag.count }}</span>
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Transition>
    </div>
    <div v-else class="min-w-0">
      <span class="block truncate text-center text-[1.12rem] font-semibold uppercase tracking-[0.13em] text-primary/85" :class="[props.isEmpty ? 'text-muted' : '']">
        {{ label }}
      </span>
    </div>

    <span aria-hidden="true" class="absolute right-0 block h-8 w-8" />
  </div>
</template>
