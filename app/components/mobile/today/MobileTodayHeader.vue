<script setup lang="ts">
import type { HomeActivePhase } from '~~/lib/domain/home'

const props = defineProps<{
  weekday: string
  date: string
  phases: HomeActivePhase[]
}>()
const route = useRoute()
const storyDestination = computed(() => route.query.mobileShell === '1'
  ? { path: '/app/story', query: { mobileShell: '1' } }
  : '/app/story')
const primaryPhase = computed(() => props.phases[0] ?? null)
const additionalPhaseCount = computed(() => Math.max(0, props.phases.length - 1))

const PHASE_COLOR_FAMILIES = new Set([
  'red', 'rose', 'orange', 'amber', 'yellow', 'lime', 'emerald',
  'teal', 'cyan', 'blue', 'indigo', 'violet', 'purple', 'pink'
])

const phaseColor = (colorKey: string) => {
  const safe = colorKey.toLowerCase().replace(/[^a-z0-9-]/g, '')
  if (!safe || safe === 'neutral' || safe === 'default-time') return 'var(--color-slate-400)'
  const [family, shade] = safe.split('-')
  const tokenFamily = PHASE_COLOR_FAMILIES.has(family || '') ? family : 'slate'
  const tokenShade = /^\d+$/.test(shade || '') ? shade : '500'
  return `var(--color-${tokenFamily}-${tokenShade})`
}
</script>

<template>
  <header class="mobile-today-header">
    <div class="mobile-today-date-row">
      <div class="mobile-today-day">
        <span>Today</span>
        <h1>{{ props.weekday }}</h1>
      </div>
      <time>{{ props.date }}</time>
    </div>
    <div v-if="primaryPhase" class="mobile-today-phases" aria-label="Active phases">
      <NuxtLink
        :key="primaryPhase.id"
        :to="storyDestination"
        class="mobile-today-phase"
        :style="{ '--mobile-phase-color': phaseColor(primaryPhase.colorKey) }"
      >
        <span class="mobile-today-phase-marker" aria-hidden="true" />
        <span class="mobile-today-phase-copy">
          <span>Current phase</span>
          <strong>{{ primaryPhase.title }}</strong>
        </span>
        <span v-if="additionalPhaseCount" class="mobile-today-phase-count">+{{ additionalPhaseCount }}</span>
        <UIcon name="i-lucide-chevron-right" class="size-3.5 shrink-0" aria-hidden="true" />
      </NuxtLink>
    </div>
  </header>
</template>
