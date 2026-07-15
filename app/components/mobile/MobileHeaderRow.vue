<script setup lang="ts">
defineProps<{
  title?: string
  description?: string
}>()
</script>

<template>
  <header class="mobile-page-header">
    <slot name="before" />
    <div class="min-w-0 flex-1">
      <h1 v-if="title" class="mobile-page-title truncate">
        {{ title }}
      </h1>
      <p v-if="description" class="mobile-page-description line-clamp-2">
        {{ description }}
      </p>
    </div>
    <div v-if="$slots.actions" class="flex min-h-11 shrink-0 items-center gap-2">
      <slot name="actions" />
    </div>
  </header>
</template>
