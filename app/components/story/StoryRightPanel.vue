<script setup lang="ts">
import type { StoryEvent, StoryPhase } from '~~/lib/domain/story';
import type { StorySectionMode } from '~~/lib/domain/storySpineLayout';
import { storyCategoryColorKey } from '~~/lib/domain/story';
import { parseDateKeyToUTC } from '~~/lib/domain/storyLayout';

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

const fullMonthFormatter = new Intl.DateTimeFormat('en', {
  month: 'long',
  timeZone: 'UTC'
});

const phaseDateParts = (dateKey: string) => {
  const parsed = parseDateKeyToUTC(dateKey);
  return {
    year: parsed.getUTCFullYear(),
    monthIndex: parsed.getUTCMonth(),
    day: parsed.getUTCDate(),
    monthLabel: fullMonthFormatter.format(parsed)
  };
};

const formatActivePhaseDateRange = (startDate: string, endDate: string | null) => {
  if (!endDate) {
    const start = phaseDateParts(startDate);
    return `${start.monthLabel} ${start.year} - Present`;
  }

  const start = phaseDateParts(startDate);
  const end = phaseDateParts(endDate);
  if (start.year === end.year) {
    return start.monthIndex === end.monthIndex
      ? `${start.monthLabel} ${start.year}`
      : `${start.monthLabel} - ${end.monthLabel} ${end.year}`;
  }

  return `${start.monthLabel} ${start.year} - ${end.monthLabel} ${end.year}`;
};

const formatActivePhaseDuration = (startDate: string, effectiveEndDate: string) => {
  const start = phaseDateParts(startDate);
  const end = phaseDateParts(effectiveEndDate);
  let totalMonths = (end.year - start.year) * 12 + (end.monthIndex - start.monthIndex);
  if (end.day < start.day) totalMonths -= 1;
  totalMonths = Math.max(0, totalMonths);

  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  const parts: string[] = [];
  if (years > 0) parts.push(`${years} ${years === 1 ? 'Year' : 'Years'}`);
  if (months > 0) parts.push(`${months} ${months === 1 ? 'Month' : 'Months'}`);
  return parts.length ? parts.join(' ') : 'Less Than 1 Month';
};

const activePhaseDateRange = (phase: StoryPhase) => formatActivePhaseDateRange(phase.startDate, phase.endDate);
const activePhaseDuration = (phase: StoryPhase) => {
  const endDate = phase.endDate ?? todayDateKey.value;
  return formatActivePhaseDuration(phase.startDate, endDate);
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

const activePhaseCards = computed(() => activePhases.value.slice(0, 3));

const currentYear = computed(() => parseDateKeyToUTC(todayDateKey.value).getUTCFullYear());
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
const currentYearDaysLeft = computed(() => Math.max(0, currentYearTotalDays.value - currentYearDay.value));

const memoriesThisYear = computed(() => (
  (props.events ?? []).filter((event) => (
    event.eventDate >= currentYearStart.value && event.eventDate <= currentYearEnd.value
  )).length
));

const phasesTouchingThisYear = computed(() => (
  (props.phases ?? []).filter((phase) => {
    const endDate = phase.endDate ?? currentYearEnd.value;
    return phase.startDate <= currentYearEnd.value && endDate >= currentYearStart.value;
  }).length
));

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
  { label: 'Phases', value: phasesTouchingThisYear.value }
]);
</script>

