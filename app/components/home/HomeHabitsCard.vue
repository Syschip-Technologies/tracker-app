<script setup lang="ts">
import type { HomeHabitSummaryItem, HomeHabitsSummary } from '~~/lib/domain/home';

const props = defineProps<{
  summary: HomeHabitsSummary;
  wide?: boolean;
}>();

const emit = defineEmits<{
  openHabits: [];
}>();

// Show due-today first (up to 4), then on-track to fill up to 4
const visibleItems = computed<HomeHabitSummaryItem[]>(() => {
  const due = props.summary.dueToday.slice(0, 4);
  if (due.length >= 4) return due;
  const remaining = 4 - due.length;
  return [...due, ...props.summary.onTrack.slice(0, remaining)];
});

const overflowCount = computed(() => {
  const total = props.summary.dueToday.length + props.summary.onTrack.length + props.summary.behind.length;
  return Math.max(0, total - visibleItems.value.length);
});

const dotClass = (item: HomeHabitSummaryItem) => {
  if (item.statusTone === 'warning') return 'bg-[var(--journal-yellow-badge)]';
  if (item.statusTone === 'error')   return 'bg-[var(--journal-red-badge)]';
  if (item.statusTone === 'success') return 'bg-[var(--journal-green-badge)]';
  return 'bg-default/70';
};

const statSummary = computed(() => {
  const parts: string[] = [];
  if (props.summary.dueTodayCount > 0) parts.push(`${props.summary.dueTodayCount} due today`);
  if (props.summary.onTrackCount > 0)  parts.push(`${props.summary.onTrackCount} on track`);
  if (props.summary.behindCount > 0)   parts.push(`${props.summary.behindCount} behind`);
  return parts.join('  ·  ');
});
</script>

<template>
  <UCard
    :ui="{
      root: 'overflow-hidden rounded-[0.95rem] border-default/55 bg-[color-mix(in_srgb,var(--ui-bg)_94%,rgb(255_255_255_/_0.44))] shadow-[0_1px_0_rgb(255_255_255_/_0.38)]',
      header: 'border-b border-default/50 px-5 py-3.5 sm:px-6',
      body: 'px-5 py-3.5 sm:px-6',
    }"
  >
    <template #header>
      <div class="flex items-center justify-between gap-4">
        <div class="text-sm text-toned">
          <span v-if="summary.totalCount > 0">{{ statSummary }}</span>
          <span v-else class="font-medium text-default">Habits</span>
        </div>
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

    <!-- Empty state -->
    <div v-if="summary.totalCount === 0" class="space-y-3 py-1">
      <p class="text-sm leading-relaxed text-toned">
        Add habits to track your progress here.
      </p>
      <UButton color="neutral" variant="soft" size="sm" @click="emit('openHabits')">
        Set up habits
      </UButton>
    </div>

    <!-- Habit list -->
    <div v-else class="space-y-0.5">
      <div
        v-for="item in visibleItems"
        :key="item.habitId"
        class="group flex items-center gap-3 rounded-lg px-1 py-2 transition-colors hover:bg-default/40"
      >
        <!-- Status dot -->
        <div class="size-2 shrink-0 rounded-full" :class="dotClass(item)" />

        <!-- Name -->
        <span class="min-w-0 flex-1 truncate text-sm font-medium text-default">{{ item.title }}</span>

        <!-- Streak (only if ≥ 7 days — worth showing) -->
        <span
          v-if="item.streak >= 7"
          class="shrink-0 text-[11px] font-medium text-muted"
        >{{ item.streak }}d</span>

        <!-- Cadence — hidden on narrow, shown on wider -->
        <span class="hidden shrink-0 text-xs text-muted sm:block">{{ item.cadenceLabel }}</span>
      </div>

      <!-- Overflow / behind row -->
      <div
        v-if="overflowCount > 0 || summary.behindCount > 0"
        class="flex items-center gap-3 border-t border-default/40 px-1 pt-2.5 mt-1"
      >
        <button
          v-if="overflowCount > 0"
          type="button"
          class="text-xs text-muted transition hover:text-default"
          @click="emit('openHabits')"
        >+{{ overflowCount }} more</button>
        <span
          v-if="summary.behindCount > 0"
          class="rounded-full px-2.5 py-0.5 text-[10px] font-semibold"
          style="background: color-mix(in srgb, var(--journal-red-bg) 50%, var(--ui-bg)); color: var(--journal-red-text);"
        >{{ summary.behindCount }} behind</span>
      </div>
    </div>
  </UCard>
</template>
