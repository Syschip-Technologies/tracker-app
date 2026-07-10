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
  <div
    class="mobile-state grid-cols-[auto_1fr] items-start"
    :class="offline ? 'border-error/25 bg-error/10' : 'border-warning/25 bg-warning/10'"
  >
    <span
      class="flex size-8 items-center justify-center rounded-lg"
      :class="offline ? 'bg-error/10 text-error' : 'bg-warning/10 text-warning'"
    >
      <UIcon :name="offline ? 'i-lucide-wifi-off' : 'i-lucide-triangle-alert'" class="size-[18px]" aria-hidden="true" />
    </span>
    <div>
      <p class="text-sm font-bold" :class="offline ? 'text-error' : 'text-highlighted'">{{ title }}</p>
      <p class="mt-1 text-xs leading-5 text-muted">{{ message }}</p>
    </div>
    <slot />
  </div>
</template>
