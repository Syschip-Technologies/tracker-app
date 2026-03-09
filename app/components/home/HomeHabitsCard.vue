<script setup lang="ts">
import type { HomeHabitSummaryItem, HomeHabitsSummary } from '~~/lib/domain/home';

const props = defineProps<{
  summary: HomeHabitsSummary;
}>();

const emit = defineEmits<{
  openHabits: [];
}>();

const primarySection = computed(() => {
  if (props.summary.dueToday.length > 0) {
    return {
      title: 'Due Today',
      items: props.summary.dueToday.slice(0, 3)
    };
  }

  return {
    title: 'On Track',
    items: props.summary.onTrack.slice(0, 4)
  };
});

const toneClass = (item: HomeHabitSummaryItem) => {
  if (item.statusTone === 'warning') return 'border-transparent bg-[color-mix(in_srgb,var(--journal-yellow-bg)_72%,var(--ui-bg))] text-[var(--journal-yellow-text)]';
  if (item.statusTone === 'error') return 'border-transparent bg-[color-mix(in_srgb,var(--journal-red-bg)_72%,var(--ui-bg))] text-[var(--journal-red-text)]';
  if (item.statusTone === 'success') return 'border-transparent bg-[color-mix(in_srgb,var(--journal-green-bg)_72%,var(--ui-bg))] text-[var(--journal-green-text)]';
  return 'border-default/70 bg-default/65 text-muted';
};
</script>

<template>
  <UCard
    :ui="{
      root: 'rounded-[1.75rem] border-default/70 bg-[color-mix(in_srgb,var(--ui-bg)_90%,rgb(255_255_255_/_0.38))] shadow-sm',
      header: 'px-6 pt-6 pb-3',
      body: 'px-6 pb-6',
    }"
  >
    <template #header>
      <div class="flex items-center justify-between gap-4">
        <div class="space-y-1">
          <div class="text-xs font-semibold uppercase tracking-[0.18em] text-muted">Habits</div>
          <div class="text-sm text-toned">
            <template v-if="summary.totalCount > 0">
              {{ summary.dueTodayCount }} due today · {{ summary.onTrackCount }} on track · {{ summary.behindCount }} behind
            </template>
            <template v-else>
              No habits yet
            </template>
          </div>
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

    <div v-if="summary.totalCount === 0" class="space-y-4">
      <p class="max-w-sm text-sm leading-6 text-toned">
        Add a few habits to make Home feel alive. Due-today items and streaks will surface here without turning this into a second habits page.
      </p>
      <UButton color="neutral" variant="soft" @click="emit('openHabits')">Set Up Habits</UButton>
    </div>

    <div v-else class="space-y-5">
      <section class="space-y-3">
        <div class="flex items-center justify-between gap-3">
          <h3 class="text-sm font-semibold uppercase tracking-[0.12em] text-muted">{{ primarySection.title }}</h3>
          <div class="rounded-full border border-default/70 bg-default/65 px-2.5 py-1 text-xs text-muted">
            {{ primarySection.items.length }}
          </div>
        </div>

        <div class="space-y-2">
          <div
            v-for="item in primarySection.items"
            :key="item.habitId"
            class="rounded-2xl border border-default/75 bg-default/55 px-4 py-3"
          >
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0 space-y-1">
                <div class="truncate text-sm font-semibold text-default">{{ item.title }}</div>
                <div class="text-xs text-toned">{{ item.cadenceLabel }}</div>
              </div>
              <div
                class="shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em]"
                :class="toneClass(item)"
              >
                {{ item.statusLabel }}
              </div>
            </div>
            <div v-if="item.streak > 0" class="pt-2 text-xs font-medium text-toned">
              {{ item.streak }}{{ item.streak === 1 ? '-day' : '-day' }} streak
            </div>
          </div>
        </div>
      </section>

      <section v-if="summary.behind.length > 0 || (summary.dueToday.length === 0 && summary.onTrack.length > primarySection.items.length)" class="space-y-3">
        <div class="flex flex-wrap gap-2">
          <div
            v-if="summary.behind.length > 0"
            class="rounded-full border border-transparent bg-[color-mix(in_srgb,var(--journal-red-bg)_72%,var(--ui-bg))] px-3 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--journal-red-text)]"
          >
            Behind: {{ summary.behind.length }}
          </div>
          <div
            v-if="summary.dueToday.length === 0 && summary.onTrack.length > primarySection.items.length"
            class="rounded-full border border-transparent bg-[color-mix(in_srgb,var(--journal-green-bg)_72%,var(--ui-bg))] px-3 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--journal-green-text)]"
          >
            More on track: {{ summary.onTrack.length - primarySection.items.length }}
          </div>
        </div>
      </section>
    </div>
  </UCard>
</template>
