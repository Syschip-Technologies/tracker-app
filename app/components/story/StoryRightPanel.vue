<script setup lang="ts">
import type { StoryEvent, StoryPhase } from '~~/lib/domain/story';
import type { StorySectionMode } from '~~/lib/domain/storySpineLayout';
import { storyCategoryColorKey } from '~~/lib/domain/story';
import { parseDateKeyToUTC } from '~~/lib/domain/storyLayout';
import {
  formatStoryPhaseDurationLabel,
  formatStoryPhaseRangeLabel
} from '~~/app/utils/storyPhaseDateDisplay';

const props = defineProps<{
  phases: StoryPhase[];
  events: StoryEvent[];
  hoveredPhaseId: string | null;
  hoveredMonthKey: string | null;
  sectionMode: StorySectionMode;
}>();

const emit = defineEmits<{
  'hover-phase': [id: string | null];
  'hover-month': [key: string | null];
  'create-phase': [];
  'edit-phase': [id: string];
  'create-event': [dateKey?: string];
  'edit-event': [id: string];
  'update:section-mode': [value: StorySectionMode];
}>();

const MS_PER_DAY = 86_400_000;
const progressPercentLabel = (value: number) => `${Math.round(value)}%`;
const numberFormatter = new Intl.NumberFormat('en');

const todayDateKey = computed(() => todayKey());
const { storyBirthDate, storyCategories, storyShowStats, storyLifeExpectancyYears } = useUserPreferences();

const storyColorFamilies = new Set([
  'blue',
  'rose',
  'emerald',
  'amber',
  'violet',
  'cyan',
  'lime',
  'orange',
  'pink',
  'red',
  'yellow',
  'teal',
  'indigo',
  'purple',
  'neutral'
]);
const normalizeStoryColorFamily = (key: string | null | undefined) => {
  const safe = (key || 'neutral').toLowerCase().replace(/[^a-z0-9-]/g, '');
  const [family] = safe.split('-');
  return storyColorFamilies.has(family || '') ? family : 'neutral';
};

const storyColorValue = (key: string | null | undefined) => {
  const safe = (key || 'neutral').toLowerCase().replace(/[^a-z0-9-]/g, '');
  const [family, shadePart] = safe.split('-');
  const tokenFamily = normalizeStoryColorFamily(family);
  const shade = /^\d+$/.test(shadePart || '') ? shadePart : '500';
  return `var(--story-phase-${tokenFamily}-${shade})`;
};

const phaseBaseColorKey = (phase: StoryPhase) => (
  storyCategoryColorKey(storyCategories.value, phase.categoryId, 'neutral')
);

const phaseColor = (phase: StoryPhase) => storyColorValue(phaseBaseColorKey(phase));

const dateFormatter = new Intl.DateTimeFormat('en', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC'
});

const formatDate = (dateKey: string) => dateFormatter.format(parseDateKeyToUTC(dateKey));

const formatPhaseSubtitle = (phase: StoryPhase) => {
  const endDate = phase.endDate ?? todayDateKey.value;
  return `${formatStoryPhaseRangeLabel(phase.startDate, phase.endDate)} · ${formatStoryPhaseDurationLabel(phase.startDate, endDate)}`;
};

const activePhases = computed(() => {
  const today = todayDateKey.value;
  return [...(props.phases ?? [])]
    .filter((phase) => phase.startDate <= today && (phase.endDate == null || phase.endDate >= today))
    .sort((left, right) => {
      if (left.startDate !== right.startDate) return right.startDate.localeCompare(left.startDate);
      if (left.sortOrder !== right.sortOrder) return left.sortOrder - right.sortOrder;
      return left.title.localeCompare(right.title);
    });
});

const activePhase = computed(() => activePhases.value[0] ?? null);

const currentYear = computed(() => parseDateKeyToUTC(todayDateKey.value).getUTCFullYear());
const currentMonthIndex = computed(() => parseDateKeyToUTC(todayDateKey.value).getUTCMonth());
const currentYearStart = computed(() => `${currentYear.value}-01-01`);
const currentYearEnd = computed(() => `${currentYear.value}-12-31`);
const currentYearDay = computed(() => {
  const today = parseDateKeyToUTC(todayDateKey.value);
  const start = parseDateKeyToUTC(currentYearStart.value);
  return Math.max(1, Math.floor((today.getTime() - start.getTime()) / MS_PER_DAY) + 1);
});
const currentYearTotalDays = computed(() => {
  const start = parseDateKeyToUTC(currentYearStart.value);
  const end = parseDateKeyToUTC(`${currentYear.value + 1}-01-01`);
  return Math.max(1, Math.round((end.getTime() - start.getTime()) / MS_PER_DAY));
});
const currentYearProgress = computed(() => {
  return Math.min(100, Math.max(0, Math.round((currentYearDay.value / currentYearTotalDays.value) * 100)));
});

