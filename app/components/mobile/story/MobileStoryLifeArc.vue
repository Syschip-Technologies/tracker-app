<script setup lang="ts">
import type { StoryCategory, StoryEvent, StoryPhase } from '~~/lib/domain/story'
import { storyCategoryColorKey } from '~~/lib/domain/story'
import { buildStoryLifeArc } from '~~/lib/domain/storyLifeArc'
import { assignStoryPhaseLanes } from '~~/lib/domain/storyMobileTimeline'
import { formatStoryPhaseRangeLabel } from '~/utils/storyPhaseDateDisplay'

const open = defineModel<boolean>('open', { default: false })
const props = withDefaults(defineProps<{
  birthDate: string
  todayDate: string
  lifespanYears: number
  phases: StoryPhase[]
  events: StoryEvent[]
  categories: StoryCategory[]
  showStats?: boolean
}>(), { showStats: true })
const emit = defineEmits<{ phase: [phase: StoryPhase]; memory: [event: StoryEvent] }>()

const arc = computed(() => buildStoryLifeArc(props))
const selectedYear = ref(Number(props.todayDate.slice(0, 4)))
const yearOptions = computed(() => arc.value.years
  .filter(year => year.year <= Number(props.todayDate.slice(0, 4)))
  .map(year => ({ label: String(year.year), value: year.year }))
  .reverse())
const selected = computed(() => arc.value.years.find(year => year.year === selectedYear.value) ?? null)
const colorFor = (item: StoryEvent | StoryPhase) => `var(--story-phase-${storyCategoryColorKey(props.categories, item.categoryId, item.colorKey)}-500, var(--story-phase-neutral-500))`
const dateFormatter = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const formatDate = (date: string) => dateFormatter.format(new Date(`${date}T00:00:00.000Z`))
const selectedItems = computed(() => {
  if (!selected.value) return []
  return [
    ...selected.value.events.map(item => ({ kind: 'memory' as const, item, date: item.eventDate, meta: formatDate(item.eventDate) })),
    ...selected.value.phases.map(item => ({ kind: 'phase' as const, item, date: item.startDate, meta: formatStoryPhaseRangeLabel(item.startDate, item.endDate) }))
  ].sort((left, right) => right.date.localeCompare(left.date) || left.item.id.localeCompare(right.item.id))
})

const laneByPhaseId = computed(() => assignStoryPhaseLanes(props.phases, props.todayDate))
const phaseLaneCount = computed(() => Math.max(0, ...laneByPhaseId.value.values()) + 1)
const lifeStartMs = computed(() => Date.parse(`${props.birthDate}T00:00:00.000Z`))
const lifeEndMs = computed(() => {
  const date = new Date(`${props.birthDate}T00:00:00.000Z`)
  date.setUTCFullYear(date.getUTCFullYear() + props.lifespanYears)
  return date.getTime()
})
const phasePosition = (phase: StoryPhase) => {
  const total = Math.max(1, lifeEndMs.value - lifeStartMs.value)
  const start = Math.max(lifeStartMs.value, Date.parse(`${phase.startDate}T00:00:00.000Z`))
  const end = Math.min(lifeEndMs.value, Date.parse(`${phase.endDate ?? props.todayDate}T00:00:00.000Z`))
  const left = Math.min(98.5, Math.max(0, ((start - lifeStartMs.value) / total) * 100))
  const width = Math.max(1.5, Math.min(100 - left, ((Math.max(start, end) - start) / total) * 100))
  return { left: `${left}%`, width: `${width}%`, top: `${(laneByPhaseId.value.get(phase.id) ?? 0) * 24}px`, backgroundColor: colorFor(phase) }
}
const openSelectedItem = (entry: (typeof selectedItems.value)[number]) => {
  if (entry.kind === 'memory') emit('memory', entry.item)
  else emit('phase', entry.item)
}

watch(open, isOpen => {
  if (isOpen) selectedYear.value = Number(props.todayDate.slice(0, 4))
})
</script>

