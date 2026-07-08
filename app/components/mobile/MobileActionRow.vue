<script setup lang="ts">
withDefaults(defineProps<{
  align?: 'start' | 'between' | 'end'
}>(), {
  align: 'between'
})
</script>

<template>
  <div
    class="flex min-h-11 items-center gap-2 py-2"
    :class="{
      'justify-start': align === 'start',
      'justify-between': align === 'between',
      'justify-end': align === 'end'
    }"
  >
    <slot />
  </div>
</template>
