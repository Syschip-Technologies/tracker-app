<script setup lang="ts">
import { useTodayDateParts, useTodayKeyState } from '~/composables/useTodayState';
import type { StoryEvent, StoryPhase, StoryPlan } from '~~/lib/domain/story';
import { parseDateKeyToUTC } from '~~/lib/domain/storyLayout';

const props = defineProps<{
  phases: StoryPhase[];
  events: StoryEvent[];
  plans: StoryPlan[];
  hoveredPhaseId: string | null;
  hoveredMonthKey: string | null;
}>();

const emit = defineEmits<{
  'hover-phase': [id: string | null];
  'hover-month': [key: string | null];
  'create-phase': [];
  'edit-phase': [id: string];
  'create-event': [dateKey?: string];
  'edit-event': [id: string];
  'create-plan': [];
  'edit-plan': [id: string];
}>();

const todayParts = useTodayDateParts();
const currentYear = computed(() => todayParts.value.year);
const activeTab = ref<'this-year' | 'phases' | 'events'>('this-year');
const eventsMode = ref<'events' | 'plans'>('events');
const todayDateKey = useTodayKeyState();

const { storyBirthDate, storyExpectedLifespanYears, storyShowStats } = useUserPreferences();
const numberFormatter = new Intl.NumberFormat();
const formatInt = (value: number) => numberFormatter.format(Math.max(0, Math.floor(value)));

const lifeProgress = computed(() => {
  const birthKey = storyBirthDate.value;
  if (!birthKey) return null;

  const birthDate = parseDateKeyToUTC(birthKey);
  const todayDate = parseDateKeyToUTC(todayDateKey.value);

  const lifespanYears = typeof storyExpectedLifespanYears.value === 'number'
    ? storyExpectedLifespanYears.value
    : 80;

  const endDate = new Date(birthDate);
  endDate.setUTCFullYear(endDate.getUTCFullYear() + lifespanYears);

  const msPerDay = 86400000;
  const totalDays = Math.max(1, Math.round((endDate.getTime() - birthDate.getTime()) / msPerDay));
  const livedDays = Math.max(0, Math.round((todayDate.getTime() - birthDate.getTime()) / msPerDay) + 1);

  const clampedLived = Math.min(totalDays, livedDays);
  const aheadDays = Math.max(0, totalDays - clampedLived);
  const percent = Math.max(0, Math.min(100, Math.round((clampedLived / totalDays) * 100)));

  return { totalDays, livedDays: clampedLived, aheadDays, percent };
});

const tabsEl = ref<HTMLElement | null>(null);
const yearTabEl = ref<HTMLElement | null>(null);
const phasesTabEl = ref<HTMLElement | null>(null);
const eventsTabEl = ref<HTMLElement | null>(null);
const segmentWidthPx = ref<number>(0);
const panelWidthPx = useState<number>('story.rightPanelWidthPx', () => 280);
const updateSegmentWidth = () => {
  if (!import.meta.client) return;
  const els = [yearTabEl.value, phasesTabEl.value, eventsTabEl.value].filter(Boolean) as HTMLElement[];
  if (!els.length) return;
  const max = Math.max(...els.map((el) => Math.ceil(el.scrollWidth)));
  // Add a small fudge factor so text never feels cramped.
  segmentWidthPx.value = Math.min(160, Math.max(84, max + 12));
};
const updatePanelWidth = () => {
  if (!import.meta.client) return;
  const el = tabsEl.value;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const w = Math.ceil(rect.width);
  if (!w) return;
  const css = window.getComputedStyle(el);
  const toPx = (value: string) => {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const marginX = Math.ceil(toPx(css.marginLeft) + toPx(css.marginRight));
  // Fit to tab group + outer padding + any explicit tab-group margins; clamp to keep it tidy.
  panelWidthPx.value = Math.min(380, Math.max(240, w + 24 + marginX));
};

onMounted(() => {
  updateSegmentWidth();
  updatePanelWidth();
  if (!import.meta.client) return;
  const el = tabsEl.value;
  if (!el || typeof ResizeObserver === 'undefined') return;
  const ro = new ResizeObserver(() => {
    updateSegmentWidth();
    updatePanelWidth();
  });
  ro.observe(el);
  onBeforeUnmount(() => ro.disconnect());
});

const phasesSorted = computed(() => {
  return [...(props.phases ?? [])].sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    if (a.startDate !== b.startDate) return a.startDate.localeCompare(b.startDate);
    return a.title.localeCompare(b.title);
  });
});

