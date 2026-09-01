<script setup lang="ts">
const props = defineProps<{
  label: string
  previousDisabled?: boolean
  previousLoading?: boolean
  nextDisabled?: boolean
}>()

const emit = defineEmits<{
  previous: []
  next: []
}>()
</script>

<template>
  <nav class="mobile-habit-period-navigator mx-auto mb-2 grid min-h-11 w-[min(100%,20rem)] grid-cols-[28px_minmax(0,1fr)_28px] items-center gap-x-2" :aria-label="`Period: ${props.label}`">
    <UButton
      icon="i-lucide-chevron-left"
      size="xs"
      color="neutral"
      variant="ghost"
      class="mobile-habit-period-navigation-button mobile-icon-button directional-chevron-button mobile-date-chevron-button"
      :disabled="props.previousDisabled"
      :loading="props.previousLoading"
      aria-label="Previous period"
      @click="emit('previous')"
    />
    <div class="min-w-0 text-center">
      <strong class="block text-balance font-display text-sm font-extrabold leading-tight text-[var(--mobile-ledger-heading)]">{{ props.label }}</strong>
    </div>
    <UButton
      icon="i-lucide-chevron-right"
      size="xs"
      color="neutral"
      variant="ghost"
      class="mobile-habit-period-navigation-button mobile-icon-button directional-chevron-button mobile-date-chevron-button"
      :disabled="props.nextDisabled"
      aria-label="Next period"
      @click="emit('next')"
    />
  </nav>
</template>

<style scoped>
@media (max-width: 360px) {
  .mobile-habit-period-navigator { column-gap: 4px; }
  .mobile-habit-period-navigator strong { font-size: 12px; }
}
</style>
