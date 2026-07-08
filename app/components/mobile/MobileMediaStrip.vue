<script setup lang="ts">
defineProps<{
  label?: string
}>()
</script>

<template>
  <section class="rounded-md border border-[color:var(--ui-border)] bg-[color:var(--ui-bg-muted)] p-3">
    <div v-if="label || $slots.actions" class="mb-3 flex min-h-11 items-center justify-between gap-3">
      <p v-if="label" class="text-sm font-medium text-highlighted">{{ label }}</p>
      <slot name="actions" />
    </div>
    <div class="flex gap-3 overflow-x-auto pb-1">
      <slot />
    </div>
  </section>
</template>
