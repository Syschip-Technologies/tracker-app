<script setup lang="ts">
import type { CSSProperties } from 'vue';
import type { HomeHabitSummaryItem, HomeHabitsSummary } from '~~/lib/domain/home';
import type { HabitResolutionMotion } from '~/types/habitMotion';

type SectionKey = 'due-today' | 'in-progress' | 'completed' | 'behind';
type DisplayHabitItem = HomeHabitSummaryItem & {
  transientResolution?: {
    targetBucket: 'completed' | 'behind';
  };
};
type ResolutionTransition = {
  item: HomeHabitSummaryItem;
  sourceBucket: SectionKey;
  sourceIndex: number;
  targetBucket: 'completed' | 'behind';
  animationToken: number;
};

const COMPLETION_HANDOFF_MS = 1800;
const prefersReducedMotion = () => import.meta.client && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const props = withDefaults(defineProps<{
  summary: HomeHabitsSummary;
  pageTo: string;
  wide?: boolean;
  resolutionMotions?: Record<string, HabitResolutionMotion>;
  emptyDismissed?: boolean;
  showStatusFilters?: boolean;
}>(), {
  showStatusFilters: true
});

const emit = defineEmits<{
  openHabitDay: [habitId: string];
  addHabit: [];
  dismissEmpty: [];
}>();

const previousItemsById = ref<Record<string, { bucket: SectionKey; index: number; item: HomeHabitSummaryItem }>>({});
const completionTransitions = ref<Record<string, ResolutionTransition>>({});
const completionTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
const usedResolutionTokens = new Map<string, number>();

const displaySections = computed<Array<{
  key: SectionKey;
  label: string;
  count: number;
  items: DisplayHabitItem[];
}>>(() => {
  const sectionMap: Record<SectionKey, { key: SectionKey; label: string; items: DisplayHabitItem[] }> = {
    'due-today': { key: 'due-today', label: 'Due Today', items: [...props.summary.dueToday] },
    'in-progress': { key: 'in-progress', label: 'In Progress', items: [...props.summary.inProgress] },
    completed: {
      key: 'completed',
      label: 'Completed',
      items: props.summary.completed.filter((item) => completionTransitions.value[item.habitId]?.targetBucket !== 'completed')
    },
    behind: {
      key: 'behind',
      label: 'Behind',
      items: props.summary.behind.filter((item) => completionTransitions.value[item.habitId]?.targetBucket !== 'behind')
    }
  };

  for (const [habitId, transition] of Object.entries(completionTransitions.value)) {
    const sourceSection = sectionMap[transition.sourceBucket];
    if (!sourceSection) continue;
    const alreadyPresent = sourceSection.items.some((item) => item.habitId === habitId);
    if (alreadyPresent) continue;

    const animatedItem: DisplayHabitItem = {
      ...transition.item,
      bucket: transition.sourceBucket,
      transientResolution: {
        targetBucket: transition.targetBucket
      }
    };
    const insertionIndex = Math.max(0, Math.min(transition.sourceIndex, sourceSection.items.length));
    sourceSection.items.splice(insertionIndex, 0, animatedItem);
  }

  return (['due-today', 'in-progress', 'completed', 'behind'] as SectionKey[]).map((key) => ({
    key,
    label: sectionMap[key].label,
    count: sectionMap[key].items.length,
    items: sectionMap[key].items
  }));
});

const renderedSections = computed(() => {
  if (props.showStatusFilters) return displaySections.value;
  const items = displaySections.value.flatMap((section) => section.items);
  return [{ key: 'all' as const, label: '', count: items.length, items }];
});

const expanded = ref<Record<SectionKey, boolean>>({
  'due-today': true,
  'in-progress': false,
  completed: false,
  'behind': false
});

watch(
  () => displaySections.value.map((section) => section.count) as [number, number, number, number],
  ([dueTodayCount, inProgressCount, completedCount, behindCount]) => {
    const next: Record<SectionKey, boolean> = {
      ...expanded.value,
      'due-today': dueTodayCount > 0 ? expanded.value['due-today'] : false,
      'in-progress': inProgressCount > 0 ? expanded.value['in-progress'] : false,
      completed: completedCount > 0 ? expanded.value.completed : false,
      'behind': behindCount > 0 ? expanded.value.behind : false
    };

    const anyExpanded = next['due-today'] || next['in-progress'] || next.completed || next.behind;
    if (!anyExpanded) {
      if (dueTodayCount > 0) next['due-today'] = true;
      else if (inProgressCount > 0) next['in-progress'] = true;
      else if (completedCount > 0) next.completed = true;
      else if (behindCount > 0) next.behind = true;
    }

    expanded.value = next;
  },
  { immediate: true }
);

