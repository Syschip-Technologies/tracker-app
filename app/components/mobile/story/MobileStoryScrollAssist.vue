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
const thumbRatio = computed(() => scrubbing.value ? scrubRatio.value : scrollRatio.value)
const elementTop = (ratio: number) => `calc(${ratio * 100}% - ${ratio * thumbSize}px)`
const elementCenter = (ratio: number) => `calc(${thumbSize / 2}px + ${ratio * 100}% - ${ratio * thumbSize}px)`
const thumbStyle = computed(() => ({ top: elementTop(thumbRatio.value) }))
const thumbLabelStyle = computed(() => ({ top: elementCenter(thumbRatio.value) }))
const markerYears = computed(() => {
  const keep = new Set<number>([props.years[0], props.years.at(-1)].filter((year): year is number => typeof year === 'number'))
  for (const year of props.years) if (year % 10 === 0) keep.add(year)
  return props.years.filter(year => keep.has(year))
})
const activeYearIsMarker = computed(() => markerYears.value.includes(activeYear.value))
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
  const styles = getComputedStyle(document.documentElement)
  const tokenPixels = (name: string) => Number.parseFloat(styles.getPropertyValue(name)) || 0
  const contextBottom = document.querySelector<HTMLElement>('[data-mobile-story-phase-context]')?.getBoundingClientRect().bottom ?? 0
  const viewportTop = Math.max(tokenPixels('--native-safe-area-top'), contextBottom) + 8
  const viewportBottom = window.innerHeight
    - tokenPixels('--native-safe-area-bottom')
    - tokenPixels('--mobile-tabbar-height')
  const referenceY = viewportTop + (Math.max(0, viewportBottom - viewportTop) / 2)
  const distance = (element: HTMLElement) => {
    const bounds = element.getBoundingClientRect()
    return Math.abs(bounds.top + bounds.height / 2 - referenceY)
  }
  const nearest = anchors.reduce((best, element) => distance(element) < distance(best) ? element : best)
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
  if (!scrubbing.value) updateActiveYear()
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
  const year = props.years[Math.round(ratio * (props.years.length - 1))]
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
      class="mobile-story-scroll-assist pointer-events-none fixed bottom-[calc(var(--mobile-tabbar-height)+var(--native-safe-area-bottom)+40px)] right-0 top-[calc(var(--native-safe-area-top)+var(--mobile-page-header-height)+40px)] z-40"
      aria-hidden="false"
    >
      <span
        v-for="year in markerYears"
        v-show="scrubbing"
        :key="year"
        class="absolute right-10 -translate-y-1/2 rounded-full px-2.5 py-1 text-[10px] font-extrabold tabular-nums shadow-sm"
        :class="year === activeYear ? 'bg-[color:var(--story-scroll-marker-active)] text-[color:var(--story-scroll-marker-active-text)]' : 'bg-[color:var(--story-scroll-marker)] text-[color:var(--story-scroll-marker-text)]'"
        :style="markerStyle(year)"
      >{{ year }}</span>
      <span
        v-if="scrubbing && !activeYearIsMarker"
        class="absolute right-10 -translate-y-1/2 rounded-full bg-primary px-2.5 py-1 text-[10px] font-extrabold tabular-nums text-[color:var(--ui-primary-foreground)] shadow-sm"
        :style="thumbLabelStyle"
      >{{ activeYear }}</span>
      <button
        type="button"
        class="pointer-events-auto absolute right-[-7px] grid size-11 touch-none select-none place-items-center rounded-full bg-transparent active:scale-95 motion-reduce:transition-none"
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
        <span class="grid size-9 place-items-center rounded-full bg-[color:var(--story-scroll-thumb)] text-[color:var(--story-scroll-thumb-text)] shadow-md">
          <UIcon name="i-lucide-chevrons-up-down" class="size-[18px]" />
        </span>
      </button>
    </div>
  </Transition>
</template>

<style scoped>
.mobile-story-scroll-assist {
  --story-scroll-thumb: color-mix(in srgb, var(--mobile-ledger-heading) 18%, var(--mobile-ledger-card));
  --story-scroll-thumb-text: color-mix(in srgb, var(--mobile-ledger-heading) 78%, var(--mobile-ledger-muted));
  --story-scroll-marker: color-mix(in srgb, var(--mobile-ledger-heading) 10%, var(--mobile-ledger-card));
  --story-scroll-marker-text: color-mix(in srgb, var(--mobile-ledger-heading) 72%, var(--mobile-ledger-muted));
  --story-scroll-marker-active: var(--ui-primary);
  --story-scroll-marker-active-text: var(--ui-primary-foreground);
}
</style>
