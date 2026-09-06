<script setup lang="ts">
import type { StoryPhase, StoryCategory } from '~~/lib/domain/story'
import { storyCategoryColorKey } from '~~/lib/domain/story'
import type { StoryTimelineRow } from '~~/lib/domain/storyMobileTimeline'
import { buildMobileStoryRibbons, MOBILE_STORY_RIBBON_SCALE as scale, MOBILE_STORY_SPINE_X as spineX, type MeasuredStoryRow } from '~~/lib/domain/storyMobileRibbons'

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
const connectors = shallowRef<{ key: string; d: string; color: string; y: number }[]>([])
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
    if (row.kind !== 'memory' && row.kind !== 'phase-start' && row.kind !== 'phase-end') return []
    const y = top + 20
    let x = spineX
    let targetY = y
    let tone = 'var(--mobile-ledger-divider)'
    if (row.kind !== 'memory') {
      const points = paths.filter(path => path.dataset.phasePath === row.phase.id).flatMap(path => [path.getPointAtLength(0), path.getPointAtLength(path.getTotalLength())])
      const target = points.sort((a, b) => row.kind === 'phase-start' ? b.y - a.y : a.y - b.y)[0]
      if (target) { x = target.x * scale; targetY = target.y * scale }
      tone = color(row.phase.id)
    }
    return [{ key: row.key, y, color: tone, d: `M ${x} ${targetY} C 40 ${targetY}, 40 ${y}, 52 ${y}` }]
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
  <svg ref="svg" aria-hidden="true" class="pointer-events-none absolute top-0 z-0 overflow-hidden" :style="{ left: 'var(--mobile-page-x)' }" width="52" :height="height">
    <defs>
      <linearGradient v-for="path in routed.model.fillPaths.filter(path => path.gradient)" :id="`${maskId}-${path.id}`" :key="path.id" gradientUnits="userSpaceOnUse" :x1="path.gradient!.x1" :y1="path.gradient!.y1" :x2="path.gradient!.x2" :y2="path.gradient!.y2">
        <stop offset="0%" :stop-color="color(path.phaseId)" :stop-opacity="path.gradient!.startOpacity" />
        <stop offset="100%" :stop-color="color(path.phaseId)" :stop-opacity="path.gradient!.endOpacity" />
      </linearGradient>
      <mask :id="maskId" maskUnits="userSpaceOnUse" x="0" y="0" width="52" :height="height">
        <rect width="52" :height="height" fill="white" />
        <path v-for="y in routed.breaks" :key="y" :d="`M 0 ${y - 3} L 52 ${y + 3} M 0 ${y + 3} L 52 ${y + 9}`" stroke="black" stroke-width="3" />
      </mask>
    </defs>
    <g :mask="`url(#${maskId})`">
      <path :d="`M ${spineX} 12 V ${Math.max(12, height - 96)}`" stroke="var(--mobile-ledger-divider)" fill="none" />
      <g :transform="`scale(${scale})`">
        <path v-for="path in routed.model.fillPaths" :key="path.id" :d="path.d" :fill="path.render === 'fill' ? (path.gradient ? `url(#${maskId}-${path.id})` : color(path.phaseId)) : 'none'" :stroke="path.render === 'stroke' ? (path.gradient ? `url(#${maskId}-${path.id})` : color(path.phaseId)) : 'none'" :stroke-width="path.strokeWidth" :stroke-linecap="path.linecap" :stroke-linejoin="path.linejoin" :opacity="path.fillOpacity ?? 1" />
        <path v-for="path in routed.model.hitPaths" :key="`measure-${path.id}`" :data-phase-path="path.phaseId" :d="path.d" fill="none" stroke="none" />
      </g>
      <path v-for="connector in connectors" :key="connector.key" :d="connector.d" :stroke="connector.color" stroke-width="1" fill="none" />
    </g>
  </svg>
</template>
