<script setup lang="ts">
import type { CSSProperties } from 'vue';
import type { StoryEvent, StoryPhase } from '~~/lib/domain/story';
import { storyCategoryColorKey } from '~~/lib/domain/story';
import { parseDateKeyToUTC } from '~~/lib/domain/storyLayout';
import { monthKeyForDate, type StorySectionMode } from '~~/lib/domain/storySpineLayout';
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

const LIFE_EXPECTANCY_YEARS = 75;
const MS_PER_DAY = 86_400_000;

const todayDateKey = computed(() => todayKey());
const { storyBirthDate, storyCategories, storyShowStats } = useUserPreferences();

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
const storyPhaseToneOrder = [500, 300, 700, 200, 800] as const;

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
const eventBaseColorKey = (event: StoryEvent) => (
  storyCategoryColorKey(storyCategories.value, event.categoryId, 'neutral')
);

const phaseDisplayColorKeyById = computed(() => {
  const orderedPhases = [...(props.phases ?? [])].sort((left, right) => {
    if (left.sortOrder !== right.sortOrder) return left.sortOrder - right.sortOrder;
    if (left.startDate !== right.startDate) return left.startDate.localeCompare(right.startDate);
    return left.title.localeCompare(right.title);
  });
  const toneIndexById = new Map<string, number>();
  const resolved: Record<string, string> = {};

  orderedPhases.forEach((phase) => {
    const family = normalizeStoryColorFamily(phaseBaseColorKey(phase));
    const phaseEnd = phase.endDate ?? todayDateKey.value;
    const usedToneIndexes = new Set<number>();

    orderedPhases.forEach((other) => {
      if (other.id === phase.id) return;
      if (normalizeStoryColorFamily(phaseBaseColorKey(other)) !== family) return;
      const otherToneIndex = toneIndexById.get(other.id);
      if (otherToneIndex == null) return;
      const otherEnd = other.endDate ?? todayDateKey.value;
      if (phase.startDate <= otherEnd && other.startDate <= phaseEnd) {
        usedToneIndexes.add(otherToneIndex);
      }
    });

    let toneIndex = storyPhaseToneOrder.findIndex((_, index) => !usedToneIndexes.has(index));
    if (toneIndex === -1) toneIndex = 0;
    toneIndexById.set(phase.id, toneIndex);
    resolved[phase.id] = `${family}-${storyPhaseToneOrder[toneIndex]}`;
  });

  return resolved;
});

const phaseColor = (phase: StoryPhase) => (
  storyColorValue(phaseDisplayColorKeyById.value[phase.id] ?? phaseBaseColorKey(phase))
);

const eventColor = (event: StoryEvent) => storyColorValue(eventBaseColorKey(event));

const dateFormatter = new Intl.DateTimeFormat('en', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC'
});

const formatDate = (dateKey: string) => dateFormatter.format(parseDateKeyToUTC(dateKey));
const formatMemoryRailDate = (dateKey: string) => (
  formatDate(dateKey).replace(',', '').split(' ').slice(0, 2).join(' ')
);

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

const activePhaseStyle = computed<CSSProperties>(() => {
  const phase = activePhase.value;
  const accent = phase ? phaseColor(phase) : 'var(--ui-primary)';
  return {
    '--story-sidebar-accent': accent
  } as CSSProperties;
});

const currentYear = computed(() => parseDateKeyToUTC(todayDateKey.value).getUTCFullYear());
const currentMonthIndex = computed(() => parseDateKeyToUTC(todayDateKey.value).getUTCMonth());
const currentYearStart = computed(() => `${currentYear.value}-01-01`);
const currentYearEnd = computed(() => `${currentYear.value}-12-31`);
const currentYearDay = computed(() => {
  const today = parseDateKeyToUTC(todayDateKey.value);
  const start = parseDateKeyToUTC(currentYearStart.value);
  return Math.max(1, Math.floor((today.getTime() - start.getTime()) / MS_PER_DAY) + 1);
});
const currentYearProgress = computed(() => {
  const start = parseDateKeyToUTC(currentYearStart.value);
  const end = parseDateKeyToUTC(`${currentYear.value + 1}-01-01`);
  const totalDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / MS_PER_DAY));
  return Math.min(100, Math.max(0, Math.round((currentYearDay.value / totalDays) * 100)));
});

const memoriesThisYear = computed(() => (
  (props.events ?? []).filter((event) => (
    event.eventDate >= currentYearStart.value && event.eventDate <= currentYearEnd.value
  )).length
));

const phasesThisYear = computed(() => (
  (props.phases ?? []).filter((phase) => {
    const end = phase.endDate ?? todayDateKey.value;
    return phase.startDate <= currentYearEnd.value && end >= currentYearStart.value;
  }).length
));

const monthsLeftThisYear = computed(() => Math.max(0, 11 - currentMonthIndex.value));

