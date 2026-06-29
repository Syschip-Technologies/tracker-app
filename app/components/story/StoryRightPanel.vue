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
const monthShortFormatter = new Intl.DateTimeFormat('en', {
  month: 'short',
  timeZone: 'UTC'
});
const monthDayFormatter = new Intl.DateTimeFormat('en', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC'
});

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
const birthYear = computed(() => (
  storyBirthDate.value ? parseDateKeyToUTC(storyBirthDate.value).getUTCFullYear() : currentYear.value
));
const minSelectableYear = computed(() => Math.min(birthYear.value, currentYear.value));
const maxSelectableYear = computed(() => currentYear.value);
const selectedYear = ref<number | null>(null);

const clampSelectedYear = (year: number) => Math.min(maxSelectableYear.value, Math.max(minSelectableYear.value, year));
const selectedYearValue = computed(() => clampSelectedYear(selectedYear.value ?? currentYear.value));
const selectedYearStart = computed(() => `${selectedYearValue.value}-01-01`);
const selectedYearEnd = computed(() => `${selectedYearValue.value}-12-31`);
const selectedYearTotalDays = computed(() => {
  const start = parseDateKeyToUTC(selectedYearStart.value);
  const end = parseDateKeyToUTC(`${selectedYearValue.value + 1}-01-01`);
  return Math.max(1, Math.round((end.getTime() - start.getTime()) / MS_PER_DAY));
});
const selectedYearDay = computed(() => {
  if (selectedYearValue.value < currentYear.value) return selectedYearTotalDays.value;
  if (selectedYearValue.value > currentYear.value) return 0;
  const today = parseDateKeyToUTC(todayDateKey.value);
  const start = parseDateKeyToUTC(selectedYearStart.value);
  return Math.max(1, Math.floor((today.getTime() - start.getTime()) / MS_PER_DAY) + 1);
});
const selectedYearProgress = computed(() => {
  return Math.min(100, Math.max(0, Math.round((selectedYearDay.value / selectedYearTotalDays.value) * 100)));
});
const selectedYearDaysLeft = computed(() => Math.max(0, selectedYearTotalDays.value - selectedYearDay.value));

const memoriesInSelectedYear = computed(() => (
  (props.events ?? []).filter((event) => (
    event.eventDate >= selectedYearStart.value && event.eventDate <= selectedYearEnd.value
  )).sort((left, right) => {
    if (left.eventDate !== right.eventDate) return right.eventDate.localeCompare(left.eventDate);
    return left.title.localeCompare(right.title);
  })
));

const phasesTouchingSelectedYear = computed(() => (
  (props.phases ?? []).filter((phase) => {
    const endDate = phase.endDate ?? todayDateKey.value;
    return phase.startDate <= selectedYearEnd.value && endDate >= selectedYearStart.value;
  }).sort((left, right) => {
    const leftStart = left.startDate < selectedYearStart.value ? selectedYearStart.value : left.startDate;
    const rightStart = right.startDate < selectedYearStart.value ? selectedYearStart.value : right.startDate;
    if (leftStart !== rightStart) return rightStart.localeCompare(leftStart);
    if (left.sortOrder !== right.sortOrder) return left.sortOrder - right.sortOrder;
    return left.title.localeCompare(right.title);
  })
));

const yearStats = computed(() => [
  { label: 'Memories', value: memoriesInSelectedYear.value.length },
  { label: 'Phases', value: phasesTouchingSelectedYear.value.length }
]);

