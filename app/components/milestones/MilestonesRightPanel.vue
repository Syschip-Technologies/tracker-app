<script setup lang="ts">
import type { MilestoneEvent, MilestonePhase } from '~~/lib/domain/milestones';
import { getIsoWeekInfoUTC } from '~~/lib/domain/milestonesLayout';

const props = defineProps<{
  phases: MilestonePhase[];
  events: MilestoneEvent[];
  hoveredPhaseId: string | null;
  hoveredWeekKey: string | null;
}>();

const emit = defineEmits<{
  (e: 'hover-phase', id: string | null): void;
  (e: 'hover-week', key: string | null): void;
  (e: 'create-phase'): void;
  (e: 'edit-phase', id: string): void;
  (e: 'create-event', dateKey?: string): void;
  (e: 'edit-event', id: string): void;
}>();

const currentYear = new Date().getFullYear();
const activeTab = ref<'this-year' | 'phases' | 'events'>('this-year');
const tabItems = [
  { label: 'This Year', value: 'this-year' },
  { label: 'Phases', value: 'phases' },
  { label: 'Events', value: 'events' }
] as const;

const phasesSorted = computed(() => {
  return [...(props.phases ?? [])].sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    if (a.startDate !== b.startDate) return a.startDate.localeCompare(b.startDate);
    return a.title.localeCompare(b.title);
  });
});

const phasesThisYear = computed(() => {
  const yearStart = `${currentYear}-01-01`;
  const yearEnd = `${currentYear}-12-31`;
  return phasesSorted.value.filter((p) => {
    const end = p.endDate ?? p.startDate;
    return p.startDate <= yearEnd && end >= yearStart;
  });
});

const eventsThisYear = computed(() => {
  return [...(props.events ?? [])]
    .filter((e) => e.eventDate.startsWith(String(currentYear)))
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate));
});

const eventsByYear = computed(() => {
  const map = new Map<number, MilestoneEvent[]>();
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

const formatRange = (start: string, end: string | null) => {
  if (!end || end === start) return start;
  return `${start} → ${end}`;
};

const weekKeyForDate = (dateKey: string) => {
  const info = getIsoWeekInfoUTC(dateKey);
  return `${info.year}-W${info.week}`;
};
</script>

<template>
  <aside class="sticky top-[calc(var(--app-header-h,48px)+12px)] rounded-lg border border-muted bg-default/70 backdrop-blur">
    <div class="p-3">
      <div class="flex items-center justify-between">
        <h2 class="font-display text-sm font-semibold tracking-tight">Milestones</h2>
        <span class="text-xs text-muted">{{ currentYear }}</span>
      </div>
    </div>

    <div class="px-3 pb-3">
      <UTabs v-model="activeTab" :items="tabItems" variant="link" />

      <div class="mt-4">
        <div v-if="activeTab === 'this-year'" class="space-y-4">
          <div class="space-y-2">
            <div class="text-xs font-semibold uppercase tracking-wide text-muted">Active phases</div>
            <div v-if="phasesThisYear.length === 0" class="text-sm text-muted">
              No phases this year.
            </div>
            <div v-else class="space-y-1">
              <button
                v-for="phase in phasesThisYear"
                :key="phase.id"
                type="button"
                class="w-full rounded-md px-2 py-1 text-left text-sm transition-colors hover:bg-primary/10"
                :class="hoveredPhaseId === phase.id ? 'bg-primary/10' : ''"
                @mouseenter="emit('hover-phase', phase.id)"
                @mouseleave="emit('hover-phase', null)"
                @click="emit('edit-phase', phase.id)"
              >
                <div class="truncate font-medium text-default">{{ phase.title }}</div>
                <div class="truncate text-xs text-muted">{{ formatRange(phase.startDate, phase.endDate) }}</div>
              </button>
            </div>
          </div>

          <div class="space-y-2">
            <div class="text-xs font-semibold uppercase tracking-wide text-muted">Events</div>
            <div v-if="eventsThisYear.length === 0" class="text-sm text-muted">
              No events this year.
            </div>
            <div v-else class="space-y-1">
              <button
                v-for="event in eventsThisYear"
                :key="event.id"
                type="button"
                class="w-full rounded-md px-2 py-1 text-left text-sm transition-colors hover:bg-primary/10"
                :class="hoveredWeekKey === weekKeyForDate(event.eventDate) ? 'bg-primary/10' : ''"
                @mouseenter="emit('hover-week', weekKeyForDate(event.eventDate))"
                @mouseleave="emit('hover-week', null)"
                @click="emit('edit-event', event.id)"
              >
                <div class="truncate font-medium text-default">{{ event.title }}</div>
                <div class="truncate text-xs text-muted">{{ event.eventDate }}</div>
              </button>
            </div>
          </div>
        </div>

        <div v-else-if="activeTab === 'phases'" class="space-y-2">
          <div class="flex items-center justify-between">
            <div class="text-xs font-semibold uppercase tracking-wide text-muted">Phases</div>
            <UButton size="xs" color="primary" variant="soft" icon="i-lucide-plus" @click="emit('create-phase')" />
          </div>
          <div v-if="phasesSorted.length === 0" class="text-sm text-muted">
            No phases yet.
          </div>
          <div v-else class="space-y-1">
            <button
              v-for="phase in phasesSorted"
              :key="phase.id"
              type="button"
              class="w-full rounded-md px-2 py-1 text-left text-sm transition-colors hover:bg-primary/10"
              :class="hoveredPhaseId === phase.id ? 'bg-primary/10' : ''"
              @mouseenter="emit('hover-phase', phase.id)"
              @mouseleave="emit('hover-phase', null)"
              @click="emit('edit-phase', phase.id)"
            >
              <div class="truncate font-medium text-default">{{ phase.title }}</div>
              <div class="truncate text-xs text-muted">{{ formatRange(phase.startDate, phase.endDate) }}</div>
            </button>
          </div>
        </div>

        <div v-else class="space-y-3">
          <div class="flex items-center justify-between">
            <div class="text-xs font-semibold uppercase tracking-wide text-muted">Events</div>
            <UButton size="xs" color="primary" variant="soft" icon="i-lucide-plus" @click="emit('create-event')" />
          </div>
          <div v-if="eventsByYear.length === 0" class="text-sm text-muted">
            No events yet.
          </div>
          <div v-else class="space-y-4">
            <div v-for="bucket in eventsByYear" :key="bucket.year" class="space-y-2">
              <div class="text-xs font-semibold uppercase tracking-wide text-muted">{{ bucket.year }}</div>
              <div class="space-y-1">
                <button
                  v-for="event in bucket.events"
                  :key="event.id"
                  type="button"
                  class="w-full rounded-md px-2 py-1 text-left text-sm transition-colors hover:bg-primary/10"
                  :class="hoveredWeekKey === weekKeyForDate(event.eventDate) ? 'bg-primary/10' : ''"
                  @mouseenter="emit('hover-week', weekKeyForDate(event.eventDate))"
                  @mouseleave="emit('hover-week', null)"
                  @click="emit('edit-event', event.id)"
                >
                  <div class="truncate font-medium text-default">{{ event.title }}</div>
                  <div class="truncate text-xs text-muted">{{ event.eventDate }}</div>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </aside>
</template>
