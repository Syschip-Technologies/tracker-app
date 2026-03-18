<script setup lang="ts">
import type { HomeHabitSummaryItem, HomeHabitsSummary } from '~~/lib/domain/home';

type SectionKey = 'due-today' | 'on-track' | 'behind';

const props = defineProps<{
  summary: HomeHabitsSummary;
  wide?: boolean;
}>();

const emit = defineEmits<{
  openHabits: [];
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
  ([due]) => {
    expanded.value = {
      'due-today': due > 0,
      'on-track': false,
      'behind': false
    };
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

const cardToneClass = (item: HomeHabitSummaryItem) => {
  if (item.statusTone === 'warning') {
    return 'border-[color:color-mix(in_srgb,var(--journal-yellow-text)_18%,transparent)] bg-[color:color-mix(in_srgb,var(--journal-yellow-bg)_52%,var(--ui-bg))]';
  }
  if (item.statusTone === 'error') {
    return 'border-[color:color-mix(in_srgb,var(--journal-red-text)_18%,transparent)] bg-[color:color-mix(in_srgb,var(--journal-red-bg)_50%,var(--ui-bg))]';
  }
  if (item.statusTone === 'success') {
    return 'border-[color:color-mix(in_srgb,var(--journal-green-text)_18%,transparent)] bg-[color:color-mix(in_srgb,var(--journal-green-bg)_58%,var(--ui-bg))]';
  }
  return 'border-default/60 bg-default/45';
};

const pillClass = (key: SectionKey) => {
  if (key === 'due-today') {
    return 'border-[color:color-mix(in_srgb,var(--journal-yellow-text)_20%,transparent)] bg-[color:color-mix(in_srgb,var(--journal-yellow-bg)_58%,var(--ui-bg))] text-[var(--journal-yellow-text)]';
  }
  if (key === 'on-track') {
    return 'border-[color:color-mix(in_srgb,var(--journal-green-text)_20%,transparent)] bg-[color:color-mix(in_srgb,var(--journal-green-bg)_60%,var(--ui-bg))] text-[var(--journal-green-text)]';
  }
  return 'border-[color:color-mix(in_srgb,var(--journal-red-text)_20%,transparent)] bg-[color:color-mix(in_srgb,var(--journal-red-bg)_56%,var(--ui-bg))] text-[var(--journal-red-text)]';
};
</script>

<template>
  <UCard
    :ui="{
      root: 'overflow-hidden rounded-[0.95rem] border-default/55 bg-[color-mix(in_srgb,var(--ui-bg)_94%,rgb(255_255_255_/_0.44))] shadow-[0_1px_0_rgb(255_255_255_/_0.38)]',
      header: 'border-b border-default/50 px-5 py-3.5 sm:px-6',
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

    <div v-else class="space-y-5">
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

      <div class="space-y-4 pt-1">
        <section
          v-for="section in visibleSections"
          :key="section.key"
          class="space-y-3"
        >
          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-0.5 py-1.5 text-left"
            @click="toggleSection(section.key)"
          >
            <span class="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{{ section.label }}</span>
            <UIcon
              name="i-lucide-chevron-down"
              class="size-4 text-muted transition-transform"
              :class="expanded[section.key] ? 'rotate-180' : ''"
            />
          </button>

          <div v-if="expanded[section.key]" class="pt-1">
            <div
              class="grid gap-3"
              :class="wide ? 'sm:grid-cols-2 xl:grid-cols-3' : 'sm:grid-cols-2'"
            >
              <button
                v-for="item in section.items"
                :key="item.habitId"
                type="button"
                class="rounded-[0.9rem] border p-3.5 text-left transition-transform duration-150 hover:-translate-y-0.5"
                :class="cardToneClass(item)"
                @click="emit('openHabits')"
              >
                <div class="space-y-2">
                  <div class="line-clamp-2 text-sm font-semibold leading-snug text-default">{{ item.title }}</div>
                  <div class="text-[11px] uppercase tracking-wide text-muted">{{ item.cadenceLabel }}</div>
                  <div v-if="item.streak > 0" class="text-xs text-muted">
                    {{ item.streak }}d streak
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
