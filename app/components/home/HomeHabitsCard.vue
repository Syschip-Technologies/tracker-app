<script setup lang="ts">
import type { CSSProperties } from 'vue';
import type { HomeHabitSummaryItem, HomeHabitsSummary } from '~~/lib/domain/home';

type SectionKey = 'due-today' | 'in-progress' | 'completed' | 'behind';

const props = defineProps<{
  summary: HomeHabitsSummary;
  wide?: boolean;
}>();

const emit = defineEmits<{
  openHabits: [];
  openHabitDay: [habitId: string];
}>();

const sections = computed<Array<{
  key: SectionKey;
  label: string;
  count: number;
  items: HomeHabitSummaryItem[];
}>>(() => [
  { key: 'due-today', label: 'Due Today', count: props.summary.dueTodayCount, items: props.summary.dueToday },
  { key: 'in-progress', label: 'In Progress', count: props.summary.inProgressCount, items: props.summary.inProgress },
  { key: 'completed', label: 'Completed', count: props.summary.completedCount, items: props.summary.completed },
  { key: 'behind', label: 'Behind', count: props.summary.behindCount, items: props.summary.behind }
]);

const expanded = ref<Record<SectionKey, boolean>>({
  'due-today': true,
  'in-progress': false,
  completed: false,
  'behind': false
});

watch(
  () => [props.summary.dueTodayCount, props.summary.inProgressCount, props.summary.completedCount, props.summary.behindCount] as const,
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

const toggleSection = (key: SectionKey) => {
  const section = sections.value.find((s) => s.key === key);
  if (!section || section.count === 0) return;
  expanded.value = {
    ...expanded.value,
    [key]: !expanded.value[key]
  };
};

const effectiveProgressTone = (item: HomeHabitSummaryItem): 'success' | 'warning' | 'error' | 'neutral' => {
  if (item.bucket === 'due-today' && item.progressTone === 'neutral') return 'warning';
  return item.progressTone;
};

const tileShellClass = (_item: HomeHabitSummaryItem) => {
  return 'tracker-card-tile border border-transparent ring-0';
};

const tileShellStyle = (_item: HomeHabitSummaryItem) => {
  return {} as Record<string, string>;
};

const progressTrackClass = () => {
  return 'border-[color:color-mix(in_srgb,var(--ui-border)_72%,transparent)] bg-[color:var(--habit-count-neutral-bg)]';
};

const progressFillClass = (item: HomeHabitSummaryItem) => {
  const tone = effectiveProgressTone(item);
  // Match Habits page tile shades.
  if (tone === 'success') return 'bg-[var(--habit-tile-success-bg)]';
  if (tone === 'warning') return 'bg-[var(--home-habit-warning-bg)]';
  if (tone === 'error') return 'bg-[var(--habit-tile-error-bg)]';
  return 'bg-[var(--ui-border)]';
};

const progressLabelClass = (item: HomeHabitSummaryItem) => {
  const tone = effectiveProgressTone(item);
  if (tone === 'success') return 'text-[var(--journal-green-text)]';
  if (tone === 'warning') return 'text-[var(--journal-yellow-text)]';
  if (tone === 'error') return 'text-[var(--journal-red-text)]';
  return 'text-muted';
};

const progressFillStyle = (item: HomeHabitSummaryItem) => ({
  width: `${item.progressFill <= 0 ? 0 : Math.max(8, Math.min(item.progressFill, 1) * 100)}%`
});

const sectionCountClass = (section: { key: SectionKey; count: number }) => {
  const toneClass = section.count === 0
    ? 'bg-muted/55 text-muted opacity-80'
    : section.key === 'due-today'
      ? 'bg-[var(--home-habit-warning-bg)] text-[var(--journal-yellow-text)]'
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
  if (props.summary.dueTodayCount !== 0) {
    return {
      '--home-habits-accent': 'transparent'
    };
  }

  return {
    '--home-habits-accent': 'var(--journal-green-bg)',
    background: 'linear-gradient(180deg, color-mix(in srgb, var(--home-habits-accent) var(--tracker-card-accent-top-strength), var(--tracker-card-accent-top-target)) 0%, color-mix(in srgb, var(--home-habits-accent) var(--tracker-card-accent-bottom-strength), var(--tracker-card-accent-bottom-target)) 100%), radial-gradient(140% 74% at 50% -12%, var(--tracker-card-neutral-glow) 0%, transparent 60%), linear-gradient(145deg, var(--tracker-card-neutral-sheen) 0%, transparent 36%), linear-gradient(180deg, var(--tracker-card-top-wash) 0%, var(--tracker-card-bg) 20%, color-mix(in srgb, var(--tracker-card-bg) 96%, var(--tracker-card-bottom-wash)) 100%)',
    borderColor: 'color-mix(in srgb, var(--home-habits-accent) 14%, var(--ui-border))'
  };
});
</script>

