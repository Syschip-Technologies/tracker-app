<!--
  Invariants:
  One scroll owner per surface. Scrollbars reserve no gutter and appear only while scrollable content is actively scrolling.
-->
<script setup lang="ts">
defineOptions({ inheritAttrs: false })

withDefaults(defineProps<{
  padded?: boolean
}>(), {
  padded: true
})

</script>

<template>
  <div v-bind="$attrs" class="relative h-full min-h-0">
    <div
      class="mobile-scroll-surface h-full overflow-y-auto overscroll-contain"
      :class="padded ? 'mobile-page' : ''"
    >
      <slot />
    </div>
  </div>
</template>
