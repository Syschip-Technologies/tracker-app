<!--
  Invariants:
  One flow-positioned card per memory/phase. All ribbons share one monotonic date map so boundaries and overlaps stay accurate; dates and duration labels carry exact scale.
  Spacing uses preferred date-anchor distances with measured card heights and a 10px collision floor; elapsed time adds bounded rhythm (cap ordinary empty intervals, no padding after every card). Offscreen active phases stay available as compact context.
  Equal outer gutters; Bootstrap filled carets align to the card anchor, centered in the internal gap. Unused time is a neutral pipe; skipped-year dots share its axis and interrupt only that pipe (rounded ends, clear gaps), never active phases. No ordinary year headings: compact rows only for decade boundaries and one Birth boundary (Birth replaces a same-year decade marker).
  Density persists per account/device. Expanded cards: aspect-aware one-to-three image mosaic, then a three-line description; compact cards keep a neutral Memory/Phase marker. Category accents use Dots/Tint/None with the dot before the title.
  Search is a direct header action that preserves the parent; the icon-and-title trigger opens Life Arc as a focused overlay (not a second timeline). Life/Year/None controls header progress (default None). Only the scroll assist shows position; native scrollbars are suppressed on page scrollers, while dragging shows subdued checkpoints and fills the aligned one.
-->
<script setup lang="ts">
import type { StoryCategory, StoryEvent, StoryPhase } from '~~/lib/domain/story'
import { storyCategoryColorKey } from '~~/lib/domain/story'
import type { StoryCardAccentMode } from '~~/lib/domain/userPreferences'
import type { StoryTimelineDensity, StoryTimelineRow } from '~~/lib/domain/storyMobileTimeline'
import {
  buildMobileStoryTimelineLayout,
  mobileStoryDateAtY,
  MOBILE_STORY_MEMORY_MARKER_SIZE_PX,
  MOBILE_STORY_RIBBON_COLUMN_WIDTH_PX,
  MOBILE_STORY_SPINE_X,
  type MobileStoryPositionedRow
} from '~~/lib/domain/storyMobileRibbons'
import { formatStoryPhaseDurationLabel, hasExactStoryPhaseDuration } from '~/utils/storyPhaseDateDisplay'

const props = defineProps<{
  rows: StoryTimelineRow[]
  phases: StoryPhase[]
  categories: StoryCategory[]
  density: StoryTimelineDensity
  cardAccentMode: StoryCardAccentMode
  birthDate: string
  todayDate: string
  showBirthMarker?: boolean
  example?: boolean
}>()

const emit = defineEmits<{
  memory: [event: StoryEvent]
  phase: [phase: StoryPhase]
  create: [kind: 'memory' | 'phase']
  dismissExample: []
}>()

const rowHeights = shallowRef(new Map<string, number>())
const rowAnchorOffsets = shallowRef(new Map<string, number>())
const rowElements = new Map<string, HTMLElement>()
const root = ref<HTMLElement | null>(null)
const contextStrip = ref<HTMLElement | null>(null)
const contextPhases = shallowRef<StoryPhase[]>([])
let observer: ResizeObserver | null = null
let measurementFrame = 0
let contextFrame = 0
let anchorRevision = 0

const safeColorKey = (value: string | null | undefined) => {
  const family = String(value || 'neutral').toLowerCase().split('-')[0]?.replace(/[^a-z]/g, '') || 'neutral'
  return `var(--story-phase-${family}-500, var(--story-phase-neutral-500))`
}
const itemColor = (item: StoryEvent | StoryPhase) => safeColorKey(storyCategoryColorKey(props.categories, item.categoryId, item.colorKey))
const defaultHeight = (row: StoryTimelineRow) => row.kind === 'chronology-marker'
  ? (row.lanes.length ? 56 : 40)
  : props.density === 'expanded' ? 196 : 68
