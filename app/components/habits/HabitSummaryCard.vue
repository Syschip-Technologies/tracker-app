<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui';
import type { HabitCardTone, HabitCardSummary, HabitPeriodDayPill } from '~/components/habits/habitCardModels';

const props = defineProps<{
  summary: HabitCardSummary;
  deleting?: boolean;
}>();

const emit = defineEmits<{
  open: [habitId: string];
  chart: [habitId: string];
  edit: [habitId: string];
  delete: [habitId: string];
}>();

const statusBadgeColor = (tone: HabitCardTone) => {
  if (tone === 'success') return 'success';
  if (tone === 'warning') return 'warning';
  if (tone === 'error') return 'error';
  return 'neutral';
};

const cardClass = computed(() => {
  if (props.summary.statusTone === 'success') {
    return 'border-[color:color-mix(in_srgb,var(--journal-green-bg)_36%,var(--ui-border))] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--journal-green-bg)_10%,transparent),transparent_36%)]';
  }
  if (props.summary.statusTone === 'warning') {
    return 'border-[color:color-mix(in_srgb,var(--journal-yellow-bg)_44%,var(--ui-border))] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--journal-yellow-bg)_12%,transparent),transparent_36%)]';
  }
  if (props.summary.statusTone === 'error') {
    return 'border-[color:color-mix(in_srgb,var(--journal-red-bg)_44%,var(--ui-border))] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--journal-red-bg)_10%,transparent),transparent_36%)]';
  }
  return 'border-default/80 bg-[linear-gradient(180deg,color-mix(in_srgb,var(--ui-border)_10%,transparent),transparent_36%)]';
});

const progressTrackClass = computed(() => {
  if (props.summary.progress.tone === 'success') return 'bg-[color-mix(in_srgb,var(--journal-green-bg)_14%,var(--ui-bg-muted))]';
  if (props.summary.progress.tone === 'warning') return 'bg-[color-mix(in_srgb,var(--journal-yellow-bg)_16%,var(--ui-bg-muted))]';
  if (props.summary.progress.tone === 'error') return 'bg-[color-mix(in_srgb,var(--journal-red-bg)_16%,var(--ui-bg-muted))]';
  return 'bg-[color-mix(in_srgb,var(--ui-border)_40%,var(--ui-bg-muted))]';
});

const progressFillClass = computed(() => {
  if (props.summary.progress.tone === 'success') return 'bg-[var(--journal-green-bg)]';
  if (props.summary.progress.tone === 'warning') return 'bg-[var(--journal-yellow-bg)]';
  if (props.summary.progress.tone === 'error') return 'bg-[var(--journal-red-bg)]';
  return 'bg-[var(--ui-border)]';
});

const menuItems = computed<DropdownMenuItem[][]>(() => [[
  { label: 'Chart', icon: 'i-lucide-bar-chart-3', onSelect: () => emit('chart', props.summary.habit.id) },
  { label: 'Edit', icon: 'i-lucide-pencil', onSelect: () => emit('edit', props.summary.habit.id) },
  {
    label: 'Delete',
    icon: 'i-lucide-trash-2',
    color: 'error',
    disabled: !!props.deleting,
    onSelect: () => emit('delete', props.summary.habit.id)
  }
]]);

const openCard = () => emit('open', props.summary.habit.id);

const onCardKeydown = (event: KeyboardEvent) => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  openCard();
};

const pillClass = (pill: HabitPeriodDayPill) => {
  if (pill.isInactive) return 'border-dashed border-default/70 bg-default/40 text-muted';
  if (pill.tone === 'success') {
    return 'border-transparent bg-[color-mix(in_srgb,var(--journal-green-bg)_22%,transparent)] text-[var(--journal-green-text)]';
  }
  if (pill.tone === 'warning') {
    return 'border-[color:color-mix(in_srgb,var(--journal-yellow-bg)_80%,var(--ui-border))] bg-[color-mix(in_srgb,var(--journal-yellow-bg)_16%,transparent)] text-[var(--journal-yellow-text)]';
  }
  if (pill.tone === 'error') {
    return 'border-[color:color-mix(in_srgb,var(--journal-red-bg)_82%,var(--ui-border))] bg-[color-mix(in_srgb,var(--journal-red-bg)_14%,transparent)] text-[var(--journal-red-text)]';
  }
  return 'border-default/80 bg-default/55 text-muted';
};

