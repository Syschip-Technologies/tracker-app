<script setup lang="ts">
withDefaults(defineProps<{
  label?: string
}>(), {
  label: 'Loading'
})
</script>

<template>
  <div class="mobile-state" role="status" aria-live="polite">
    <UIcon name="i-lucide-circle-dashed" class="size-6 animate-spin text-muted" aria-hidden="true" />
    <p class="text-sm text-muted">{{ label }}</p>
  </div>
</template>