const recentMemories = computed(() => (
  [...(props.events ?? [])]
    .sort((left, right) => {
      if (left.eventDate !== right.eventDate) return right.eventDate.localeCompare(left.eventDate);
      return left.title.localeCompare(right.title);
    })
    .slice(0, 4)
));

const lifeProgress = computed(() => {
  const birthDate = storyBirthDate.value;
  if (!birthDate) return null;

  const birth = parseDateKeyToUTC(birthDate);
  const today = parseDateKeyToUTC(todayDateKey.value);
  if (today.getTime() < birth.getTime()) return null;

  const livedDays = Math.max(0, Math.floor((today.getTime() - birth.getTime()) / MS_PER_DAY));
  const expectedDays = LIFE_EXPECTANCY_YEARS * 365.2425;
  const percent = Math.min(100, Math.max(0, Math.round((livedDays / expectedDays) * 100)));
  const ageYears = Math.max(0, Math.floor(livedDays / 365.2425));
  const yearsAhead = Math.max(0, Math.round(LIFE_EXPECTANCY_YEARS - livedDays / 365.2425));

  return {
    percent,
    ageYears,
    yearsAhead
  };
});

const yearStats = computed(() => [
  { label: 'Memories', value: memoriesThisYear.value },
  { label: 'Phases active', value: phasesThisYear.value },
  { label: 'Active now', value: activePhases.value.length },
  { label: 'Months left', value: monthsLeftThisYear.value }
]);

const yearSecondaryStats = computed(() => yearStats.value.slice(1));
</script>

