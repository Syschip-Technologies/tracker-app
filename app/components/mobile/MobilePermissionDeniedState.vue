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
  <div class="mobile-state">
    <div class="flex items-center gap-2">
      <span class="flex size-[26px] items-center justify-center rounded-lg bg-warning/10 text-warning">
        <UIcon name="i-lucide-lock-keyhole" class="size-4" aria-hidden="true" />
      </span>
      <p class="text-xs font-bold text-highlighted">{{ title }}</p>
    </div>
    <p class="text-[11px] leading-4 text-muted">{{ description }}</p>
    <slot />
  </div>
</template>
