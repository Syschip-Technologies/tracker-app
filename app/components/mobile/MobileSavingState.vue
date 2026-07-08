<script setup lang="ts">
withDefaults(defineProps<{
  label?: string
  busy?: boolean
}>(), {
  label: 'Saving',
  busy: true
})
</script>

<template>
  <div class="inline-flex min-h-11 items-center gap-2 text-sm text-muted" role="status" aria-live="polite">
    <UIcon v-if="busy" name="i-lucide-circle-dashed" class="size-4 animate-spin" aria-hidden="true" />
    <UIcon v-else name="i-lucide-check" class="size-4 text-success" aria-hidden="true" />
    <span>{{ label }}</span>
  </div>
</template>
