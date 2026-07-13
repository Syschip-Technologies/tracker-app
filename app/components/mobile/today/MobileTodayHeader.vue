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
      <h1>{{ props.weekday }}</h1>
      <p>{{ props.date }}</p>
    </div>
    <div v-if="props.phases.length" class="mobile-today-phases" aria-label="Active phases">
      <NuxtLink
        v-for="phase in props.phases.slice(0, 3)"
        :key="phase.id"
        :to="storyDestination"
        class="mobile-today-phase"
        :style="{ '--mobile-phase-color': phaseColor(phase.colorKey) }"
      >
        <span class="mobile-today-phase-dot" aria-hidden="true" />
        <span class="truncate">{{ phase.title }}</span>
      </NuxtLink>
    </div>
  </header>
</template>
