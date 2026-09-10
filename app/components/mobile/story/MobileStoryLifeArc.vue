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
            <div class="absolute left-1/2 top-[68%] -translate-x-1/2 -translate-y-1/2 font-display text-2xl font-black tracking-tight tabular-nums text-primary">{{ arc.percent }}%</div>
          </div>
          <div class="mx-auto mt-1 flex max-w-[220px] justify-between text-[11px] font-semibold text-[color:var(--mobile-ledger-muted)]">
            <span>Birth</span>
            <span>{{ lifespanYears }} years</span>
          </div>
        </section>

        <section v-if="showStats" class="grid grid-cols-2 gap-[10.5px]">
          <div
            v-for="stat in [
              { value: arc.livedDays.toLocaleString(), label: 'Days lived' },
              { value: arc.daysAhead.toLocaleString(), label: 'Days ahead' }
            ]"
            :key="stat.label"
            class="flex min-h-[52px] flex-col items-center justify-center gap-[3px] rounded-[var(--mobile-surface-radius)] border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] p-2 shadow-[var(--mobile-ledger-shadow)]"
          >
            <strong class="font-display text-base font-extrabold tabular-nums text-[color:var(--mobile-ledger-heading)]">{{ stat.value }}</strong>
            <span class="text-[9px] font-semibold text-[color:var(--mobile-ledger-muted)]">{{ stat.label }}</span>
          </div>
        </section>
      </div>
    </template>
  </UPopover>
</template>
