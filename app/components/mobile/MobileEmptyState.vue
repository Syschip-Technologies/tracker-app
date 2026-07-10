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
  <div class="mobile-state place-items-center text-center">
    <span class="mobile-row-icon size-11 rounded-[14px]">
      <UIcon :name="icon" class="size-6 text-muted" aria-hidden="true" />
    </span>
    <div>
      <p class="font-display text-sm font-extrabold text-highlighted">{{ title }}</p>
      <p v-if="description" class="mt-1 text-xs leading-5 text-muted">{{ description }}</p>
    </div>
    <slot />
  </div>
</template>
