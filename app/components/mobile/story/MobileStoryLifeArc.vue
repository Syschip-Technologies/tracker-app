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
  <UPopover
    v-model:open="open"
    :content="{
      side: 'bottom',
      align: 'start',
      sideOffset: 24,
      alignOffset: -8,
      collisionPadding: 10
    }"
    :ui="{
      content: 'z-[75] w-[min(calc(100vw-1.25rem),22rem)] max-w-none rounded-[var(--mobile-surface-radius)] bg-[color:var(--app-modal-bg)] p-4 shadow-xl ring-1 ring-[color:var(--mobile-ledger-border)] text-default focus:outline-none'
    }"
  >
    <slot />

    <template #content>
      <div class="space-y-4">
        <section class="text-center pt-1">
          <div
            class="relative mx-auto max-w-[220px]"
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
          <div class="mx-auto mt-1 flex max-w-[220px] justify-between text-[11px] font-semibold text-[color:var(--mobile-ledger-muted)]">
            <span>Birth</span>
            <span>{{ lifespanYears }} years</span>
          </div>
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
            class="px-3.5 py-2.5"
            :class="[index % 2 ? 'border-l border-[color:var(--mobile-ledger-divider)]' : '', index >= 2 ? 'border-t border-[color:var(--mobile-ledger-divider)]' : '']"
          >
            <p class="font-display text-base font-extrabold tabular-nums text-[color:var(--mobile-ledger-heading)]">{{ stat.value }}</p>
            <p class="mt-0.5 text-[11px] font-semibold text-[color:var(--mobile-ledger-muted)]">{{ stat.label }}</p>
          </div>
        </section>
      </div>
    </template>
  </UPopover>
</template>