function clearCompletionTransition(habitId: string) {
  const timeoutId = completionTimeouts.get(habitId);
  if (timeoutId) {
    clearTimeout(timeoutId);
    completionTimeouts.delete(habitId);
  }

  if (!completionTransitions.value[habitId]) return;
  const { [habitId]: _removed, ...next } = completionTransitions.value;
  completionTransitions.value = next;
}

watch(
  () => [props.summary, props.resolutionMotions ?? {}] as const,
  ([summary, resolutionMotions]) => {
    const nextItemsById: Record<string, { bucket: SectionKey; index: number; item: HomeHabitSummaryItem }> = {};
    const sectionEntries: Array<{ key: SectionKey; items: HomeHabitSummaryItem[] }> = [
      { key: 'due-today', items: summary.dueToday },
      { key: 'in-progress', items: summary.inProgress },
      { key: 'completed', items: summary.completed },
      { key: 'behind', items: summary.behind }
    ];

    for (const section of sectionEntries) {
      section.items.forEach((item, index) => {
        nextItemsById[item.habitId] = { bucket: section.key, index, item };
      });
    }

    const previousMap = previousItemsById.value;
    for (const [habitId, transition] of Object.entries({ ...completionTransitions.value })) {
      const latest = nextItemsById[habitId];
      const latestMotion = resolutionMotions[habitId];
      if (!latest || (latestMotion && latestMotion.token > transition.animationToken)) {
        clearCompletionTransition(habitId);
      }
    }

    for (const completedItem of summary.completed) {
      const previous = previousMap[completedItem.habitId];
      const motion = resolutionMotions[completedItem.habitId];
      const animationToken = motion?.token ?? 0;
      if (!previous || previous.bucket === 'completed' || completionTransitions.value[completedItem.habitId]) continue;
      if (previous.bucket !== 'due-today' && previous.bucket !== 'in-progress' && previous.bucket !== 'behind') continue;
      if (motion?.outcome !== 'completed' || animationToken <= (usedResolutionTokens.get(completedItem.habitId) ?? 0)) continue;

      completionTransitions.value = {
        ...completionTransitions.value,
        [completedItem.habitId]: {
          item: completedItem,
          sourceBucket: previous.bucket,
          sourceIndex: previous.index,
          targetBucket: 'completed',
          animationToken
        }
      };
      usedResolutionTokens.set(completedItem.habitId, animationToken);

      const timeoutId = setTimeout(() => {
        clearCompletionTransition(completedItem.habitId);
      }, prefersReducedMotion() ? 0 : COMPLETION_HANDOFF_MS);
      completionTimeouts.set(completedItem.habitId, timeoutId);
    }

    for (const behindItem of summary.behind) {
      const previous = previousMap[behindItem.habitId];
      const motion = resolutionMotions[behindItem.habitId];
      const animationToken = motion?.token ?? 0;
      if (!previous || previous.bucket === 'behind' || completionTransitions.value[behindItem.habitId]) continue;
      if (previous.bucket !== 'due-today' && previous.bucket !== 'in-progress' && previous.bucket !== 'completed') continue;
      if (motion?.outcome !== 'behind' || animationToken <= (usedResolutionTokens.get(behindItem.habitId) ?? 0)) continue;

      completionTransitions.value = {
        ...completionTransitions.value,
        [behindItem.habitId]: {
          item: behindItem,
          sourceBucket: previous.bucket,
          sourceIndex: previous.index,
          targetBucket: 'behind',
          animationToken
        }
      };
      usedResolutionTokens.set(behindItem.habitId, animationToken);

      const timeoutId = setTimeout(() => {
        clearCompletionTransition(behindItem.habitId);
      }, prefersReducedMotion() ? 0 : COMPLETION_HANDOFF_MS);
      completionTimeouts.set(behindItem.habitId, timeoutId);
    }

    for (const [habitId, transition] of Object.entries({ ...completionTransitions.value })) {
      const latest = nextItemsById[habitId];
      if (!latest || latest.bucket !== transition.targetBucket) continue;
      completionTransitions.value = {
        ...completionTransitions.value,
        [habitId]: { ...transition, item: latest.item }
      };
    }

    previousItemsById.value = nextItemsById;
  },
  { immediate: true, deep: true }
);

