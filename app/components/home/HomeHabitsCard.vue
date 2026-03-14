<script setup lang="ts">
import type { HomeHabitSummaryItem, HomeHabitsSummary } from '~~/lib/domain/home';

const props = defineProps<{
  summary: HomeHabitsSummary;
  wide?: boolean;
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

const statPills = computed(() => {
  if (props.summary.totalCount === 0) return [];
  return [
    { label: 'Due today', value: props.summary.dueTodayCount, tone: 'warning' },
    { label: 'On track', value: props.summary.onTrackCount, tone: 'success' },
    { label: 'Behind', value: props.summary.behindCount, tone: 'error' }
  ].filter((pill) => pill.value > 0);
});

const statPillClass = (tone: string) => {
  if (tone === 'warning') return 'border-transparent bg-[color-mix(in_srgb,var(--journal-yellow-bg)_72%,var(--ui-bg))] text-[var(--journal-yellow-text)]';
  if (tone === 'error') return 'border-transparent bg-[color-mix(in_srgb,var(--journal-red-bg)_72%,var(--ui-bg))] text-[var(--journal-red-text)]';
  if (tone === 'success') return 'border-transparent bg-[color-mix(in_srgb,var(--journal-green-bg)_72%,var(--ui-bg))] text-[var(--journal-green-text)]';
  return 'border-default/70 bg-default/65 text-muted';
};

const isOnTrackMode = computed(() => props.summary.totalCount > 0 && props.summary.dueToday.length === 0);
</script>

<template>
  <UCard
    :ui="{
      root: 'overflow-hidden rounded-[0.95rem] border-default/55 bg-[color-mix(in_srgb,var(--ui-bg)_94%,rgb(255_255_255_/_0.46))] shadow-[0_1px_0_rgb(255_255_255_/_0.4)]',
      header: 'border-b border-default/60 px-5 py-4',
      body: 'px-5 py-4',
    }"
  >
    <template #header>
      <div class="flex items-start justify-between gap-4">
        <div class="space-y-1.5">
          <div class="text-xs font-semibold uppercase tracking-[0.18em] text-muted">Habits</div>
          <div v-if="summary.totalCount > 0" class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-toned">
            <span
              v-for="pill in statPills"
              :key="pill.label"
              class="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.15em]"
              :class="{
                'text-[var(--journal-yellow-text)]': pill.tone === 'warning',
                'text-[var(--journal-green-text)]': pill.tone === 'success',
                'text-[var(--journal-red-text)]': pill.tone === 'error'
              }"
            >
              <span class="tabular-nums">{{ pill.value }}</span>
              <span class="opacity-70">{{ pill.label }}</span>
            </span>
          </div>
          <div v-else class="text-sm text-toned">
            No habits yet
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
        Add habits to get a compact due-today board here.
      </p>
      <UButton color="neutral" variant="soft" @click="emit('openHabits')">Set Up Habits</UButton>
    </div>

    <div v-else class="space-y-4">
      <section class="space-y-3">
        <div class="flex items-center justify-between gap-3">
          <h3 class="text-xs font-semibold uppercase tracking-[0.18em] text-muted">{{ primarySection.title }}</h3>
          <div class="rounded-full border border-default/70 bg-default/60 px-2.5 py-1 text-xs text-muted">
            {{ primarySection.items.length }}
          </div>
        </div>

        <div
          class="grid gap-2"
          :class="isOnTrackMode && wide
            ? 'md:grid-cols-3 xl:grid-cols-4'
            : 'md:grid-cols-2 xl:grid-cols-3'"
        >
          <div
            v-for="item in primarySection.items"
            :key="item.habitId"
            class="rounded-[0.8rem] border border-default/65 bg-default/50 px-3.5 py-3"
          >
            <div class="space-y-2">
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0 space-y-1">
                  <div class="line-clamp-2 text-sm font-semibold leading-snug text-default">{{ item.title }}</div>
                  <div class="text-xs text-toned">{{ item.cadenceLabel }}</div>
                </div>
                <div
                  class="shrink-0 rounded-full border px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.12em]"
                  :class="toneClass(item)"
                >
                  {{ item.statusLabel }}
                </div>
              </div>
              <div v-if="item.streak > 0" class="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
                {{ item.streak }} day streak
              </div>
            </div>
          </div>
        </div>
      </section>

      <section v-if="summary.behind.length > 0 || (summary.dueToday.length === 0 && summary.onTrack.length > primarySection.items.length) || summary.dueToday.length > primarySection.items.length" class="space-y-3 border-t border-default/55 pt-3">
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
          <div
            v-if="summary.dueToday.length > primarySection.items.length"
            class="rounded-full border border-default/70 bg-default/60 px-3 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-muted"
          >
            +{{ summary.dueToday.length - primarySection.items.length }} more due
          </div>
        </div>
      </section>
    </div>
  </UCard>
</template>
