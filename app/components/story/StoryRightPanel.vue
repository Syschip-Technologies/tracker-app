<script setup lang="ts">
import type { StoryEvent, StoryPhase } from '~~/lib/domain/story';
import { buildStoryTimelineSections, type StorySectionMode } from '~~/lib/domain/storySpineLayout';
import { storyCategoryColorKey } from '~~/lib/domain/story';
import { parseDateKeyToUTC } from '~~/lib/domain/storyLayout';
import { buildStoryLifeArc } from '~~/lib/domain/storyLifeArc';
import { formatStoryDate, formatStoryPhaseRange, isExactStoryAnniversary, isStoryPhaseDefinitelyActiveOn, type StoryDatePrecision } from '~~/lib/domain/storyDates';

const props = defineProps<{
  phases: StoryPhase[];
  events: StoryEvent[];
  hoveredPhaseId: string | null;
  hoveredMonthKey: string | null;
  viewportYear: number | null;
  viewportDateKey: string | null;
  sectionMode: StorySectionMode;
  lifeSetupAvailable?: boolean;
  lifeSetupResume?: boolean;
  developmentResetAvailable?: boolean;
}>();

const emit = defineEmits<{
  'hover-phase': [id: string | null];
  'hover-month': [key: string | null];
  'create-phase': [];
  'edit-phase': [id: string];
  'create-event': [dateKey?: string];
  'open-life-setup': [];
  'reset-story-development': [];
  'edit-event': [id: string];
  'update:section-mode': [value: StorySectionMode];
  'jump-year': [year: number];
  'jump-section': [sectionKey: string];
  'jump-date': [dateKey: string];
}>();

