<script setup lang="ts">
import type { JournalSwatch } from '~~/lib/domain/journal';
import { journalSwatchColorValue } from '~~/app/utils/journalUi';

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
  entries: number;
  journaled: number;
  captures: number;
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
  { label: 'Entries', value: props.overview.entries, icon: 'i-lucide-calendar-heart' },
  { label: 'Journaled', value: props.overview.journaled, icon: 'i-lucide-book-marked' },
  { label: 'Captures', value: props.overview.captures, icon: 'i-lucide-image' }
]));

const visibleStatusSeries = computed(() => props.overview.statusSeries.filter((series) => series.total > 0));
const canShowDetails = computed(() => !props.isEmpty && props.expanded);

const statusCountStyle = (swatch: JournalSwatch) => ({
  backgroundColor: `color-mix(in srgb, ${journalSwatchColorValue(swatch)} var(--journal-summary-status-accent-strength), var(--home-panel-elevated-bg))`,
  color: 'white'
});

const handleClick = () => {
  if (props.disabled) {
    return;
  }
  emit('toggle');
};

const openDetails = () => {
  if (!canShowDetails.value) {
    return;
  }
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

watch(() => props.expanded, (expanded) => {
  if (!expanded) {
    detailsOpen.value = false;
  }
});
</script>

<template>
  <div class="relative flex min-h-8 mt-4 w-vh items-center justify-center">
    <div
      v-if="!isEmpty"
      class="relative z-10 flex w-[min(24.5rem,calc(100vw-1rem))] items-center justify-center"
      @mouseenter="openDetails"
      @mouseleave="closeDetails"
    >
      <div
        class="group/title relative inline-flex w-full items-center justify-center gap-2 pt-3 pb-4 text-center"
      >
        <span
          class="truncate whitespace-nowrap text-[1.12rem] font-semibold uppercase tracking-[0.13em] text-primary/85"
          :class="[
            props.isEmpty ? 'text-muted' : ''
          ]"
        >
          {{ label }}
        </span>
        <button
          v-if="!props.disabled"
          type="button"
          class="group flex h-7 w-7 flex-none items-center justify-center rounded-full bg-transparent text-muted transition-colors duration-200 hover:bg-muted/20 hover:text-default focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          :aria-expanded="expanded"
          :aria-label="`${expanded ? 'Collapse' : 'Expand'} ${label}`"
          @click.stop="handleClick"
        >
          <UIcon name="i-lucide-chevron-down" class="h-4 w-4 transition-transform duration-200" :class="expanded ? 'rotate-180' : ''" />
        </button>
      </div>

        <Transition
          enter-active-class="transition-opacity duration-220 ease-out"
          enter-from-class="opacity-0"
          enter-to-class="opacity-100"
          leave-active-class="transition-opacity duration-180 ease-in"
          leave-from-class="opacity-100"
          leave-to-class="opacity-0"
        >
          <div
            v-if="detailsOpen && expanded"
            class="absolute inset-x-0 top-0 z-20 flex flex-col"
          >
            <div class="relative flex items-center justify-center gap-2 rounded-t-md bg-[color:var(--state-neutral-surface)] py-3 text-center">
              <span class="truncate whitespace-nowrap text-[1.12rem] font-semibold uppercase tracking-[0.13em] text-primary/85">
                {{ label }}
              </span>
              <button
                v-if="!props.disabled"
                type="button"
                class="group flex h-7 w-7 flex-none items-center justify-center rounded-full bg-transparent text-muted transition-colors duration-200 hover:bg-muted/20 hover:text-default focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                :aria-expanded="expanded"
                :aria-label="`${expanded ? 'Collapse' : 'Expand'} ${label}`"
                @click.stop="handleClick"
              >
                <UIcon name="i-lucide-chevron-down" class="h-4 w-4 transition-transform duration-200" :class="expanded ? 'rotate-180' : ''" />
              </button>
              <span
                aria-hidden="true"
                class="absolute bottom-0 left-4 right-4 h-px bg-[color:var(--home-panel-divider)]"
              />
            </div>

            <div class="flex flex-col rounded-b-md bg-[color:var(--state-neutral-surface)] p-4">
              <div class="flex justify-center gap-3 w-full py-2">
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

              <div v-if="visibleStatusSeries.length > 0" class="mt-4 space-y-3 border-t border-[color:var(--home-panel-divider)] pt-6">
                <div
                  v-for="series in visibleStatusSeries"
                  :key="series.id"
                  class="grid grid-cols-[max-content_minmax(0,1fr)] items-center gap-3"
                >
                  <span class="inline-flex self-start px-1 uppercase text-[15px] tracking-wider font-medium text-muted">{{ series.label }}</span>
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <span
                        v-for="option in series.options.filter((option) => option.count > 0)"
                        :key="option.id"
                        class="inline-flex max-w-full flex-wrap items-center gap-1.5 text-[12px] font-medium uppercase tracking-wide text-muted"
                      >
                        <span class="max-w-full text-default/90">{{ option.label }}</span>
                        <span class="inline-flex min-w-6 items-center justify-center rounded-sm px-1.5 text-[12px] font-semibold" :style="statusCountStyle(option.swatch)">{{ option.count }}</span>
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div v-if="props.overview.topTags.length > 0" class="pt-6">
                <div class="grid grid-cols-[max-content_minmax(0,1fr)] items-center gap-3">
                  <span class="inline-flex self-start px-1 uppercase text-[15px] tracking-wider font-medium text-muted">Tags</span>
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <span
                        v-for="tag in props.overview.topTags"
                        :key="tag.id"
                        class="inline-flex max-w-full flex-wrap items-center gap-1.5 text-[12px] font-medium uppercase tracking-wide text-muted"
                      >
                        <span class="max-w-full text-default/90">{{ tag.label }}</span>
                        <span class="inline-flex min-w-6 items-center justify-center rounded-sm px-1.5 text-[12px] font-semibold" :style="statusCountStyle(tag.swatch)">{{ tag.count }}</span>
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Transition>
    </div>
    <div v-else class="inline-flex min-w-0 items-center justify-center gap-2">
      <span class="block truncate text-center text-[1.12rem] font-semibold uppercase tracking-[0.13em] text-primary/85" :class="[props.isEmpty ? 'text-muted' : '']">
        {{ label }}
      </span>
      <button
        v-if="!props.disabled"
        type="button"
        class="group flex h-7 w-7 flex-none items-center justify-center rounded-full bg-transparent text-muted transition-colors duration-200 hover:bg-muted/20 hover:text-default focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        :aria-expanded="expanded"
        :aria-label="`${expanded ? 'Collapse' : 'Expand'} ${label}`"
        @click.stop="handleClick"
      >
        <UIcon name="i-lucide-chevron-down" class="h-4 w-4 transition-transform duration-200" :class="expanded ? 'rotate-180' : ''" />
      </button>
    </div>
  </div>
</template>
