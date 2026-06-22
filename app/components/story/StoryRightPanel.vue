<script setup lang="ts">
import type { StoryEvent, StoryPhase } from '~~/lib/domain/story';
import {
  normalizeStoryEventCategory,
  storyCategoryColorKey,
  storyCategoryIdFromLegacyColor,
  storyCategoryIdFromLegacyEventCategory,
  storyEventCategoryMeta
} from '~~/lib/domain/story';
import {
  buildStoryTimelineSections,
  monthKeyForDate,
  type StorySectionMode
} from '~~/lib/domain/storySpineLayout';
import {
  formatStoryPhaseDurationLongLabel,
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

const currentYear = new Date().getFullYear();
const activeTab = ref<'context' | 'phases' | 'events'>('context');
const todayDateKey = computed(() => todayKey());
const { storyBirthDate, storyCategories } = useUserPreferences();

const currentSection = computed(() => {
  const birthDate = storyBirthDate.value;
  if (!birthDate) return null;
  const sections = buildStoryTimelineSections({
    birthDate,
    todayDate: todayDateKey.value,
    mode: props.sectionMode
  });
  return sections[0] ?? null;
});

const sectionEvents = computed(() => {
  const section = currentSection.value;
  if (!section) return [];
  return [...(props.events ?? [])]
    .filter((event) => event.eventDate >= section.startDate && event.eventDate <= section.endDate)
    .sort((a, b) => b.eventDate.localeCompare(a.eventDate) || a.title.localeCompare(b.title));
});

const sectionPhases = computed(() => {
  const section = currentSection.value;
  if (!section) return [];
  return [...(props.phases ?? [])]
    .filter((phase) => {
      const end = phase.endDate ?? todayDateKey.value;
      return phase.startDate <= section.endDate && end >= section.startDate;
    })
    .sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      if (a.startDate !== b.startDate) return a.startDate.localeCompare(b.startDate);
      return a.title.localeCompare(b.title);
    });
});

const phasesSorted = computed(() => {
  return [...(props.phases ?? [])].sort((a, b) => {
    if (a.startDate !== b.startDate) return b.startDate.localeCompare(a.startDate);
    return a.title.localeCompare(b.title);
  });
});

const eventsByYear = computed(() => {
  const map = new Map<number, StoryEvent[]>();
  for (const event of props.events ?? []) {
    const year = Number.parseInt(event.eventDate.slice(0, 4), 10);
    if (Number.isNaN(year)) continue;
    const list = map.get(year) ?? [];
    list.push(event);
    map.set(year, list);
  }

  return Array.from(map.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([year, items]) => ({
      year,
      events: [...items].sort((a, b) => b.eventDate.localeCompare(a.eventDate) || a.title.localeCompare(b.title))
    }));
});

const sectionSummaryLabel = computed(() => {
  const section = currentSection.value;
  if (!section) return 'No section available';
  return props.sectionMode === 'calendar'
    ? `Calendar decades • ${section.label}`
    : `Age brackets • ${section.label}`;
});

const formatPhaseRange = (phase: StoryPhase) => formatStoryPhaseRangeLabel(phase.startDate, phase.endDate);
const formatPhaseDuration = (phase: StoryPhase) => formatStoryPhaseDurationLongLabel(phase.startDate, phase.endDate ?? todayDateKey.value);

const storyColorFamilies = new Set(['blue', 'rose', 'emerald', 'amber', 'violet', 'cyan', 'lime', 'orange', 'pink', 'neutral']);
const storyPhaseToneOrder = [500, 300, 700, 200, 800] as const;

const normalizeStoryColorFamily = (key: string | null | undefined) => {
  const safe = (key || 'violet').toLowerCase().replace(/[^a-z0-9-]/g, '');
  const [family] = safe.split('-');
  return storyColorFamilies.has(family || '') ? family : 'violet';
};

const storyColorValue = (key: string | null | undefined) => {
  const safe = (key || 'violet').toLowerCase().replace(/[^a-z0-9-]/g, '');
  const [family, shadePart] = safe.split('-');
  const tokenFamily = normalizeStoryColorFamily(family);
  const shade = /^\d+$/.test(shadePart || '') ? shadePart : '500';
  return `var(--story-phase-${tokenFamily}-${shade})`;
};