const MS_PER_DAY = 86_400_000;
const progressPercentLabel = (value: number) => `${Math.round(value)}%`;
const numberFormatter = new Intl.NumberFormat('en');
const shortMonthFormatter = new Intl.DateTimeFormat('en', {
  month: 'short',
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
const eventColor = (event: StoryEvent) => storyColorValue(
  storyCategoryColorKey(storyCategories.value, event.categoryId, event.colorKey ?? 'neutral')
);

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

const activePhaseDateRange = (phase: StoryPhase) => {
  const exact = isExactStoryAnniversary({ precision: phase.startDatePrecision, approximate: phase.startDateApproximate })
    && (!phase.endDate || isExactStoryAnniversary({ precision: phase.endDatePrecision, approximate: phase.endDateApproximate }));
  return exact ? formatActivePhaseDateRange(phase.startDate, phase.endDate) : formatStoryPhaseRange(phase);
};
const activePhaseDuration = (phase: StoryPhase) => {
  if (!isExactStoryAnniversary({ precision: phase.startDatePrecision, approximate: phase.startDateApproximate })
    || (phase.endDate && !isExactStoryAnniversary({ precision: phase.endDatePrecision, approximate: phase.endDateApproximate }))) return '';
  const endDate = phase.endDate ?? todayDateKey.value;
  return formatActivePhaseDuration(phase.startDate, endDate);
};

const activePhases = computed(() => {
  const today = todayDateKey.value;
  return [...(props.phases ?? [])]
    .filter((phase) => isStoryPhaseDefinitelyActiveOn(phase, today))
    .sort((left, right) => {
      if (left.startDate !== right.startDate) return right.startDate.localeCompare(left.startDate);
      if (left.sortOrder !== right.sortOrder) return left.sortOrder - right.sortOrder;
      return left.title.localeCompare(right.title);
    });
});

const activePhaseCards = computed(() => activePhases.value.slice(0, 3));
const phaseSearchQuery = ref('');
const memorySearchQuery = ref('');
const phaseListPopoverOpen = ref(false);
const memoryListPopoverOpen = ref(false);
const sectionJumpPopoverOpen = ref(false);
const yearJumpPopoverOpen = ref(false);

const currentYear = computed(() => parseDateKeyToUTC(todayDateKey.value).getUTCFullYear());
const birthYear = computed(() => (
  storyBirthDate.value ? parseDateKeyToUTC(storyBirthDate.value).getUTCFullYear() : currentYear.value
));
const minSelectableYear = computed(() => Math.min(birthYear.value, currentYear.value));
const maxSelectableYear = computed(() => currentYear.value);

const clampSelectedYear = (year: number) => Math.min(maxSelectableYear.value, Math.max(minSelectableYear.value, year));
const selectedYearValue = computed(() => {
  if (props.viewportDateKey) {
    return clampSelectedYear(parseDateKeyToUTC(props.viewportDateKey).getUTCFullYear());
  }
  return clampSelectedYear(props.viewportYear ?? currentYear.value);
});
const selectedYearStart = computed(() => `${selectedYearValue.value}-01-01`);
const selectedYearEnd = computed(() => `${selectedYearValue.value}-12-31`);
const sectionOptions = computed(() => buildStoryTimelineSections({
  birthDate: storyBirthDate.value ?? todayDateKey.value,
  todayDate: todayDateKey.value,
  mode: props.sectionMode
}));
const currentSection = computed(() => {
  const viewportDate = props.viewportDateKey ?? selectedYearStart.value;
  return sectionOptions.value.find((section) => viewportDate >= section.startDate && viewportDate <= section.endDate)
    ?? sectionOptions.value.find((section) => selectedYearValue.value >= section.startYear && selectedYearValue.value <= section.endYear)
    ?? sectionOptions.value[0]
    ?? null;
});
const formatSectionLabel = (label: string) => (
  label.replace(/S\b/g, 's')
);
const currentSectionLabel = computed(() => formatSectionLabel(
  currentSection.value?.label ?? `${Math.floor(selectedYearValue.value / 10) * 10}s`
));
const yearOptions = computed(() => {
  const years: number[] = [];
  for (let year = maxSelectableYear.value; year >= minSelectableYear.value; year -= 1) {
    years.push(year);
  }
  return years;
});
const showSelectedYearProgress = computed(() => selectedYearValue.value === currentYear.value);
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

const allMemoriesSorted = computed(() => (
  [...(props.events ?? [])].sort((left, right) => {
    if (left.eventDate !== right.eventDate) return right.eventDate.localeCompare(left.eventDate);
    return left.title.localeCompare(right.title);
  })
));

const allPhasesSorted = computed(() => (
  [...(props.phases ?? [])].sort((left, right) => {
    if (left.startDate !== right.startDate) return right.startDate.localeCompare(left.startDate);
    if (left.sortOrder !== right.sortOrder) return left.sortOrder - right.sortOrder;
    return left.title.localeCompare(right.title);
  })
));

const filterByTitle = <T extends { title: string }>(items: T[], query: string) => {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return items;
  return items.filter((item) => item.title.toLowerCase().includes(normalized));
};

const filteredPhases = computed(() => filterByTitle(allPhasesSorted.value, phaseSearchQuery.value));
const filteredMemories = computed(() => filterByTitle(allMemoriesSorted.value, memorySearchQuery.value));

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

const formatMonthDay = (dateKey: string, precision: StoryDatePrecision = 'day', approximate = false) => {
  if (precision !== 'day' || approximate) return formatStoryDate({ date: dateKey, precision, approximate });
  const parsed = parseDateKeyToUTC(dateKey);
  const month = shortMonthFormatter.format(parsed);
  return `${parsed.getUTCDate()} ${month === 'Sep' ? 'Sept' : month}`;
};
const formatPhaseYearLensRange = (phase: StoryPhase) => {
  if (!isExactStoryAnniversary({ precision: phase.startDatePrecision, approximate: phase.startDateApproximate })
    || (phase.endDate && !isExactStoryAnniversary({ precision: phase.endDatePrecision, approximate: phase.endDateApproximate }))) {
    return formatStoryPhaseRange(phase);
  }
  const startsInYear = phase.startDate >= selectedYearStart.value && phase.startDate <= selectedYearEnd.value;
  const startsBeforeYear = phase.startDate < selectedYearStart.value;
  const endsInYear = !!phase.endDate && phase.endDate >= selectedYearStart.value && phase.endDate <= selectedYearEnd.value;
  const endsAfterYear = !phase.endDate || phase.endDate > selectedYearEnd.value;

  if (!phase.endDate) {
    return startsInYear
      ? `Active since ${formatMonthDay(phase.startDate)}`
      : 'Currently Active';
  }

  if (startsBeforeYear && endsAfterYear) return 'All Year';
  if (startsInYear && endsInYear) {
    return phase.startDate === phase.endDate
      ? formatMonthDay(phase.startDate)
      : `${formatMonthDay(phase.startDate)} - ${formatMonthDay(phase.endDate)}`;
  }
  if (endsInYear) return `Until ${formatMonthDay(phase.endDate)}`;
  if (startsInYear) return `Since ${formatMonthDay(phase.startDate)}`;

  return 'All Year';
};

type YearTimelineItem = {
  id: string;
  kind: 'event' | 'phase';
  title: string;
  sortDate: string;
  meta: string;
  color: string;
  event?: StoryEvent;
  phase?: StoryPhase;
};

const yearTimelineItems = computed<YearTimelineItem[]>(() => {
  const eventItems = memoriesInSelectedYear.value.map((event) => ({
    id: `event:${event.id}`,
    kind: 'event' as const,
    title: event.title,
    sortDate: event.eventDate,
    meta: formatMonthDay(event.eventDate, event.eventDatePrecision, event.eventDateApproximate),
    color: eventColor(event),
    event
  }));

  const phaseItems = phasesTouchingSelectedYear.value.map((phase) => {
    const clippedStart = phase.startDate < selectedYearStart.value ? selectedYearStart.value : phase.startDate;
    return {
      id: `phase:${phase.id}`,
      kind: 'phase' as const,
      title: phase.title,
      sortDate: clippedStart,
      meta: formatPhaseYearLensRange(phase),
      color: phaseColor(phase),
      phase
    };
  });

  return [...eventItems, ...phaseItems]
    .sort((left, right) => {
      if (left.sortDate !== right.sortDate) return right.sortDate.localeCompare(left.sortDate);
      if (left.kind !== right.kind) return left.kind === 'event' ? -1 : 1;
      return left.title.localeCompare(right.title);
    })
    .slice(0, 5);
});

const yearTimelineEnter = (item: YearTimelineItem) => {
  if (item.kind === 'phase' && item.phase) {
    emit('hover-phase', item.phase.id);
    return;
  }
  if (item.event) emit('hover-month', item.event.eventDate.slice(0, 7));
};

const yearTimelineLeave = (item: YearTimelineItem) => {
  if (item.kind === 'phase') {
    emit('hover-phase', null);
    return;
  }
  emit('hover-month', null);
};

const yearTimelineClick = (item: YearTimelineItem) => {
  if (item.kind === 'phase' && item.phase) {
    emit('jump-date', item.phase.startDate);
    return;
  }
  if (item.event) emit('jump-date', item.event.eventDate);
};

const jumpToPhase = (phase: StoryPhase) => {
  phaseListPopoverOpen.value = false;
  emit('jump-date', phase.startDate);
};

const jumpToMemory = (event: StoryEvent) => {
  memoryListPopoverOpen.value = false;
  emit('jump-date', event.eventDate);
};

const jumpToSection = (sectionKey: string) => {
  sectionJumpPopoverOpen.value = false;
  emit('jump-section', sectionKey);
};

const jumpToYear = (year: number) => {
  yearJumpPopoverOpen.value = false;
  emit('jump-year', year);
};

const lifeProgress = computed(() => {
  const birthDate = storyBirthDate.value;
  if (!birthDate) return null;

  const expectedYears = storyLifeExpectancyYears.value ?? 80;
  const arc = buildStoryLifeArc({ birthDate, todayDate: todayDateKey.value, lifespanYears: expectedYears, phases: props.phases });
  const daysLivedPercent = arc.percent;

  return {
    percent: arc.percent,
    expectedYears,
    livedDays: arc.livedDays,
    daysAhead: arc.daysAhead,
    daysLivedPercent,
    daysAheadPercent: Math.max(0, 100 - daysLivedPercent)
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
            <div v-if="activePhaseDuration(phase)" class="mt-0.5">{{ activePhaseDuration(phase) }}</div>
          </div>
        </button>
        <div v-if="activePhases.length > activePhaseCards.length" class="px-1 text-[11px] font-medium text-muted">
          +{{ activePhases.length - activePhaseCards.length }} more active
        </div>
      </div>

      <div class="space-y-3 border-b border-[color:var(--story-right-panel-divider)] pb-4">
        <div class="grid grid-cols-2 gap-2.5">
          <UTooltip class="w-full" text="A chapter in your life, e.g. College years." :content="{ side: 'bottom' }" :delay-duration="1500">
            <UButton
              block
              color="neutral"
              variant="soft"
              icon="i-lucide-plus"
              label="Phase"
              class="justify-center rounded-sm bg-[color:var(--story-action-phase-bg)] text-[color:var(--story-action-phase-text)] hover:bg-[color:var(--story-action-phase-bg-hover)]"
              @click="emit('create-phase')"
            />
          </UTooltip>
          <UTooltip class="w-full" text="A dated event in your life, e.g. Graduation day." :content="{ side: 'bottom' }" :delay-duration="1500">
            <UButton
              block
              color="neutral"
              variant="soft"
              icon="i-lucide-plus"
              label="Memory"
              class="justify-center rounded-sm bg-[color:var(--story-action-memory-bg)] text-[color:var(--story-action-memory-text)] hover:bg-[color:var(--story-action-memory-bg-hover)]"
              @click="emit('create-event', todayDateKey)"
            />
          </UTooltip>
        </div>
        <UButton
          v-if="props.lifeSetupAvailable || props.lifeSetupResume"
          block
          color="neutral"
          variant="ghost"
          icon="i-lucide-sparkles"
          class="justify-center"
          @click="emit('open-life-setup')"
        >
          {{ props.lifeSetupResume ? 'Continue Life Setup' : 'Life Setup' }}
        </UButton>
        <UButton
          v-if="props.developmentResetAvailable"
          block
          color="error"
          variant="ghost"
          icon="i-lucide-trash-2"
          class="justify-center"
          @click="emit('reset-story-development')"
        >
          Reset My Story test data
        </UButton>
      </div>

      <section class="rounded-sm border border-default/55 bg-[color:var(--story-right-panel-block-bg)] p-4 shadow-sm">
        <div class="text-center text-[11px] font-bold uppercase tracking-[0.18em] text-muted">
          Life So Far
        </div>

        <div v-if="storyShowStats && lifeProgress" class="relative mt-2 text-center">
          <div
            class="relative mx-auto max-w-[170px]"
            role="progressbar"
            aria-label="Estimated life progress"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="lifeProgress.percent"
          >
            <svg viewBox="0 0 220 114" class="block h-auto w-full overflow-visible" aria-hidden="true">
              <path d="M 20 102 A 90 90 0 0 1 200 102" pathLength="100" fill="none" stroke="var(--story-right-panel-progress-track)" stroke-width="12" stroke-linecap="round" />
              <path d="M 20 102 A 90 90 0 0 1 200 102" pathLength="100" fill="none" stroke="var(--ui-primary)" stroke-width="12" stroke-linecap="round" :stroke-dasharray="`${lifeProgress.percent} 100`" />
            </svg>
            <div class="group/life-pct absolute left-1/2 top-[68%] -translate-x-1/2 -translate-y-1/2 cursor-default">
              <span class="font-display text-xl font-black tracking-tight tabular-nums text-primary transition-opacity hover:opacity-85">
                {{ progressPercentLabel(lifeProgress.percent) }}
              </span>

              <!-- Tooltip on central % hover, positioned below it -->
              <div
                class="pointer-events-none absolute left-1/2 top-full z-20 mt-1.5 w-44 -translate-x-1/2 rounded-sm bg-[color:var(--story-right-panel-tooltip-bg)] px-3 py-2 text-left text-[11px] font-semibold text-[color:var(--story-right-panel-tooltip-text)] opacity-0 shadow-lg transition-opacity group-hover/life-pct:opacity-100"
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
          </div>
          <div class="mx-auto mt-0.5 flex max-w-[170px] justify-between text-[10px] font-semibold text-muted">
            <span>Birth</span>
            <span>{{ lifeProgress.expectedYears }}y</span>
          </div>
        </div>

        <div class="mt-3 grid grid-cols-2 gap-2">
          <UPopover v-model:open="phaseListPopoverOpen" class="order-2 w-full" :content="{ align: 'end', side: 'bottom', sideOffset: 8 }">
            <button
              type="button"
              class="w-full rounded-sm bg-[color:var(--story-right-panel-bg)] px-3 py-3 text-center transition-colors hover:bg-[color:var(--story-right-panel-mini-card-hover-bg)]"
              aria-label="Show all phases"
            >
              <div class="text-[11px] font-bold uppercase leading-tight tracking-[0.12em] text-muted">Phases</div>
              <div class="mt-2 text-2xl font-semibold leading-none tracking-[-0.05em] text-default">{{ allPhasesSorted.length }}</div>
            </button>

            <template #content>
              <div class="w-72 overflow-hidden rounded-sm bg-[color:var(--story-right-panel-block-bg)] shadow-xl">
                <div class="p-2">
                  <UInput
                    v-model="phaseSearchQuery"
                    size="sm"
                    icon="i-lucide-search"
                    placeholder="Search phases"
                    :ui="{ root: 'w-full', base: 'rounded-sm' }"
                  />
                </div>
                <div class="h-px bg-[color:var(--story-right-panel-divider)]" />
                <div class="max-h-72 overflow-y-auto p-2">
                  <button
                    v-for="phase in filteredPhases"
                    :key="phase.id"
                    type="button"
                    class="group/item flex w-full items-center gap-3 rounded-sm px-2.5 py-2 text-left transition-colors hover:bg-[color:var(--story-right-panel-block-bg-hover)]"
                    :style="{ '--timeline-item-color': phaseColor(phase) }"
                    @click="jumpToPhase(phase)"
                  >
                    <span
                      class="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[color:var(--story-right-panel-block-bg)]"
                      aria-hidden="true"
                    >
                      <UIcon
                        name="i-ph-intersection-duotone"
                        class="h-[15px] w-[15px] text-[color:var(--timeline-item-color)]"
                      />
                    </span>
                    <span class="min-w-0 flex-1 rounded-sm bg-[color:color-mix(in_srgb,var(--timeline-item-color)_16%,transparent)] px-2.5 py-1.5 transition-colors group-hover/item:bg-[color:color-mix(in_srgb,var(--timeline-item-color)_23%,transparent)]">
                      <span class="block truncate text-[13px] font-bold leading-tight text-default">{{ phase.title }}</span>
                      <span class="mt-1 block text-[11px] font-semibold italic leading-snug text-muted">{{ activePhaseDateRange(phase) }}</span>
                    </span>
                  </button>
                  <div v-if="!filteredPhases.length" class="px-2 py-4 text-center text-[12px] font-medium text-muted">
                    No phases found
                  </div>
                </div>
              </div>
            </template>
          </UPopover>

          <UPopover v-model:open="memoryListPopoverOpen" class="order-1 w-full" :content="{ align: 'start', side: 'bottom', sideOffset: 8 }">
            <button
              type="button"
              class="w-full rounded-sm bg-[color:var(--story-right-panel-bg)] px-3 py-3 text-center transition-colors hover:bg-[color:var(--story-right-panel-mini-card-hover-bg)]"
              aria-label="Show all memories"
            >
              <div class="text-[11px] font-bold uppercase leading-tight tracking-[0.12em] text-muted">Memories</div>
              <div class="mt-2 text-2xl font-semibold leading-none tracking-[-0.05em] text-default">{{ allMemoriesSorted.length }}</div>
            </button>

            <template #content>
              <div class="w-72 overflow-hidden rounded-sm bg-[color:var(--story-right-panel-block-bg)] shadow-xl">
                <div class="p-2">
                  <UInput
                    v-model="memorySearchQuery"
                    size="sm"
                    icon="i-lucide-search"
                    placeholder="Search memories"
                    :ui="{ root: 'w-full', base: 'rounded-sm' }"
                  />
                </div>
                <div class="h-px bg-[color:var(--story-right-panel-divider)]" />
                <div class="max-h-72 overflow-y-auto p-2">
                  <button
                    v-for="event in filteredMemories"
                    :key="event.id"
                    type="button"
                    class="group/item flex w-full items-center gap-3 rounded-sm px-2.5 py-2 text-left transition-colors hover:bg-[color:var(--story-right-panel-block-bg-hover)]"
                    :style="{ '--timeline-item-color': eventColor(event) }"
                    @click="jumpToMemory(event)"
                  >
                    <span class="h-3 w-3 shrink-0 rounded-full border-2 border-[color:var(--timeline-item-color)] bg-[color:var(--story-right-panel-block-bg)] shadow-sm" />
                    <span class="min-w-0 flex-1">
                      <span class="block truncate text-[13px] font-bold leading-tight text-default">{{ event.title }}</span>
                      <span class="mt-1 block text-[11px] font-semibold italic leading-snug text-muted">{{ formatMonthDay(event.eventDate, event.eventDatePrecision, event.eventDateApproximate) }}</span>
                    </span>
                  </button>
                  <div v-if="!filteredMemories.length" class="px-2 py-4 text-center text-[12px] font-medium text-muted">
                    No memories found
                  </div>
                </div>
              </div>
            </template>
          </UPopover>
        </div>
      </section>

      <div v-if="sectionOptions.length" class="text-center">
        <UPopover v-model:open="sectionJumpPopoverOpen" :content="{ align: 'center', side: 'bottom', sideOffset: 8 }">
          <button
            type="button"
            class="inline-flex max-w-full items-center justify-center gap-1.5 rounded-sm px-2.5 py-1.5 text-[12px] font-bold tracking-[0.12em] text-muted transition-colors hover:bg-[color:var(--story-right-panel-block-bg-hover)] hover:text-default"
            aria-label="Jump to decade"
          >
            <span class="whitespace-nowrap uppercase">Jump To</span>
            <span class="whitespace-nowrap text-default">{{ currentSectionLabel }}</span>
            <UIcon name="i-lucide-chevron-down" class="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <template #content>
            <div class="w-36 rounded-sm bg-[color:var(--story-right-panel-block-bg)] p-1.5 shadow-xl">
              <button
                v-for="section in sectionOptions"
                :key="section.key"
                type="button"
                class="flex w-full items-center justify-between rounded-sm px-2.5 py-1.5 text-left text-[12px] font-semibold text-default transition-colors hover:bg-[color:var(--story-right-panel-block-bg-hover)]"
                :class="section.key === currentSection?.key ? 'bg-[color:var(--story-right-panel-bg)]' : ''"
                @click="jumpToSection(section.key)"
              >
                <span>{{ formatSectionLabel(section.label) }}</span>
                <UIcon
                  v-if="section.key === currentSection?.key"
                  name="i-lucide-check"
                  class="h-3.5 w-3.5 text-[color:var(--ui-primary)]"
                  aria-hidden="true"
                />
              </button>
            </div>
          </template>
        </UPopover>
      </div>

      <section class="rounded-sm border border-default/55 bg-[color:var(--story-right-panel-block-bg)] p-4 shadow-sm">
        <div class="text-center">
          <div class="text-[12px] font-bold uppercase tracking-[0.18em] text-muted">
            Year Lens
          </div>
          <UPopover v-model:open="yearJumpPopoverOpen" :content="{ align: 'center', side: 'bottom', sideOffset: 8 }">
            <button
              type="button"
              class="mt-1 inline-flex items-center justify-center gap-1 rounded-sm px-2 py-1 text-2xl font-semibold leading-none text-default transition-colors hover:bg-[color:var(--story-right-panel-block-bg-hover)]"
              aria-label="Jump to year"
            >
              <span>{{ selectedYearValue }}</span>
              <UIcon name="i-lucide-chevron-down" class="h-3.5 w-3.5 text-muted -mr-1" aria-hidden="true" />
            </button>

            <template #content>
              <div class="max-h-64 w-28 overflow-y-auto rounded-sm bg-[color:var(--story-right-panel-block-bg)] p-1.5 shadow-xl">
                <button
                  v-for="year in yearOptions"
                  :key="year"
                  type="button"
                  class="flex w-full items-center justify-between rounded-sm px-2.5 py-1.5 text-left text-[12px] font-semibold text-default transition-colors hover:bg-[color:var(--story-right-panel-block-bg-hover)]"
                  :class="year === selectedYearValue ? 'bg-[color:var(--story-right-panel-bg)]' : ''"
                  @click="jumpToYear(year)"
                >
                  <span>{{ year }}</span>
                  <UIcon
                    v-if="year === selectedYearValue"
                    name="i-lucide-check"
                    class="h-3.5 w-3.5 text-[color:var(--ui-primary)]"
                    aria-hidden="true"
                  />
                </button>
              </div>
            </template>
          </UPopover>
        </div>

        <div v-if="showSelectedYearProgress" class="relative mt-2 text-center">
          <div
            class="relative mx-auto max-w-[170px]"
            role="progressbar"
            :aria-label="`Progress of year ${selectedYearValue}`"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="selectedYearProgress"
          >
            <svg viewBox="0 0 220 114" class="block h-auto w-full overflow-visible" aria-hidden="true">
              <path d="M 20 102 A 90 90 0 0 1 200 102" pathLength="100" fill="none" stroke="var(--story-right-panel-progress-track)" stroke-width="12" stroke-linecap="round" />
              <path d="M 20 102 A 90 90 0 0 1 200 102" pathLength="100" fill="none" stroke="var(--ui-primary)" stroke-width="12" stroke-linecap="round" :stroke-dasharray="`${selectedYearProgress} 100`" />
            </svg>
            <div class="group/yr-pct absolute left-1/2 top-[68%] -translate-x-1/2 -translate-y-1/2 cursor-default">
              <span class="font-display text-xl font-black tracking-tight tabular-nums text-primary transition-opacity hover:opacity-85">
                {{ progressPercentLabel(selectedYearProgress) }}
              </span>

              <!-- Tooltip on central % hover, positioned below it -->
              <div
                class="pointer-events-none absolute left-1/2 top-full z-20 mt-1.5 -translate-x-1/2 whitespace-nowrap rounded-sm bg-[color:var(--story-right-panel-tooltip-bg)] px-3 py-1.5 text-center text-[11px] font-semibold text-[color:var(--story-right-panel-tooltip-text)] opacity-0 shadow-lg transition-opacity group-hover/yr-pct:opacity-100"
              >
                Day {{ selectedYearDay }}/{{ selectedYearTotalDays }} · {{ selectedYearDaysLeft }} left
              </div>
            </div>
          </div>
          <div class="mx-auto mt-0.5 flex max-w-[170px] justify-between text-[10px] font-semibold text-muted">
            <span>Jan 1</span>
            <span>Dec 31</span>
          </div>
        </div>

        <div v-if="yearTimelineItems.length" class="mt-3">
          <div class="relative space-y-1.5">
            <button
              v-for="(item, itemIndex) in yearTimelineItems"
              :key="item.id"
              type="button"
              class="group/item relative flex w-full items-stretch gap-3 rounded-sm py-1 pl-6 pr-1 text-left transition-colors hover:bg-[color:var(--story-right-panel-block-bg-hover)]"
              :style="{ '--timeline-item-color': item.color }"
              @mouseenter="yearTimelineEnter(item)"
              @mouseleave="yearTimelineLeave(item)"
              @click="yearTimelineClick(item)"
            >
              <span
                class="absolute left-2 w-px bg-[color:var(--story-right-panel-timeline-rail)]"
                :class="[
                  itemIndex === 0 ? 'top-1' : 'top-[-0.1875rem]',
                  itemIndex === yearTimelineItems.length - 1 ? 'bottom-1' : 'bottom-[-0.1875rem]'
                ]"
              />
              <span
                v-if="item.kind === 'event'"
                class="absolute left-[2px] top-1/2 z-[1] h-3 w-3 -translate-y-1/2 rounded-full border-2 border-[color:var(--timeline-item-color)] bg-[color:var(--story-right-panel-block-bg)] shadow-sm"
              />
              <span
                v-else
                class="absolute left-0 top-1/2 z-[1] flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded-full bg-[color:color-mix(in_srgb,var(--timeline-item-color)_16%,var(--story-right-panel-bg))]"
                aria-hidden="true"
              >
                <UIcon
                  name="i-ph-intersection-duotone"
                  class="h-[15px] w-[15px] text-[color:var(--timeline-item-color)]"
                />
              </span>

              <span
                v-if="item.kind === 'phase'"
                class="min-w-0 flex-1 rounded-sm bg-[color:color-mix(in_srgb,var(--timeline-item-color)_16%,transparent)] px-2.5 py-1.5 transition-colors group-hover/item:bg-[color:color-mix(in_srgb,var(--timeline-item-color)_23%,transparent)]"
              >
                <span class="block truncate text-[13px] font-bold leading-tight text-default">{{ item.title }}</span>
                <span class="mt-1 block text-[11px] font-semibold italic leading-snug text-muted">{{ item.meta }}</span>
              </span>
              <span v-else class="min-w-0 flex-1">
                <span class="block truncate text-[13px] font-bold leading-tight text-default">{{ item.title }}</span>
                <span class="mt-1 block text-[11px] font-semibold italic leading-snug text-muted">{{ item.meta }}</span>
              </span>
            </button>
          </div>
        </div>
      </section>
    </div>
  </aside>
</template>
