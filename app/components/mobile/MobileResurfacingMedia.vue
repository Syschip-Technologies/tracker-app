<script setup lang="ts">
const props = withDefaults(defineProps<{
  count?: number
  index?: number
  dotsBelow?: boolean
  wide?: boolean
}>(), {
  count: 1,
  index: 0,
  dotsBelow: false,
  wide: false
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
  <div class="mobile-resurfacing-media" :data-dots-below="props.dotsBelow" :data-wide="props.wide">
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

<style scoped>
.mobile-resurfacing-media {
  position: relative;
  overflow: hidden;
  border-radius: 11px;
  aspect-ratio: 4 / 3;
  background: var(--home-panel-elevated-bg);
}

.mobile-resurfacing-viewport {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border-radius: inherit;
  background: inherit;
}

.mobile-resurfacing-strip {
  width: 100%;
  height: 100%;
  display: flex;
  overflow-x: auto;
  overscroll-behavior-x: none;
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
  touch-action: pan-x pan-y;
}

.mobile-resurfacing-strip::-webkit-scrollbar {
  display: none;
}

:deep(.mobile-resurfacing-slide) {
  width: 100%;
  height: 100%;
  flex: 0 0 100%;
  display: grid;
  place-items: center;
  scroll-snap-align: start;
  scroll-snap-stop: always;
  background: color-mix(in srgb, var(--ui-primary) 15%, var(--mobile-ledger-card));
  color: color-mix(in srgb, var(--ui-primary) 55%, transparent);
}

.mobile-resurfacing-counter {
  position: absolute;
  right: 6px;
  bottom: 6px;
  min-height: 18px;
  display: inline-flex;
  align-items: center;
  padding: 3px 7px;
  border-radius: 999px;
  background: rgb(10 15 25 / 0.72);
  font-size: 9px;
  font-weight: 700;
  line-height: 1;
  color: white;
}

.mobile-resurfacing-dots {
  position: absolute;
  inset-inline: 0;
  bottom: 10px;
  display: flex;
  justify-content: center;
  gap: 4px;
  pointer-events: none;
}

.mobile-resurfacing-dot {
  width: 5px;
  height: 5px;
  border-radius: 999px;
  background: rgb(255 255 255 / 0.5);
}

.mobile-resurfacing-dot[data-active="true"] {
  background: white;
}

.mobile-resurfacing-media[data-dots-below="true"] {
  overflow: visible;
  border-radius: 0;
  aspect-ratio: auto;
  background: transparent;
}
.mobile-resurfacing-media[data-dots-below="true"] .mobile-resurfacing-viewport {
  height: auto;
  overflow: hidden;
  border-radius: 10px;
  aspect-ratio: 4 / 3;
  background: var(--mobile-ledger-card);
}
.mobile-resurfacing-media[data-dots-below="true"][data-wide="true"] .mobile-resurfacing-viewport {
  border-radius: 9px;
  aspect-ratio: 16 / 9;
}
.mobile-resurfacing-media[data-dots-below="true"] .mobile-resurfacing-counter {
  right: 6px;
  bottom: 6px;
  min-width: 0;
  min-height: 18px;
  justify-content: center;
  padding: 3px 7px;
  border-radius: 999px;
  background: rgb(8 15 28 / .76);
  font-size: 9px;
  font-weight: 700;
  line-height: 1;
}
.mobile-resurfacing-media[data-dots-below="true"] .mobile-resurfacing-dots {
  position: static;
  margin-top: 8px;
  gap: 5px;
}
.mobile-resurfacing-media[data-dots-below="true"] .mobile-resurfacing-dot {
  background: color-mix(in srgb, var(--mobile-resurface-accent) 24%, var(--mobile-ledger-border));
}
.mobile-resurfacing-media[data-dots-below="true"] .mobile-resurfacing-dot[data-active="true"] {
  background: var(--mobile-resurface-accent);
}
</style>