const effectiveHeights = computed(() => {
  const values = new Map(rowHeights.value)
  props.rows.forEach(row => {
    if (!values.has(row.key)) values.set(row.key, defaultHeight(row))
  })
  return values
})
const layout = computed(() => buildMobileStoryTimelineLayout({
  rows: props.rows,
  rowHeights: effectiveHeights.value,
  rowAnchorOffsets: props.example ? rowAnchorOffsets.value : undefined,
  birthDate: props.birthDate,
  todayDate: props.todayDate
}))
const rowStyle = {
  gridTemplateColumns: `${MOBILE_STORY_RIBBON_COLUMN_WIDTH_PX}px minmax(0, 1fr)`
}
const memoryMarkerStyle = (placement: MobileStoryPositionedRow) => ({
  left: `${MOBILE_STORY_SPINE_X - (MOBILE_STORY_MEMORY_MARKER_SIZE_PX / 2)}px`,
  top: `${placement.cardAnchorY - placement.top - (MOBILE_STORY_MEMORY_MARKER_SIZE_PX / 2)}px`,
  width: `${MOBILE_STORY_MEMORY_MARKER_SIZE_PX}px`,
  height: `${MOBILE_STORY_MEMORY_MARKER_SIZE_PX}px`
})
const contextPhaseDuration = (phase: StoryPhase) => hasExactStoryPhaseDuration(phase)
  ? formatStoryPhaseDurationLabel(phase.startDate, phase.endDate ?? props.todayDate)
  : ''

function visibleAnchor() {
  if (!root.value) return null
  const candidates = [...root.value.querySelectorAll<HTMLElement>('[data-story-row-key]')]
  const element = candidates.find((candidate) => {
    const bounds = candidate.getBoundingClientRect()
    return bounds.bottom > 0 && bounds.top < window.innerHeight
  })
  return element ? { key: element.dataset.storyRowKey ?? '', top: element.getBoundingClientRect().top } : null
}

function applyMeasuredHeights(next: Map<string, number>, anchors: Map<string, number>) {
  if ([...next].every(([key, height]) => Math.abs((rowHeights.value.get(key) ?? 0) - height) < 0.5)
    && anchors.size === rowAnchorOffsets.value.size
    && [...anchors].every(([key, offset]) => Math.abs((rowAnchorOffsets.value.get(key) ?? 0) - offset) < 0.5)) return
  const anchor = visibleAnchor()
  const revision = ++anchorRevision
  rowHeights.value = next
  rowAnchorOffsets.value = anchors
  if (!anchor?.key) return
  nextTick(() => {
    if (revision !== anchorRevision || !root.value) return
    const element = root.value.querySelector<HTMLElement>(`[data-story-row-key="${CSS.escape(anchor.key)}"]`)
    if (element) window.scrollBy({ top: element.getBoundingClientRect().top - anchor.top })
    schedulePhaseContext()
  })
}

function measureRows() {
  measurementFrame = 0
  const retained = new Set(props.rows.map(row => row.key))
  const next = new Map([...rowHeights.value].filter(([key]) => retained.has(key)))
  const anchors = new Map<string, number>()
  rowElements.forEach((element, key) => {
    const bounds = element.getBoundingClientRect()
    if (bounds.height > 0) next.set(key, bounds.height)
    const card = props.example ? element.querySelector('[data-story-example-card]')?.getBoundingClientRect() : null
    if (card?.height) anchors.set(key, card.top - bounds.top + card.height / 2)
  })
  applyMeasuredHeights(next, anchors)
}

function scheduleMeasurement() {
  if (!measurementFrame) measurementFrame = requestAnimationFrame(measureRows)
}

function nativeSafeTop() {
  const value = getComputedStyle(document.documentElement).getPropertyValue('--native-safe-area-top')
  return Number.parseFloat(value) || 0
}

function phaseCardIsVisible(phaseId: string, contentTop: number) {
  const element = rowElements.get(`phase-start:${phaseId}`)
  if (!element) return false
  const bounds = element.getBoundingClientRect()
  return bounds.bottom > contentTop && bounds.top < window.innerHeight
}