onBeforeUnmount(() => {
  for (const timeoutId of completionTimeouts.values()) clearTimeout(timeoutId);
  completionTimeouts.clear();
});

const toggleSection = (key: SectionKey | 'all') => {
  if (key === 'all') return;
  const section = displaySections.value.find((s) => s.key === key);
  if (!section || section.count === 0) return;
  expanded.value = {
    ...expanded.value,
    [key]: !expanded.value[key]
  };
};

const isSectionExpanded = (key: SectionKey | 'all') => (
  key === 'all' || expanded.value[key]
);

const effectiveProgressTone = (item: HomeHabitSummaryItem): 'success' | 'warning' | 'error' | 'neutral' => {
  return item.progressTone;
};

const tileShellClass = (_item: HomeHabitSummaryItem) => {
  return 'ring-0 [box-shadow:none]';
};

const tileShellStyle = (_item: HomeHabitSummaryItem) => {
  return {} as Record<string, string>;
};

const progressTrackClass = () => {
  return 'border-[color:color-mix(in_srgb,var(--ui-border)_64%,transparent)] bg-[color:var(--home-habit-progress-track-bg)]';
};

const progressFillClass = (item: HomeHabitSummaryItem) => {
  const tone = effectiveProgressTone(item);
  // Match Habits page tile shades.
  if (tone === 'success') return 'bg-[var(--habit-tile-success-bg)]';
  if (tone === 'warning') return 'bg-[var(--habit-tile-warning-bg)]';
  if (tone === 'error') return 'bg-[var(--habit-tile-error-bg)]';
  return 'bg-[var(--home-habit-progress-neutral-fill)]';
};

const progressLabelClass = (item: HomeHabitSummaryItem) => {
  const tone = effectiveProgressTone(item);
  if (tone === 'success') return 'text-[var(--journal-green-text)]';
  if (tone === 'warning') return 'text-[var(--journal-amber-text)]';
  if (tone === 'error') return 'text-[var(--journal-red-text)]';
  return 'text-muted';
};

const statusDotClass = (item: HomeHabitSummaryItem | DisplayHabitItem) => {
  if (transitionTargetBucket(item) === 'completed') return 'bg-[var(--home-habit-dot-success)]';
  if (transitionTargetBucket(item) === 'behind') return 'bg-[var(--home-habit-dot-error)]';
  if (item.bucket === 'due-today') return 'bg-[var(--home-habit-dot-attention)]';
  if (item.bucket === 'completed') return 'bg-[var(--home-habit-dot-success)]';
  if (item.bucket === 'behind') return 'bg-[var(--home-habit-dot-error)]';

  const tone = effectiveProgressTone(item);
  if (tone === 'success') return 'bg-[var(--home-habit-dot-success)]';
  if (tone === 'warning') return 'bg-[var(--home-habit-dot-warning)]';
  if (tone === 'error') return 'bg-[var(--home-habit-dot-error)]';
  return 'bg-[var(--home-habit-dot-neutral)]';
};

const progressFillStyle = (item: HomeHabitSummaryItem) => ({
  width: `${item.progressFill <= 0 ? 0 : Math.max(8, Math.min(item.progressFill, 1) * 100)}%`
});

const transitionTargetBucket = (item: HomeHabitSummaryItem | DisplayHabitItem): 'completed' | 'behind' | null => (
  'transientResolution' in item && item.transientResolution
    ? item.transientResolution.targetBucket
    : null
);

const completionGlowClass = (item: HomeHabitSummaryItem | DisplayHabitItem) => (
  transitionTargetBucket(item) === 'completed'
    ? 'home-habit-resolution-ring home-habit-resolution-ring-success'
    : transitionTargetBucket(item) === 'behind'
      ? 'home-habit-resolution-ring home-habit-resolution-ring-error'
      : ''
);