const memoriesThisYear = computed(() => (
  (props.events ?? []).filter((event) => (
    event.eventDate >= currentYearStart.value && event.eventDate <= currentYearEnd.value
  )).length
));

const phaseStartsThisYear = computed(() => (
  (props.phases ?? []).filter((phase) => (
    phase.startDate >= currentYearStart.value && phase.startDate <= currentYearEnd.value
  )).length
));

const monthsLeftThisYear = computed(() => Math.max(0, 11 - currentMonthIndex.value));

const totalMemories = computed(() => props.events?.length ?? 0);

const lifeProgress = computed(() => {
  const birthDate = storyBirthDate.value;
  if (!birthDate) return null;

  const birth = parseDateKeyToUTC(birthDate);
  const today = parseDateKeyToUTC(todayDateKey.value);
  if (today.getTime() < birth.getTime()) return null;

  const livedDays = Math.max(0, Math.floor((today.getTime() - birth.getTime()) / MS_PER_DAY));
  const expectedYears = storyLifeExpectancyYears.value ?? 80;
  const expectedDays = expectedYears * 365.2425;
  const percent = Math.min(100, Math.max(0, Math.round((livedDays / expectedDays) * 100)));
  const daysAhead = Math.max(0, Math.round(expectedDays - livedDays));
  const daysLivedPercent = Math.min(100, Math.max(0, Math.round((livedDays / expectedDays) * 100)));
  const daysAheadPercent = Math.max(0, 100 - daysLivedPercent);

  return {
    percent,
    expectedYears,
    livedDays,
    daysAhead,
    daysLivedPercent,
    daysAheadPercent
  };
});

const yearStats = computed(() => [
  { label: 'Memories', value: memoriesThisYear.value },
  { label: 'Started phases', value: phaseStartsThisYear.value },
  { label: 'Active phases', value: activePhases.value.length },
  { label: 'Months left', value: monthsLeftThisYear.value }
]);

const daysBetweenDateKeys = (startDate: string, endDate: string) => (
  Math.max(0, Math.round((parseDateKeyToUTC(endDate).getTime() - parseDateKeyToUTC(startDate).getTime()) / MS_PER_DAY))
);

const formatGapDuration = (days: number) => {
  if (days >= 730) return `${Math.round(days / 365.2425)} years`;
  if (days >= 60) return `${Math.round(days / 30.44)} months`;
  return `${Math.max(1, days)} days`;
};

const memoryGapInsight = computed(() => {
  const events = [...(props.events ?? [])].sort((left, right) => left.eventDate.localeCompare(right.eventDate));
  if (events.length < 2) {
    return {
      title: events.length === 0 ? 'Start with one anchor memory.' : 'Add another memory to reveal gaps.',
      primaryLabel: 'Memories logged',
      primaryValue: totalMemories.value,
      secondaryLabel: 'Gap analysis',
      secondaryValue: 'Needs 2+'
    };
  }

  let longestGap = 0;
  let longestGapStart = events[0]!.eventDate;
  let longestGapEnd = events[1]!.eventDate;

  for (let index = 1; index < events.length; index += 1) {
    const previous = events[index - 1]!;
    const current = events[index]!;
    const gap = daysBetweenDateKeys(previous.eventDate, current.eventDate);
    if (gap > longestGap) {
      longestGap = gap;
      longestGapStart = previous.eventDate;
      longestGapEnd = current.eventDate;
    }
  }

  const latest = events[events.length - 1]!;
  const sinceLatest = daysBetweenDateKeys(latest.eventDate, todayDateKey.value);

  return {
    title: `Quietest stretch: ${formatDate(longestGapStart)} - ${formatDate(longestGapEnd)}`,
    primaryLabel: 'Longest gap',
    primaryValue: formatGapDuration(longestGap),
    secondaryLabel: 'Since latest',
    secondaryValue: formatGapDuration(sinceLatest)
  };
});
</script>

