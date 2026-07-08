<script setup lang="ts">
defineProps<{
  label: string
  description?: string
  error?: string | null
}>()
</script>

<template>
  <label class="block py-3">
    <span class="block text-sm font-medium text-highlighted">{{ label }}</span>
    <span v-if="description" class="mt-0.5 block text-xs text-muted">{{ description }}</span>
    <span class="mt-2 block">
      <slot />
    </span>
    <span v-if="error" class="mt-1 block text-xs text-error">{{ error }}</span>
  </label>
</template>
