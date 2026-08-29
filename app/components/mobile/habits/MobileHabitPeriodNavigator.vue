<script setup lang="ts">
const props = defineProps<{
  label: string
  previousDisabled?: boolean
  nextDisabled?: boolean
}>()

const emit = defineEmits<{
  previous: []
  next: []
}>()
</script>

<template>
  <nav class="mobile-habit-period-navigation" :aria-label="`Period: ${props.label}`">
    <UButton
      icon="i-lucide-chevron-left"
      size="xs"
      color="neutral"
      variant="ghost"
      class="mobile-habit-period-navigation-button mobile-icon-button directional-chevron-button mobile-date-chevron-button"
      :disabled="props.previousDisabled"
      aria-label="Previous period"
      @click="emit('previous')"
    />
    <div class="mobile-habit-period-navigation-date">
      <strong>{{ props.label }}</strong>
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
