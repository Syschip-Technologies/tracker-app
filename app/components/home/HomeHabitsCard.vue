<script setup lang="ts">
import type { CSSProperties } from 'vue';
import type { HomeHabitSummaryItem, HomeHabitsSummary } from '~~/lib/domain/home';

type SectionKey = 'due-today' | 'in-progress' | 'completed' | 'behind';
type DisplayHabitItem = HomeHabitSummaryItem & {
  transientCompletion?: boolean;
};
type CompletionTransition = {
  item: HomeHabitSummaryItem;
  sourceBucket: Exclude<SectionKey, 'completed'>;
  sourceIndex: number;
};

const COMPLETION_HANDOFF_MS = 1480;

const props = defineProps<{
  summary: HomeHabitsSummary;
  pageTo: string;
  wide?: boolean;
  completionAnimationTokens?: Record<string, number>;
}>();

const emit = defineEmits<{
  openHabitDay: [habitId: string];
}>();

const previousItemsById = ref<Record<string, { bucket: SectionKey; index: number; item: HomeHabitSummaryItem }>>({});
const completionTransitions = ref<Record<string, CompletionTransition>>({});
const completionTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
const completionTransitionIds = computed(() => new Set(Object.keys(completionTransitions.value)));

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
      items: props.summary.completed.filter((item) => !completionTransitionIds.value.has(item.habitId))
    },
    behind: { key: 'behind', label: 'Behind', items: [...props.summary.behind] }
  };

  for (const [habitId, transition] of Object.entries(completionTransitions.value)) {
    const sourceSection = sectionMap[transition.sourceBucket];
    if (!sourceSection) continue;
    const alreadyPresent = sourceSection.items.some((item) => item.habitId === habitId);
    if (alreadyPresent) continue;

    const animatedItem: DisplayHabitItem = {
      ...transition.item,
      bucket: transition.sourceBucket,
      transientCompletion: true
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
  () => [props.summary, props.completionAnimationTokens ?? {}] as const,
  ([summary, completionAnimationTokens]) => {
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

    for (const completedItem of summary.completed) {
      const animationToken = completionAnimationTokens[completedItem.habitId];
      if (typeof animationToken !== 'number') continue;
      const previous = previousMap[completedItem.habitId];
      if (!previous || previous.bucket === 'completed' || completionTransitions.value[completedItem.habitId]) continue;
      if (previous.bucket !== 'due-today' && previous.bucket !== 'in-progress' && previous.bucket !== 'behind') continue;

      completionTransitions.value = {
        ...completionTransitions.value,
        [completedItem.habitId]: {
          item: completedItem,
          sourceBucket: previous.bucket,
          sourceIndex: previous.index
        }
      };

      const timeoutId = setTimeout(() => {
        clearCompletionTransition(completedItem.habitId);
      }, COMPLETION_HANDOFF_MS);
      completionTimeouts.set(completedItem.habitId, timeoutId);
    }

    for (const habitId of Object.keys(completionTransitions.value)) {
      if (!nextItemsById[habitId]) clearCompletionTransition(habitId);
    }

    previousItemsById.value = nextItemsById;
  },
  { immediate: true, deep: true }
);

onBeforeUnmount(() => {
  for (const timeoutId of completionTimeouts.values()) clearTimeout(timeoutId);
  completionTimeouts.clear();
});

const toggleSection = (key: SectionKey) => {
  const section = displaySections.value.find((s) => s.key === key);
  if (!section || section.count === 0) return;
  expanded.value = {
    ...expanded.value,
    [key]: !expanded.value[key]
  };
};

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

const statusDotClass = (item: HomeHabitSummaryItem) => {
  if ('transientCompletion' in item && item.transientCompletion) return 'bg-[var(--home-habit-dot-success)]';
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

const isCompletionTransitionItem = (item: HomeHabitSummaryItem | DisplayHabitItem) => !!('transientCompletion' in item && item.transientCompletion);

const completionGlowClass = (item: HomeHabitSummaryItem | DisplayHabitItem) => (
  isCompletionTransitionItem(item) ? 'home-habit-completion-overlay' : ''
);

const completionStatusDotClass = (item: HomeHabitSummaryItem | DisplayHabitItem) => (
  isCompletionTransitionItem(item) ? 'home-habit-completion-dot' : ''
);

const completionCheckClass = (item: HomeHabitSummaryItem | DisplayHabitItem) => (
  isCompletionTransitionItem(item) ? 'opacity-100' : 'opacity-0'
);

const sectionCountClass = (section: { key: SectionKey; count: number }) => {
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
        class="home-section-link focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        aria-label="Open Habits"
      >
        <UIcon name="i-lucide-check-square" class="size-4 mr-1" />
        <h2 class="text-xs font-semibold uppercase tracking-[0.12em] text-default">Habits</h2>
      </NuxtLink>
    </template>

    <div class="-mt-3">
      <section
        v-for="section in displaySections"
        :key="section.key"
        class="py-3"
      >
        <button
          type="button"
          class="group flex w-full h-full items-center gap-3 rounded-xl text-left transition-colors"
          :class="section.count === 0
            ? 'cursor-default opacity-95'
            : 'hover:bg-muted/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40'"
          :aria-expanded="section.count > 0 ? expanded[section.key] : false"
          :aria-disabled="section.count === 0"
          :tabindex="section.count === 0 ? -1 : 0"
          @click="toggleSection(section.key)"
        >
          <span
            v-if="section.count > 0"
            class="flex items-center justify-center rounded-full bg-muted/40 text-muted transition-transform duration-200 group-focus-visible:ring-1 group-focus-visible:ring-primary/40"
            :class="expanded[section.key] ? 'rotate-180' : ''"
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

        <div v-if="section.count > 0 && expanded[section.key]" class="pt-1.5">
            <TransitionGroup
              tag="div"
              class="grid gap-4 pt-2"
              :class="wide ? 'sm:grid-cols-2 xl:grid-cols-3' : 'sm:grid-cols-2'"
            >
	              <button
	                v-for="item in section.items"
	                :key="item.habitId"
	                type="button"
	                class="group relative rounded-sm border border-transparent bg-[var(--home-story-tile-bg)] p-3 text-left shadow-sm transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-[var(--home-story-tile-hover-bg)] hover:shadow-md dark:shadow-lg dark:shadow-black/20 dark:hover:shadow-xl dark:hover:shadow-black/30"
	                :class="tileShellClass(item)"
	                :style="tileShellStyle(item)"
	                @click="emit('openHabitDay', item.habitId)"
	              >
                  <div aria-hidden="true" class="pointer-events-none absolute inset-0 rounded-sm" :class="completionGlowClass(item)" />
                  <div class="pointer-events-none absolute right-2 top-2 flex items-center justify-center">
                    <span
                      class="inline-flex size-5 items-center justify-center rounded-full bg-[color:var(--habit-tile-success-bg)] text-[var(--journal-green-text)] shadow-sm transition-opacity duration-200"
                      :class="completionCheckClass(item)"
                      aria-hidden="true"
                    >
                      <UIcon name="i-lucide-check" class="size-3.5" />
                    </span>
                  </div>
		                <div class="flex flex-col gap-1.5">
		                  <div class="flex min-w-0 items-start gap-2">
                        <span
                          class="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                          :class="[statusDotClass(item), completionStatusDotClass(item)]"
                          aria-hidden="true"
                        />
		                    <div class="line-clamp-2 flex-1 text-sm font-semibold leading-snug text-default">{{ item.title }}</div>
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

      <div v-if="summary.totalCount === 0" class="space-y-5 pt-1">
        <p class="mx-auto max-w-[18rem] text-center text-sm leading-relaxed text-toned">
          Start with one habit you want visible every day.
        </p>
        <div class="flex justify-center">
          <UButton
            :to="pageTo"
            color="neutral"
            variant="outline"
            size="sm"
            class="app-soft-primary-action inline-flex h-9 items-center rounded-full px-4 text-xs font-semibold leading-none"
          >
            Add Habit
          </UButton>
        </div>
      </div>
    </div>
  </UCard>
</template>

<style scoped>
.home-habit-completion-overlay {
  background:
    radial-gradient(120% 90% at 50% 100%, color-mix(in srgb, var(--habit-tile-success-bg) 24%, transparent) 0%, transparent 72%),
    linear-gradient(112deg, transparent 0%, color-mix(in srgb, white 54%, transparent) 44%, transparent 78%);
  opacity: 0;
  animation:
    homeHabitCompletionBloom 1480ms ease-out forwards,
    homeHabitCompletionSweep 1480ms ease-out forwards;
}

.home-habit-completion-dot {
  animation: homeHabitCompletionDotPulse 1120ms cubic-bezier(0.22, 1, 0.36, 1) 1;
}
.v-move,
.v-enter-active,
.v-leave-active {
  transition: all 420ms ease;
}

.v-enter-from {
  opacity: 0;
  transform: translateY(6px) scale(0.985);
}

.v-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.985);
}

@keyframes homeHabitCompletionBloom {
  0% {
    opacity: 0;
  }
  18% {
    opacity: 0.9;
  }
  100% {
    opacity: 0.22;
  }
}

@keyframes homeHabitCompletionSweep {
  0% {
    transform: translateX(-118%) skewX(-16deg);
  }
  100% {
    transform: translateX(128%) skewX(-16deg);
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
</style>