const pillFillClass = (pill: HabitPeriodDayPill) => {
  if (pill.tone === 'success') return 'bg-[var(--journal-green-bg)]';
  if (pill.tone === 'warning') return 'bg-[var(--journal-yellow-bg)]';
  if (pill.tone === 'error') return 'bg-[var(--journal-red-bg)]';
  return 'bg-[color-mix(in_srgb,var(--ui-border)_55%,transparent)]';
};
</script>

<template>
  <UCard
    :ui="{
      root: `rounded-2xl border shadow-sm ${cardClass}`,
      body: 'p-0'
    }"
  >
    <article
      class="group"
      role="button"
      tabindex="0"
      @click="openCard"
      @keydown="onCardKeydown"
    >
      <div class="space-y-4 px-4 py-4 sm:px-5 sm:py-5">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0 space-y-1.5">
            <div class="flex items-center gap-2">
              <h2 class="truncate text-[15px] font-semibold tracking-tight text-highlighted">
                {{ summary.title }}
              </h2>

              <UTooltip
                v-if="summary.description"
                :text="summary.description"
                :delay-duration="0"
              >
                <UIcon
                  name="i-lucide-circle-help"
                  class="size-4 shrink-0 text-muted transition-colors group-hover:text-default"
                />
              </UTooltip>
            </div>

            <p class="text-xs text-muted">
              {{ summary.cadenceLabel }}
            </p>
          </div>

          <div class="flex items-center gap-2">
            <UBadge
              :color="statusBadgeColor(summary.statusTone)"
              variant="soft"
              class="rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em]"
            >
              {{ summary.statusLabel }}
            </UBadge>

            <UBadge
              :color="statusBadgeColor(summary.streakTone)"
              variant="soft"
              class="rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em]"
            >
              <span class="inline-flex items-center gap-1">
                <span>🔥</span>
                <span class="tabular-nums">{{ summary.streak }}</span>
              </span>
            </UBadge>

            <div @click.stop>
              <UDropdownMenu
                :items="menuItems"
                :content="{ side: 'bottom', align: 'end', sideOffset: 8 }"
              >
                <UButton
                  icon="i-lucide-ellipsis-vertical"
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  :loading="deleting"
                  :disabled="deleting"
                />
              </UDropdownMenu>
            </div>
          </div>
        </div>

        <div class="space-y-3 border-t border-default/60 pt-3">
          <div class="flex items-center justify-between gap-3">
            <p class="text-sm font-medium text-highlighted">
              {{ summary.progress.rangeLabel }}
            </p>

            <UButton
              :label="summary.primaryActionLabel"
              icon="i-lucide-square-pen"
              color="primary"
              variant="solid"
              size="xs"
              @click.stop="emit('open', summary.habit.id)"
            />
          </div>

          <div v-if="summary.progress.showDayPills" class="grid grid-cols-[repeat(auto-fit,minmax(2.5rem,1fr))] gap-2">
            <UTooltip
              v-for="pill in summary.progress.dayPills"
              :key="pill.key"
              :text="pill.tooltip"
              :delay-duration="0"
            >
              <div
                class="relative overflow-hidden rounded-xl border px-1.5 py-2 text-center"
                :class="[pillClass(pill), pill.isToday ? 'ring-1 ring-inset ring-primary/60' : '']"
              >
                <div
                  v-if="pill.fill > 0 && !pill.isInactive"
                  class="absolute bottom-0 left-0 h-1 transition-all"
                  :class="pillFillClass(pill)"
                  :style="{ width: `${Math.max(20, Math.min(pill.fill, 1) * 100)}%` }"
                />

                <p class="relative text-[11px] font-semibold uppercase tracking-[0.14em]">
                  {{ pill.label }}
                </p>
                <p class="relative mt-1 text-[10px] text-muted">
                  {{ pill.dateLabel }}
                </p>
              </div>
            </UTooltip>
          </div>

          <div v-else class="space-y-2">
            <p class="text-xs text-muted">
              {{ summary.progress.summaryLabel }}
            </p>
            <div class="h-2.5 overflow-hidden rounded-full" :class="progressTrackClass">
              <div
                class="h-full rounded-full transition-all"
                :class="progressFillClass"
                :style="{ width: `${Math.max(0, Math.min(summary.progress.ratio, 1)) * 100}%` }"
              />
            </div>
          </div>
        </div>

        <HabitHistoryRow
          :items="summary.historyItems"
          :label="summary.historyLabel"
        />
      </div>
    </article>
  </UCard>
</template>
