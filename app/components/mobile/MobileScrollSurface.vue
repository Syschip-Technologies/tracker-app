<script setup lang="ts">
defineOptions({ inheritAttrs: false })

withDefaults(defineProps<{
  padded?: boolean
}>(), {
  padded: true
})

const scrollSurface = ref<HTMLElement | null>(null)
</script>

<template>
  <div class="relative h-full min-h-0">
    <div
      ref="scrollSurface"
      v-bind="$attrs"
      class="mobile-scroll-surface h-full overflow-y-auto overscroll-contain"
      :class="padded ? 'mobile-page' : ''"
    >
      <slot />
    </div>
    <MobileTransientScrollbar :scroll-element="scrollSurface" />
  </div>
</template>