<template>
  <UCard
    :style="habitsCardStyle"
    :ui="{
      root: 'tracker-card-surface overflow-hidden rounded-[1rem] border border-transparent ring-0 shadow-none',
      header: 'relative px-5 py-3.5 sm:px-6 after:pointer-events-none after:absolute after:inset-x-5 after:bottom-0 after:h-px after:bg-gradient-to-r after:from-transparent after:via-default/75 after:to-transparent sm:after:inset-x-6',
    }"
  >
    <template #header>
      <div class="flex items-center gap-1.5">
        <UIcon name="i-lucide-check-square" class="size-4 mr-1" />
        <h2 class="text-xs font-semibold uppercase tracking-[0.12em] text-default">Habits</h2>
        <UButton
          icon="i-lucide-arrow-up-right"
          color="neutral"
          variant="ghost"
          size="xs"
          aria-label="Open Habits"
          @click="emit('openHabits')"
        />
      </div>
    </template>

    <div class="-mt-3">
      <section
        v-for="section in sections"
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
            <div
              class="grid gap-4 pt-2"
              :class="wide ? 'sm:grid-cols-2 xl:grid-cols-3' : 'sm:grid-cols-2'"
            >
	              <button
	                v-for="item in section.items"
	                :key="item.habitId"
	                type="button"
	                class="group relative rounded-[0.95rem] border p-3 text-left transition-transform duration-150 hover:-translate-y-0.5 hover:shadow-[var(--tracker-card-shadow)]"
	                :class="tileShellClass(item)"
	                :style="tileShellStyle(item)"
	                @click="emit('openHabitDay', item.habitId)"
	              >
	                <UTooltip
	                  v-if="item.bucket === 'due-today'"
	                  text="Due today"
	                  :delay-duration="0"
	                  :content="{ side: 'bottom', align: 'start', sideOffset: 10 }"
		                >
		                  <div
		                    class="absolute left-0 top-0 z-10 flex size-7 items-center justify-center rounded-br-sm rounded-tl-[0.95rem] bg-[var(--habit-pill-warning-bg)] ring-1 ring-inset ring-[var(--habit-fill-warning-edge)]"
		                    aria-label="Due today"
		                  >
		                    <UIcon name="i-lucide-alarm-clock" class="size-3.5 text-[var(--habit-mark-warning)]" aria-hidden="true" />
		                  </div>
		                </UTooltip>

		                <div class="flex flex-col gap-1.5">
		                  <div class="flex min-w-0 items-start gap-2" :class="item.bucket === 'due-today' ? 'pl-6' : ''">
		                    <div class="line-clamp-2 flex-1 text-sm font-semibold leading-snug text-default">{{ item.title }}</div>
	                    <div class="inline-flex min-w-0 shrink-0 items-center gap-1 pt-0.5 text-[10px] font-medium uppercase tracking-[0.1em] text-muted">
	                      <span aria-hidden="true" class="h-3 w-px bg-default/65" />
	                      <span class="max-w-[7.75rem] truncate">{{ item.cadenceLabel }}</span>
                    </div>
                  </div>

                  <div class="flex items-center gap-1 pt-0.5">
                    <div class="relative h-2.5 flex-1 overflow-hidden rounded-full border" :class="progressTrackClass()">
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
            </div>
        </div>
      </section>

      <div v-if="summary.totalCount === 0" class="space-y-5 pt-1">
        <p class="mx-auto max-w-[18rem] text-center text-sm leading-relaxed text-toned">
          Start with one habit you want visible every day.
        </p>
        <div class="flex justify-center">
          <UButton color="neutral" variant="soft" size="sm" class="inline-flex h-9 items-center rounded-full px-4 text-xs font-semibold leading-none" @click="emit('openHabits')">
            Add Habit
          </UButton>
        </div>
      </div>
    </div>
  </UCard>
</template>