const completionStatusDotClass = (item: HomeHabitSummaryItem | DisplayHabitItem) => (
  transitionTargetBucket(item) === 'completed'
    ? 'home-habit-completion-dot home-habit-completion-dot-success'
    : transitionTargetBucket(item) === 'behind'
      ? 'home-habit-completion-dot home-habit-completion-dot-error'
      : ''
);

const isCompletedHabit = (item: HomeHabitSummaryItem | DisplayHabitItem) => (
  transitionTargetBucket(item) === 'completed' || item.bucket === 'completed'
);

const sectionCountClass = (section: { key: SectionKey | 'all'; count: number }) => {
  const toneClass = section.count === 0
    ? 'bg-muted/55 text-muted opacity-80'
    : section.key === 'due-today'
      ? 'border border-[color:var(--habit-count-attention-border)] bg-[var(--habit-count-attention-bg)] text-[var(--habit-count-attention-text)]'
      : section.key === 'completed'
        ? 'bg-[var(--habit-tile-success-bg)] text-[var(--journal-green-text)]'
        : section.key === 'behind'
          ? 'bg-[var(--habit-tile-error-bg)] text-[var(--journal-red-text)]'
          : 'border border-[color:var(--habit-in-progress-border)] bg-[color:var(--habit-in-progress-bg)] text-[var(--habit-in-progress-text)]';
  return [
    'flex h-full p-2 aspect-square text-xs inline-flex items-center justify-center rounded-full font-semibold leading-none transition-opacity backdrop-blur-[2px]',
    toneClass
  ].join(' ');
};

const habitsCardStyle = computed<CSSProperties>(() => {
  return {};
});
</script>