<template>
  <aside class="relative flex min-h-full flex-col overflow-hidden px-4 py-4">
    <div
      class="pointer-events-none absolute inset-x-0 top-0 h-48 opacity-70"
      style="background: radial-gradient(circle at 50% 0%, color-mix(in srgb, var(--ui-primary) 12%, transparent), transparent 68%);"
    />

    <div class="relative flex-1 space-y-7">
      <section>
        <button
          v-if="activePhase"
          type="button"
          class="group relative w-full overflow-hidden rounded-[2rem] border border-[color:color-mix(in_srgb,var(--story-sidebar-accent)_34%,transparent)] bg-[linear-gradient(150deg,color-mix(in_srgb,var(--story-sidebar-accent)_18%,var(--ui-bg))_0%,color-mix(in_srgb,var(--ui-bg-elevated)_88%,transparent)_58%,color-mix(in_srgb,var(--story-sidebar-accent)_8%,var(--ui-bg))_100%)] px-4 py-4 text-left shadow-[0_22px_65px_-45px_var(--story-sidebar-accent)] transition-colors hover:border-[color:color-mix(in_srgb,var(--story-sidebar-accent)_54%,transparent)]"
          :class="hoveredPhaseId === activePhase.id ? 'ring-1 ring-[color:color-mix(in_srgb,var(--story-sidebar-accent)_42%,transparent)]' : ''"
          :style="activePhaseStyle"
          @mouseenter="emit('hover-phase', activePhase.id)"
          @mouseleave="emit('hover-phase', null)"
          @click="emit('edit-phase', activePhase.id)"
        >
          <div class="absolute -right-8 -top-10 h-28 w-28 rounded-full bg-[color:color-mix(in_srgb,var(--story-sidebar-accent)_18%,transparent)] blur-2xl" />
          <div class="relative flex items-start justify-between gap-4">
            <div class="min-w-0">
              <div class="text-[10px] font-bold uppercase tracking-[0.22em] text-[color:color-mix(in_srgb,var(--story-sidebar-accent)_82%,var(--ui-text-muted))]">
                Now
              </div>
              <div class="mt-3 line-clamp-3 text-lg font-semibold leading-[1.08] tracking-[-0.03em] text-default">
                {{ activePhase.title }}
              </div>
            </div>
            <span class="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[color:var(--story-sidebar-accent)] shadow-[0_0_0_5px_color-mix(in_srgb,var(--story-sidebar-accent)_16%,transparent)]" />
          </div>
          <div class="relative mt-4 max-w-[13.5rem] text-xs font-medium leading-snug text-muted">
            {{ formatPhaseSubtitle(activePhase) }}
          </div>
        </button>

        <div
          v-else
          class="rounded-[2rem] border border-dashed border-default/80 bg-muted/20 px-4 py-4"
        >
          <div class="text-[10px] font-bold uppercase tracking-[0.22em] text-muted">Now</div>
          <div class="mt-3 text-lg font-semibold tracking-[-0.03em] text-default">No active phase</div>
          <div class="mt-1 text-xs leading-relaxed text-muted">
            Add a phase to mark what this period represents.
          </div>
        </div>
      </section>

      <section class="space-y-4">
        <div class="flex items-end justify-between">
          <div>
            <div class="text-[10px] font-bold uppercase tracking-[0.22em] text-muted">
              {{ currentYear }}
            </div>
            <div class="mt-1 text-sm font-semibold tracking-[-0.02em] text-default">
              Year in motion
            </div>
          </div>
          <div class="text-right">
            <div class="text-2xl font-semibold leading-none tracking-[-0.05em] text-default">
              {{ currentYearProgress }}%
            </div>
            <div class="mt-1 text-[10px] font-medium text-muted">
              day {{ currentYearDay }}
            </div>
          </div>
        </div>

        <div class="h-1 overflow-hidden rounded-full bg-muted/70">
          <div
            class="h-full rounded-full bg-[color:color-mix(in_srgb,var(--ui-primary)_82%,var(--ui-text-highlighted))]"
            :style="{ width: `${currentYearProgress}%` }"
          />
        </div>

        <div class="grid grid-cols-[1fr_1.05fr] gap-3">
          <div class="rounded-[1.4rem] bg-elevated/45 px-3.5 py-3.5">
            <div class="text-[10px] font-bold uppercase tracking-[0.18em] text-muted">
              Memories
            </div>
            <div class="mt-2 text-4xl font-semibold leading-none tracking-[-0.08em] text-default">
              {{ memoriesThisYear }}
            </div>
          </div>
          <div class="divide-y divide-default/60 rounded-[1.4rem] bg-muted/25 px-3.5 py-2">
            <div
              v-for="stat in yearSecondaryStats"
              :key="stat.label"
              class="flex items-center justify-between gap-3 py-2 first:pt-1 last:pb-1"
            >
              <span class="text-[10px] font-bold uppercase tracking-[0.14em] text-muted">{{ stat.label }}</span>
              <span class="text-sm font-semibold tabular-nums text-default">{{ stat.value }}</span>
            </div>
          </div>
        </div>
      </section>

      <section v-if="storyShowStats && lifeProgress" class="space-y-3">
        <div class="flex items-center justify-between">
          <div class="text-[10px] font-bold uppercase tracking-[0.22em] text-muted">
            Lifetime
          </div>
          <div class="text-sm font-semibold tabular-nums text-default">{{ lifeProgress.percent }}%</div>
        </div>
        <div class="relative h-10">
          <div class="absolute left-0 right-0 top-1/2 h-px -translate-y-1/2 bg-default/70" />
          <div
            class="absolute top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full bg-primary shadow-[0_0_0_6px_color-mix(in_srgb,var(--ui-primary)_16%,transparent)]"
            :style="{ left: `calc(${lifeProgress.percent}% - 5px)` }"
          />
          <div class="absolute left-0 top-7 text-[10px] font-medium text-muted">Age {{ lifeProgress.ageYears }}</div>
          <div class="absolute right-0 top-7 text-[10px] font-medium text-muted">{{ lifeProgress.yearsAhead }}y ahead</div>
        </div>
      </section>

      <section class="space-y-3">
        <div class="text-[10px] font-bold uppercase tracking-[0.22em] text-muted">
          Recent
        </div>

        <div v-if="recentMemories.length" class="relative space-y-1.5">
          <div class="absolute bottom-3 left-[2.55rem] top-3 w-px bg-default/60" />
          <button
            v-for="event in recentMemories"
            :key="event.id"
            type="button"
            class="group relative grid w-full grid-cols-[3.55rem_1fr] items-start gap-2 rounded-2xl px-1.5 py-2.5 text-left transition-colors hover:bg-elevated/45"
            :class="hoveredMonthKey === monthKeyForDate(event.eventDate) ? 'bg-elevated/45' : ''"
            @mouseenter="emit('hover-month', monthKeyForDate(event.eventDate))"
            @mouseleave="emit('hover-month', null)"
            @click="emit('edit-event', event.id)"
          >
            <div class="pt-0.5 text-[10px] font-bold uppercase leading-tight tracking-[0.09em] text-muted">
              {{ formatMemoryRailDate(event.eventDate) }}
            </div>
            <div class="relative min-w-0 pl-4">
              <span
                class="absolute left-[-0.45rem] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-[color:var(--story-right-panel-bg)]"
                :style="{ backgroundColor: eventColor(event) }"
              />
              <div class="line-clamp-2 text-sm font-semibold leading-tight text-default">
                {{ event.title }}
              </div>
            </div>
          </button>
        </div>

        <div v-else class="rounded-2xl border border-dashed border-default/75 bg-muted/20 px-3.5 py-3 text-sm text-muted">
          No memories yet.
        </div>
      </section>
    </div>

    <div class="sticky bottom-0 -mx-4 mt-7 bg-gradient-to-t from-[color:var(--story-right-panel-bg)] via-[color:var(--story-right-panel-bg)] to-transparent px-4 pb-4 pt-8">
      <div class="grid grid-cols-2 gap-2.5">
        <UButton
          block
          color="primary"
          variant="soft"
          icon="i-lucide-plus"
          label="Phase"
          class="justify-center rounded-2xl"
          @click="emit('create-phase')"
        />
        <UButton
          block
          color="error"
          variant="soft"
          icon="i-lucide-plus"
          label="Memory"
          class="justify-center rounded-2xl"
          @click="emit('create-event', todayDateKey)"
        />
      </div>
    </div>
  </aside>
</template>
