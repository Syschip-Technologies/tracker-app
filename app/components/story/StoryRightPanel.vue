<script setup lang="ts">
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

const eventBaseColorKey = (event: StoryEvent) => (
  storyCategoryColorKey(storyCategories.value, event.categoryId, 'neutral')
);

const eventColor = (event: StoryEvent) => storyColorValue(eventBaseColorKey(event));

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

const phaseStartsThisYear = computed(() => (
  (props.phases ?? []).filter((phase) => (
    phase.startDate >= currentYearStart.value && phase.startDate <= currentYearEnd.value
  )).length
));

const monthsLeftThisYear = computed(() => Math.max(0, 11 - currentMonthIndex.value));

const eventsSortedNewest = computed(() => (
  [...(props.events ?? [])]
    .sort((left, right) => {
      if (left.eventDate !== right.eventDate) return right.eventDate.localeCompare(left.eventDate);
      return left.title.localeCompare(right.title);
    })
));

const latestMemory = computed(() => eventsSortedNewest.value[0] ?? null);
const totalMemories = computed(() => props.events?.length ?? 0);

const bestDocumentedYear = computed(() => {
  const counts = new Map<number, number>();
  for (const event of props.events ?? []) {
    const year = Number.parseInt(event.eventDate.slice(0, 4), 10);
    if (!Number.isFinite(year)) continue;
    counts.set(year, (counts.get(year) ?? 0) + 1);
  }

  const best = [...counts.entries()].sort((left, right) => {
    if (left[1] !== right[1]) return right[1] - left[1];
    return right[0] - left[0];
  })[0];

  return best ? { year: best[0], count: best[1] } : null;
});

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
  { label: 'Phase starts', value: phaseStartsThisYear.value },
  { label: 'Current phases', value: activePhases.value.length },
  { label: 'Months left', value: monthsLeftThisYear.value }
]);
</script>

