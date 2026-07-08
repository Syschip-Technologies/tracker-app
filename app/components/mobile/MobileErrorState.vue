<script setup lang="ts">
withDefaults(defineProps<{
  title?: string
  message?: string
  offline?: boolean
}>(), {
  title: 'Something went wrong',
  message: 'Try again in a moment.',
  offline: false
})
</script>

<template>
  <div class="mobile-state border border-error/30 bg-error/5">
    <UIcon :name="offline ? 'i-lucide-wifi-off' : 'i-lucide-triangle-alert'" class="size-7 text-error" aria-hidden="true" />
    <div>
      <p class="text-sm font-medium text-highlighted">{{ title }}</p>
      <p class="mt-1 text-sm text-muted">{{ message }}</p>
    </div>
    <slot />
  </div>
</template>
