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
      <UButton class="mobile-icon-button" color="neutral" variant="soft" square icon="i-lucide-chevron-left" aria-label="Back to My Story" @click="open = false" />
    </template>
    <template #done><span /></template>

    <div class="mobile-page space-y-5 py-4">
      <MobileRowGroup v-if="showStats" label="Overview">
        <div class="p-4">
          <div class="flex items-baseline justify-between gap-4">
            <div class="min-w-0">
              <p class="text-sm font-semibold text-[color:var(--mobile-ledger-heading)]">Life progress</p>
              <p class="mt-1 text-xs leading-snug text-[color:var(--mobile-ledger-muted)]">Based on your {{ lifespanYears }}-year lifespan setting</p>
            </div>
            <strong class="shrink-0 font-display text-2xl font-black tabular-nums text-[color:var(--mobile-ledger-heading)]">{{ arc.percent }}%</strong>
          </div>
          <div class="mt-4 h-2 overflow-hidden rounded-full bg-[color:var(--mobile-ledger-divider)]" role="progressbar" aria-label="Estimated life progress" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="arc.percent">
            <div class="h-full rounded-full bg-primary" :style="{ width: `${arc.percent}%` }" />
          </div>
        </div>
        <div class="grid grid-cols-2 border-t border-[color:var(--mobile-ledger-divider)]">
          <div v-for="(stat, index) in [
            { value: arc.livedDays.toLocaleString(), label: 'Days lived' },
            { value: arc.daysAhead.toLocaleString(), label: 'Days ahead' },
            { value: phases.length, label: 'Phases' },
            { value: events.length, label: 'Memories' }
          ]" :key="stat.label" class="px-4 py-3" :class="[index % 2 ? 'border-l border-[color:var(--mobile-ledger-divider)]' : '', index >= 2 ? 'border-t border-[color:var(--mobile-ledger-divider)]' : '']">
            <p class="font-display text-lg font-extrabold tabular-nums text-[color:var(--mobile-ledger-heading)]">{{ stat.value }}</p>
            <p class="mt-0.5 text-xs font-semibold text-[color:var(--mobile-ledger-muted)]">{{ stat.label }}</p>
          </div>
        </div>
      </MobileRowGroup>

      <MobileRowGroup v-if="phases.length" label="Phases across time">
        <div class="p-4">
          <div class="relative" :style="{ height: `${phaseLaneCount * 24}px` }">
            <button v-for="phase in phases" :key="phase.id" type="button" class="absolute h-5 min-w-5 overflow-hidden rounded-full px-2 text-left text-[10px] font-bold leading-5 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" :style="phasePosition(phase)" :aria-label="phase.title" @click="emit('phase', phase)">
              <span class="block truncate">{{ phase.title }}</span>
            </button>
          </div>
          <div class="mt-2 flex justify-between text-[11px] font-semibold tabular-nums text-[color:var(--mobile-ledger-muted)]">
            <span>{{ birthDate.slice(0, 4) }}</span><span>Now</span><span>{{ Number(birthDate.slice(0, 4)) + lifespanYears }}</span>
          </div>
        </div>
      </MobileRowGroup>

      <section class="space-y-3">
        <div class="flex items-center justify-between gap-3">
          <h2 class="mobile-section-label !mb-0">Story by year</h2>
          <USelect v-model="selectedYear" :items="yearOptions" value-key="value" size="sm" class="w-28" aria-label="Choose story year" />
        </div>
        <div class="mobile-group">
          <MobileActionRow v-for="entry in selectedItems" :key="`${entry.kind}:${entry.item.id}`" :title="entry.item.title" :description="entry.meta" @click="openSelectedItem(entry)">
            <template #leading><span class="size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: colorFor(entry.item) }" /></template>
          </MobileActionRow>
          <p v-if="!selectedItems.length" class="px-4 py-8 text-center text-sm text-[color:var(--mobile-ledger-muted)]">Nothing has been added for {{ selectedYear }}.</p>
        </div>
      </section>
    </div>
  </MobileFullscreenSurface>
</template>
