<script setup lang="ts">
withDefaults(defineProps<{
  padded?: boolean
}>(), {
  padded: true
})
</script>

<template>
  <div
    class="mobile-scroll-surface h-full overflow-y-auto overscroll-contain"
    :class="padded ? 'mobile-page' : ''"
  >
    <slot />
  </div>
</template>
