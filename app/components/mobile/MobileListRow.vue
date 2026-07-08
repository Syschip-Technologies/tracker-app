<script setup lang="ts">
withDefaults(defineProps<{
  title: string
  description?: string
  icon?: string
  trailingIcon?: string
  disabled?: boolean
}>(), {
  trailingIcon: 'i-lucide-chevron-right',
  disabled: false
})
</script>

<template>
  <button
    type="button"
    class="mobile-row w-full text-left"
    :disabled="disabled"
  >
    <slot name="leading">
      <span v-if="icon" class="mobile-row-icon">
        <UIcon :name="icon" class="size-5" aria-hidden="true" />
      </span>
    </slot>
    <span class="min-w-0 flex-1">
      <span class="block truncate text-sm font-medium text-highlighted">{{ title }}</span>
      <span v-if="description" class="mt-0.5 block line-clamp-2 text-xs text-muted">{{ description }}</span>
    </span>
    <slot name="trailing">
      <UIcon v-if="trailingIcon" :name="trailingIcon" class="size-4 text-muted" aria-hidden="true" />
    </slot>
  </button>
</template>
