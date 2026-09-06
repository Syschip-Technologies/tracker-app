<script setup lang="ts">
defineProps<{
  title: string
  description?: string
}>()
</script>

<template>
  <header class="mobile-brand-header">
    <div class="mobile-brand-header-top">
      <div class="min-w-0 flex-1">
        <h1 class="mobile-brand-header-title">{{ title }}</h1>
        <p v-if="description" class="mobile-brand-header-description">{{ description }}</p>
      </div>
      <div v-if="$slots.actions" class="flex shrink-0 items-center gap-2">
        <slot name="actions" />
      </div>
    </div>
    <div v-if="$slots.filters" class="mobile-brand-filters">
      <slot name="filters" />
    </div>
  </header>
</template>

<style src="./mobile-brand-header.css"></style>
