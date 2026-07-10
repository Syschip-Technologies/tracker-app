<script setup lang="ts">
withDefaults(defineProps<{
  label?: string
}>(), {
  label: 'Loading'
})
</script>

<template>
  <div class="space-y-3" role="status" aria-live="polite" :aria-label="label">
    <div v-for="item in 2" :key="item" class="flex items-center gap-2.5">
      <div class="mobile-skeleton size-[34px] rounded-[10px]" />
      <div class="min-w-0 flex-1 space-y-1.5">
        <div class="mobile-skeleton h-3 w-3/4" />
        <div class="mobile-skeleton h-2.5 w-1/2" />
      </div>
    </div>
  </div>
</template>
