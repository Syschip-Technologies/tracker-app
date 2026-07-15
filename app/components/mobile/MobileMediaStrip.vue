<script setup lang="ts">
defineProps<{
  label?: string
}>()
</script>

<template>
  <section class="mobile-card-shell">
    <div v-if="label || $slots.actions" class="flex min-h-12 items-center justify-between gap-3 px-3.5 py-3">
      <p v-if="label" class="text-[15px] font-semibold text-highlighted">{{ label }}</p>
      <slot name="actions" />
    </div>
    <div class="mobile-media-strip">
      <slot />
    </div>
  </section>
</template>
