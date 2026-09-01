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
const compactDate = computed(() => props.date.replace(/\s+\d{4}$/, ''))
const dateLayout = computed(() => props.phases.length <= 1 ? 'inline' : 'stacked')
const isLongPhase = (title: string) => title.trim().length > 15
const phaseGridMode = computed(() => {
  const longPhaseCount = props.phases.filter((phase) => isLongPhase(phase.title)).length
  if (props.phases.length <= 1) return 'single'
  if (props.phases.length === 2) return longPhaseCount === 0 ? 'paired' : 'stacked'
  if (props.phases.length === 3) return longPhaseCount <= 1 ? 'balanced' : 'stacked'
  return 'stacked'
})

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
  <header class="mobile-today-header mobile-root-tab-header mobile-root-tab-header--edge" :data-has-phases="props.phases.length > 0">
    <div class="mobile-today-header-inner mobile-root-tab-header-inner">
      <h1 class="mobile-today-date-block" :data-layout="dateLayout" :aria-label="`${props.weekday}, ${props.date}`">
        <span>{{ props.weekday }}</span>
        <time>{{ compactDate }}</time>
      </h1>
      <nav
        v-if="props.phases.length"
        class="mobile-today-phases"
        :data-layout="phaseGridMode"
        aria-label="Active phases"
      >
        <NuxtLink
          v-for="phase in props.phases"
          :key="phase.id"
          :to="storyDestination"
          class="mobile-today-phase"
          :data-long="isLongPhase(phase.title)"
          :style="{ '--mobile-phase-color': phaseColor(phase.colorKey) }"
        >
          <span class="mobile-today-phase-marker" aria-hidden="true" />
          <span>{{ phase.title }}</span>
        </NuxtLink>
      </nav>
    </div>
  </header>
</template>

<style scoped src="./mobile-today-header.css"></style>