<template>
  <UCard
    :style="habitsCardStyle"
    :ui="{
      root: 'home-dashboard-card overflow-hidden rounded-md border border-transparent ring-0 shadow-none',
      header: 'relative px-5 py-3.5 sm:px-6',
    }"
  >
    <template #header>
      <NuxtLink
        :to="pageTo"
        class="-ml-1 inline-flex min-h-6 items-center gap-1.5 rounded-full px-1 py-0.5 text-left align-middle transition-colors duration-150 hover:text-[color:color-mix(in_srgb,var(--ui-text)_84%,transparent)] focus:outline-none focus-visible:text-[color:color-mix(in_srgb,var(--ui-text)_84%,transparent)] focus-visible:ring-2 focus-visible:ring-primary/30"
        aria-label="Open Habits"
      >
        <UIcon name="i-lucide-circle-check-big" class="size-4 mr-1" />
        <h2 class="text-xs font-semibold uppercase tracking-[0.12em] text-default">Habits</h2>
      </NuxtLink>
    </template>

    <div v-if="summary.totalCount === 0 && !emptyDismissed" class="px-1 pb-2 pt-1">
      <div class="rounded-sm bg-[var(--home-story-tile-bg)] px-4 py-4">
        <div class="flex items-center justify-between gap-4">
          <div class="min-w-0 flex-1 space-y-1">
            <div class="text-[0.94rem] font-semibold leading-snug text-default">No habits added yet</div>
            <p class="text-sm leading-relaxed text-toned">Add one habit to start tracking today.</p>
          </div>
          <div class="flex shrink-0 items-center gap-3">
            <AppButton
              size="md"
              class="h-10 px-4"
              @click="emit('addHabit')"
            >
              Add Habit
            </AppButton>
            <button
              type="button"
              class="inline-flex size-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-muted/50 hover:text-default focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              aria-label="Dismiss habits prompt"
              @click="emit('dismissEmpty')"
            >
              <UIcon name="i-lucide-x" class="size-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>

    <div v-else class="-mt-3">
      <section
        v-for="section in renderedSections"
        :key="section.key"
        :class="props.showStatusFilters ? 'py-3' : 'px-1 pb-2 pt-1'"
      >
        <button
          v-if="props.showStatusFilters"
          type="button"
          class="group flex w-full h-full items-center gap-3 rounded-sm pb-2 text-left transition-colors"
          :class="section.count === 0
            ? 'cursor-default opacity-95'
            : 'hover:bg-muted/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40'"
          :aria-expanded="section.count > 0 ? isSectionExpanded(section.key) : false"
          :aria-disabled="section.count === 0"
          :tabindex="section.count === 0 ? -1 : 0"
          @click="toggleSection(section.key)"
        >
          <span
            v-if="section.count > 0"
            class="flex items-center justify-center rounded-full bg-transparent text-muted transition-colors duration-200 group-hover:bg-muted/20 group-focus-visible:ring-1 group-focus-visible:ring-primary/40"
            :class="isSectionExpanded(section.key) ? 'rotate-180' : ''"
          >
            <UIcon name="i-lucide-chevron-down" class="h-4 w-4" />
          </span>

          <span class="text-xs font-semibold uppercase tracking-[0.12em]" :class="section.count === 0 ? 'text-muted' : 'text-default'">
            {{ section.label }}
          </span>

          <span :class="sectionCountClass(section)">
            {{ section.count }}
          </span>
        </button>

        <div v-if="section.count > 0 && isSectionExpanded(section.key)" :class="props.showStatusFilters ? 'pt-1.5' : ''">
            <TransitionGroup
              tag="div"
              class="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-4"
              :class="props.showStatusFilters ? 'pt-2' : 'pt-1'"
            >
	              <button
	                v-for="item in section.items"
	                :key="item.habitId"
	                type="button"
	                class="group relative isolate min-w-[15rem] overflow-hidden rounded-sm border border-transparent bg-[var(--home-story-tile-bg)] p-3 text-left shadow-sm transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-[var(--home-story-tile-hover-bg)] hover:shadow-md dark:shadow-lg dark:shadow-black/20 dark:hover:shadow-xl dark:hover:shadow-black/30"
	                :class="tileShellClass(item)"
	                :style="tileShellStyle(item)"
	                @click="emit('openHabitDay', item.habitId)"
	              >
                  <div
                    v-if="transitionTargetBucket(item)"
                    aria-hidden="true"
                    class="pointer-events-none absolute inset-0 rounded-sm"
                    :class="completionGlowClass(item)"
                  />
		                <div class="flex flex-col gap-1.5">
		                  <div class="flex min-w-0 items-start gap-2">
                        <span
                          class="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                          :class="[statusDotClass(item), completionStatusDotClass(item)]"
                          aria-hidden="true"
                        />
		                    <div class="flex min-w-0 flex-1 items-start gap-1.5">
                          <div class="line-clamp-2 min-w-0 text-sm font-semibold leading-snug text-default">{{ item.title }}</div>
                          <UIcon
                            v-if="isCompletedHabit(item)"
                            name="i-solar-check-circle-bold"
                            class="mt-[0.08rem] size-4 shrink-0 text-green-500 dark:text-green-200"
                            aria-label="Completed"
                          />
                        </div>
	                    <div class="inline-flex min-w-0 shrink-0 items-center gap-1 pt-0.5 text-[10px] font-medium uppercase tracking-[0.1em] text-muted">
	                      <span aria-hidden="true" class="h-3 w-px bg-default/65" />
	                      <span class="max-w-[7.75rem] truncate">{{ item.cadenceLabel }}</span>
                    </div>
                  </div>

                  <div class="flex items-center gap-1 pt-0.5">
                    <div class="relative h-2.5 flex-1 overflow-hidden rounded-full border-0" :class="progressTrackClass()">
                      <div
                        v-if="item.progressFill > 0"
                        class="absolute inset-y-0 left-0 rounded-full transition-[width] duration-200"
                        :class="progressFillClass(item)"
                        :style="progressFillStyle(item)"
                      />
                    </div>

                    <div
                      class="min-w-[3.1rem] shrink-0 text-right text-[11px] font-semibold leading-tight"
                      :class="progressLabelClass(item)"
                    >
                      {{ item.progressLabel }}
                    </div>
                  </div>
                </div>
              </button>
            </TransitionGroup>
        </div>
      </section>

    </div>
  </UCard>
</template>