const phasesThisYear = computed(() => {
  const yearStart = `${currentYear.value}-01-01`;
  const yearEnd = `${currentYear.value}-12-31`;
  return phasesSorted.value.filter((p) => {
    const end = p.endDate ?? p.startDate;
    return p.startDate <= yearEnd && end >= yearStart;
  });
});

const eventsThisYear = computed(() => {
  return [...(props.events ?? [])]
    .filter((e) => e.eventDate.startsWith(String(currentYear.value)))
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate));
});

const eventsByYear = computed(() => {
  const map = new Map<number, StoryEvent[]>();
  for (const event of props.events ?? []) {
    const y = Number.parseInt(event.eventDate.slice(0, 4), 10);
    if (Number.isNaN(y)) continue;
    const list = map.get(y) ?? [];
    list.push(event);
    map.set(y, list);
  }
  const years = Array.from(map.keys()).sort((a, b) => b - a);
  return years.map((y) => ({
    year: y,
    events: (map.get(y) ?? []).sort((a, b) => a.eventDate.localeCompare(b.eventDate))
  }));
});

const planSections = computed(() => {
  const planned: StoryPlan[] = [];
  const done: StoryPlan[] = [];
  const dropped: StoryPlan[] = [];

  for (const item of props.plans ?? []) {
    if (item.status === 'done') done.push(item);
    else if (item.status === 'dropped') dropped.push(item);
    else planned.push(item);
  }

  const sortItems = (items: StoryPlan[]) => {
    return [...items].sort((a, b) => {
      const aKey = a.targetDate ?? '9999-12-31';
      const bKey = b.targetDate ?? '9999-12-31';
      if (aKey !== bKey) return aKey.localeCompare(bKey);
      return a.title.localeCompare(b.title);
    });
  };

  return [
    { key: 'planned' as const, label: 'Planned', icon: 'i-lucide-flag', items: sortItems(planned) },
    { key: 'done' as const, label: 'Done', icon: 'i-lucide-check', items: sortItems(done) },
    { key: 'dropped' as const, label: 'Dropped', icon: 'i-lucide-x', items: sortItems(dropped) }
  ].filter((s) => s.items.length > 0);
});

const formatRange = (start: string, end: string | null) => {
  if (!end || end === start) return start;
  return `${start} → ${end}`;
};

const monthKeyForDate = (dateKey: string) => {
  const dt = parseDateKeyToUTC(dateKey);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
};

const safeColorVar = (key: string | null | undefined) => {
  const safe = (key || 'violet').toLowerCase().replace(/[^a-z0-9-]/g, '');
  return `--ui-color-${safe}-500`;
};
const phaseChipStyle = (phase: StoryPhase) => ({ backgroundColor: `var(${safeColorVar(phase.colorKey)})` });

const segmentActiveClass = 'app-selected-soft-surface';
const segmentInactiveClass =
  'bg-default/70 text-muted hover:text-default hover:bg-default/90 ' +
  'dark:bg-[color-mix(in_srgb,var(--ui-color-neutral-700)_55%,transparent)] ' +
  'dark:hover:bg-[color-mix(in_srgb,var(--ui-color-neutral-700)_70%,transparent)]';
</script>

