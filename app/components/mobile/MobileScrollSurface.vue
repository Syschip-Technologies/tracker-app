<script setup lang="ts">
defineOptions({ inheritAttrs: false })

withDefaults(defineProps<{
  padded?: boolean
}>(), {
  padded: true
})

</script>

<template>
  <div class="relative h-full min-h-0">
    <div
      v-bind="$attrs"
      class="mobile-scroll-surface h-full overflow-y-auto overscroll-contain"
      :class="padded ? 'mobile-page' : ''"
    >
      <slot />
    </div>
  </div>
</template>
