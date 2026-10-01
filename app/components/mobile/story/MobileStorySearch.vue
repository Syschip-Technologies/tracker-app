<script setup lang="ts">
import type { StoryCategory, StoryEvent, StoryPhase } from '~~/lib/domain/story'
import { resolveStoryCategory, storyCategoryColorKey } from '~~/lib/domain/story'
import { formatStoryDate } from '~~/lib/domain/storyDates'
import type { MobileStorySelection } from '~/types/mobileStory'
import { appIcons } from '~/utils/appIcons'
import { formatStoryPhaseRangeLabel } from '~/utils/storyPhaseDateDisplay'

const open = defineModel<boolean>('open', { default: false })
const props = defineProps<{
  events: StoryEvent[]
  phases: StoryPhase[]
  categories: StoryCategory[]
}>()
const emit = defineEmits<{ select: [selection: Exclude<MobileStorySelection, null>] }>()

useMobileOverlayBack(open, () => { open.value = false })
useFullscreenViewportLock(open)

type SearchResult = {
  kind: 'memory' | 'phase'
  item: StoryEvent | StoryPhase
  sortDate: string
}

type TextSegment = {
  text: string
  match: boolean
}

const query = ref('')
const searchInput = ref<HTMLInputElement | null>(null)
const pendingSelection = ref<Exclude<MobileStorySelection, null> | null>(null)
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

const highlightText = (text: string | null | undefined, term: string): TextSegment[] => {
  if (!text) return []
  if (!term) return [{ text, match: false }]
  const segments: TextSegment[] = []
  const lower = text.toLocaleLowerCase()
  let cursor = 0
  while (cursor < text.length) {
    const idx = lower.indexOf(term, cursor)
    if (idx === -1) {
      segments.push({ text: text.slice(cursor), match: false })
      break
    }
    if (idx > cursor) {
      segments.push({ text: text.slice(cursor, idx), match: false })
    }
    segments.push({ text: text.slice(idx, idx + term.length), match: true })
    cursor = idx + term.length
  }
  return segments
}

const categoryFor = (item: StoryEvent | StoryPhase) => resolveStoryCategory(props.categories, item.categoryId)
const colorFor = (item: StoryEvent | StoryPhase) => `var(--story-phase-${storyCategoryColorKey(props.categories, item.categoryId, item.colorKey)}-500, var(--story-phase-neutral-500))`
const dateFor = (result: SearchResult) => {
  if (result.kind === 'memory') {
    const memory = result.item as StoryEvent
    return formatStoryDate({ date: memory.eventDate, precision: memory.eventDatePrecision })
  }
  const phase = result.item as StoryPhase
  return formatStoryPhaseRangeLabel(phase.startDate, phase.endDate, phase)
}

function selectResult(result: SearchResult) {
  pendingSelection.value = result.kind === 'memory'
    ? { kind: 'memory', item: result.item as StoryEvent }
    : { kind: 'phase', item: result.item as StoryPhase }
  open.value = false
  emit('select', pendingSelection.value)
  pendingSelection.value = null
}

watch(open, isOpen => {
  if (isOpen) {
    nextTick(() => searchInput.value?.focus())
  } else {
    query.value = ''
  }
})
</script>

