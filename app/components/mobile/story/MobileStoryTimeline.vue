<script setup lang="ts">
import type { StoryCategory, StoryEvent, StoryPhase } from '~~/lib/domain/story'
import { storyCategoryColorKey } from '~~/lib/domain/story'
import type { StoryCardAccentMode } from '~~/lib/domain/userPreferences'
import type { StoryTimelineDensity, StoryTimelineRow } from '~~/lib/domain/storyMobileTimeline'
import {
  buildMobileStoryTimelineLayout,
  MOBILE_STORY_CARD_ANCHOR_Y_PX,
  MOBILE_STORY_MEMORY_MARKER_SIZE_PX,
  MOBILE_STORY_RIBBON_COLUMN_WIDTH_PX,
  MOBILE_STORY_SPINE_X
} from '~~/lib/domain/storyMobileRibbons'

const props = defineProps<{
  rows: StoryTimelineRow[]
  phases: StoryPhase[]
  categories: StoryCategory[]
  density: StoryTimelineDensity
  cardAccentMode: StoryCardAccentMode
  birthDate: string
  todayDate: string
}>()

const emit = defineEmits<{
  memory: [event: StoryEvent]
  phase: [phase: StoryPhase]
}>()

const rowHeights = shallowRef(new Map<string, number>())
const rowElements = new Map<string, HTMLElement>()
const root = ref<HTMLElement | null>(null)
const viewportHeight = ref(720)
let observer: ResizeObserver | null = null
let measurementFrame = 0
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
  phases: props.phases,
  rowHeights: effectiveHeights.value,
  birthDate: props.birthDate,
  todayDate: props.todayDate,
  viewportHeight: viewportHeight.value
}))
const rowStyle = {
  gridTemplateColumns: `${MOBILE_STORY_RIBBON_COLUMN_WIDTH_PX}px minmax(0, 1fr)`
}
const memoryMarkerStyle = {
  left: `${MOBILE_STORY_SPINE_X - (MOBILE_STORY_MEMORY_MARKER_SIZE_PX / 2)}px`,
  top: `${MOBILE_STORY_CARD_ANCHOR_Y_PX - (MOBILE_STORY_MEMORY_MARKER_SIZE_PX / 2)}px`,
  width: `${MOBILE_STORY_MEMORY_MARKER_SIZE_PX}px`,
  height: `${MOBILE_STORY_MEMORY_MARKER_SIZE_PX}px`
}

function updateViewportHeight() {
  viewportHeight.value = Math.max(320, window.innerHeight)
}

function visibleAnchor() {
  if (!root.value) return null
  const candidates = [...root.value.querySelectorAll<HTMLElement>('[data-story-row-key]')]
  const element = candidates.find((candidate) => {
    const bounds = candidate.getBoundingClientRect()
    return bounds.bottom > 0 && bounds.top < window.innerHeight
  })
  return element ? { key: element.dataset.storyRowKey ?? '', top: element.getBoundingClientRect().top } : null
}

function applyMeasuredHeights(next: Map<string, number>) {
  if ([...next].every(([key, height]) => Math.abs((rowHeights.value.get(key) ?? 0) - height) < 0.5)) return
  const anchor = visibleAnchor()
  const revision = ++anchorRevision
  rowHeights.value = next
  if (!anchor?.key) return
  nextTick(() => {
    if (revision !== anchorRevision || !root.value) return
    const element = root.value.querySelector<HTMLElement>(`[data-story-row-key="${CSS.escape(anchor.key)}"]`)
    if (element) window.scrollBy({ top: element.getBoundingClientRect().top - anchor.top })
  })
}

function measureRows() {
  measurementFrame = 0
  const retained = new Set(props.rows.map(row => row.key))
  const next = new Map([...rowHeights.value].filter(([key]) => retained.has(key)))
  rowElements.forEach((element, key) => {
    const height = element.getBoundingClientRect().height
    if (height > 0) next.set(key, height)
  })
  applyMeasuredHeights(next)
}

function scheduleMeasurement() {
  if (!measurementFrame) measurementFrame = requestAnimationFrame(measureRows)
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
  updateViewportHeight()
  window.addEventListener('resize', updateViewportHeight, { passive: true })
  observer = new ResizeObserver(scheduleMeasurement)
  rowElements.forEach(element => observer?.observe(element))
  scheduleMeasurement()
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
}, { flush: 'post' })

onBeforeUnmount(() => {
  observer?.disconnect()
  cancelAnimationFrame(measurementFrame)
  window.removeEventListener('resize', updateViewportHeight)
})
</script>

<template>
  <div ref="root" class="relative pb-24" :style="{ minHeight: `${layout.height}px` }">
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
              <template v-if="placement.row.marker === 'birth'">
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
              :style="{ ...memoryMarkerStyle, color: itemColor(placement.row.event), backgroundColor: itemColor(placement.row.event) }"
            />
          </div>

          <MobileStoryTimelineCard
            v-if="placement.row.kind === 'memory'"
            kind="memory"
            :item="placement.row.event"
            :density="density"
            :accent-mode="cardAccentMode"
            :accent-color="itemColor(placement.row.event)"
            :today-date="todayDate"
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
            @activate="emit('phase', placement.row.phase)"
          />
        </template>
      </article>
    </div>
  </div>
</template>
