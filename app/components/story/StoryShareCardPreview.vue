<script setup lang="ts">
const host = ref<HTMLElement | null>(null)
const content = ref<HTMLElement | null>(null)
const scale = ref(1)
const height = ref(0)
let observer: ResizeObserver | null = null

function measure() {
  if (!host.value || !content.value) return
  const hostWidth = host.value.clientWidth
  if (hostWidth > 0) {
    scale.value = Math.min(1, hostWidth / 480)
  }
  const contentHeight = content.value.offsetHeight
  if (contentHeight > 0) {
    height.value = Math.ceil(contentHeight * scale.value)
  }
}

onMounted(() => {
  observer = new ResizeObserver(() => {
    measure()
  })
  if (host.value) observer.observe(host.value)
  if (content.value) observer.observe(content.value)
  nextTick(() => {
    measure()
    requestAnimationFrame(measure)
  })
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div ref="host" class="relative flex w-full justify-center overflow-hidden" :style="{ height: height ? `${height}px` : undefined, minHeight: height ? undefined : '10rem' }">
    <div class="relative shrink-0" :style="{ width: `${480 * scale}px`, height: height ? `${height}px` : undefined }">
      <div
        ref="content"
        class="absolute left-0 top-0 w-[480px] origin-top-left"
        :style="{ transform: `scale(${scale})` }"
      >
        <slot />
      </div>
    </div>
  </div>
</template>
