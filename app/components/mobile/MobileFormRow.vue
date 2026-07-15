<script setup lang="ts">
defineProps<{
  label: string
  description?: string
  error?: string | null
}>()
</script>

<template>
  <label class="mobile-form-row">
    <span class="mobile-form-label">{{ label }}</span>
    <span v-if="description" class="mb-2 block text-xs text-muted">{{ description }}</span>
    <span class="mt-2 block">
      <slot />
    </span>
    <span v-if="error" class="mt-1 block text-xs text-error">{{ error }}</span>
  </label>
</template>
