<script setup lang="ts">
withDefaults(defineProps<{
  title?: string
  description?: string
  icon?: string
  meta?: string
  destructive?: boolean
  disabled?: boolean
}>(), {
  destructive: false,
  disabled: false
})
</script>

<template>
  <button type="button" class="mobile-row text-left" :class="{ 'text-error': destructive }" :disabled="disabled">
    <slot name="leading">
      <span v-if="icon" class="mobile-row-icon" :class="{ 'text-error': destructive }">
        <UIcon :name="icon" class="size-4" aria-hidden="true" />
      </span>
    </slot>
    <span class="min-w-0 flex-1">
      <slot>
        <span class="mobile-row-title" :class="{ 'text-error': destructive }">{{ title }}</span>
        <span v-if="description" class="mobile-row-description">{{ description }}</span>
      </slot>
    </span>
    <slot name="trailing">
      <span v-if="meta" class="shrink-0 text-[11px] text-muted">{{ meta }}</span>
      <UIcon name="i-lucide-chevron-right" class="size-4 shrink-0 text-muted" aria-hidden="true" />
    </slot>
  </button>
</template>
