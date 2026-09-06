<script setup lang="ts">
defineProps<{
  label: string
  description?: string
  error?: string | null
}>()
</script>

<template>
  <label class="block border-b border-[color:var(--ui-border)] px-[14px] py-[13px] last:border-b-0">
    <span class="mb-[7px] block text-[13px] font-semibold text-muted">{{ label }}</span>
    <span v-if="description" class="mb-2 block text-xs text-muted">{{ description }}</span>
    <span class="mt-2 block">
      <slot />
    </span>
    <span v-if="error" class="mt-1 block text-xs text-error">{{ error }}</span>
  </label>
</template>