<template>
  <aside class="relative flex min-h-full flex-col overflow-hidden px-4 py-4">
    <div
      class="pointer-events-none absolute inset-x-0 top-0 h-48 opacity-70"
      style="background: radial-gradient(circle at 50% 0%, color-mix(in srgb, var(--ui-primary) 12%, transparent), transparent 68%);"
    />

    <div class="relative flex-1 space-y-7">
      <section class="rounded-[1.7rem] border border-default/60 bg-elevated/35 p-2.5 shadow-[inset_0_1px_0_color-mix(in_srgb,var(--ui-bg)_72%,transparent)]">
        <div class="mb-2 flex items-center justify-between px-2">
          <div class="text-[10px] font-bold uppercase tracking-[0.18em] text-muted">
            Focus
          </div>
          <div class="h-1.5 w-1.5 rounded-full bg-[color:color-mix(in_srgb,var(--ui-primary)_65%,var(--ui-text-muted))]" />
        </div>
        <button
          v-if="activePhase"
          type="button"
          class="group relative w-full overflow-hidden rounded-[1.35rem] bg-[linear-gradient(145deg,color-mix(in_srgb,var(--ui-primary)_12%,var(--ui-bg-elevated))_0%,color-mix(in_srgb,var(--ui-bg-elevated)_88%,var(--ui-bg))_100%)] px-4 py-4 text-left transition-colors hover:bg-[linear-gradient(145deg,color-mix(in_srgb,var(--ui-primary)_16%,var(--ui-bg-elevated))_0%,color-mix(in_srgb,var(--ui-bg-elevated)_90%,var(--ui-bg))_100%)]"
          :class="hoveredPhaseId === activePhase.id ? 'ring-1 ring-[color:color-mix(in_srgb,var(--ui-primary)_38%,transparent)]' : ''"
          @mouseenter="emit('hover-phase', activePhase.id)"
          @mouseleave="emit('hover-phase', null)"
          @click="emit('edit-phase', activePhase.id)"
        >
          <div class="absolute -right-10 -top-12 h-32 w-32 rounded-full bg-[color:color-mix(in_srgb,var(--ui-primary)_12%,transparent)] blur-2xl" />
          <div class="relative flex items-start justify-between gap-4">
            <div class="min-w-0">
              <div class="text-[10px] font-bold uppercase tracking-[0.18em] text-[color:color-mix(in_srgb,var(--ui-primary)_70%,var(--ui-text-muted))]">
                Active phase
              </div>
              <div class="mt-2 line-clamp-3 text-base font-semibold leading-[1.16] tracking-[-0.025em] text-default">
                {{ activePhase.title }}
              </div>
            </div>
            <span class="mt-1 h-2 w-2 shrink-0 rounded-full bg-[color:color-mix(in_srgb,var(--ui-primary)_78%,var(--ui-text-highlighted))] shadow-[0_0_0_5px_color-mix(in_srgb,var(--ui-primary)_12%,transparent)]" />
          </div>
          <div class="relative mt-3 max-w-[14rem] text-xs font-medium leading-snug text-muted">
            {{ formatPhaseSubtitle(activePhase) }}
          </div>
        </button>

        <div
          v-else
          class="rounded-[1.35rem] border border-dashed border-default/80 bg-muted/20 px-4 py-4"
        >
          <div class="text-[10px] font-bold uppercase tracking-[0.18em] text-muted">Active phase</div>
          <div class="mt-2 text-base font-semibold tracking-[-0.02em] text-default">No active phase</div>
          <div class="mt-1 text-xs leading-relaxed text-muted">
            Add a phase to mark what this period represents.
          </div>
        </div>
      </section>

      <section class="rounded-[1.7rem] border border-default/60 bg-elevated/30 p-4 shadow-[inset_0_1px_0_color-mix(in_srgb,var(--ui-bg)_70%,transparent)]">
        <div class="mb-4 flex items-start justify-between">
          <div class="text-[10px] font-bold uppercase tracking-[0.18em] text-muted">
            Year track
            <div class="mt-1 text-sm font-semibold normal-case tracking-[-0.02em] text-default">{{ currentYear }}</div>
          </div>
          <div class="text-right">
            <div class="text-xl font-semibold leading-none tracking-[-0.05em] text-default">
              {{ currentYearProgress }}%
            </div>
            <div class="mt-1 text-[10px] font-medium text-muted">
              day {{ currentYearDay }}
            </div>
          </div>
        </div>

        <div class="mb-4 h-1 overflow-hidden rounded-full bg-muted/70">
          <div
            class="h-full rounded-full bg-[color:color-mix(in_srgb,var(--ui-primary)_82%,var(--ui-text-highlighted))]"
            :style="{ width: `${currentYearProgress}%` }"
          />
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div
            v-for="stat in yearStats"
            :key="stat.label"
            class="rounded-2xl bg-muted/30 px-3 py-3"
          >
            <div class="text-[10px] font-bold uppercase leading-tight tracking-[0.12em] text-muted">{{ stat.label }}</div>
            <div class="mt-2 text-2xl font-semibold leading-none tracking-[-0.05em] text-default">{{ stat.value }}</div>
          </div>
        </div>
      </section>

      <section v-if="storyShowStats && lifeProgress" class="rounded-[1.7rem] border border-default/60 bg-elevated/30 p-4 shadow-[inset_0_1px_0_color-mix(in_srgb,var(--ui-bg)_70%,transparent)]">
        <div class="flex items-center justify-between">
          <div>
            <div class="text-[10px] font-bold uppercase tracking-[0.18em] text-muted">
              Life span
            </div>
            <div class="mt-1 text-xs font-medium text-muted">Age {{ lifeProgress.ageYears }} of est. {{ LIFE_EXPECTANCY_YEARS }}</div>
          </div>
          <div class="text-lg font-semibold tabular-nums tracking-[-0.04em] text-default">{{ lifeProgress.percent }}%</div>
        </div>
        <div class="relative mt-4 h-8">
          <div class="absolute left-0 right-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-muted/70" />
          <div
            class="absolute left-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-[color:color-mix(in_srgb,var(--ui-primary)_70%,var(--ui-text-highlighted))]"
            :style="{ width: `${lifeProgress.percent}%` }"
          />
          <div
            class="absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border-2 border-[color:var(--story-right-panel-bg)] bg-primary"
            :style="{ left: `calc(${lifeProgress.percent}% - 6px)` }"
          />
        </div>
        <div class="text-[10px] font-medium text-muted">{{ lifeProgress.yearsAhead }} years ahead</div>
      </section>

      <section class="rounded-[1.7rem] border border-default/60 bg-elevated/30 p-4 shadow-[inset_0_1px_0_color-mix(in_srgb,var(--ui-bg)_70%,transparent)]">
        <div class="mb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-muted">
          Story pulse
        </div>

        <div v-if="latestMemory || bestDocumentedYear" class="space-y-3">
          <button
            v-if="latestMemory"
            type="button"
            class="w-full rounded-2xl bg-muted/30 px-3 py-3 text-left transition-colors hover:bg-muted/45"
            :class="hoveredMonthKey === monthKeyForDate(latestMemory.eventDate) ? 'bg-muted/45' : ''"
            @mouseenter="emit('hover-month', monthKeyForDate(latestMemory.eventDate))"
            @mouseleave="emit('hover-month', null)"
            @click="emit('edit-event', latestMemory.id)"
          >
            <div class="flex items-center gap-2">
              <span
                class="h-2.5 w-2.5 rounded-full"
                :style="{ backgroundColor: eventColor(latestMemory) }"
              />
              <span class="text-[10px] font-bold uppercase tracking-[0.13em] text-muted">Latest memory</span>
            </div>
            <div class="mt-2 line-clamp-2 text-sm font-semibold leading-tight text-default">
              {{ latestMemory.title }}
            </div>
            <div class="mt-1 text-xs font-medium text-muted">
              {{ formatDate(latestMemory.eventDate) }}
            </div>
          </button>

          <div class="grid grid-cols-2 gap-2">
            <div class="rounded-2xl bg-muted/25 px-3 py-3">
              <div class="text-[10px] font-bold uppercase leading-tight tracking-[0.12em] text-muted">Total memories</div>
              <div class="mt-2 text-xl font-semibold tracking-[-0.04em] text-default">{{ totalMemories }}</div>
            </div>
            <div class="rounded-2xl bg-muted/25 px-3 py-3">
              <div class="text-[10px] font-bold uppercase leading-tight tracking-[0.12em] text-muted">Best year</div>
              <div class="mt-2 text-xl font-semibold tracking-[-0.04em] text-default">
                {{ bestDocumentedYear?.year ?? '-' }}
              </div>
              <div v-if="bestDocumentedYear" class="mt-0.5 text-[10px] font-medium text-muted">
                {{ bestDocumentedYear.count }} memories
              </div>
            </div>
          </div>
        </div>

        <div v-else class="rounded-2xl border border-dashed border-default/75 bg-muted/20 px-3.5 py-3 text-sm text-muted">
          Add memories to build a pulse for this story.
        </div>
      </section>
    </div>

    <div class="sticky bottom-0 -mx-4 mt-7 bg-gradient-to-t from-[color:var(--story-right-panel-bg)] via-[color:var(--story-right-panel-bg)] to-transparent px-4 pb-4 pt-8">
      <div class="grid grid-cols-2 gap-2.5">
        <UButton
          block
          color="neutral"
          variant="soft"
          icon="i-lucide-plus"
          label="Phase"
          class="justify-center rounded-2xl bg-[color:color-mix(in_srgb,var(--ui-primary)_12%,var(--ui-bg-elevated))] text-[color:color-mix(in_srgb,var(--ui-primary)_72%,var(--ui-text-highlighted))] hover:bg-[color:color-mix(in_srgb,var(--ui-primary)_16%,var(--ui-bg-elevated))]"
          @click="emit('create-phase')"
        />
        <UButton
          block
          color="neutral"
          variant="soft"
          icon="i-lucide-plus"
          label="Memory"
          class="justify-center rounded-2xl bg-[color:color-mix(in_srgb,var(--ui-color-neutral-500)_14%,var(--ui-bg-elevated))] text-[color:color-mix(in_srgb,var(--ui-text-highlighted)_82%,var(--ui-primary))] hover:bg-[color:color-mix(in_srgb,var(--ui-color-neutral-500)_20%,var(--ui-bg-elevated))]"
          @click="emit('create-event', todayDateKey)"
        />
      </div>
    </div>
  </aside>
</template>