const phaseBaseColorKey = (phase: StoryPhase) => (
  storyCategoryColorKey(storyCategories.value, phase.categoryId ?? storyCategoryIdFromLegacyColor(phase.colorKey), phase.colorKey)
);
const eventBaseColorKey = (event: StoryEvent) => {
  const categoryId = event.categoryId
    ?? storyCategoryIdFromLegacyEventCategory(event.category)
    ?? storyCategoryIdFromLegacyColor(event.colorKey);
  return storyCategoryColorKey(
    storyCategories.value,
    categoryId,
    event.colorKey ?? storyEventCategoryMeta[normalizeStoryEventCategory(event.category)].colorKey
  );
};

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

const phaseChipStyle = (phase: StoryPhase) => ({
  backgroundColor: storyColorValue(phaseDisplayColorKeyById.value[phase.id] ?? phaseBaseColorKey(phase))
});

const tabsEl = ref<HTMLElement | null>(null);
const contextTabEl = ref<HTMLElement | null>(null);
const phasesTabEl = ref<HTMLElement | null>(null);
const eventsTabEl = ref<HTMLElement | null>(null);
const segmentWidthPx = ref<number>(0);
const STORY_RIGHT_PANEL_DEFAULT_WIDTH = 260;
const panelWidthPx = useState<number>('story.rightPanelWidthPx', () => STORY_RIGHT_PANEL_DEFAULT_WIDTH);

const updateSegmentWidth = () => {
  if (!import.meta.client) return;
  const els = [contextTabEl.value, phasesTabEl.value, eventsTabEl.value].filter(Boolean) as HTMLElement[];
  if (!els.length) return;
  const max = Math.max(...els.map((el) => Math.ceil(el.scrollWidth)));
  segmentWidthPx.value = Math.min(164, Math.max(92, max + 12));
};

