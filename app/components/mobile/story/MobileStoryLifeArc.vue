<script setup lang="ts">
import type { StoryCategory, StoryEvent, StoryPhase } from '~~/lib/domain/story'
import { storyCategoryColorKey } from '~~/lib/domain/story'
import { buildStoryLifeArc } from '~~/lib/domain/storyLifeArc'
import { assignStoryPhaseLanes } from '~~/lib/domain/storyMobileTimeline'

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
const emit = defineEmits<{ phase: [phase: StoryPhase] }>()

const arc = computed(() => buildStoryLifeArc(props))
const colorFor = (item: StoryEvent | StoryPhase) => `var(--story-phase-${storyCategoryColorKey(props.categories, item.categoryId, item.colorKey)}-500, var(--story-phase-neutral-500))`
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
</script>

<template>
  <MobileFullscreenSurface v-model:open="open" title="Life Arc" description="Your story across time" header-tone="surface" layer="raised" :footer-visible="false">
    <template #close>
      <UButton class="mobile-icon-button" color="neutral" variant="soft" square icon="i-lucide-chevron-left" aria-label="Back to My Story" @click="open = false" />
    </template>
    <template #done><span /></template>

    <div class="mobile-page space-y-5 py-4">
      <MobileRowGroup v-if="showStats" label="Overview">
        <div class="px-4 pb-4 pt-5 text-center">
          <p class="text-sm font-semibold text-[color:var(--mobile-ledger-heading)]">Estimated life progress</p>
          <p class="mt-1 text-xs leading-snug text-[color:var(--mobile-ledger-muted)]">Based on your {{ lifespanYears }}-year lifespan setting</p>

          <div class="relative mx-auto mt-4 max-w-[260px]" role="progressbar" aria-label="Estimated life progress" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="arc.percent">
            <svg viewBox="0 0 220 112" class="block h-auto w-full overflow-visible" aria-hidden="true">
              <path d="M 20 102 A 90 90 0 0 1 200 102" pathLength="100" fill="none" stroke="var(--mobile-ledger-divider)" stroke-width="10" stroke-linecap="round" />
              <path d="M 20 102 A 90 90 0 0 1 200 102" pathLength="100" fill="none" stroke="var(--ui-primary)" stroke-width="10" stroke-linecap="round" :stroke-dasharray="`${arc.percent} 100`" />
            </svg>
            <strong class="absolute inset-x-0 bottom-1 font-display text-2xl font-black tabular-nums text-[color:var(--mobile-ledger-heading)]">{{ arc.percent }}%</strong>
          </div>
          <div class="mx-auto mt-1 flex max-w-[260px] justify-between text-[11px] font-semibold text-[color:var(--mobile-ledger-muted)]">
            <span>Birth</span>
            <span>{{ lifespanYears }} years</span>
          </div>
        </div>

        <div class="grid grid-cols-2 border-t border-[color:var(--mobile-ledger-divider)]">
          <div
            v-for="(stat, index) in [
              { value: arc.livedDays.toLocaleString(), label: 'Days lived' },
              { value: arc.daysAhead.toLocaleString(), label: 'Days ahead' },
              { value: phases.length, label: 'Phases' },
              { value: events.length, label: 'Memories' }
            ]"
            :key="stat.label"
            class="px-4 py-3"
            :class="[index % 2 ? 'border-l border-[color:var(--mobile-ledger-divider)]' : '', index >= 2 ? 'border-t border-[color:var(--mobile-ledger-divider)]' : '']"
          >
            <p class="font-display text-lg font-extrabold tabular-nums text-[color:var(--mobile-ledger-heading)]">{{ stat.value }}</p>
            <p class="mt-0.5 text-xs font-semibold text-[color:var(--mobile-ledger-muted)]">{{ stat.label }}</p>
          </div>
        </div>
      </MobileRowGroup>

      <MobileRowGroup v-if="phases.length" label="Phases across time">
        <div class="p-4">
          <div class="relative" :style="{ height: `${phaseLaneCount * 24}px` }">
            <button
              v-for="phase in phases"
              :key="phase.id"
              type="button"
              class="absolute h-5 min-w-5 overflow-hidden rounded-full px-2 text-left text-[10px] font-bold leading-5 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              :style="phasePosition(phase)"
              :aria-label="phase.title"
              @click="emit('phase', phase)"
            >
              <span class="block truncate">{{ phase.title }}</span>
            </button>
          </div>
          <div class="mt-2 flex justify-between text-[11px] font-semibold tabular-nums text-[color:var(--mobile-ledger-muted)]">
            <span>{{ birthDate.slice(0, 4) }}</span>
            <span>Now</span>
            <span>{{ Number(birthDate.slice(0, 4)) + lifespanYears }}</span>
          </div>
        </div>
      </MobileRowGroup>

      <div v-if="!showStats && !phases.length" class="mobile-group px-4 py-8 text-center">
        <p class="text-sm text-[color:var(--mobile-ledger-muted)]">Add a phase to see how the chapters of your life fit across time.</p>
      </div>
    </div>
  </MobileFullscreenSurface>
</template>