<template>
  <MobileFullscreenSurface v-model:open="open" title="Life Arc" description="Your story across time" header-tone="surface" layer="raised">
    <template #close>
      <UButton class="mobile-icon-button mobile-icon-button--header" color="neutral" variant="soft" square icon="i-lucide-chevron-left" aria-label="Back to My Story" @click="open = false" />
    </template>
    <template #done><span /></template>

    <div class="mobile-page space-y-5 py-5">
      <section v-if="showStats" class="rounded-md bg-[color:var(--mobile-ledger-card)] px-4 pb-4 pt-5">
        <div class="text-center">
          <p class="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[color:var(--mobile-ledger-muted)]">Life so far</p>
          <p class="mt-1 font-display text-4xl font-black text-[color:var(--mobile-ledger-heading)]">{{ arc.percent }}%</p>
          <p class="mt-1 text-xs leading-relaxed text-[color:var(--mobile-ledger-muted)]">Based on your {{ lifespanYears }}-year lifespan setting</p>
        </div>

        <div class="mx-auto mt-4 max-w-[260px]">
          <svg viewBox="0 0 220 112" class="block h-auto w-full overflow-visible" role="img" :aria-label="`${arc.percent}% of estimated lifespan lived`">
            <path d="M 20 102 A 90 90 0 0 1 200 102" pathLength="100" fill="none" stroke="var(--mobile-ledger-divider)" stroke-width="10" stroke-linecap="round" />
            <path d="M 20 102 A 90 90 0 0 1 200 102" pathLength="100" fill="none" stroke="var(--ui-primary)" stroke-width="10" stroke-linecap="round" :stroke-dasharray="`${arc.percent} 100`" />
          </svg>
          <div class="-mt-1 flex justify-between text-[10px] font-bold uppercase tracking-wide text-[color:var(--mobile-ledger-muted)]">
            <span>Birth</span><span>{{ lifespanYears }} years</span>
          </div>
        </div>

        <div class="mt-5 grid grid-cols-2 gap-2">
          <div v-for="stat in [
            { value: arc.livedDays.toLocaleString(), label: 'Days lived' },
            { value: arc.daysAhead.toLocaleString(), label: 'Days ahead' },
            { value: phases.length, label: 'Phases' },
            { value: events.length, label: 'Memories' }
          ]" :key="stat.label" class="rounded-md bg-[color:var(--mobile-ledger-field)] px-3 py-2.5">
            <p class="font-display text-xl font-black tabular-nums text-[color:var(--mobile-ledger-heading)]">{{ stat.value }}</p>
            <p class="mt-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[color:var(--mobile-ledger-muted)]">{{ stat.label }}</p>
          </div>
        </div>
      </section>

      <section v-if="phases.length" class="space-y-2">
        <h2 class="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[color:var(--mobile-ledger-muted)]">Phases across time</h2>
        <div class="rounded-md bg-[color:var(--mobile-ledger-card)] p-3">
          <div class="relative" :style="{ height: `${phaseLaneCount * 24}px` }">
            <button v-for="phase in phases" :key="phase.id" type="button" class="absolute h-4 min-w-2 overflow-hidden rounded-full px-1.5 text-left text-[9px] font-bold leading-4 text-white" :style="phasePosition(phase)" :aria-label="phase.title" @click="emit('phase', phase)">
              <span class="block truncate">{{ phase.title }}</span>
            </button>
          </div>
          <div class="mt-1 flex justify-between text-[10px] font-semibold text-[color:var(--mobile-ledger-muted)]">
            <span>{{ birthDate.slice(0, 4) }}</span><span>Now</span><span>{{ Number(birthDate.slice(0, 4)) + lifespanYears }}</span>
          </div>
        </div>
      </section>

      <section class="space-y-3">
        <div class="flex items-center justify-between gap-3">
          <h2 class="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[color:var(--mobile-ledger-muted)]">Story by year</h2>
          <USelect v-model="selectedYear" :items="yearOptions" value-key="value" size="sm" class="w-28" aria-label="Choose story year" />
        </div>
        <div class="space-y-2">
          <button v-for="entry in selectedItems" :key="`${entry.kind}:${entry.item.id}`" type="button" class="flex min-h-14 w-full items-center gap-3 rounded-md bg-[color:var(--mobile-ledger-card)] px-3 text-left" @click="openSelectedItem(entry)">
            <span class="size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: colorFor(entry.item) }" />
            <span class="min-w-0 flex-1">
              <span class="block font-display text-sm font-extrabold leading-snug text-[color:var(--mobile-ledger-heading)]">{{ entry.item.title }}</span>
              <span class="mt-0.5 block text-[11px] font-semibold text-[color:var(--mobile-ledger-muted)]">{{ entry.meta }}</span>
            </span>
            <UIcon name="i-lucide-chevron-right" class="size-4 shrink-0 text-[color:var(--mobile-ledger-muted)]" />
          </button>
          <p v-if="!selectedItems.length" class="rounded-md bg-[color:var(--mobile-ledger-card)] px-4 py-7 text-center text-sm text-[color:var(--mobile-ledger-muted)]">Nothing has been added for {{ selectedYear }}.</p>
        </div>
      </section>
    </div>
  </MobileFullscreenSurface>
</template>
