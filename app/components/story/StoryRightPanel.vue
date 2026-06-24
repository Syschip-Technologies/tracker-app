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
</script>

<template>
  <aside class="flex min-h-full flex-col px-4 py-4">
    <div class="flex-1 space-y-6">
      <section class="space-y-2">
        <div class="px-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
          Currently in
        </div>

        <button
          v-if="activePhase"
          type="button"
          class="group w-full rounded-2xl border border-[color:color-mix(in_srgb,var(--story-sidebar-accent)_38%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--story-sidebar-accent)_18%,var(--ui-bg))] px-4 py-3 text-left shadow-[0_18px_45px_-34px_var(--story-sidebar-accent)] transition-colors hover:bg-[color:color-mix(in_srgb,var(--story-sidebar-accent)_24%,var(--ui-bg))]"
          :class="hoveredPhaseId === activePhase.id ? 'ring-1 ring-[color:color-mix(in_srgb,var(--story-sidebar-accent)_52%,transparent)]' : ''"
          :style="activePhaseStyle"
          @mouseenter="emit('hover-phase', activePhase.id)"
          @mouseleave="emit('hover-phase', null)"
          @click="emit('edit-phase', activePhase.id)"
        >
          <div class="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:color-mix(in_srgb,var(--story-sidebar-accent)_76%,var(--ui-text-muted))]">
            Active phase
          </div>
          <div class="mt-1.5 line-clamp-2 text-sm font-semibold leading-snug text-default">
            {{ activePhase.title }}
          </div>
          <div class="mt-1 text-xs leading-snug text-muted">
            {{ formatPhaseSubtitle(activePhase) }}
          </div>
        </button>

        <div
          v-else
          class="rounded-2xl border border-dashed border-default/80 bg-muted/25 px-4 py-3"
        >
          <div class="text-sm font-semibold text-default">No active phase</div>
          <div class="mt-1 text-xs leading-relaxed text-muted">
            Add a phase to mark what this period represents.
          </div>
        </div>
      </section>

      <section v-if="storyShowStats && lifeProgress" class="space-y-2">
        <div class="px-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
          Life so far
        </div>
        <div class="rounded-2xl border border-default/70 bg-elevated/55 px-4 py-3.5 shadow-sm">
          <div class="flex items-center justify-between gap-3">
            <div class="text-xs font-medium text-muted">Life spent</div>
            <div class="text-2xl font-bold tracking-tight text-default">{{ lifeProgress.percent }}%</div>
          </div>
          <div class="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              class="h-full rounded-full bg-primary"
              :style="{ width: `${lifeProgress.percent}%` }"
            />
          </div>
          <div class="mt-2 text-[11px] leading-snug text-muted">
            Age {{ lifeProgress.ageYears }} of est. {{ LIFE_EXPECTANCY_YEARS }} · {{ lifeProgress.yearsAhead }} years ahead
          </div>
        </div>
      </section>

      <section class="space-y-2">
        <div class="px-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
          {{ currentYear }} - this year
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div
            v-for="stat in yearStats"
            :key="stat.label"
            class="rounded-xl border border-default/65 bg-elevated/45 px-3 py-3"
          >
            <div class="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
              {{ stat.label }}
            </div>
            <div class="mt-1 text-2xl font-semibold tracking-tight text-default">
              {{ stat.value }}
            </div>
          </div>
        </div>
      </section>

      <section class="space-y-2">
        <div class="px-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
          Recent memories
        </div>

        <div v-if="recentMemories.length" class="space-y-2">
          <button
            v-for="event in recentMemories"
            :key="event.id"
            type="button"
            class="group w-full rounded-xl border border-default/60 bg-elevated/45 px-3.5 py-3 text-left transition-colors hover:bg-elevated/75"
            :class="hoveredMonthKey === monthKeyForDate(event.eventDate) ? 'ring-1 ring-default/70' : ''"
            @mouseenter="emit('hover-month', monthKeyForDate(event.eventDate))"
            @mouseleave="emit('hover-month', null)"
            @click="emit('edit-event', event.id)"
          >
            <div class="flex items-start gap-3">
              <span
                class="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
                :style="{ backgroundColor: eventColor(event) }"
              />
              <div class="min-w-0">
                <div class="line-clamp-2 text-sm font-semibold leading-tight text-default">
                  {{ event.title }}
                </div>
                <div class="mt-1 text-xs text-muted">
                  {{ formatDate(event.eventDate) }}
                </div>
              </div>
            </div>
          </button>
        </div>

        <div v-else class="rounded-xl border border-dashed border-default/75 bg-muted/20 px-3.5 py-3 text-sm text-muted">
          No memories yet.
        </div>
      </section>
    </div>

    <div class="sticky bottom-0 -mx-4 mt-6 border-t border-default/65 bg-[color:var(--story-right-panel-bg)] px-4 pb-4 pt-3">
      <div class="grid grid-cols-2 gap-2">
        <UButton
          block
          color="primary"
          variant="soft"
          icon="i-lucide-plus"
          label="Phase"
          class="justify-center"
          @click="emit('create-phase')"
        />
        <UButton
          block
          color="error"
          variant="soft"
          icon="i-lucide-plus"
          label="Memory"
          class="justify-center"
          @click="emit('create-event', todayDateKey)"
        />
      </div>
    </div>
  </aside>
</template>
