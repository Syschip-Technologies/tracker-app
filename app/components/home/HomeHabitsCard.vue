<script setup lang="ts">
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
const visibleSections = computed(() => sections.value.filter((section) => section.count > 0));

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

const sectionToneMap: Record<SectionKey, {
  borderColor: string;
  backgroundColor: string;
  textColor: string;
  ringColor: string;
}> = {
  'due-today': {
    borderColor: 'color-mix(in srgb, var(--journal-yellow-text) 20%, transparent)',
    backgroundColor: 'color-mix(in srgb, var(--journal-yellow-bg) 58%, var(--ui-bg))',
    textColor: 'var(--journal-yellow-text)',
    ringColor: 'color-mix(in srgb, var(--journal-yellow-bg) 58%, var(--ui-bg))'
  },
  'in-progress': {
    borderColor: 'var(--habit-in-progress-border)',
    backgroundColor: 'var(--habit-in-progress-bg)',
    textColor: 'var(--habit-in-progress-text)',
    ringColor: 'var(--habit-glass-neutral-border)'
  },
  completed: {
    borderColor: 'var(--habit-glass-success-border)',
    backgroundColor: 'var(--habit-glass-success-bg)',
    textColor: 'var(--habit-mark-success)',
    ringColor: 'var(--habit-glass-success-border)'
  },
  behind: {
    borderColor: 'color-mix(in srgb, var(--journal-red-text) 20%, transparent)',
    backgroundColor: 'color-mix(in srgb, var(--journal-red-bg) 56%, var(--ui-bg))',
    textColor: 'var(--journal-red-text)',
    ringColor: 'color-mix(in srgb, var(--journal-red-bg) 56%, var(--ui-bg))'
  }
};

const tileShellClass = (item: HomeHabitSummaryItem) => {
  if (item.bucket === 'in-progress') {
    return 'border border-[color:var(--habit-glass-neutral-border)] bg-[var(--habit-glass-neutral-bg)] shadow-[0_14px_28px_-22px_rgb(15_23_42_/_0.16)] ring-1 ring-inset ring-[color:color-mix(in_srgb,var(--ui-border)_18%,transparent)]';
  }
  return 'border border-transparent ring-1 ring-inset bg-[var(--habit-glass-neutral-bg)] shadow-[0_14px_28px_-22px_rgb(15_23_42_/_0.16)]';
};

const tileShellStyle = (item: HomeHabitSummaryItem) => {
  const key: SectionKey = item.bucket === 'due-today'
    ? 'due-today'
    : item.bucket === 'in-progress'
      ? 'in-progress'
      : item.bucket === 'completed'
        ? 'completed'
        : 'behind';
  return {
    '--tw-ring-color': sectionToneMap[key].ringColor,
    ...(key === 'completed' ? { borderColor: sectionToneMap[key].borderColor } : {})
  } as Record<string, string>;
};

const progressTrackClass = () => {
  return 'border-[color:color-mix(in_srgb,var(--ui-border)_72%,transparent)] bg-[color:var(--habit-count-neutral-bg)]';
};

const progressFillClass = (item: HomeHabitSummaryItem) => {
  const tone = effectiveProgressTone(item);
  // Match Habits page tile shades.
  if (tone === 'success') return 'bg-[var(--habit-tile-success-bg)]';
  if (tone === 'warning') return 'bg-[var(--habit-tile-warning-bg)]';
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

const pillStyle = (key: SectionKey) => {
  return {
    borderColor: sectionToneMap[key].borderColor,
    backgroundColor: sectionToneMap[key].backgroundColor,
    color: sectionToneMap[key].textColor
  };
};
</script>

<template>
  <UCard
    :ui="{
      root: 'overflow-hidden rounded-[1rem] border border-[color:color-mix(in_srgb,var(--ui-border)_70%,transparent)] bg-[color:color-mix(in_srgb,var(--ui-bg)_90%,var(--ui-bg-muted))] shadow-[0_8px_18px_rgb(15_23_42_/_0.04)] ring-1 ring-[color:color-mix(in_srgb,var(--ui-border)_28%,transparent)]',
      header: 'relative px-5 py-3.5 sm:px-6 after:pointer-events-none after:absolute after:inset-x-5 after:bottom-0 after:h-px after:bg-gradient-to-r after:from-transparent after:via-default/75 after:to-transparent sm:after:inset-x-6',
      body: '-my-2 -mx-1'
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

    <div v-if="summary.totalCount === 0" class="space-y-5">
      <div class="flex flex-wrap items-center justify-center gap-2">
        <span class="inline-flex h-9 items-center rounded-full border border-default/60 bg-default/45 px-4 text-xs font-semibold leading-none text-muted">Due Today 0</span>
        <span class="inline-flex h-9 items-center rounded-full border border-default/60 bg-default/45 px-4 text-xs font-semibold leading-none text-muted">In Progress 0</span>
        <span class="inline-flex h-9 items-center rounded-full border border-default/60 bg-default/45 px-4 text-xs font-semibold leading-none text-muted">Completed 0</span>
        <span class="inline-flex h-9 items-center rounded-full border border-default/60 bg-default/45 px-4 text-xs font-semibold leading-none text-muted">Behind 0</span>
      </div>
      <p class="mx-auto max-w-[18rem] text-center text-sm leading-relaxed text-toned">
        Start with one habit you want visible every day.
      </p>
      <div class="flex justify-center">
        <UButton color="neutral" variant="soft" size="sm" class="inline-flex h-9 items-center rounded-full px-4 text-xs font-semibold leading-none" @click="emit('openHabits')">
          Add Habit
        </UButton>
      </div>
    </div>

    <div v-else class="space-y-4">
      <div class="flex flex-wrap items-center justify-center gap-2">
        <button
          v-for="section in sections"
          :key="section.key"
          type="button"
          class="inline-flex h-9 items-center gap-2 rounded-full border px-4 text-xs font-semibold leading-none transition-opacity"
          :style="pillStyle(section.key)"
          :disabled="section.count === 0"
          @click="toggleSection(section.key)"
        >
          <span>{{ section.label }}</span>
          <span class="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-black/12 px-1.5 text-[11px] leading-none">{{ section.count }}</span>
        </button>
      </div>

      <div class="space-y-3.5 pt-0.5">
        <section
          v-for="section in visibleSections"
          :key="section.key"
          class="space-y-2.5"
        >
          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-0.5 py-1 text-left"
            @click="toggleSection(section.key)"
          >
            <span class="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{{ section.label }}</span>
            <UIcon
              name="i-lucide-chevron-down"
              class="size-4 text-muted transition-transform"
              :class="expanded[section.key] ? 'rotate-180' : ''"
            />
          </button>

          <div v-if="expanded[section.key]" class="pt-0.5">
            <div
              class="grid gap-2.5"
              :class="wide ? 'sm:grid-cols-2 xl:grid-cols-3' : 'sm:grid-cols-2'"
            >
	              <button
	                v-for="item in section.items"
	                :key="item.habitId"
	                type="button"
	                class="group relative rounded-[0.95rem] border p-3 text-left transition-transform duration-150 hover:-translate-y-0.5 hover:shadow-[0_18px_34px_-22px_rgb(15_23_42_/_0.20)]"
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
      </div>
    </div>
  </UCard>
</template>