<template>
  <div class="h-full px-3 py-3">
    <div class="flex justify-center">
      <div
        ref="tabsEl"
        class="inline-flex rounded-full bg-transparent m-2 border border-default/70 dark:border-[color-mix(in_srgb,var(--ui-color-neutral-700)_70%,transparent)] overflow-hidden"
      >
        <button
          ref="yearTabEl"
          type="button"
          class="rounded-l-full rounded-r-none relative inline-flex h-8 items-center justify-center border border-transparent px-3 text-sm font-medium leading-none tracking-tight transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary/60 after:content-[''] after:absolute after:top-0 after:bottom-0 after:right-0 after:w-px after:bg-default/70 dark:after:bg-[color-mix(in_srgb,var(--ui-color-neutral-700)_70%,transparent)]"
          :class="activeTab === 'this-year' ? segmentActiveClass : segmentInactiveClass"
          :style="segmentWidthPx ? { width: segmentWidthPx + 'px' } : undefined"
          @click="activeTab = 'this-year'"
        >
          Year
        </button>
        <button
          ref="phasesTabEl"
          type="button"
          class="rounded-none relative inline-flex h-8 items-center justify-center border border-transparent px-3 text-sm font-medium leading-none tracking-tight transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary/60 after:content-[''] after:absolute after:top-0 after:bottom-0 after:right-0 after:w-px after:bg-default/70 dark:after:bg-[color-mix(in_srgb,var(--ui-color-neutral-700)_70%,transparent)]"
          :class="activeTab === 'phases' ? segmentActiveClass : segmentInactiveClass"
          :style="segmentWidthPx ? { width: segmentWidthPx + 'px' } : undefined"
          @click="activeTab = 'phases'"
        >
          Phases
        </button>
        <button
          ref="eventsTabEl"
          type="button"
          class="rounded-r-full rounded-l-none inline-flex h-8 items-center justify-center border border-transparent px-3 text-sm font-medium leading-none tracking-tight transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary/60"
          :class="activeTab === 'events' ? segmentActiveClass : segmentInactiveClass"
          :style="segmentWidthPx ? { width: segmentWidthPx + 'px' } : undefined"
          @click="activeTab = 'events'"
        >
          Events
        </button>
      </div>
    </div>

    <div class="mt-3 border-t border-default/60 dark:border-[color-mix(in_srgb,var(--ui-color-neutral-700)_70%,transparent)]" />

    <div class="mt-4">
      <div v-if="activeTab === 'this-year'" class="space-y-5">
        <div v-if="storyShowStats && lifeProgress" class="space-y-3">
          <UTooltip
            :content="{ side: 'bottom' }"
            :ui="{ content: 'z-[200] h-auto items-start px-3 py-2 max-w-none min-w-[180px]' }"
          >
            <template #content>
              <div class="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-xs leading-snug">
                <span class="text-muted">Days lived</span>
                <span class="font-semibold text-default tabular-nums tracking-wide">
                  {{ formatInt(lifeProgress.livedDays) }} · {{ lifeProgress.percent }}%
                </span>
                <span class="text-muted">Days ahead</span>
                <span class="font-semibold text-default tabular-nums tracking-wide">
                  {{ formatInt(lifeProgress.aheadDays) }} · {{ Math.max(0, 100 - lifeProgress.percent) }}%
                </span>
              </div>
            </template>

            <div class="rounded-md bg-muted/50 px-2.5 py-2">
              <div class="flex items-baseline justify-between gap-3">
                <div class="text-[11px] font-semibold uppercase tracking-wide text-muted">Life progress</div>
                <div class="text-[11px] font-semibold uppercase tracking-wide text-muted tabular-nums">
                  {{ lifeProgress.percent }}%
                </div>
              </div>
              <div class="mt-2 h-1.5 w-full rounded-full bg-default/50 overflow-hidden">
                <div
                  class="h-full rounded-full bg-primary-500/80"
                  :style="{ width: `${lifeProgress.percent}%` }"
                />
              </div>
            </div>
          </UTooltip>
          <div class="border-t border-default/60 dark:border-[color-mix(in_srgb,var(--ui-color-neutral-700)_70%,transparent)]" />
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div class="rounded-md bg-muted/50 px-2.5 py-2">
            <div class="text-[11px] font-semibold uppercase tracking-wide text-muted">Year</div>
            <div class="text-sm font-semibold text-default">{{ currentYear }}</div>
          </div>
          <div class="rounded-md bg-muted/50 px-2.5 py-2">
            <div class="text-[11px] font-semibold uppercase tracking-wide text-muted">Items</div>
            <div class="text-sm font-semibold text-default">{{ phasesThisYear.length + eventsThisYear.length }}</div>
          </div>
        </div>

        <div class="space-y-2">
          <div class="flex items-center px-1 text-[11px] uppercase tracking-[0.08em] text-muted">
            <div class="h-px flex-1 bg-neutral-600/35" />
            <span class="px-2 font-semibold">Phases</span>
            <div class="h-px flex-1 bg-neutral-600/35" />
          </div>
          <div v-if="phasesThisYear.length === 0" class="px-1">
            <UButton
              color="neutral"
              variant="outline"
              size="sm"
              icon="i-lucide-plus"
              class="app-soft-primary-action w-full justify-center"
              aria-label="Add phase"
              @click="emit('create-phase')"
            />
          </div>
          <div v-else class="space-y-1">
            <button
              v-for="phase in phasesThisYear"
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
                  <div class="truncate text-xs text-muted">{{ formatRange(phase.startDate, phase.endDate) }}</div>
                </div>
              </div>
            </button>
          </div>
        </div>

        <div class="space-y-2">
          <div class="flex items-center px-1 text-[11px] uppercase tracking-[0.08em] text-muted">
            <div class="h-px flex-1 bg-neutral-600/35" />
            <span class="px-2 font-semibold">Events</span>
            <div class="h-px flex-1 bg-neutral-600/35" />
          </div>
          <div v-if="eventsThisYear.length === 0" class="px-1">
            <UButton
              color="neutral"
              variant="outline"
              size="sm"
              icon="i-lucide-plus"
              class="app-soft-primary-action w-full justify-center"
              aria-label="Add event"
              @click="emit('create-event', todayDateKey)"
            />
          </div>
          <div v-else class="space-y-1">
            <button
              v-for="event in eventsThisYear"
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
                <div class="truncate text-xs text-muted">{{ formatRange(phase.startDate, phase.endDate) }}</div>
              </div>
            </div>
          </button>
        </div>
      </div>

      <div v-else class="space-y-3">
        <div class="grid grid-cols-[1fr_auto_1fr] items-center px-1">
          <div />

          <div class="inline-flex rounded-full bg-muted/40 p-0.5">
            <button
              type="button"
              class="h-7 rounded-full border border-transparent px-3 text-xs font-semibold transition-colors"
              :class="eventsMode === 'events' ? 'app-selected-soft-surface' : 'text-muted hover:bg-default/65 hover:text-default'"
              @click="eventsMode = 'events'"
            >
              Memories
            </button>
            <button
              type="button"
              class="h-7 rounded-full border border-transparent px-3 text-xs font-semibold transition-colors"
              :class="eventsMode === 'plans' ? 'app-selected-soft-surface' : 'text-muted hover:bg-default/65 hover:text-default'"
              @click="eventsMode = 'plans'"
            >
              Plans
            </button>
          </div>

          <div class="flex justify-end">
            <UButton
              size="xs"
              color="neutral"
              variant="outline"
              icon="i-lucide-plus"
              class="app-soft-primary-action"
              :aria-label="eventsMode === 'events' ? 'Add memory' : 'Add plan'"
              @click="eventsMode === 'events' ? emit('create-event') : emit('create-plan')"
            />
          </div>
        </div>

        <template v-if="eventsMode === 'events'">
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
                      :style="{ color: `var(${safeColorVar(event.colorKey)})` }"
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
        </template>

        <template v-else>
          <div v-if="(props.plans?.length ?? 0) === 0" class="px-1 text-sm text-muted">
            No plans yet.
          </div>
          <div v-else class="space-y-3">
            <div v-for="section in planSections" :key="section.key" class="space-y-2">
              <div class="flex items-center px-1 text-[11px] uppercase tracking-[0.08em] text-muted">
                <div class="h-px flex-1 bg-neutral-600/35" />
                <span class="px-2 font-semibold">{{ section.label }}</span>
                <div class="h-px flex-1 bg-neutral-600/35" />
              </div>
              <div class="space-y-1">
                <button
                  v-for="item in section.items"
                  :key="item.id"
                  type="button"
                  class="group w-full rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted/60"
                  :class="item.targetDate ? (hoveredMonthKey === monthKeyForDate(item.targetDate) ? 'bg-muted/60' : '') : ''"
                  @mouseenter="item.targetDate ? emit('hover-month', monthKeyForDate(item.targetDate)) : undefined"
                  @mouseleave="item.targetDate ? emit('hover-month', null) : undefined"
                  @click="emit('edit-plan', item.id)"
                >
                  <div class="flex items-start gap-2">
                    <UIcon
                      :name="section.icon"
                      class="mt-0.5 h-4 w-4 shrink-0"
                      :style="{ color: `var(${safeColorVar(item.colorKey)})` }"
                    />
                    <div class="min-w-0">
                      <div class="truncate text-sm font-medium text-default">{{ item.title }}</div>
                      <div class="truncate text-xs text-muted">
                        {{ item.targetDate ?? 'Unscheduled' }}
                      </div>
                    </div>
                  </div>
                </button>
              </div>
            </div>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>
