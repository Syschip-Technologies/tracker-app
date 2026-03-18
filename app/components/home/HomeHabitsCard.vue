<script setup lang="ts">
import type { HomeHabitSummaryItem, HomeHabitsSummary } from '~~/lib/domain/home';

const props = defineProps<{
  summary: HomeHabitsSummary;
  wide?: boolean;
}>();

const emit = defineEmits<{
  openHabits: [];
}>();

const visibleLimit = computed(() => props.wide ? 4 : 3);

const visibleItems = computed<HomeHabitSummaryItem[]>(() => {
  const due = props.summary.dueToday.slice(0, visibleLimit.value);
  if (due.length >= visibleLimit.value) return due;

  const remaining = visibleLimit.value - due.length;
  const onTrack = props.summary.onTrack.slice(0, remaining);
  if (due.length + onTrack.length >= visibleLimit.value) return [...due, ...onTrack];

  const behind = props.summary.behind.slice(0, visibleLimit.value - due.length - onTrack.length);
  return [...due, ...onTrack, ...behind];
});

const overflowCount = computed(() => {
  const total = props.summary.dueToday.length + props.summary.onTrack.length + props.summary.behind.length;
  return Math.max(0, total - visibleItems.value.length);
});

const primarySectionLabel = computed(() => {
  if (props.summary.dueTodayCount > 0) return 'Due Today';
  if (props.summary.onTrackCount > 0) return 'On Track';
  return 'Behind';
});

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
</script>

<template>
  <UCard
    :ui="{
      root: 'overflow-hidden rounded-[0.95rem] border-default/55 bg-[color-mix(in_srgb,var(--ui-bg)_94%,rgb(255_255_255_/_0.44))] shadow-[0_1px_0_rgb(255_255_255_/_0.38)]',
      header: 'border-b border-default/50 px-5 py-3.5 sm:px-6',
      body: 'px-5 py-4 sm:px-6'
    }"
  >
    <template #header>
      <div class="flex items-center justify-between gap-4">
        <h2 class="text-sm font-semibold tracking-wide text-default">Habits</h2>
        <UButton
          icon="i-lucide-arrow-up-right"
          color="neutral"
          variant="ghost"
          size="sm"
          aria-label="Open Habits"
          @click="emit('openHabits')"
        />
      </div>
    </template>

    <div v-if="summary.totalCount === 0" class="space-y-4">
      <p class="max-w-[18rem] text-sm leading-relaxed text-toned">
        Start with one habit you want visible every day.
      </p>
      <UButton color="neutral" variant="soft" size="sm" @click="emit('openHabits')">
        Add Habit
      </UButton>
    </div>

    <div v-else class="space-y-3.5">
      <div class="flex flex-wrap items-center gap-2">
        <span
          class="rounded-full border px-2.5 py-1 text-[11px] font-medium"
          style="background: color-mix(in srgb, var(--journal-yellow-bg) 42%, var(--ui-bg)); color: var(--journal-yellow-text); border-color: color-mix(in srgb, var(--journal-yellow-text) 18%, transparent);"
        >
          Due Today {{ summary.dueTodayCount }}
        </span>
        <span class="rounded-full border border-default/60 bg-default/45 px-2.5 py-1 text-[11px] text-muted">
          On Track {{ summary.onTrackCount }}
        </span>
        <span
          v-if="summary.behindCount > 0"
          class="rounded-full px-2.5 py-1 text-[11px]"
          style="background: color-mix(in srgb, var(--journal-red-bg) 50%, var(--ui-bg)); color: var(--journal-red-text);"
        >
          Behind {{ summary.behindCount }}
        </span>
      </div>

      <div class="flex items-center justify-between gap-3 border-t border-default/45 pt-3">
        <div class="text-xs font-medium uppercase tracking-[0.18em] text-muted">{{ primarySectionLabel }}</div>
        <button
          v-if="overflowCount > 0"
          type="button"
          class="text-[11px] font-medium text-muted transition hover:text-default"
          @click="emit('openHabits')"
        >
          +{{ overflowCount }} more
        </button>
      </div>

      <div
        class="grid gap-2.5"
        :class="wide ? 'sm:grid-cols-2 xl:grid-cols-4' : 'sm:grid-cols-3'"
      >
        <button
          v-for="item in visibleItems"
          :key="item.habitId"
          type="button"
          class="rounded-[0.95rem] border p-3 text-left transition-transform duration-150 hover:-translate-y-0.5"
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
  </UCard>
</template>