<template>
  <aside class="relative flex min-h-full flex-col overflow-hidden px-4 py-4">
    <div
      class="pointer-events-none absolute inset-x-0 top-0 h-48 opacity-70"
      style="background: radial-gradient(circle at 50% 0%, color-mix(in srgb, var(--ui-primary) 12%, transparent), transparent 68%);"
    />

    <div class="relative flex-1 space-y-4">
      <button
        v-if="activePhase"
        type="button"
        class="group relative w-full overflow-hidden rounded-sm border border-[color:color-mix(in_srgb,var(--active-phase-color)_38%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--active-phase-color)_24%,var(--story-right-panel-block-bg))] px-4 py-4 text-left shadow-sm transition-colors hover:bg-[color:color-mix(in_srgb,var(--active-phase-color)_32%,var(--story-right-panel-block-bg-hover))]"
        :class="hoveredPhaseId === activePhase.id ? 'ring-1 ring-[color:color-mix(in_srgb,var(--ui-primary)_38%,transparent)]' : ''"
        :style="{ '--active-phase-color': phaseColor(activePhase) }"
        @mouseenter="emit('hover-phase', activePhase.id)"
        @mouseleave="emit('hover-phase', null)"
        @click="emit('edit-phase', activePhase.id)"
      >
        <div class="flex items-start justify-between gap-4">
          <div class="min-w-0">
            <div class="text-[11px] font-bold uppercase tracking-[0.18em] text-[color:color-mix(in_srgb,var(--active-phase-color)_74%,var(--ui-text-muted))]">
              Active phase
            </div>
            <div class="mt-2 line-clamp-3 text-base font-semibold leading-[1.16] tracking-[-0.025em] text-default">
              {{ activePhase.title }}
            </div>
          </div>
          <span class="mt-1 h-2 w-2 shrink-0 rounded-full bg-[color:var(--active-phase-color)]" />
        </div>
        <div class="mt-3 max-w-[14rem] text-xs font-medium leading-snug text-muted">
          {{ formatPhaseSubtitle(activePhase) }}
        </div>
      </button>

      <div class="space-y-3 border-b border-[color:var(--story-right-panel-divider)] pb-4">
        <div class="grid grid-cols-2 gap-2.5">
          <UButton
            block
            color="neutral"
            variant="soft"
            icon="i-lucide-plus"
            label="Phase"
            class="justify-center rounded-sm bg-[color:var(--story-action-phase-bg)] text-[color:var(--story-action-phase-text)] hover:bg-[color:var(--story-action-phase-bg-hover)]"
            @click="emit('create-phase')"
          />
          <UButton
            block
            color="neutral"
            variant="soft"
            icon="i-lucide-plus"
            label="Memory"
            class="justify-center rounded-sm bg-[color:var(--story-action-memory-bg)] text-[color:var(--story-action-memory-text)] hover:bg-[color:var(--story-action-memory-bg-hover)]"
            @click="emit('create-event', todayDateKey)"
          />
        </div>
      </div>

      <section class="rounded-sm border border-default/55 bg-[color:var(--story-right-panel-block-bg)] p-4 shadow-sm">
        <div class="mb-5 flex items-start justify-between gap-3">
          <div class="text-[11px] font-bold uppercase tracking-[0.18em] text-muted">
            {{ currentYear }} so far
          </div>
          <div class="text-right text-[11px] font-semibold tabular-nums tracking-[0.08em] text-toned">
            {{ currentYearDay }}/{{ currentYearTotalDays }}
          </div>
        </div>

        <div class="relative mb-7 h-1.5 rounded-full bg-[color:var(--story-right-panel-progress-track)]">
          <div
            class="h-full rounded-full bg-[color:color-mix(in_srgb,var(--ui-primary)_82%,var(--ui-text-highlighted))]"
            :style="{ width: `${currentYearProgress}%` }"
          />
          <div
            class="absolute top-1/2 h-4 w-px -translate-y-1/2 bg-[color:var(--story-right-panel-progress-pin)]"
            :style="{ left: `${currentYearProgress}%` }"
          />
          <div
            class="absolute top-3 translate-x-[-50%] text-[10px] font-bold tabular-nums tracking-[0.06em] text-[color:var(--story-right-panel-progress-pin)]"
            :style="{ left: `${currentYearProgress}%` }"
          >
            {{ progressPercentLabel(currentYearProgress) }}
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div
            v-for="stat in yearStats"
            :key="stat.label"
            class="rounded-sm bg-[color:var(--story-right-panel-tile-bg)] px-3 py-3"
          >
            <div class="text-[11px] font-bold uppercase leading-tight tracking-[0.12em] text-muted">{{ stat.label }}</div>
            <div class="mt-2 text-2xl font-semibold leading-none tracking-[-0.05em] text-default">{{ stat.value }}</div>
          </div>
        </div>
      </section>

      <section v-if="storyShowStats && lifeProgress" class="rounded-sm border border-default/55 bg-[color:var(--story-right-panel-block-bg)] p-4 shadow-sm">
        <div class="flex items-center justify-between">
          <div class="text-[11px] font-bold uppercase tracking-[0.18em] text-muted">
            Life Progress
          </div>
          <div class="text-right text-[11px] font-semibold tabular-nums tracking-[0.08em] text-toned">
            {{ lifeProgress.expectedYears }}Y estimate
          </div>
        </div>
        <div class="group/life relative mt-5 h-9">
          <div class="absolute left-0 right-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-[color:var(--story-right-panel-progress-track)]" />
          <div
            class="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-[color:color-mix(in_srgb,var(--ui-primary)_70%,var(--ui-text-highlighted))]"
            :style="{ width: `${lifeProgress.percent}%` }"
          />
          <div
            class="absolute top-1/2 h-4 w-px -translate-y-1/2 bg-[color:var(--story-right-panel-progress-pin)]"
            :style="{ left: `${lifeProgress.percent}%` }"
          />
          <div
            class="absolute top-4 translate-x-[-50%] text-[10px] font-bold tabular-nums tracking-[0.06em] text-[color:var(--story-right-panel-progress-pin)]"
            :style="{ left: `${lifeProgress.percent}%` }"
          >
            {{ progressPercentLabel(lifeProgress.percent) }}
          </div>
          <div
            class="pointer-events-none absolute left-1/2 top-9 z-10 w-44 -translate-x-1/2 rounded-sm bg-[color:var(--story-right-panel-tooltip-bg)] px-3 py-2 text-[11px] font-semibold text-[color:var(--story-right-panel-tooltip-text)] opacity-0 shadow-lg transition-opacity group-hover/life:opacity-100"
          >
            <div class="flex justify-between gap-3">
              <span>Days lived</span>
              <span>{{ numberFormatter.format(lifeProgress.livedDays) }} · {{ lifeProgress.daysLivedPercent }}%</span>
            </div>
            <div class="mt-1 flex justify-between gap-3">
              <span>Days ahead</span>
              <span>{{ numberFormatter.format(lifeProgress.daysAhead) }} · {{ lifeProgress.daysAheadPercent }}%</span>
            </div>
          </div>
        </div>
      </section>

      <section class="rounded-sm border border-default/55 bg-[color:var(--story-right-panel-block-bg)] p-4 shadow-sm">
        <div class="mb-3 text-[11px] font-bold uppercase tracking-[0.18em] text-muted">
          Memory gaps
        </div>

        <div class="space-y-3">
          <div class="grid grid-cols-2 gap-2">
            <div class="rounded-sm bg-[color:var(--story-right-panel-tile-bg)] px-3 py-3">
              <div class="text-[11px] font-bold uppercase leading-tight tracking-[0.12em] text-muted">{{ memoryGapInsight.primaryLabel }}</div>
              <div class="mt-2 text-xl font-semibold tracking-[-0.04em] text-default">{{ memoryGapInsight.primaryValue }}</div>
            </div>
            <div class="rounded-sm bg-[color:var(--story-right-panel-tile-bg)] px-3 py-3">
              <div class="text-[11px] font-bold uppercase leading-tight tracking-[0.12em] text-muted">{{ memoryGapInsight.secondaryLabel }}</div>
              <div class="mt-2 text-xl font-semibold tracking-[-0.04em] text-default">{{ memoryGapInsight.secondaryValue }}</div>
            </div>
          </div>
          <div class="text-xs font-medium leading-snug text-muted">
            {{ memoryGapInsight.title }}
          </div>
        </div>
      </section>
    </div>
  </aside>
</template>
