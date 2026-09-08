<script setup lang="ts">
const props = defineProps<{ years: number[] }>()
const emit = defineEmits<{ select: [year: number] }>()

const track = ref<HTMLElement | null>(null)
const visible = ref(false)
const scrubbing = ref(false)
const activeYear = ref(props.years[0] ?? new Date().getFullYear())
const scrollRatio = ref(0)
const scrubRatio = ref(0)
let hideTimer: ReturnType<typeof setTimeout> | null = null
let scrollFrame = 0
let grabOffset = 0
const thumbSize = 44

const yearIndex = computed(() => Math.max(0, props.years.indexOf(activeYear.value)))
const yearRatio = computed(() => props.years.length > 1 ? yearIndex.value / (props.years.length - 1) : 0)
const thumbRatio = computed(() => scrubbing.value ? scrubRatio.value : scrollRatio.value)
const elementTop = (ratio: number) => `calc(${ratio * 100}% - ${ratio * thumbSize}px)`
const elementCenter = (ratio: number) => `calc(${thumbSize / 2}px + ${ratio * 100}% - ${ratio * thumbSize}px)`
const thumbStyle = computed(() => ({ top: elementTop(thumbRatio.value) }))
const activeMarkerStyle = computed(() => ({ top: elementCenter(scrubbing.value ? scrubRatio.value : yearRatio.value) }))
const markerYears = computed(() => {
  const keep = new Set<number>([props.years[0], props.years.at(-1)].filter((year): year is number => typeof year === 'number'))
  for (const year of props.years) if (year % 10 === 0) keep.add(year)
  return props.years.filter(year => keep.has(year) && year !== activeYear.value && Math.abs(year - activeYear.value) >= 5)
})
const markerStyle = (year: number) => {
  const index = props.years.indexOf(year)
  const ratio = props.years.length > 1 && index >= 0 ? index / (props.years.length - 1) : 0
  return { top: elementCenter(ratio) }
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

function updateScrollState() {
  const root = document.scrollingElement
  if (!root) return false
  const scrollableDistance = root.scrollHeight - root.clientHeight
  if (scrollableDistance <= 1) {
    visible.value = false
    scrollRatio.value = 0
    return false
  }
  scrollRatio.value = Math.min(1, Math.max(0, root.scrollTop / scrollableDistance))
  updateActiveYear()
  return true
}

function handleScroll() {
  if (scrollFrame) return
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0
    if (!updateScrollState()) return
    visible.value = true
    if (!scrubbing.value) scheduleHide()
  })
}

function selectFromPointer(clientY: number) {
  const element = track.value
  if (!element || !props.years.length) return
  const bounds = element.getBoundingClientRect()
  const travel = Math.max(1, bounds.height - thumbSize)
  const center = clientY - grabOffset
  const ratio = Math.min(1, Math.max(0, (center - bounds.top - thumbSize / 2) / travel))
  scrubRatio.value = ratio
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
  scrubRatio.value = scrollRatio.value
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
  updateScrollState()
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

watch(() => props.years, years => {
  if (!years.includes(activeYear.value)) activeYear.value = years[0] ?? new Date().getFullYear()
})

onMounted(() => {
  updateScrollState()
  window.addEventListener('scroll', handleScroll, { passive: true })
})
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
      class="pointer-events-none fixed bottom-[calc(var(--mobile-tabbar-height)+var(--native-safe-area-bottom)+24px)] right-[10px] top-[calc(var(--native-safe-area-top)+var(--mobile-page-header-height)+24px)] z-40"
      aria-hidden="false"
    >
      <div v-if="scrubbing" class="absolute bottom-[22px] right-[21px] top-[22px] w-px bg-[color:var(--mobile-ledger-muted)] opacity-70" aria-hidden="true" />
      <span
        v-for="year in markerYears"
        v-show="scrubbing"
        :key="year"
        class="absolute right-12 -translate-y-1/2 rounded-full bg-[color:var(--mobile-ledger-heading)] px-2.5 py-1 text-[10px] font-extrabold tabular-nums text-[color:var(--mobile-ledger-card)] shadow-md"
        :style="markerStyle(year)"
      >{{ year }}</span>
      <span v-if="scrubbing" class="absolute right-12 z-10 -translate-y-1/2 rounded-full bg-primary px-2.5 py-1 text-[10px] font-black tabular-nums text-inverted shadow-md" :style="activeMarkerStyle">{{ activeYear }}</span>
      <button
        type="button"
        class="pointer-events-auto absolute right-0 grid size-11 touch-none select-none place-items-center rounded-full bg-[color:var(--mobile-ledger-heading)] text-[color:var(--mobile-ledger-card)] shadow-lg active:scale-95 motion-reduce:transition-none"
        :class="scrubbing ? 'scale-105' : 'transition-[top,transform] duration-100'"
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