function updatePhaseContext() {
  contextFrame = 0
  if (!root.value) return
  const rootBounds = root.value.getBoundingClientRect()
  const viewportTop = nativeSafeTop() + 8
  if (rootBounds.top > viewportTop || rootBounds.bottom <= viewportTop) {
    contextPhases.value = []
    return
  }
  const contentTop = viewportTop + (contextStrip.value?.offsetHeight ?? 0) + 8
  const readingY = contentTop - rootBounds.top
  const dateKey = mobileStoryDateAtY(layout.value, readingY)
  if (!dateKey) {
    contextPhases.value = []
    return
  }
  const nextPhases = props.phases
    .filter(phase => phase.startDate <= dateKey && (phase.endDate ?? props.todayDate) >= dateKey)
    .filter(phase => !phaseCardIsVisible(phase.id, contentTop))
    .sort((left, right) => left.sortOrder - right.sortOrder || left.startDate.localeCompare(right.startDate) || left.title.localeCompare(right.title))
    .slice(0, 3)
  const changed = nextPhases.length !== contextPhases.value.length
    || nextPhases.some((phase, index) => phase.id !== contextPhases.value[index]?.id)
  if (!changed) return
  contextPhases.value = nextPhases
  nextTick(schedulePhaseContext)
}

function schedulePhaseContext() {
  if (!contextFrame) contextFrame = requestAnimationFrame(updatePhaseContext)
}

function setRowElement(key: string, value: Element | null) {
  const previous = rowElements.get(key)
  if (previous && previous !== value) observer?.unobserve(previous)
  if (!(value instanceof HTMLElement)) {
    rowElements.delete(key)
    return
  }
  rowElements.set(key, value)
  observer?.observe(value)
  scheduleMeasurement()
}

onMounted(() => {
  observer = new ResizeObserver(scheduleMeasurement)
  rowElements.forEach(element => observer?.observe(element))
  scheduleMeasurement()
  schedulePhaseContext()
  window.addEventListener('scroll', schedulePhaseContext, { passive: true })
  window.addEventListener('resize', schedulePhaseContext, { passive: true })
})

watch(() => props.density, () => {
  rowHeights.value = new Map()
  nextTick(scheduleMeasurement)
})

watch(() => props.rows.map(row => row.key), (keys) => {
  const retained = new Set(keys)
  rowElements.forEach((element, key) => {
    if (retained.has(key)) return
    observer?.unobserve(element)
    rowElements.delete(key)
  })
  rowHeights.value = new Map([...rowHeights.value].filter(([key]) => retained.has(key)))
  nextTick(schedulePhaseContext)
}, { flush: 'post' })

watch([layout, () => props.phases, () => props.todayDate], () => nextTick(schedulePhaseContext), { flush: 'post' })

onBeforeUnmount(() => {
  observer?.disconnect()
  cancelAnimationFrame(measurementFrame)
  cancelAnimationFrame(contextFrame)
  window.removeEventListener('scroll', schedulePhaseContext)
  window.removeEventListener('resize', schedulePhaseContext)
})
</script>

