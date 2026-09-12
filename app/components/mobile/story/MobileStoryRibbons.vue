<script setup lang="ts">
import type { StoryPhase, StoryCategory } from '~~/lib/domain/story'
import { storyCategoryColorKey } from '~~/lib/domain/story'
import type { StoryTimelineRow } from '~~/lib/domain/storyMobileTimeline'
import {
  buildMobileStoryRibbons,
  MOBILE_STORY_CARD_ANCHOR_Y_PX,
  MOBILE_STORY_CONNECTOR_SIZE_PX,
  MOBILE_STORY_RIBBON_BAND_THICKNESS_PX,
  MOBILE_STORY_RIBBON_COLUMN_WIDTH_PX as cardEdgeX,
  MOBILE_STORY_RIBBON_SCALE as scale,
  MOBILE_STORY_SPINE_X as spineX,
  MOBILE_STORY_YEAR_DOT_RADIUS_PX,
  type MeasuredStoryRow
} from '~~/lib/domain/storyMobileRibbons'

const props = defineProps<{ rows: StoryTimelineRow[]; phases: StoryPhase[]; categories: StoryCategory[]; birthDate: string; todayDate: string }>()
const svg = ref<SVGSVGElement | null>(null)
const measured = shallowRef<MeasuredStoryRow[]>([])
const height = ref(0)
const maskId = useId()
const routed = computed(() => buildMobileStoryRibbons(measured.value, props.phases.map(phase => ({ ...phase, colorKey: storyCategoryColorKey(props.categories, phase.categoryId, phase.colorKey) })), props.birthDate, props.todayDate))
const color = (id: string) => {
  const key = routed.value.model.phaseDisplayColorKeyById[id]
  return !key || key === 'default-time' ? 'var(--mobile-ledger-divider)' : `var(--story-phase-${key}, var(--story-phase-neutral-500))`
}
const categoryColor = (categoryId: string | null | undefined, fallbackColorKey: string | null | undefined) => {
  const key = storyCategoryColorKey(props.categories, categoryId, fallbackColorKey)
  const token = /-\d+$/.test(key) ? key : `${key}-500`
  return `var(--story-phase-${token}, var(--story-phase-neutral-500))`
}
const ribbonHalfWidth = MOBILE_STORY_RIBBON_BAND_THICKNESS_PX / 2
const connectors = shallowRef<{ key: string; x: number; y: number; icon: string; color: string }[]>([])
let observer: ResizeObserver | undefined
let frame = 0
let disposed = false

async function measure() {
  frame = 0
  const root = svg.value?.parentElement
  if (!root) return
  const bounds = root.getBoundingClientRect()
  const byKey = new Map(props.rows.map(row => [row.key, row]))
  const next: MeasuredStoryRow[] = []
  root.querySelectorAll<HTMLElement>('[data-story-row-key]').forEach(element => {
    const row = byKey.get(element.dataset.storyRowKey || '')
    if (!row) return
    const rect = element.getBoundingClientRect()
    next.push({ row, top: rect.top - bounds.top, height: rect.height })
  })
  measured.value = next
  height.value = root.clientHeight
  await nextTick()
  if (disposed || !svg.value) return
  const paths = [...svg.value.querySelectorAll<SVGPathElement>('[data-phase-path]')]
  connectors.value = next.flatMap(({ row, top }) => {
    if (row.kind !== 'memory' && row.kind !== 'phase-start') return []
    const cardY = top + MOBILE_STORY_CARD_ANCHOR_Y_PX
    let x = spineX
    let tone = row.kind === 'memory'
      ? categoryColor(row.event.categoryId, row.event.colorKey)
      : color(row.phase.id)
    if (row.kind !== 'memory') {
      const target = paths
        .filter(path => path.dataset.phasePath === row.phase.id)
        .flatMap((path) => {
          const length = path.getTotalLength()
          return Array.from({ length: 33 }, (_, index) => path.getPointAtLength((length * index) / 32))
        })
        .sort((left, right) => Math.abs((left.y * scale) - cardY) - Math.abs((right.y * scale) - cardY))[0]
      if (target) x = target.x * scale
      tone = color(row.phase.id)
    }
    const ribbonEdgeX = x <= cardEdgeX ? x + ribbonHalfWidth : x - ribbonHalfWidth
    return [{
      key: row.key,
      color: tone,
      x: (ribbonEdgeX + cardEdgeX) / 2,
      y: cardY,
      icon: ribbonEdgeX <= cardEdgeX ? 'i-bi-caret-left-fill' : 'i-bi-caret-right-fill'
    }]
  })
}
function schedule() {
  if (!frame && !disposed) frame = requestAnimationFrame(measure)
}
function observeRows() {
  observer?.disconnect()
  const root = svg.value?.parentElement
  if (!root) return
  observer?.observe(root)
  root.querySelectorAll('[data-story-row-key]').forEach(row => observer?.observe(row))
  schedule()
}
onMounted(() => {
  observer = new ResizeObserver(schedule)
  observeRows()
})
watch(() => [props.rows, props.phases, props.categories, props.birthDate, props.todayDate], () => {
  if (svg.value) observeRows()
}, { flush: 'post' })
onBeforeUnmount(() => { disposed = true; observer?.disconnect(); cancelAnimationFrame(frame) })
</script>

