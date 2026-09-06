<script setup lang="ts">
withDefaults(defineProps<{
  label?: string
  selected?: boolean
}>(), {
  selected: false
})
</script>

<template>
  <figure
    class="relative size-[72px] shrink-0 overflow-hidden rounded-lg border bg-[color:var(--ui-bg-muted)]"
    :class="selected ? 'border-primary' : 'border-[color:var(--ui-border)]'"
  >
    <slot />
    <figcaption
      v-if="label"
      class="absolute inset-x-0 bottom-0 bg-[color:var(--ui-bg)]/85 px-2 py-1 text-[11px] text-muted backdrop-blur"
    >
      {{ label }}
    </figcaption>
  </figure>
</template>
