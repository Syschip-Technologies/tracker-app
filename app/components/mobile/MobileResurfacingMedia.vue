<script setup lang="ts">
const props = withDefaults(defineProps<{
  count?: number
}>(), {
  count: 1
})

const activeIndex = ref(0)

const handleScroll = (event: Event) => {
  const element = event.currentTarget as HTMLElement
  if (!element.clientWidth) return
  activeIndex.value = Math.min(props.count - 1, Math.max(0, Math.round(element.scrollLeft / element.clientWidth)))
}
</script>

<template>
  <div class="mobile-resurfacing-media">
    <div class="mobile-resurfacing-strip" @scroll.passive="handleScroll">
      <slot />
    </div>
    <div v-if="props.count > 1" class="mobile-resurfacing-dots" aria-hidden="true">
      <span v-for="index in props.count" :key="index" class="mobile-resurfacing-dot" :data-active="activeIndex === index - 1" />
    </div>
    <span class="mobile-resurfacing-counter">{{ activeIndex + 1 }} / {{ props.count }}</span>
  </div>
</template>