<style scoped>
.home-habit-resolution-ring {
  --home-habit-resolution-ring-color: currentColor;
  --home-habit-resolution-ring-width: 1.25px;
  position: absolute;
  inset: 0;
  border-radius: inherit;
  opacity: 0;
  animation: homeHabitResolutionRingFade 1680ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.home-habit-resolution-ring-success {
  --home-habit-resolution-ring-color: color-mix(in srgb, var(--habit-tile-success-bg) 82%, white 18%);
}

.home-habit-resolution-ring-error {
  --home-habit-resolution-ring-color: color-mix(in srgb, var(--habit-tile-error-bg) 82%, white 18%);
}

.home-habit-resolution-ring::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  border: var(--home-habit-resolution-ring-width) solid var(--home-habit-resolution-ring-color);
  box-shadow:
    0 0 0 0 color-mix(in srgb, var(--home-habit-resolution-ring-color) 0%, transparent),
    inset 0 0 0 0 color-mix(in srgb, var(--home-habit-resolution-ring-color) 0%, transparent);
  opacity: 0;
  animation: homeHabitResolutionBorderPulse 1480ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.home-habit-resolution-ring::after {
  content: '';
  position: absolute;
  top: 8%;
  bottom: 8%;
  left: -34%;
  width: 40%;
  border-radius: inherit;
  background: linear-gradient(
    105deg,
    transparent 0%,
    color-mix(in srgb, white 52%, transparent) 42%,
    transparent 74%
  );
  opacity: 0;
  transform: translateX(0) skewX(-16deg);
  animation: homeHabitResolutionSheen 1120ms cubic-bezier(0.22, 1, 0.36, 1) 120ms forwards;
}

.home-habit-completion-dot {
  animation: homeHabitCompletionDotPulse 1080ms cubic-bezier(0.22, 1, 0.36, 1) 1;
}

.home-habit-completion-dot-success {
  background: var(--home-habit-dot-success);
}

.home-habit-completion-dot-error {
  background: var(--home-habit-dot-error);
}
.v-move,
.v-enter-active,
.v-leave-active {
  transition: all 360ms ease;
}

.v-enter-from {
  opacity: 0;
  transform: translateY(6px) scale(0.985);
}

.v-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.985);
}

@keyframes homeHabitResolutionBorderPulse {
  0% {
    opacity: 0;
    box-shadow:
      0 0 0 0 color-mix(in srgb, var(--home-habit-resolution-ring-color) 0%, transparent),
      inset 0 0 0 0 color-mix(in srgb, var(--home-habit-resolution-ring-color) 0%, transparent);
  }
  16% {
    opacity: 1;
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--home-habit-resolution-ring-color) 22%, transparent),
      inset 0 0 0 0 color-mix(in srgb, var(--home-habit-resolution-ring-color) 0%, transparent);
  }
  62% {
    opacity: 1;
    box-shadow:
      0 0 0 2px color-mix(in srgb, var(--home-habit-resolution-ring-color) 14%, transparent),
      inset 0 0 0 0 color-mix(in srgb, var(--home-habit-resolution-ring-color) 0%, transparent);
  }
  100% {
    opacity: 0;
    box-shadow:
      0 0 0 0 color-mix(in srgb, var(--home-habit-resolution-ring-color) 0%, transparent),
      inset 0 0 0 0 color-mix(in srgb, var(--home-habit-resolution-ring-color) 0%, transparent);
  }
}

@keyframes homeHabitResolutionRingFade {
  0% {
    opacity: 0;
  }
  8% {
    opacity: 1;
  }
  88% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}

@keyframes homeHabitResolutionSheen {
  0% {
    opacity: 0;
    transform: translateX(0) skewX(-16deg);
  }
  18% {
    opacity: 0.48;
  }
  100% {
    opacity: 0;
    transform: translateX(360%) skewX(-16deg);
  }
}

@keyframes homeHabitCompletionDotPulse {
  0%,
  100% {
    transform: scale(1);
  }
  32% {
    transform: scale(1.55);
  }
  58% {
    transform: scale(1.16);
  }
}

@media (prefers-reduced-motion: reduce) {
  .home-habit-resolution-ring,
  .home-habit-resolution-ring::before,
  .home-habit-resolution-ring::after,
  .home-habit-completion-dot,
  .v-move,
  .v-enter-active,
  .v-leave-active {
    animation: none;
    transition: none;
  }

  .home-habit-resolution-ring,
  .home-habit-resolution-ring::before {
    opacity: 1;
  }
}
</style>
