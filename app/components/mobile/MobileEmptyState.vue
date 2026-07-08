<script setup lang="ts">
withDefaults(defineProps<{
  title: string
  description?: string
  icon?: string
}>(), {
  icon: 'i-lucide-inbox'
})
</script>

<template>
  <div class="mobile-state">
    <UIcon :name="icon" class="size-7 text-muted" aria-hidden="true" />
    <div>
      <p class="text-sm font-medium text-highlighted">{{ title }}</p>
      <p v-if="description" class="mt-1 text-sm text-muted">{{ description }}</p>
    </div>
    <slot />
  </div>
</template>
