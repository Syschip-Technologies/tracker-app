<script setup lang="ts">
const props = defineProps<{
  scrollElement: HTMLElement | null
}>()

const visible = ref(false)
const overflowing = ref(false)
const thumbStyle = ref({ height: '0px', transform: 'translateY(0)' })
let hideTimer: ReturnType<typeof setTimeout> | null = null
let resizeObserver: ResizeObserver | null = null
let mutationObserver: MutationObserver | null = null
let boundElement: HTMLElement | null = null
let measureFrame: number | null = null

function measure() {
  const element = boundElement
  if (!element) {
    overflowing.value = false
    thumbStyle.value = { height: '0px', transform: 'translateY(0)' }
    return
  }

  const scrollRange = element.scrollHeight - element.clientHeight
  overflowing.value = scrollRange > 1
  if (!overflowing.value) {
    visible.value = false
    return
  }

  const trackHeight = Math.max(0, element.clientHeight - 8)
  const thumbHeight = Math.max(24, Math.min(trackHeight, trackHeight * element.clientHeight / element.scrollHeight))
  const travel = Math.max(0, trackHeight - thumbHeight)
  const offset = scrollRange > 0 ? (element.scrollTop / scrollRange) * travel : 0
  thumbStyle.value = {
    height: `${thumbHeight}px`,
    transform: `translateY(${offset + 4}px)`
  }
}

function reveal() {
  if (!overflowing.value) return
  visible.value = true
  if (hideTimer) clearTimeout(hideTimer)
  hideTimer = setTimeout(() => {
    visible.value = false
    hideTimer = null
  }, 650)
}

function handleScroll() {
  scheduleMeasure()
  reveal()
}

function scheduleMeasure() {
  if (measureFrame !== null) return
  measureFrame = requestAnimationFrame(() => {
    measureFrame = null
    measure()
  })
}

function unbind() {
  if (boundElement) boundElement.removeEventListener('scroll', handleScroll)
  if (hideTimer) {
    clearTimeout(hideTimer)
    hideTimer = null
  }
  if (measureFrame !== null) {
    cancelAnimationFrame(measureFrame)
    measureFrame = null
  }
  resizeObserver?.disconnect()
  mutationObserver?.disconnect()
  resizeObserver = null
  mutationObserver = null
  boundElement = null
  overflowing.value = false
  visible.value = false
  thumbStyle.value = { height: '0px', transform: 'translateY(0)' }
}

function bind() {
  unbind()
  boundElement = props.scrollElement
  if (!boundElement) return
  boundElement.addEventListener('scroll', handleScroll, { passive: true })
  resizeObserver = new ResizeObserver(scheduleMeasure)
  resizeObserver.observe(boundElement)
  mutationObserver = new MutationObserver(scheduleMeasure)
  mutationObserver.observe(boundElement, { childList: true, subtree: true, characterData: true })
  measure()
}

watch(() => props.scrollElement, bind, { flush: 'post' })
onMounted(bind)
onBeforeUnmount(unbind)
</script>

<template>
  <div
    v-if="overflowing"
    class="mobile-transient-scrollbar"
    :data-visible="visible"
    aria-hidden="true"
  >
    <span :style="thumbStyle" />
  </div>
</template>
