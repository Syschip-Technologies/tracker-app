<script setup lang="ts">
const host = ref<HTMLElement | null>(null)
const content = ref<HTMLElement | null>(null)
const scale = ref(1)
const height = ref(0)
let observer: ResizeObserver | null = null

function measure() {
  if (!host.value || !content.value) return
  scale.value = Math.min(1, host.value.clientWidth / 480)
  height.value = Math.ceil(content.value.offsetHeight * scale.value)
}

onMounted(() => {
  observer = new ResizeObserver(measure)
  observer.observe(host.value!)
  observer.observe(content.value!)
  measure()
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div ref="host" class="relative w-full overflow-hidden" :style="{ height: height ? `${height}px` : undefined, minHeight: height ? undefined : '16rem' }">
    <div ref="content" class="absolute left-1/2 top-0 w-[480px] -translate-x-1/2 origin-top" :style="{ transform: `translateX(-50%) scale(${scale})` }">
      <slot />
    </div>
  </div>
</template>