const updatePanelWidth = () => {
  if (!import.meta.client) return;
  const el = tabsEl.value;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const width = Math.ceil(rect.width);
  if (!width) return;
  const css = window.getComputedStyle(el);
  const toPx = (value: string) => {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const marginX = Math.ceil(toPx(css.marginLeft) + toPx(css.marginRight));
  panelWidthPx.value = Math.min(STORY_RIGHT_PANEL_DEFAULT_WIDTH, Math.max(248, width + 24 + marginX));
};

onMounted(() => {
  updateSegmentWidth();
  updatePanelWidth();
  if (!import.meta.client) return;
  const el = tabsEl.value;
  if (!el || typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(() => {
    updateSegmentWidth();
    updatePanelWidth();
  });
  observer.observe(el);
  onBeforeUnmount(() => observer.disconnect());
});

const segmentActiveClass = 'border border-[color:var(--ui-selected-soft-border)] bg-[color:var(--ui-selected-soft-bg)] text-[color:var(--ui-selected-soft-text)] shadow-[var(--ui-selected-soft-shadow)]';
const segmentInactiveClass =
  'bg-default/70 text-muted hover:text-default hover:bg-default/90 ' +
  'dark:bg-[color-mix(in_srgb,var(--ui-color-neutral-700)_55%,transparent)] ' +
  'dark:hover:bg-[color-mix(in_srgb,var(--ui-color-neutral-700)_70%,transparent)]';

const modeActiveClass = 'bg-default text-default shadow-sm';
const modeInactiveClass = 'text-muted hover:text-default';
</script>

<template>
  <div class="h-full px-3 py-3">
    <div class="space-y-2">
      <div class="flex justify-center">
        <div class="inline-flex rounded-full bg-muted/35 p-0.5">
          <button
            type="button"
            class="h-7 rounded-full px-3 text-xs font-semibold transition-colors"
            :class="sectionMode === 'calendar' ? modeActiveClass : modeInactiveClass"
            @click="emit('update:section-mode', 'calendar')"
          >
            Calendar
          </button>
          <button
            type="button"
            class="h-7 rounded-full px-3 text-xs font-semibold transition-colors"
            :class="sectionMode === 'age' ? modeActiveClass : modeInactiveClass"
            @click="emit('update:section-mode', 'age')"
          >
            Age
          </button>
        </div>
      </div>

      <div class="text-center text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
        {{ sectionSummaryLabel }}
      </div>
    </div>

    <div class="mt-3 flex justify-center">
      <div
        ref="tabsEl"
        class="inline-flex rounded-full bg-transparent m-2 border border-default/70 dark:border-[color-mix(in_srgb,var(--ui-color-neutral-700)_70%,transparent)] overflow-hidden"
      >
        <button
          ref="contextTabEl"
          type="button"
          class="rounded-l-full rounded-r-none relative inline-flex h-8 items-center justify-center px-3 text-sm font-medium leading-none tracking-tight transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary/60 after:content-[''] after:absolute after:top-0 after:bottom-0 after:right-0 after:w-px after:bg-default/70 dark:after:bg-[color-mix(in_srgb,var(--ui-color-neutral-700)_70%,transparent)]"
          :class="activeTab === 'context' ? segmentActiveClass : segmentInactiveClass"
          :style="segmentWidthPx ? { width: `${segmentWidthPx}px` } : undefined"
          @click="activeTab = 'context'"
        >
          Context
        </button>
        <button
          ref="phasesTabEl"
          type="button"
          class="rounded-none relative inline-flex h-8 items-center justify-center px-3 text-sm font-medium leading-none tracking-tight transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary/60 after:content-[''] after:absolute after:top-0 after:bottom-0 after:right-0 after:w-px after:bg-default/70 dark:after:bg-[color-mix(in_srgb,var(--ui-color-neutral-700)_70%,transparent)]"
          :class="activeTab === 'phases' ? segmentActiveClass : segmentInactiveClass"
          :style="segmentWidthPx ? { width: `${segmentWidthPx}px` } : undefined"
          @click="activeTab = 'phases'"
        >
          Phases
        </button>
        <button
          ref="eventsTabEl"
          type="button"
          class="rounded-r-full rounded-l-none inline-flex h-8 items-center justify-center px-3 text-sm font-medium leading-none tracking-tight transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary/60"
          :class="activeTab === 'events' ? segmentActiveClass : segmentInactiveClass"
          :style="segmentWidthPx ? { width: `${segmentWidthPx}px` } : undefined"
          @click="activeTab = 'events'"
        >
          Events
        </button>
      </div>
    </div>

    <div class="mt-3 border-t border-default/60 dark:border-[color-mix(in_srgb,var(--ui-color-neutral-700)_70%,transparent)]" />

    <div class="mt-4">
      <div v-if="activeTab === 'context'" class="space-y-5">
        <div class="grid grid-cols-3 gap-2">
          <div class="rounded-md bg-muted/50 px-2.5 py-2">
            <div class="text-[11px] font-semibold uppercase tracking-wide text-muted">Year</div>
            <div class="text-sm font-semibold text-default">{{ currentYear }}</div>
          </div>
          <div class="rounded-md bg-muted/50 px-2.5 py-2">
            <div class="text-[11px] font-semibold uppercase tracking-wide text-muted">Events</div>
            <div class="text-sm font-semibold text-default">{{ sectionEvents.length }}</div>
          </div>
          <div class="rounded-md bg-muted/50 px-2.5 py-2">
            <div class="text-[11px] font-semibold uppercase tracking-wide text-muted">Phases</div>
            <div class="text-sm font-semibold text-default">{{ sectionPhases.length }}</div>
          </div>
        </div>

        <div class="space-y-2">
          <div class="flex items-center px-1 text-[11px] uppercase tracking-[0.08em] text-muted">
            <div class="h-px flex-1 bg-neutral-600/35" />
            <span class="px-2 font-semibold">{{ currentSection?.label ?? 'Current section' }}</span>
            <div class="h-px flex-1 bg-neutral-600/35" />
          </div>
        </div>

        <div class="space-y-2">
          <div class="flex items-center justify-between px-1">
            <div class="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">Section phases</div>
            <UButton size="xs" color="neutral" variant="outline" icon="i-lucide-plus" class="app-soft-primary-action" @click="emit('create-phase')" />
          </div>
          <div v-if="sectionPhases.length === 0" class="px-1 text-sm text-muted">
            No phases in this section.
          </div>
          <div v-else class="space-y-1">
            <button
              v-for="phase in sectionPhases"
              :key="phase.id"
              type="button"
              class="group w-full rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted/60"
              :class="hoveredPhaseId === phase.id ? 'bg-muted/60' : ''"
              @mouseenter="emit('hover-phase', phase.id)"
              @mouseleave="emit('hover-phase', null)"
              @click="emit('edit-phase', phase.id)"
            >
              <div class="flex items-start gap-2">
                <span class="mt-1 h-2 w-2 rounded-sm shrink-0" :style="phaseChipStyle(phase)" />
                <div class="min-w-0">
                  <div class="truncate text-sm font-medium text-default">{{ phase.title }}</div>
                  <div class="mt-0.5 block truncate text-xs tracking-[0.015em] text-muted">{{ formatPhaseRange(phase) }}</div>
                  <div class="mt-0.5 block truncate text-[11px] tracking-[0.02em] text-muted/80">{{ formatPhaseDuration(phase) }}</div>
                </div>
              </div>
            </button>
          </div>
        </div>

        <div class="space-y-2">
          <div class="flex items-center justify-between px-1">
            <div class="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">Section memories</div>
            <UButton
              size="xs"
              color="neutral"
              variant="outline"
              icon="i-lucide-plus"
              class="app-soft-primary-action"
              @click="emit('create-event', todayDateKey)"
            />
          </div>
          <div v-if="sectionEvents.length === 0" class="px-1 text-sm text-muted">
            No memories in this section.
          </div>
          <div v-else class="space-y-1">
            <button
              v-for="event in sectionEvents.slice(0, 8)"
              :key="event.id"
              type="button"
              class="group w-full rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted/60"
              :class="hoveredMonthKey === monthKeyForDate(event.eventDate) ? 'bg-muted/60' : ''"
              @mouseenter="emit('hover-month', monthKeyForDate(event.eventDate))"
              @mouseleave="emit('hover-month', null)"
              @click="emit('edit-event', event.id)"
            >
              <div class="flex items-start gap-2">
                <UIcon name="i-lucide-sparkles" class="mt-0.5 h-4 w-4 text-muted shrink-0" />
                <div class="min-w-0">
                  <div class="truncate text-sm font-medium text-default">{{ event.title }}</div>
                  <div class="truncate text-xs text-muted">{{ event.eventDate }}</div>
                </div>
              </div>
            </button>
          </div>
        </div>
      </div>

      <div v-else-if="activeTab === 'phases'" class="space-y-3">
        <div class="flex items-center justify-between px-1">
          <div class="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">All phases</div>
          <UButton size="xs" color="neutral" variant="outline" icon="i-lucide-plus" class="app-soft-primary-action" @click="emit('create-phase')" />
        </div>
        <div v-if="phasesSorted.length === 0" class="px-1 text-sm text-muted">
          No phases yet.
        </div>
        <div v-else class="space-y-1">
          <button
            v-for="phase in phasesSorted"
            :key="phase.id"
            type="button"
            class="group w-full rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted/60"
            :class="hoveredPhaseId === phase.id ? 'bg-muted/60' : ''"
            @mouseenter="emit('hover-phase', phase.id)"
            @mouseleave="emit('hover-phase', null)"
            @click="emit('edit-phase', phase.id)"
          >
            <div class="flex items-start gap-2">
              <span class="mt-1 h-2 w-2 rounded-sm shrink-0" :style="phaseChipStyle(phase)" />
              <div class="min-w-0">
                <div class="truncate text-sm font-medium text-default">{{ phase.title }}</div>
                <div class="mt-0.5 block truncate text-xs tracking-[0.015em] text-muted">{{ formatPhaseRange(phase) }}</div>
                <div class="mt-0.5 block truncate text-[11px] tracking-[0.02em] text-muted/80">{{ formatPhaseDuration(phase) }}</div>
              </div>
            </div>
          </button>
        </div>
      </div>

      <div v-else class="space-y-3">
        <div class="flex items-center justify-between px-1">
          <div class="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">Memories</div>
          <UButton size="xs" color="neutral" variant="outline" icon="i-lucide-plus" class="app-soft-primary-action" @click="emit('create-event', todayDateKey)" />
        </div>
        <div v-if="eventsByYear.length === 0" class="px-1 text-sm text-muted">
          No memories yet.
        </div>
        <div v-else class="space-y-3">
          <div v-for="bucket in eventsByYear" :key="bucket.year" class="space-y-2">
            <div class="flex items-center px-1 text-[11px] uppercase tracking-[0.08em] text-muted">
              <div class="h-px flex-1 bg-neutral-600/35" />
              <span class="px-2 font-semibold">{{ bucket.year }}</span>
              <div class="h-px flex-1 bg-neutral-600/35" />
            </div>
            <div class="space-y-1">
              <button
                v-for="event in bucket.events"
                :key="event.id"
                type="button"
                class="group w-full rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted/60"
                :class="hoveredMonthKey === monthKeyForDate(event.eventDate) ? 'bg-muted/60' : ''"
                @mouseenter="emit('hover-month', monthKeyForDate(event.eventDate))"
                @mouseleave="emit('hover-month', null)"
                @click="emit('edit-event', event.id)"
              >
                <div class="flex items-start gap-2">
                  <UIcon
                    name="i-lucide-sparkles"
                    class="mt-0.5 h-4 w-4 shrink-0"
                    :style="{ color: storyColorValue(eventBaseColorKey(event)) }"
                  />
                  <div class="min-w-0">
                    <div class="truncate text-sm font-medium text-default">{{ event.title }}</div>
                    <div class="truncate text-xs text-muted">{{ event.eventDate }}</div>
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
