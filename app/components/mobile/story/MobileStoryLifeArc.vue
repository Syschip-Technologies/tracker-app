<script setup lang="ts">
import type { StoryEvent, StoryPhase } from '~~/lib/domain/story'
import { buildStoryLifeArc } from '~~/lib/domain/storyLifeArc'

const open = defineModel<boolean>('open', { default: false })
const props = withDefaults(defineProps<{
  birthDate: string
  todayDate: string
  lifespanYears: number
  phases: StoryPhase[]
  events: StoryEvent[]
  showStats?: boolean
}>(), { showStats: true })

const arc = computed(() => buildStoryLifeArc(props))
useMobileOverlayBack(open, () => { open.value = false })
</script>

<template>
  <UModal
    v-model:open="open"
    title="Life Arc"
    description="A simple view of the life you have lived and the time ahead."
    :ui="{
      overlay: 'z-[70] bg-[color:var(--mobile-dim-overlay)] backdrop-blur-[2px]',
      content: 'z-[71] w-[min(calc(100vw-2rem),24rem)] max-w-none overflow-hidden rounded-[var(--mobile-surface-radius)]',
      header: 'px-4 pb-2 pt-4',
      body: 'overflow-y-auto px-4 pb-[max(1rem,var(--native-safe-area-bottom))] pt-2'
    }"
  >
    <template #body>
      <div class="space-y-5">
        <section class="text-center">
          <div
            class="relative mx-auto max-w-[260px]"
            role="progressbar"
            aria-label="Estimated life progress"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="arc.percent"
          >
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
          <p class="mx-auto mt-3 max-w-xs text-xs leading-relaxed text-[color:var(--mobile-ledger-muted)]">
            Estimated from the lifespan set in your preferences.
          </p>
        </section>

        <section v-if="showStats" class="grid grid-cols-2 overflow-hidden rounded-[var(--mobile-surface-radius)] bg-[color:var(--mobile-ledger-field)]">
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
        </section>
      </div>
    </template>
  </UModal>
</template>
