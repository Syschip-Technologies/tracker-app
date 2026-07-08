<script setup lang="ts">
defineProps<{
  title?: string
  description?: string
}>()
</script>

<template>
  <header class="mb-4 flex min-h-11 items-center gap-3">
    <slot name="before" />
    <div class="min-w-0 flex-1">
      <h1 v-if="title" class="truncate text-lg font-semibold text-highlighted">
        {{ title }}
      </h1>
      <p v-if="description" class="mt-0.5 line-clamp-2 text-sm text-muted">
        {{ description }}
      </p>
    </div>
    <div v-if="$slots.actions" class="flex min-h-11 shrink-0 items-center gap-2">
      <slot name="actions" />
    </div>
  </header>
</template>