const monthRangeFor = (year: number, monthIndex: number) => {
  const start = `${year}-${String(monthIndex + 1).padStart(2, '0')}-01`;
  const next = new Date(Date.UTC(year, monthIndex + 1, 1));
  next.setUTCDate(next.getUTCDate() - 1);
  const end = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-${String(next.getUTCDate()).padStart(2, '0')}`;
  return { start, end };
};

const yearMonths = computed(() => Array.from({ length: 12 }, (_, monthIndex) => {
  const { start, end } = monthRangeFor(selectedYearValue.value, monthIndex);
  const events = memoriesInSelectedYear.value.filter((event) => event.eventDate >= start && event.eventDate <= end);
  const activePhases = phasesTouchingSelectedYear.value.filter((phase) => {
    const endDate = phase.endDate ?? todayDateKey.value;
    return phase.startDate <= end && endDate >= start;
  });
  const date = new Date(Date.UTC(selectedYearValue.value, monthIndex, 1));
  return {
    key: `${selectedYearValue.value}-${String(monthIndex + 1).padStart(2, '0')}`,
    label: monthShortFormatter.format(date).slice(0, 1),
    fullLabel: monthShortFormatter.format(date),
    eventCount: events.length,
    phaseCount: activePhases.length,
    intensity: Math.min(1, activePhases.length / 3),
    isCurrentMonth: selectedYearValue.value === currentYear.value && monthIndex === parseDateKeyToUTC(todayDateKey.value).getUTCMonth()
  };
}));

const selectedYearMemoriesPreview = computed(() => memoriesInSelectedYear.value.slice(0, 3));
const selectedYearPhasesPreview = computed(() => phasesTouchingSelectedYear.value.slice(0, 3));

const formatMonthDay = (dateKey: string) => monthDayFormatter.format(parseDateKeyToUTC(dateKey));
const formatPhaseYearLensRange = (phase: StoryPhase) => {
  const clippedStart = phase.startDate < selectedYearStart.value ? selectedYearStart.value : phase.startDate;
  const effectiveEnd = phase.endDate ?? todayDateKey.value;
  const clippedEnd = effectiveEnd > selectedYearEnd.value ? selectedYearEnd.value : effectiveEnd;
  if (phase.startDate < selectedYearStart.value && effectiveEnd > selectedYearEnd.value) return 'Active all year';
  if (phase.startDate < selectedYearStart.value) return `Until ${formatMonthDay(clippedEnd)}`;
  if (effectiveEnd > selectedYearEnd.value || !phase.endDate) return `From ${formatMonthDay(clippedStart)}`;
  if (clippedStart === clippedEnd) return formatMonthDay(clippedStart);
  return `${formatMonthDay(clippedStart)} - ${formatMonthDay(clippedEnd)}`;
};

const selectPreviousYear = () => {
  selectedYear.value = clampSelectedYear(selectedYearValue.value - 1);
};
const selectNextYear = () => {
  selectedYear.value = clampSelectedYear(selectedYearValue.value + 1);
};

watchEffect(() => {
  selectedYear.value = clampSelectedYear(selectedYearValue.value);
});

watch(() => props.hoveredMonthKey, (monthKey) => {
  const year = Number(monthKey?.slice(0, 4));
  if (Number.isFinite(year)) selectedYear.value = clampSelectedYear(year);
});

watch(() => props.hoveredPhaseId, (phaseId) => {
  if (!phaseId) return;
  const phase = props.phases.find((item) => item.id === phaseId);
  if (!phase) return;
  selectedYear.value = clampSelectedYear(parseDateKeyToUTC(phase.startDate).getUTCFullYear());
});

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
        <div class="flex items-start justify-between gap-3">
          <div>
            <div class="text-[11px] font-bold uppercase tracking-[0.18em] text-muted">
              Year Lens
            </div>
            <div class="mt-1 text-2xl font-semibold leading-none tracking-[-0.06em] text-default">
              {{ selectedYearValue }}
            </div>
          </div>
          <div class="flex items-center gap-1">
            <UButton
              aria-label="Previous year"
              color="neutral"
              variant="ghost"
              icon="i-lucide-chevron-left"
              size="xs"
              class="rounded-sm"
              :disabled="selectedYearValue <= minSelectableYear"
              @click="selectPreviousYear"
            />
            <UButton
              aria-label="Next year"
              color="neutral"
              variant="ghost"
              icon="i-lucide-chevron-right"
              size="xs"
              class="rounded-sm"
              :disabled="selectedYearValue >= maxSelectableYear"
              @click="selectNextYear"
            />
          </div>
        </div>

        <div class="group/progress relative mt-4 mb-4 h-9">
          <div class="absolute left-0 right-0 top-2 h-1.5 -translate-y-1/2 rounded-full bg-[color:var(--story-right-panel-progress-track)]" />
          <div
            class="absolute left-0 top-2 h-1.5 -translate-y-1/2 rounded-full bg-[color:color-mix(in_srgb,var(--ui-primary)_82%,var(--ui-text-highlighted))]"
            :style="{ width: `${selectedYearProgress}%` }"
          />
          <div
            class="absolute top-2 h-4 w-px -translate-y-1/2 bg-[color:var(--story-right-panel-progress-pin)]"
            :style="{ left: `${selectedYearProgress}%` }"
          />
          <div
            class="absolute top-5 translate-x-[-50%] text-[10px] font-bold tabular-nums tracking-[0.06em] text-[color:var(--story-right-panel-progress-pin)]"
            :style="{ left: `${selectedYearProgress}%` }"
          >
            {{ progressPercentLabel(selectedYearProgress) }}
          </div>
          <div
            class="pointer-events-none absolute left-1/2 top-8 z-10 -translate-x-1/2 whitespace-nowrap rounded-sm bg-[color:var(--story-right-panel-tooltip-bg)] px-3 py-1.5 text-[11px] font-semibold text-[color:var(--story-right-panel-tooltip-text)] opacity-0 shadow-lg transition-opacity group-hover/progress:opacity-100"
          >
            Day {{ selectedYearDay }}/{{ selectedYearTotalDays }} · {{ selectedYearDaysLeft }} left
          </div>
        </div>

        <div class="grid grid-cols-12 gap-1">
          <button
            v-for="month in yearMonths"
            :key="month.key"
            type="button"
            class="group/month relative h-9 rounded-[3px] bg-[color:var(--story-right-panel-bg)] transition-colors hover:bg-[color:var(--story-right-panel-block-bg-hover)]"
            :title="`${month.fullLabel}: ${month.eventCount} memories, ${month.phaseCount} phases`"
            @mouseenter="emit('hover-month', month.key)"
            @mouseleave="emit('hover-month', null)"
          >
            <span
              class="absolute inset-x-1 top-1.5 h-2 rounded-full bg-[color:color-mix(in_srgb,var(--ui-primary)_70%,transparent)] opacity-20 transition-opacity group-hover/month:opacity-55"
              :style="{ opacity: month.phaseCount ? String(0.18 + month.intensity * 0.42) : '0.08' }"
            />
            <span
              v-if="month.eventCount"
              class="absolute bottom-2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-[color:var(--story-event-target-fill)]"
            />
            <span
              v-if="month.isCurrentMonth"
              class="absolute inset-x-1 bottom-1 h-px rounded-full bg-[color:var(--story-right-panel-progress-pin)]"
            />
            <span class="sr-only">{{ month.fullLabel }}</span>
          </button>
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div
            v-for="stat in yearStats"
            :key="stat.label"
            class="mt-4 rounded-sm bg-[color:var(--story-right-panel-bg)] px-3 py-3 transition-colors hover:bg-[color:var(--story-right-panel-block-bg-hover)]"
          >
            <div class="text-[11px] font-bold uppercase leading-tight tracking-[0.12em] text-muted">{{ stat.label }}</div>
            <div class="mt-2 text-2xl font-semibold leading-none tracking-[-0.05em] text-default">{{ stat.value }}</div>
          </div>
        </div>

        <div v-if="selectedYearMemoriesPreview.length || selectedYearPhasesPreview.length" class="mt-4 space-y-4">
          <div v-if="selectedYearMemoriesPreview.length" class="space-y-2">
            <div class="text-[10px] font-bold uppercase tracking-[0.18em] text-muted">Memories</div>
            <button
              v-for="event in selectedYearMemoriesPreview"
              :key="event.id"
              type="button"
              class="group/item flex w-full items-center justify-between gap-3 rounded-sm px-2.5 py-2 text-left transition-colors hover:bg-[color:var(--story-right-panel-block-bg-hover)]"
              @mouseenter="emit('hover-month', event.eventDate.slice(0, 7))"
              @mouseleave="emit('hover-month', null)"
              @click="emit('edit-event', event.id)"
            >
              <span class="min-w-0">
                <span class="block truncate text-[12px] font-semibold text-default">{{ event.title }}</span>
                <span class="block text-[11px] font-medium text-muted">{{ formatMonthDay(event.eventDate) }}</span>
              </span>
              <span class="h-2 w-2 shrink-0 rounded-full bg-[color:var(--story-event-target-fill)] opacity-80 group-hover/item:opacity-100" />
            </button>
          </div>

          <div v-if="selectedYearPhasesPreview.length" class="space-y-2">
            <div class="text-[10px] font-bold uppercase tracking-[0.18em] text-muted">Phases</div>
            <button
              v-for="phase in selectedYearPhasesPreview"
              :key="phase.id"
              type="button"
              class="group/item flex w-full items-center gap-3 rounded-sm px-2.5 py-2 text-left transition-colors hover:bg-[color:var(--story-right-panel-block-bg-hover)]"
              :style="{ '--phase-dot-color': phaseColor(phase) }"
              @mouseenter="emit('hover-phase', phase.id)"
              @mouseleave="emit('hover-phase', null)"
              @click="emit('edit-phase', phase.id)"
            >
              <span class="h-2 w-2 shrink-0 rounded-full bg-[color:var(--phase-dot-color)] opacity-90 group-hover/item:opacity-100" />
              <span class="min-w-0">
                <span class="block truncate text-[12px] font-semibold text-default">{{ phase.title }}</span>
                <span class="block text-[11px] font-medium text-muted">{{ formatPhaseYearLensRange(phase) }}</span>
              </span>
            </button>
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
