<script setup lang="ts">
import type { StoryCategory, StoryPhase } from '~~/lib/domain/story'
import { storyCategoryColorKey } from '~~/lib/domain/story'
import { buildStoryLifeArc } from '~~/lib/domain/storyLifeArc'

const open = defineModel<boolean>('open', { default: false })
const props = defineProps<{
  birthDate: string
  todayDate: string
  lifespanYears: number
  phases: StoryPhase[]
  categories: StoryCategory[]
}>()
const emit = defineEmits<{ phase: [phase: StoryPhase] }>()
const selectedAge = ref<number | null>(null)
const arc = computed(() => buildStoryLifeArc(props))
const selected = computed(() => arc.value.years.find(year => year.age === selectedAge.value) ?? null)
const colorFor = (phase: StoryPhase) => `var(--story-phase-${storyCategoryColorKey(props.categories, phase.categoryId, phase.colorKey)}-500, var(--story-phase-neutral-500))`

watch(open, isOpen => {
  if (isOpen) selectedAge.value = arc.value.currentAge
})
</script>

<template>
  <MobileFullscreenSurface v-model:open="open" title="Life Arc" description="A year-by-year view of your story" header-tone="surface" layer="raised">
    <template #close>
      <UButton class="mobile-icon-button mobile-icon-button--header" color="neutral" variant="soft" square icon="i-lucide-chevron-left" aria-label="Back to My Story" @click="open = false" />
    </template>
    <template #done><span /></template>

    <div class="mobile-page space-y-5 py-5">
      <section class="rounded-md bg-[color:var(--mobile-ledger-card)] p-4">
        <div class="flex items-end justify-between gap-4">
          <div>
            <p class="text-[11px] font-bold uppercase tracking-[0.12em] text-[color:var(--mobile-ledger-muted)]">Age now</p>
            <p class="font-display text-3xl font-black text-[color:var(--mobile-ledger-heading)]">{{ arc.currentAge }}</p>
          </div>
          <p class="max-w-44 text-right text-xs leading-relaxed text-[color:var(--mobile-ledger-muted)]">The lighter years are an estimate based on your {{ lifespanYears }}-year setting.</p>
        </div>
      </section>

      <section>
        <div class="grid grid-cols-10 gap-1.5" aria-label="Life years">
          <button
            v-for="year in arc.years"
            :key="year.age"
            type="button"
            class="relative aspect-square min-w-0 rounded-[4px] border transition-colors"
            :class="[
              year.state === 'lived' ? 'border-primary/25 bg-primary/18' : year.state === 'current' ? 'border-primary bg-primary/28' : 'border-[color:var(--mobile-ledger-divider)] bg-transparent',
              selectedAge === year.age ? 'outline outline-2 outline-offset-1 outline-primary' : ''
            ]"
            :aria-label="`Age ${year.age}, ${year.year}${year.phases.length ? `, ${year.phases.length} phases` : ''}`"
            @click="selectedAge = selectedAge === year.age ? null : year.age"
          >
            <span v-if="year.age % 10 === 0" class="absolute inset-0 flex items-center justify-center text-[8px] font-bold tabular-nums text-[color:var(--mobile-ledger-muted)]">{{ year.age }}</span>
            <span v-if="year.phases.length" class="absolute inset-x-0 bottom-0 flex h-1 overflow-hidden rounded-b-[3px]">
              <span v-for="phase in year.phases.slice(0, 3)" :key="phase.id" class="min-w-0 flex-1" :style="{ backgroundColor: colorFor(phase) }" />
            </span>
          </button>
        </div>
        <div class="mt-3 flex items-center justify-between text-[11px] font-semibold text-[color:var(--mobile-ledger-muted)]">
          <span>Birth</span><span>Estimated lifespan</span>
        </div>
      </section>

      <section v-if="selected" class="rounded-md bg-[color:var(--mobile-ledger-card)] p-4">
        <div class="flex items-center justify-between gap-3">
          <h3 class="font-display text-base font-extrabold text-[color:var(--mobile-ledger-heading)]">Age {{ selected.age }}</h3>
          <span class="text-sm font-semibold tabular-nums text-[color:var(--mobile-ledger-muted)]">{{ selected.year }}</span>
        </div>
        <p v-if="!selected.phases.length" class="mt-3 text-sm text-[color:var(--mobile-ledger-muted)]">No phase crosses this year.</p>
        <button v-for="phase in selected.phases" :key="phase.id" type="button" class="mt-3 flex min-h-11 w-full items-center gap-3 rounded-md bg-[color:var(--mobile-ledger-field)] px-3 text-left" @click="emit('phase', phase)">
          <span class="size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: colorFor(phase) }" />
          <span class="min-w-0 flex-1 text-sm font-bold text-[color:var(--mobile-ledger-heading)]">{{ phase.title }}</span>
          <UIcon name="i-lucide-chevron-right" class="size-4 shrink-0 text-[color:var(--mobile-ledger-muted)]" />
        </button>
      </section>
    </div>
  </MobileFullscreenSurface>
</template>