<template>
  <section v-if="open" class="fixed inset-0 z-[90] flex min-h-dvh w-full min-w-0 max-w-none flex-col bg-[color:var(--mobile-ledger-page)] pb-[var(--native-safe-area-bottom)] text-[color:var(--mobile-ledger-text)]">
    <header class="mobile-secondary-header mobile-secondary-header-inner grid w-full min-w-0 max-w-none grid-cols-[28px_minmax(0,1fr)] items-center gap-x-5">
      <UButton
        icon="i-lucide-arrow-left"
        size="sm"
        color="neutral"
        variant="soft"
        class="mobile-icon-button shrink-0"
        :ui="{ leadingIcon: 'size-[18px]' }"
        aria-label="Back to My Story"
        @click="open = false"
      />
      <div class="flex min-h-[38px] w-full min-w-0 max-w-none flex-1 items-center gap-2 overflow-hidden rounded-xl bg-[color:var(--mobile-ledger-field)] px-3">
        <UIcon v-if="!query" name="i-lucide-search" class="size-4 text-[color:var(--mobile-ledger-muted)]" />
        <input
          ref="searchInput"
          v-model="query"
          type="text"
          autocomplete="off"
          class="min-w-0 flex-1 appearance-none bg-transparent text-[15px] font-medium outline-none placeholder:text-[color:var(--mobile-ledger-faint)]"
          placeholder="Search memories and phases"
        />
        <UButton
          v-if="query"
          icon="i-lucide-circle-x"
          size="xs"
          color="neutral"
          variant="ghost"
          class="size-7 shrink-0 rounded-full text-[color:var(--mobile-ledger-muted)]"
          aria-label="Clear search"
          @click="query = ''"
        />
      </div>
    </header>

    <div class="relative min-h-0 w-full min-w-0 max-w-none flex-1">
      <div class="h-full min-h-0 overscroll-contain overflow-y-auto px-[var(--mobile-page-x)] py-4">
        <div v-if="!normalizedQuery" class="flex min-h-[45vh] flex-col items-center justify-center text-center">
          <div class="flex size-12 items-center justify-center rounded-2xl bg-[var(--app-primary-surface)] text-[var(--app-primary-surface-text)]">
            <UIcon name="i-lucide-search" class="size-5" />
          </div>
          <p class="mt-3 text-sm font-bold text-[color:var(--mobile-ledger-heading)]">Find part of your story</p>
          <p class="mt-1 max-w-56 text-xs leading-relaxed text-[color:var(--mobile-ledger-muted)]">Search titles and descriptions across memories and phases.</p>
        </div>

        <MobileEmptyState v-else-if="!results.length" icon="i-lucide-search-x" title="No matches" description="Try another word or phrase." />

        <div v-else class="w-full min-w-0 max-w-none">
          <p class="mb-2 px-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[color:var(--mobile-ledger-muted)]">
            {{ results.length }} {{ results.length === 1 ? 'result' : 'results' }}
          </p>
          <div class="w-full min-w-0 max-w-none overflow-hidden rounded-md border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] shadow-[var(--mobile-ledger-shadow)]">
            <button
              v-for="result in results"
              :key="`${result.kind}:${result.item.id}`"
              type="button"
              class="block w-full min-w-0 max-w-none border-b border-[color:var(--mobile-ledger-divider)] px-3.5 py-3 text-left last:border-b-0 active:bg-[color:var(--mobile-ledger-field)]"
              @click="selectResult(result)"
            >
              <div class="flex min-w-0 items-center gap-2 leading-none">
                <time class="text-[10px] font-extrabold uppercase tracking-wide text-primary">{{ dateFor(result) }}</time>
                <span class="text-[10px] text-[color:var(--mobile-ledger-divider)]">|</span>
                <span class="text-[10px] font-bold uppercase tracking-wider text-[color:var(--mobile-ledger-muted)]">{{ result.kind === 'memory' ? 'Memory' : 'Phase' }}</span>
                <template v-if="categoryFor(result.item)">
                  <span class="text-[10px] text-[color:var(--mobile-ledger-divider)]">|</span>
                  <span class="inline-flex items-center gap-1.5 text-[11px] font-medium text-[color:var(--mobile-ledger-muted)]">
                    <span class="size-1.5 shrink-0 rounded-full" :style="{ backgroundColor: colorFor(result.item) }" />
                    {{ categoryFor(result.item)?.label }}
                  </span>
                </template>
                <span v-if="result.kind === 'memory' && (result.item as StoryEvent).media?.length" class="inline-flex items-center">
                  <UIcon
                    :name="appIcons.media"
                    class="size-3.5 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                </span>
              </div>

              <h3 class="mt-1 text-pretty font-display text-[15px] font-extrabold leading-snug text-[color:var(--mobile-ledger-heading)]">
                <template v-for="(segment, index) in highlightText(result.item.title, normalizedQuery)" :key="index">
                  <mark v-if="segment.match" class="rounded bg-primary/15 px-0.5 text-inherit">{{ segment.text }}</mark>
                  <template v-else>{{ segment.text }}</template>
                </template>
              </h3>

              <p v-if="result.item.description" class="mt-1 line-clamp-2 text-[13px] leading-[1.45] text-[color:var(--mobile-ledger-text)]">
                <template v-for="(segment, index) in highlightText(result.item.description, normalizedQuery)" :key="index">
                  <mark v-if="segment.match" class="rounded bg-primary/15 px-0.5 text-inherit">{{ segment.text }}</mark>
                  <template v-else>{{ segment.text }}</template>
                </template>
              </p>
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
