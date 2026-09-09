<script setup lang="ts">
import type { StoryCategory, StoryEvent, StoryPhase } from '~~/lib/domain/story'
import { storyCategoryColorKey } from '~~/lib/domain/story'
import { buildStoryLifeArc, buildStoryLifeArcPhaseRows, type StoryLifeArcPhaseRow } from '~~/lib/domain/storyLifeArc'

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
const phaseHistory = computed(() => buildStoryLifeArcPhaseRows(props.phases, props.todayDate))
const compactDateFormatter = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const compactDate = (date: string) => compactDateFormatter.format(new Date(`${date}T00:00:00.000Z`))
const phaseRange = (row: StoryLifeArcPhaseRow) => `${compactDate(row.phase.startDate)} – ${row.ongoing ? 'Ongoing' : compactDate(row.phase.endDate!)}`
const scaleStartLabel = computed(() => {
  const startYear = Number(phaseHistory.value.startDate.slice(0, 4))
  const endYear = Number(phaseHistory.value.endDate.slice(0, 4))
  return endYear - startYear <= 2 ? compactDate(phaseHistory.value.startDate) : String(startYear)
})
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
        <div>
          <button
            v-for="row in phaseHistory.rows"
            :key="row.phase.id"
            type="button"
            class="block w-full border-b border-[color:var(--mobile-ledger-divider)] px-4 py-3 text-left last:border-b-0 active:bg-[color:var(--mobile-ledger-field)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
            @click="emit('phase', row.phase)"
          >
            <span class="block min-w-0 text-pretty text-sm font-bold leading-snug text-[color:var(--mobile-ledger-heading)]">{{ row.phase.title }}</span>
            <span class="mt-0.5 block text-[11px] font-semibold text-[color:var(--mobile-ledger-muted)]">{{ phaseRange(row) }}</span>
            <span class="relative mt-2 block h-1.5 rounded-full bg-[color:var(--mobile-ledger-divider)]" aria-hidden="true">
              <span
                class="absolute inset-y-0 rounded-full"
                :style="{ left: `${row.leftPercent}%`, width: `${row.widthPercent}%`, backgroundColor: colorFor(row.phase) }"
              />
            </span>
          </button>
          <div class="flex justify-between border-t border-[color:var(--mobile-ledger-divider)] px-4 py-2 text-[11px] font-semibold tabular-nums text-[color:var(--mobile-ledger-muted)]">
            <span>{{ scaleStartLabel }}</span>
            <span>Now</span>
          </div>
        </div>
      </MobileRowGroup>

      <div v-if="!showStats && !phases.length" class="mobile-group px-4 py-8 text-center">
        <p class="text-sm text-[color:var(--mobile-ledger-muted)]">Add a phase to see how the chapters of your life fit across time.</p>
      </div>
    </div>
  </MobileFullscreenSurface>
</template>