<template>
  <aside class="relative flex min-h-full flex-col overflow-hidden px-4 py-4">
    <div
      class="pointer-events-none absolute inset-x-0 top-0 h-48 opacity-70"
      style="background: radial-gradient(circle at 50% 0%, color-mix(in srgb, var(--ui-primary) 12%, transparent), transparent 68%);"
    />

    <div class="relative flex-1 space-y-4">
      <div v-if="activePhaseCards.length" class="space-y-2">
        <button
          v-for="phase in activePhaseCards"
          :key="phase.id"
          type="button"
          class="group relative w-full overflow-hidden rounded-sm bg-[color:color-mix(in_srgb,var(--active-phase-color)_24%,var(--story-right-panel-block-bg))] px-4 text-center shadow-sm transition-colors hover:bg-[color:color-mix(in_srgb,var(--active-phase-color)_32%,var(--story-right-panel-block-bg-hover))]"
          :class="activePhaseCards.length > 1 ? 'py-3' : 'py-4'"
          :style="{ '--active-phase-color': phaseColor(phase) }"
          @mouseenter="emit('hover-phase', phase.id)"
          @mouseleave="emit('hover-phase', null)"
          @click="emit('edit-phase', phase.id)"
        >
          <div class="text-center uppercase text-[11px] font-bold tracking-[0.18em] text-[color:color-mix(in_srgb,var(--active-phase-color)_74%,var(--ui-text-muted))]">
            Active Phase
          </div>
          <div class="mt-2 line-clamp-2 text-[16px] font-bold leading-[1.12] tracking-[0.08em] text-default">
            {{ phase.title }}
          </div>
          <div class="mt-2 text-[11px] tracking-[0.08em] font-medium leading-snug text-muted">
            <div>{{ activePhaseDateRange(phase) }}</div>
            <div class="mt-0.5">{{ activePhaseDuration(phase) }}</div>
          </div>
        </button>
        <div v-if="activePhases.length > activePhaseCards.length" class="px-1 text-[11px] font-medium text-muted">
          +{{ activePhases.length - activePhaseCards.length }} more active
        </div>
      </div>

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
        <div class="mb-4 flex items-start justify-between gap-3">
          <div class="text-[11px] font-bold uppercase tracking-[0.18em] text-muted">
            {{ currentYear }} so far
          </div>
        </div>

        <div class="group/progress relative mb-7 h-9">
          <div class="absolute left-0 right-0 top-2 h-1.5 -translate-y-1/2 rounded-full bg-[color:var(--story-right-panel-progress-track)]" />
          <div
            class="absolute left-0 top-2 h-1.5 -translate-y-1/2 rounded-full bg-[color:color-mix(in_srgb,var(--ui-primary)_82%,var(--ui-text-highlighted))]"
            :style="{ width: `${currentYearProgress}%` }"
          />
          <div
            class="absolute top-2 h-4 w-px -translate-y-1/2 bg-[color:var(--story-right-panel-progress-pin)]"
            :style="{ left: `${currentYearProgress}%` }"
          />
          <div
            class="absolute top-5 translate-x-[-50%] text-[10px] font-bold tabular-nums tracking-[0.06em] text-[color:var(--story-right-panel-progress-pin)]"
            :style="{ left: `${currentYearProgress}%` }"
          >
            {{ progressPercentLabel(currentYearProgress) }}
          </div>
          <div
            class="pointer-events-none absolute left-0 right-0 top-8 flex justify-between gap-3 text-[10px] font-semibold text-toned opacity-0 transition-opacity group-hover/progress:opacity-100"
          >
            <div
              class="absolute left-1/2 top-0 z-10 w-44 -translate-x-1/2 rounded-sm bg-[color:var(--story-right-panel-tooltip-bg)] px-3 py-2 text-[11px] font-semibold text-[color:var(--story-right-panel-tooltip-text)] shadow-lg"
            >
              <div class="flex justify-between gap-3">
                <span>Day of year</span>
                <span>{{ currentYearDay }}/{{ currentYearTotalDays }}</span>
              </div>
              <div class="mt-1 flex justify-between gap-3">
                <span>Days left</span>
                <span>{{ currentYearDaysLeft }}</span>
              </div>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div
            v-for="stat in yearStats"
            :key="stat.label"
            class="rounded-sm bg-[color:var(--story-right-panel-bg)] px-3 py-3 transition-colors hover:bg-[color:var(--story-right-panel-block-bg-hover)]"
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
        </div>
        <div class="group/life relative mt-4 h-9">
          <div class="absolute left-0 right-0 top-2 h-1.5 -translate-y-1/2 rounded-full bg-[color:var(--story-right-panel-progress-track)]" />
          <div
            class="absolute left-0 top-2 h-1.5 -translate-y-1/2 rounded-full bg-[color:color-mix(in_srgb,var(--ui-primary)_70%,var(--ui-text-highlighted))]"
            :style="{ width: `${lifeProgress.percent}%` }"
          />
          <div
            class="absolute top-2 h-4 w-px -translate-y-1/2 bg-[color:var(--story-right-panel-progress-pin)]"
            :style="{ left: `${lifeProgress.percent}%` }"
          />
          <div
            class="absolute top-5 translate-x-[-50%] text-[10px] font-bold tabular-nums tracking-[0.06em] text-[color:var(--story-right-panel-progress-pin)]"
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
    </div>
  </aside>
</template>
