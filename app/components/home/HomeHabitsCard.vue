<script setup lang="ts">
import type { HomeHabitSummaryItem, HomeHabitsSummary } from '~~/lib/domain/home';

type SectionKey = 'due-today' | 'on-track' | 'behind';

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
  { key: 'on-track', label: 'On Track', count: props.summary.onTrackCount, items: props.summary.onTrack },
  { key: 'behind', label: 'Behind', count: props.summary.behindCount, items: props.summary.behind }
]);
const visibleSections = computed(() => sections.value.filter((section) => section.count > 0));

const expanded = ref<Record<SectionKey, boolean>>({
  'due-today': true,
  'on-track': false,
  'behind': false
});

watch(
  () => [props.summary.dueTodayCount, props.summary.onTrackCount, props.summary.behindCount] as const,
  ([dueTodayCount, onTrackCount, behindCount]) => {
    const next: Record<SectionKey, boolean> = {
      ...expanded.value,
      'due-today': dueTodayCount > 0 ? expanded.value['due-today'] : false,
      'on-track': onTrackCount > 0 ? expanded.value['on-track'] : false,
      'behind': behindCount > 0 ? expanded.value.behind : false
    };

    const anyExpanded = next['due-today'] || next['on-track'] || next.behind;
    if (!anyExpanded) {
      if (dueTodayCount > 0) next['due-today'] = true;
      else if (onTrackCount > 0) next['on-track'] = true;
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

const sectionToneMap: Record<SectionKey, { pillClass: string; ringColor: string }> = {
  'due-today': {
    pillClass: 'border-[color:color-mix(in_srgb,var(--journal-yellow-text)_20%,transparent)] bg-[color:color-mix(in_srgb,var(--journal-yellow-bg)_58%,var(--ui-bg))] text-[var(--journal-yellow-text)]',
    ringColor: 'color-mix(in srgb, var(--journal-yellow-text) 20%, transparent)'
  },
  'on-track': {
    pillClass: 'border-[color:color-mix(in_srgb,var(--journal-green-text)_20%,transparent)] bg-[color:color-mix(in_srgb,var(--journal-green-bg)_60%,var(--ui-bg))] text-[var(--journal-green-text)]',
    ringColor: 'color-mix(in srgb, var(--journal-green-text) 20%, transparent)'
  },
  behind: {
    pillClass: 'border-[color:color-mix(in_srgb,var(--journal-red-text)_20%,transparent)] bg-[color:color-mix(in_srgb,var(--journal-red-bg)_56%,var(--ui-bg))] text-[var(--journal-red-text)]',
    ringColor: 'color-mix(in srgb, var(--journal-red-text) 20%, transparent)'
  }
};

const tileShellClass = () => {
  return 'border border-transparent ring-2 ring-inset bg-[var(--habit-glass-neutral-bg)]';
};

const tileShellStyle = (item: HomeHabitSummaryItem) => {
  const key: SectionKey = item.bucket === 'due-today'
    ? 'due-today'
    : item.bucket === 'behind'
      ? 'behind'
      : 'on-track';
  return {
    '--tw-ring-color': sectionToneMap[key].ringColor
  } as Record<string, string>;
};

const progressTrackClass = () => {
  return 'border-[color:color-mix(in_srgb,var(--ui-border)_72%,transparent)] bg-[color:var(--habit-count-neutral-bg)]';
};

const progressFillClass = (item: HomeHabitSummaryItem) => {
  const tone = effectiveProgressTone(item);
  if (tone === 'success') return 'bg-[var(--journal-green-bg)]';
  if (tone === 'warning') return 'bg-[var(--journal-yellow-bg)]';
  if (tone === 'error') return 'bg-[var(--journal-red-bg)]';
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

const pillClass = (key: SectionKey) => {
  return sectionToneMap[key].pillClass;
};
</script>

<template>
  <UCard
    :ui="{
      root: 'overflow-hidden rounded-[1rem] border border-[color:color-mix(in_srgb,var(--ui-border)_70%,transparent)] bg-[color:color-mix(in_srgb,var(--ui-bg)_90%,var(--ui-bg-muted))] shadow-[0_8px_18px_rgb(15_23_42_/_0.04)] ring-1 ring-[color:color-mix(in_srgb,var(--ui-border)_28%,transparent)]',
      header: 'relative px-5 py-3.5 sm:px-6 after:pointer-events-none after:absolute after:inset-x-5 after:bottom-0 after:h-px after:bg-gradient-to-r after:from-transparent after:via-default/75 after:to-transparent sm:after:inset-x-6',
      body: 'px-5 py-5 sm:px-6'
    }"
  >
    <template #header>
      <div class="flex items-center gap-1.5">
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
        <span class="inline-flex h-9 items-center rounded-full border border-default/60 bg-default/45 px-4 text-xs font-semibold leading-none text-muted">On Track 0</span>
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
          :class="pillClass(section.key)"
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
                class="group rounded-[0.95rem] border p-3 text-left transition-transform duration-150 hover:-translate-y-0.5"
                :class="tileShellClass()"
                :style="tileShellStyle(item)"
                @click="emit('openHabitDay', item.habitId)"
              >
                <div class="flex flex-col gap-1.5">
                  <div class="flex min-w-0 items-start gap-2">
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
