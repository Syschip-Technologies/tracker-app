<script setup lang="ts">
import type { StoryCategory, StoryPhase } from '~~/lib/domain/story'
import { storyCategoryColorKey } from '~~/lib/domain/story'
import {
  buildMobileStoryRibbons,
  MOBILE_STORY_CONNECTOR_SIZE_PX,
  MOBILE_STORY_RIBBON_BAND_THICKNESS_PX,
  MOBILE_STORY_RIBBON_COLUMN_WIDTH_PX as cardEdgeX,
  MOBILE_STORY_RIBBON_SCALE as scale,
  MOBILE_STORY_SPINE_X as spineX,
  MOBILE_STORY_YEAR_DOT_RADIUS_PX,
  type MobileStoryTimelineLayout
} from '~~/lib/domain/storyMobileRibbons'

const props = defineProps<{
  layout: MobileStoryTimelineLayout
  phases: StoryPhase[]
  categories: StoryCategory[]
  birthDate: string
  todayDate: string
}>()

const svg = ref<SVGSVGElement | null>(null)
const maskId = useId()
const routed = computed(() => buildMobileStoryRibbons(
  props.layout,
  props.phases.map(phase => ({ ...phase, colorKey: storyCategoryColorKey(props.categories, phase.categoryId, phase.colorKey) })),
  props.birthDate,
  props.todayDate
))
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
const connectors = shallowRef<Array<{
  key: string
  x: number
  y: number
  icon: string
  color: string
  path: string | null
}>>([])
let frame = 0
let disposed = false

function phaseContextAtY(phaseId: string, y: number) {
  if (!svg.value) return null
  const targetY = y / scale
  const paths = [...svg.value.querySelectorAll<SVGPathElement>('[data-phase-path]')]
    .filter(path => path.dataset.phasePath === phaseId)
  let nearest: { x: number, distance: number } | null = null
  for (const path of paths) {
    let start = 0
    let end = path.getTotalLength()
    // Ribbon centerlines run monotonically down the timeline, including lane transitions.
    while (end - start > 0.1) {
      const middle = (start + end) / 2
      if (path.getPointAtLength(middle).y < targetY) start = middle
      else end = middle
    }
    const point = path.getPointAtLength((start + end) / 2)
    const distance = Math.abs(point.y - targetY)
    if (!nearest || distance < nearest.distance) nearest = { x: point.x * scale, distance }
  }
  return nearest ? { x: nearest.x, color: color(phaseId) } : null
}

defineExpose({ phaseContextAtY })

function measureConnectors() {
  frame = 0
  if (disposed || !svg.value) return
  const paths = [...svg.value.querySelectorAll<SVGPathElement>('[data-phase-path]')]
  connectors.value = props.layout.rows.flatMap((placement) => {
    const { row, dateY, cardAnchorY } = placement
    if (row.kind !== 'memory' && row.kind !== 'phase-start') return []
    let x = spineX
    let tone = row.kind === 'memory'
      ? categoryColor(row.event.categoryId, row.event.colorKey)
      : color(row.phase.id)
    if (row.kind === 'phase-start') {
      const target = paths
        .filter(path => path.dataset.phasePath === row.phase.id)
        .flatMap(path => {
          const length = path.getTotalLength()
          return Array.from({ length: 33 }, (_, index) => path.getPointAtLength((length * index) / 32))
        })
        .sort((left, right) => Math.abs((left.y * scale) - dateY) - Math.abs((right.y * scale) - dateY))[0]
      if (target) x = target.x * scale
      tone = color(row.phase.id)
    }
    const ribbonEdgeX = x <= cardEdgeX ? x + ribbonHalfWidth : x - ribbonHalfWidth
    const caretX = (ribbonEdgeX + cardEdgeX) / 2
    const pathEndX = Math.max(ribbonEdgeX, caretX - (MOBILE_STORY_CONNECTOR_SIZE_PX / 2) - 1)
    const displaced = Math.abs(cardAnchorY - dateY) > 1
    return [{
      key: row.key,
      color: tone,
      x: caretX,
      y: cardAnchorY,
      icon: ribbonEdgeX <= cardEdgeX ? 'i-bi-caret-left-fill' : 'i-bi-caret-right-fill',
      path: displaced ? `M ${ribbonEdgeX} ${dateY} L ${ribbonEdgeX} ${cardAnchorY} L ${pathEndX} ${cardAnchorY}` : null
    }]
  })
}

function scheduleConnectors() {
  if (frame || disposed) return
  frame = requestAnimationFrame(measureConnectors)
}

onMounted(() => {
  nextTick(scheduleConnectors)
})
watch([routed, () => props.layout.rows, () => props.categories], () => nextTick(scheduleConnectors), { flush: 'post' })
onBeforeUnmount(() => {
  disposed = true
  cancelAnimationFrame(frame)
})
</script>

<template>
  <svg
    ref="svg"
    aria-hidden="true"
    class="pointer-events-none absolute top-0 z-0 overflow-visible"
    :style="{ left: 'var(--mobile-page-x)' }"
    :width="cardEdgeX"
    :height="layout.height"
  >
    <defs>
      <linearGradient v-for="path in routed.model.fillPaths.filter(path => path.gradient)" :id="`${maskId}-${path.id}`" :key="path.id" gradientUnits="userSpaceOnUse" :x1="path.gradient!.x1" :y1="path.gradient!.y1" :x2="path.gradient!.x2" :y2="path.gradient!.y2">
        <stop offset="0%" :stop-color="color(path.phaseId)" :stop-opacity="path.gradient!.startOpacity" />
        <stop offset="100%" :stop-color="color(path.phaseId)" :stop-opacity="path.gradient!.endOpacity" />
      </linearGradient>
    </defs>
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
    <path
      v-for="connector in connectors.filter(item => item.path)"
      :key="`path-${connector.key}`"
      :d="connector.path!"
      fill="none"
      :stroke="connector.color"
      stroke-width="1"
      stroke-linecap="round"
      stroke-linejoin="round"
      opacity="0.42"
    />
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