<template>
  <svg ref="svg" aria-hidden="true" class="pointer-events-none absolute top-0 z-0 overflow-hidden" :style="{ left: 'var(--mobile-page-x)' }" :width="cardEdgeX" :height="height">
    <defs>
      <linearGradient v-for="path in routed.model.fillPaths.filter(path => path.gradient)" :id="`${maskId}-${path.id}`" :key="path.id" gradientUnits="userSpaceOnUse" :x1="path.gradient!.x1" :y1="path.gradient!.y1" :x2="path.gradient!.x2" :y2="path.gradient!.y2">
        <stop offset="0%" :stop-color="color(path.phaseId)" :stop-opacity="path.gradient!.startOpacity" />
        <stop offset="100%" :stop-color="color(path.phaseId)" :stop-opacity="path.gradient!.endOpacity" />
      </linearGradient>
    </defs>
    <g>
      <g :transform="`scale(${scale})`">
        <path v-for="path in routed.model.fillPaths" :key="path.id" :d="path.d" :fill="path.render === 'fill' ? (path.gradient ? `url(#${maskId}-${path.id})` : color(path.phaseId)) : 'none'" :stroke="path.render === 'stroke' ? (path.gradient ? `url(#${maskId}-${path.id})` : color(path.phaseId)) : 'none'" :stroke-width="path.strokeWidth" :stroke-linecap="path.linecap" :stroke-linejoin="path.linejoin" :opacity="path.fillOpacity ?? 1" />
        <path v-for="path in routed.model.hitPaths" :key="`measure-${path.id}`" :data-phase-path="path.phaseId" :d="path.d" fill="none" stroke="none" />
      </g>
      <circle
        v-for="yearBreak in routed.breaks"
        :key="yearBreak.year"
        :cx="spineX"
        :cy="yearBreak.y"
        :r="MOBILE_STORY_YEAR_DOT_RADIUS_PX"
        fill="var(--mobile-ledger-muted)"
        opacity="0.55"
      />
    </g>
  </svg>
  <UIcon
    v-for="connector in connectors"
    :key="connector.key"
    :name="connector.icon"
    class="pointer-events-none absolute z-0 -translate-x-1/2 -translate-y-1/2 opacity-80"
    :style="{ left: `calc(var(--mobile-page-x) + ${connector.x}px)`, top: `${connector.y}px`, width: `${MOBILE_STORY_CONNECTOR_SIZE_PX}px`, height: `${MOBILE_STORY_CONNECTOR_SIZE_PX}px`, color: connector.color }"
    aria-hidden="true"
  />
</template>