<template>
  <div ref="root" class="relative pb-24" :style="{ minHeight: `${layout.height}px` }">
    <Transition
      enter-active-class="transition duration-150 motion-reduce:duration-0"
      enter-from-class="-translate-y-1 opacity-0"
      leave-active-class="transition duration-100 motion-reduce:duration-0"
      leave-to-class="-translate-y-1 opacity-0"
    >
      <div
        v-if="contextPhases.length"
        ref="contextStrip"
        data-mobile-story-phase-context
        class="fixed left-[var(--mobile-page-x)] right-[calc(var(--mobile-page-x)+2.5rem)] top-[calc(var(--native-safe-area-top)+8px)] z-10 overflow-hidden rounded-[var(--mobile-surface-radius)] border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] shadow-sm"
        aria-label="Active life phases"
      >
        <button
          v-for="phase in contextPhases"
          :key="phase.id"
          type="button"
          class="flex min-h-10 w-full min-w-0 items-center gap-2.5 border-b border-[color:var(--mobile-ledger-divider)] px-3 py-2 text-left last:border-b-0 active:bg-[color:var(--mobile-press-bg)]"
          @click="emit('phase', phase)"
        >
          <span class="h-5 w-1 shrink-0 rounded-full" :style="{ backgroundColor: itemColor(phase) }" aria-hidden="true" />
          <span class="min-w-0 flex-1 truncate text-[13px] font-bold text-[color:var(--mobile-ledger-heading)]">{{ phase.title }}</span>
          <span v-if="contextPhaseDuration(phase)" class="shrink-0 text-[11px] font-semibold tabular-nums text-[color:var(--mobile-ledger-muted)]">{{ contextPhaseDuration(phase) }}</span>
        </button>
      </div>
    </Transition>

    <MobileStoryRibbons
      :layout="layout"
      :phases="phases"
      :categories="categories"
      :birth-date="birthDate"
      :today-date="todayDate"
    />

    <span
      v-for="anchor in layout.yearAnchors"
      :key="`year-anchor-${anchor.year}`"
      :data-story-year="anchor.year"
      class="pointer-events-none absolute left-0 size-px"
      :style="{ top: `${anchor.y}px` }"
      aria-hidden="true"
    />

    <div
      v-for="placement in layout.rows"
      :key="placement.row.key"
      :style="{ paddingTop: `${placement.spacerBefore}px` }"
    >
      <article
        :ref="element => setRowElement(placement.row.key, element as Element | null)"
        :data-story-row-key="placement.row.key"
        class="grid min-w-0 px-[var(--mobile-page-x)]"
        :style="rowStyle"
      >
        <template v-if="placement.row.kind === 'chronology-marker'">
          <div class="col-span-2 flex min-h-9 min-w-0 items-center py-2">
            <span :style="{ width: `${MOBILE_STORY_SPINE_X}px` }" class="shrink-0" />
            <span class="mx-2 h-px w-4 shrink-0 border-t border-dashed border-[color:var(--story-decade-marker-line)]" aria-hidden="true" />
            <span class="min-w-0 font-display text-[11px] font-bold tracking-[0.08em] text-[color:var(--story-decade-marker-text)]">
              <template v-if="placement.row.marker === 'birth' && showBirthMarker !== false">
                <span class="uppercase">Birth</span> · {{ placement.row.year }}
              </template>
              <template v-else>
                {{ placement.row.year }}<span class="lowercase">s</span>
              </template>
            </span>
          </div>
        </template>

        <template v-else>
          <div class="relative min-h-full" aria-hidden="true">
            <span
              v-if="placement.row.kind === 'memory'"
              class="absolute rounded-full border-2 border-[color:var(--mobile-ledger-page)] ring-1 ring-current"
              :style="{ ...memoryMarkerStyle(placement), color: itemColor(placement.row.event), backgroundColor: itemColor(placement.row.event) }"
            />
          </div>

          <div class="min-w-0">
            <MobileExampleGuide
              v-if="example"
              :label="placement.row.kind === 'memory' ? 'Example memory' : 'Example phase'"
              :action-label="placement.row.kind === 'memory' ? 'Add memory' : 'Add phase'"
              :description="placement.row.kind === 'memory' ? 'A moment on a particular day.' : 'A chapter spanning part of your life.'"
              placement="attached-header"
              dismissible
              dismiss-label="Hide examples"
              @create="emit('create', placement.row.kind === 'memory' ? 'memory' : 'phase')"
              @dismiss="emit('dismissExample')"
            />
            <MobileStoryTimelineCard
              v-if="placement.row.kind === 'memory'"
              kind="memory"
              :item="placement.row.event"
              :density="density"
              :accent-mode="cardAccentMode"
              :accent-color="itemColor(placement.row.event)"
              :today-date="todayDate"
              :data-story-example-card="example ? '' : undefined"
              :class="example ? '!rounded-t-none' : undefined"
              @activate="emit('memory', placement.row.event)"
            />
            <MobileStoryTimelineCard
              v-else
              kind="phase"
              :item="placement.row.phase"
              :density="density"
              :accent-mode="cardAccentMode"
              :accent-color="itemColor(placement.row.phase)"
              :today-date="todayDate"
              :data-story-example-card="example ? '' : undefined"
              :class="example ? '!rounded-t-none' : undefined"
              @activate="emit('phase', placement.row.phase)"
            />
          </div>
        </template>
      </article>
    </div>
  </div>
</template>
