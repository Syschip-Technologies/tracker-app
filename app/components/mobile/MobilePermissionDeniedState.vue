<script setup lang="ts">
withDefaults(defineProps<{
  title?: string
  description?: string
}>(), {
  title: 'Permission needed',
  description: 'Enable this permission in system settings to continue.'
})
</script>

<template>
  <MobileErrorState
    :title="title"
    :message="description"
  >
    <slot />
  </MobileErrorState>
</template>
