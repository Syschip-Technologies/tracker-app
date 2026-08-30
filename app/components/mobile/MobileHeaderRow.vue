<script setup lang="ts">
defineProps<{
  title?: string
  description?: string
}>()
</script>

<template>
  <header class="mb-[14px] flex min-h-[var(--mobile-page-header-height)] items-center gap-3">
    <slot name="before" />
    <div class="min-w-0 flex-1">
      <h1 v-if="title" class="truncate font-display text-[22px] font-extrabold leading-[1.15] text-highlighted">
        {{ title }}
      </h1>
      <p v-if="description" class="mt-[3px] line-clamp-2 text-xs text-muted">
        {{ description }}
      </p>
    </div>
    <div v-if="$slots.actions" class="flex min-h-11 shrink-0 items-center gap-2">
      <slot name="actions" />
    </div>
  </header>
</template>
