<script setup lang="ts">
const props = withDefaults(defineProps<{
  count?: number
  index?: number
  dotsBelow?: boolean
}>(), {
  count: 1,
  index: 0,
  dotsBelow: false
})

const emit = defineEmits<{
  'update:index': [value: number]
}>()

const activeIndex = computed(() => Math.min(Math.max(props.count - 1, 0), Math.max(0, props.index)))

const handleScroll = (event: Event) => {
  const element = event.currentTarget as HTMLElement
  const slides = Array.from(element.children) as HTMLElement[]
  if (!slides.length) return

  const nextIndex = slides.reduce((closestIndex, slide, index) => {
    const currentDistance = Math.abs(slides[closestIndex]!.offsetLeft - element.scrollLeft)
    const nextDistance = Math.abs(slide.offsetLeft - element.scrollLeft)
    return nextDistance < currentDistance ? index : closestIndex
  }, 0)

  if (nextIndex !== activeIndex.value) emit('update:index', nextIndex)
}
</script>

<template>
  <div class="mobile-resurfacing-media" :data-dots-below="props.dotsBelow">
    <div class="mobile-resurfacing-viewport">
      <div class="mobile-resurfacing-strip" @scroll.passive="handleScroll">
        <slot />
      </div>
      <span v-if="props.count > 1" class="mobile-resurfacing-counter">{{ activeIndex + 1 }} / {{ props.count }}</span>
    </div>
    <div v-if="props.count > 1" class="mobile-resurfacing-dots" aria-hidden="true">
      <span v-for="index in props.count" :key="index" class="mobile-resurfacing-dot" :data-active="activeIndex === index - 1" />
    </div>
  </div>
</template>
