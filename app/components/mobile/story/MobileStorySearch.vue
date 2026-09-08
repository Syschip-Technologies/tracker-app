<script setup lang="ts">
import type { StoryCategory, StoryEvent, StoryPhase } from '~~/lib/domain/story'
import { resolveStoryCategory, storyCategoryColorKey } from '~~/lib/domain/story'
import type { MobileStorySelection } from '~/types/mobileStory'
import { formatStoryPhaseRangeLabel } from '~/utils/storyPhaseDateDisplay'

const open = defineModel<boolean>('open', { default: false })
const props = defineProps<{
  events: StoryEvent[]
  phases: StoryPhase[]
  categories: StoryCategory[]
}>()
const emit = defineEmits<{ select: [selection: Exclude<MobileStorySelection, null>] }>()

type SearchResult = {
  kind: 'memory' | 'phase'
  item: StoryEvent | StoryPhase
  sortDate: string
}

const query = ref('')
const input = ref<HTMLInputElement | null>(null)
const pendingSelection = ref<Exclude<MobileStorySelection, null> | null>(null)
const dateFormatter = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const normalizedQuery = computed(() => query.value.trim().toLocaleLowerCase())
const results = computed<SearchResult[]>(() => {
  if (!normalizedQuery.value) return []
  return [
    ...props.events
      .filter(item => `${item.title} ${item.description ?? ''}`.toLocaleLowerCase().includes(normalizedQuery.value))
      .map(item => ({ kind: 'memory' as const, item, sortDate: item.eventDate })),
    ...props.phases
      .filter(item => `${item.title} ${item.description ?? ''}`.toLocaleLowerCase().includes(normalizedQuery.value))
      .map(item => ({ kind: 'phase' as const, item, sortDate: item.startDate }))
  ].sort((left, right) => right.sortDate.localeCompare(left.sortDate) || left.item.title.localeCompare(right.item.title))
})

const categoryFor = (item: StoryEvent | StoryPhase) => resolveStoryCategory(props.categories, item.categoryId)
const colorFor = (item: StoryEvent | StoryPhase) => `var(--story-phase-${storyCategoryColorKey(props.categories, item.categoryId, item.colorKey)}-500, var(--story-phase-neutral-500))`
const dateFor = (result: SearchResult) => result.kind === 'memory'
  ? dateFormatter.format(new Date(`${(result.item as StoryEvent).eventDate}T00:00:00.000Z`))
  : formatStoryPhaseRangeLabel((result.item as StoryPhase).startDate, (result.item as StoryPhase).endDate)

function selectResult(result: SearchResult) {
  pendingSelection.value = result.kind === 'memory'
    ? { kind: 'memory', item: result.item as StoryEvent }
    : { kind: 'phase', item: result.item as StoryPhase }
  open.value = false
}

function afterLeave() {
  if (pendingSelection.value) emit('select', pendingSelection.value)
  pendingSelection.value = null
  query.value = ''
}

watch(open, isOpen => {
  if (isOpen) nextTick(() => input.value?.focus())
})
</script>

<template>
  <MobileFullscreenSurface v-model:open="open" title="Search My Story" header-tone="surface" layer="raised" :footer-visible="false" @after:leave="afterLeave">
    <template #close>
      <UButton class="mobile-icon-button" color="neutral" variant="soft" square icon="i-lucide-arrow-left" aria-label="Back to My Story" @click="open = false" />
    </template>
    <template #done><span /></template>

    <template #content-header>
      <div class="border-b border-[color:var(--mobile-surface-boundary)] bg-[color:var(--mobile-ledger-page)] px-[var(--mobile-page-x)] py-3">
        <div class="flex min-h-11 min-w-0 items-center gap-2 overflow-hidden rounded-xl bg-[color:var(--mobile-ledger-field)] px-3">
          <UIcon v-if="!query" name="i-lucide-search" class="size-4 shrink-0 text-[color:var(--mobile-ledger-muted)]" aria-hidden="true" />
          <input ref="input" v-model="query" type="search" autocomplete="off" enterkeyhint="search" class="min-w-0 flex-1 appearance-none bg-transparent text-[15px] font-medium text-[color:var(--mobile-ledger-text)] outline-none placeholder:text-[color:var(--mobile-ledger-faint)] [&::-webkit-search-cancel-button]:hidden" placeholder="Search memories and phases">
          <UButton v-if="query" color="neutral" variant="ghost" size="xs" square icon="i-lucide-circle-x" class="size-7 shrink-0 rounded-full text-[color:var(--mobile-ledger-muted)]" aria-label="Clear search" @click="query = ''" />
        </div>
      </div>
    </template>

    <div class="mobile-page py-4">
      <div v-if="!normalizedQuery" class="flex min-h-[50vh] flex-col items-center justify-center text-center">
        <span class="grid size-12 place-items-center rounded-2xl bg-[var(--app-primary-surface)] text-[var(--app-primary-surface-text)]"><UIcon name="i-lucide-search" class="size-5" /></span>
        <h2 class="mt-3 font-display text-base font-extrabold text-[color:var(--mobile-ledger-heading)]">Find part of your story</h2>
        <p class="mt-1 max-w-64 text-sm leading-relaxed text-[color:var(--mobile-ledger-muted)]">Search titles and descriptions across memories and phases.</p>
      </div>

      <MobileEmptyState v-else-if="!results.length" icon="i-lucide-search-x" title="No matches" description="Try a different word or phrase." />

      <section v-else>
        <p class="mobile-section-label px-1">{{ results.length }} {{ results.length === 1 ? 'result' : 'results' }}</p>
        <div class="mobile-group">
          <button v-for="result in results" :key="`${result.kind}:${result.item.id}`" type="button" class="w-full border-b border-[color:var(--mobile-ledger-divider)] px-3.5 py-3 text-left last:border-b-0 active:bg-[color:var(--mobile-ledger-field)]" @click="selectResult(result)">
            <div class="flex min-w-0 items-start gap-3">
              <div class="min-w-0 flex-1">
                <div class="flex min-w-0 items-start justify-between gap-3">
                  <h3 class="min-w-0 text-pretty font-display text-[15px] font-extrabold leading-snug text-[color:var(--mobile-ledger-heading)]">{{ result.item.title }}</h3>
                  <UIcon name="i-lucide-chevron-right" class="mt-0.5 size-4 shrink-0 text-[color:var(--mobile-ledger-muted)]" aria-hidden="true" />
                </div>
                <div class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-[color:var(--mobile-ledger-muted)]">
                  <span>{{ result.kind === 'memory' ? 'Memory' : 'Phase' }}</span>
                  <span>{{ dateFor(result) }}</span>
                  <span class="inline-flex items-center gap-1.5 text-[color:var(--mobile-ledger-text)]">
                    <span class="size-2 shrink-0 rounded-full" :style="{ backgroundColor: colorFor(result.item) }" />
                    {{ categoryFor(result.item)?.label ?? 'Uncategorized' }}
                  </span>
                </div>
                <p v-if="result.item.description" class="mt-2 line-clamp-2 text-[13px] leading-relaxed text-[color:var(--mobile-ledger-text)]">{{ result.item.description }}</p>
              </div>
            </div>
          </button>
        </div>
      </section>
    </div>
  </MobileFullscreenSurface>
</template>
