<script setup lang="ts">
const props = defineProps<{ years: number[] }>()
const emit = defineEmits<{ select: [year: number] }>()

const track = ref<HTMLElement | null>(null)
const visible = ref(false)
const scrubbing = ref(false)
const activeYear = ref(props.years[0] ?? new Date().getFullYear())
let hideTimer: ReturnType<typeof setTimeout> | null = null
let scrollFrame = 0
let grabOffset = 0

const yearIndex = computed(() => Math.max(0, props.years.indexOf(activeYear.value)))
const thumbRatio = computed(() => props.years.length > 1 ? yearIndex.value / (props.years.length - 1) : 0)
const thumbStyle = computed(() => ({ top: `calc(${thumbRatio.value * 100}% - 22px)` }))
const activeMarkerStyle = computed(() => ({ top: `${thumbRatio.value * 100}%` }))
const markerYears = computed(() => {
  const keep = new Set<number>([props.years[0], props.years.at(-1)].filter((year): year is number => typeof year === 'number'))
  for (const year of props.years) if (year % 10 === 0) keep.add(year)
  return props.years.filter(year => keep.has(year) && year !== activeYear.value && Math.abs(year - activeYear.value) >= 5)
})
const markerStyle = (year: number) => {
  const index = props.years.indexOf(year)
  const ratio = props.years.length > 1 && index >= 0 ? index / (props.years.length - 1) : 0
  return { top: `${ratio * 100}%` }
}

function scheduleHide(delay = 1100) {
  if (hideTimer) clearTimeout(hideTimer)
  hideTimer = setTimeout(() => {
    if (!scrubbing.value) visible.value = false
  }, delay)
}

function updateActiveYear() {
  const anchors = Array.from(document.querySelectorAll<HTMLElement>('[data-story-year]'))
  if (!anchors.length) return
  const referenceY = Math.max(88, window.innerHeight * 0.16)
  const nearest = anchors.reduce((best, element) => (
    Math.abs(element.getBoundingClientRect().top - referenceY) < Math.abs(best.getBoundingClientRect().top - referenceY) ? element : best
  ))
  const year = Number(nearest.dataset.storyYear)
  if (Number.isFinite(year)) activeYear.value = year
}

function handleScroll() {
  if (scrollFrame) return
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0
    const root = document.scrollingElement
    if (!root || root.scrollHeight <= root.clientHeight + 1) return
    updateActiveYear()
    visible.value = true
    if (!scrubbing.value) scheduleHide()
  })
}

function selectFromPointer(clientY: number) {
  const element = track.value
  if (!element || !props.years.length) return
  const bounds = element.getBoundingClientRect()
  const ratio = Math.min(1, Math.max(0, (clientY - grabOffset - bounds.top) / bounds.height))
  const index = Math.round(ratio * Math.max(0, props.years.length - 1))
  const year = props.years[index]
  if (year === undefined || year === activeYear.value) return
  activeYear.value = year
  emit('select', year)
}

function startScrub(event: PointerEvent) {
  const element = event.currentTarget as HTMLElement
  const bounds = element.getBoundingClientRect()
  grabOffset = event.clientY - (bounds.top + bounds.height / 2)
  scrubbing.value = true
  visible.value = true
  if (hideTimer) clearTimeout(hideTimer)
  element.setPointerCapture(event.pointerId)
}

function moveScrub(event: PointerEvent) {
  if (!scrubbing.value) return
  event.preventDefault()
  selectFromPointer(event.clientY)
}

function endScrub(event: PointerEvent) {
  if (!scrubbing.value) return
  scrubbing.value = false
  const element = event.currentTarget as HTMLElement
  if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId)
  scheduleHide(700)
}

function moveByKeyboard(direction: -1 | 1) {
  const next = props.years[Math.min(props.years.length - 1, Math.max(0, yearIndex.value + direction))]
  if (next === undefined || next === activeYear.value) return
  activeYear.value = next
  visible.value = true
  emit('select', next)
  scheduleHide()
}

onMounted(() => window.addEventListener('scroll', handleScroll, { passive: true }))
onBeforeUnmount(() => {
  window.removeEventListener('scroll', handleScroll)
  if (scrollFrame) cancelAnimationFrame(scrollFrame)
  if (hideTimer) clearTimeout(hideTimer)
})
</script>

<template>
  <Transition enter-active-class="transition-opacity duration-150 motion-reduce:duration-0" enter-from-class="opacity-0" leave-active-class="transition-opacity duration-200 motion-reduce:duration-0" leave-to-class="opacity-0">
    <div
      v-if="visible && years.length > 1"
      ref="track"
      class="pointer-events-none fixed bottom-[calc(var(--mobile-tabbar-height)+var(--native-safe-area-bottom)+16px)] right-[10px] top-[calc(var(--native-safe-area-top)+var(--mobile-page-header-height)+16px)] z-40"
      aria-hidden="false"
    >
      <div v-if="scrubbing" class="absolute inset-y-0 right-[21px] w-px bg-[color:var(--mobile-ledger-divider)]" aria-hidden="true" />
      <span
        v-for="year in markerYears"
        v-show="scrubbing"
        :key="year"
        class="absolute right-11 -translate-y-1/2 rounded-full bg-[color:var(--mobile-ledger-card)] px-2 py-1 text-[10px] font-bold tabular-nums text-[color:var(--mobile-ledger-muted)] shadow-sm"
        :style="markerStyle(year)"
      >{{ year }}</span>
      <span v-if="scrubbing" class="absolute right-11 z-10 -translate-y-1/2 rounded-full bg-primary px-2 py-1 text-[10px] font-black tabular-nums text-inverted shadow-sm" :style="activeMarkerStyle">{{ activeYear }}</span>
      <button
        type="button"
        class="pointer-events-auto absolute right-0 grid size-11 touch-none select-none place-items-center rounded-full bg-[color:var(--mobile-ledger-card)] text-[color:var(--mobile-ledger-text)] shadow-md ring-1 ring-[color:var(--mobile-ledger-border)] active:scale-95 motion-reduce:transition-none"
        :class="scrubbing ? 'scale-105 text-primary' : 'transition-[top,transform] duration-100'"
        :style="thumbStyle"
        aria-label="Fast scroll My Story by year"
        @pointerdown="startScrub"
        @pointermove="moveScrub"
        @pointerup="endScrub"
        @pointercancel="endScrub"
        @keydown.up.prevent="moveByKeyboard(-1)"
        @keydown.down.prevent="moveByKeyboard(1)"
      >
        <UIcon name="i-lucide-chevrons-up-down" class="size-4" />
      </button>
    </div>
  </Transition>
</template>
