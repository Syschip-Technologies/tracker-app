<script setup lang="ts">
defineProps<{
  title: string
  description?: string
}>()
</script>

<template>
  <div class="mobile-settings-control-row">
    <div class="min-w-0 flex-1">
      <p class="mobile-settings-control-title">{{ title }}</p>
      <p v-if="description" class="mobile-settings-control-description">{{ description }}</p>
    </div>
    <div class="mobile-settings-control-value">
      <slot />
    </div>
  </div>
</template>
