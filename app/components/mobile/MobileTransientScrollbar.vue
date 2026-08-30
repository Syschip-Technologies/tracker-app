<script setup lang="ts">
const visible = ref(false)
const thumbStyle = ref<Record<string, string>>({})
let activeElement: HTMLElement | null = null
let hideTimer: ReturnType<typeof window.setTimeout> | null = null
let measureFrame: number | null = null

function scrollElementFor(target: EventTarget | null) {
  if (target === window || target instanceof Document) {
    return document.scrollingElement instanceof HTMLElement ? document.scrollingElement : null
  }
  return target instanceof HTMLElement ? target : null
}

function measure() {
  measureFrame = null
  const element = activeElement
  if (!element) return

  const scrollRange = element.scrollHeight - element.clientHeight
  if (scrollRange <= 1) {
    visible.value = false
    return
  }

  const rootScroller = element === document.documentElement || element === document.body
  const rect = rootScroller
    ? { top: 0, right: window.innerWidth, bottom: window.innerHeight }
    : element.getBoundingClientRect()
  const viewport = window.visualViewport
  const viewportTop = viewport?.offsetTop ?? 0
  const viewportRight = (viewport?.offsetLeft ?? 0) + (viewport?.width ?? window.innerWidth)
  const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight)
  const trackTop = Math.max(rect.top, viewportTop) + 4
  const trackBottom = Math.min(rect.bottom, viewportBottom) - 4
  const trackHeight = Math.max(0, trackBottom - trackTop)
  if (trackHeight < 24) {
    visible.value = false
    return
  }

  const thumbHeight = Math.max(24, Math.min(trackHeight, trackHeight * element.clientHeight / element.scrollHeight))
  const travel = Math.max(0, trackHeight - thumbHeight)
  const offset = (element.scrollTop / scrollRange) * travel
  thumbStyle.value = {
    top: `${trackTop + offset}px`,
    right: `${Math.max(3, viewportRight - Math.min(rect.right, viewportRight) + 3)}px`,
    height: `${thumbHeight}px`
  }
}

function scheduleMeasure() {
  if (measureFrame !== null) return
  measureFrame = window.requestAnimationFrame(measure)
}

function reveal(element: HTMLElement) {
  activeElement = element
  scheduleMeasure()
  visible.value = true
  if (hideTimer !== null) window.clearTimeout(hideTimer)
  hideTimer = window.setTimeout(() => {
    visible.value = false
    hideTimer = null
  }, 700)
}

function handleScroll(event: Event) {
  const element = scrollElementFor(event.target)
  if (!element || element.scrollHeight - element.clientHeight <= 1) return
  reveal(element)
}

function handleViewportChange() {
  if (visible.value) scheduleMeasure()
}

onMounted(() => {
  window.addEventListener('scroll', handleScroll, { capture: true, passive: true })
  window.addEventListener('resize', handleViewportChange, { passive: true })
  window.visualViewport?.addEventListener('resize', handleViewportChange, { passive: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', handleScroll, true)
  window.removeEventListener('resize', handleViewportChange)
  window.visualViewport?.removeEventListener('resize', handleViewportChange)
  if (hideTimer !== null) window.clearTimeout(hideTimer)
  if (measureFrame !== null) window.cancelAnimationFrame(measureFrame)
})
</script>

<template>
  <div
    v-show="visible"
    class="pointer-events-none fixed z-[140] w-[3px] rounded-full bg-[color-mix(in_srgb,var(--mobile-ledger-muted)_62%,transparent)] opacity-0 transition-opacity duration-150 data-[visible=true]:opacity-100 motion-reduce:transition-none"
    :data-visible="visible"
    :style="thumbStyle"
    aria-hidden="true"
  />
</template>
