<!--
  Invariants:
  One scroll owner per surface. inheritAttrs is false: caller attrs/classes land on the outer wrapper, not the scroller.
  Scrollbars reserve no gutter and show only while actively scrolling (main.css transient-scrollbar rules driven by plugins/transient-scrollbars.client.ts).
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
