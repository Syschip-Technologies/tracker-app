<script setup lang="ts">
withDefaults(defineProps<{
  title: string
  description?: string
  icon?: string
  trailingIcon?: string | false
  meta?: string
  destructive?: boolean
  disabled?: boolean
  iconStyle?: 'tile' | 'plain'
}>(), {
  trailingIcon: 'i-lucide-chevron-right',
  destructive: false,
  disabled: false,
  iconStyle: 'tile'
})
</script>

<template>
  <button
    type="button"
    class="mobile-row w-full text-left"
    :class="{ 'text-error': destructive }"
    :disabled="disabled"
  >
    <slot name="leading">
      <span v-if="icon" class="mobile-row-icon" :class="iconStyle === 'plain' ? 'mobile-row-icon--plain' : undefined">
        <UIcon :name="icon" class="size-5" aria-hidden="true" />
      </span>
    </slot>
    <span class="min-w-0 flex-1">
      <span class="mobile-row-title" :class="{ 'text-error': destructive }">{{ title }}</span>
      <span v-if="description" class="mobile-row-description">{{ description }}</span>
    </span>
    <slot name="trailing">
      <span v-if="meta" class="shrink-0 text-[11px] text-muted">{{ meta }}</span>
      <UIcon v-if="trailingIcon" :name="trailingIcon" class="size-4 shrink-0 text-muted" aria-hidden="true" />
    </slot>
  </button>
</template>
