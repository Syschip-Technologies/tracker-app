<script setup lang="ts">
const root = ref<HTMLElement | null>(null)
let frame = 0
let observer: ResizeObserver | null = null
let appliedKey = ''

function hugToLongestLine() {
  const cluster = root.value
  if (!cluster) {
    return
  }

  const text = cluster.querySelector<HTMLElement>('.mobile-settings-label-with-info__text')
  const icon = cluster.querySelector<HTMLElement>('.mobile-settings-info-button')
  if (!text) {
    return
  }

  const parentWidth = cluster.parentElement?.clientWidth ?? 0
  const key = `${parentWidth}|${text.textContent ?? ''}|${Boolean(icon)}`
  if (key === appliedKey && text.style.width) {
    return
  }

  text.style.width = ''
  if (!icon) {
    cluster.classList.remove('is-measuring')
    appliedKey = key
    return
  }

  cluster.classList.add('is-measuring')
  const copy = text.querySelector('span') ?? text
  const rects = Array.from(copy.getClientRects()).filter(rect => rect.width > 0.5 && rect.height > 0.5)

  if (!rects.length) {
    cluster.classList.remove('is-measuring')
    return
  }

  const longest = Math.ceil(Math.max(...rects.map(rect => rect.width)))
  text.style.width = `${longest}px`
  cluster.classList.remove('is-measuring')
  appliedKey = key
}

function scheduleHug() {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(() => {
    hugToLongestLine()
  })
}

onMounted(() => {
  scheduleHug()
  observer = new ResizeObserver(scheduleHug)
  const parent = root.value?.parentElement
  if (parent) {
    observer.observe(parent)
  }
  void document.fonts?.ready.then(scheduleHug)
})

onUpdated(scheduleHug)

onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  observer?.disconnect()
})
</script>

<template>
  <div ref="root" class="mobile-settings-label-with-info">
    <slot />
  </div>
</template>
