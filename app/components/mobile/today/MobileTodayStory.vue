<script setup lang="ts">
const emit = defineEmits<{
  createPhase: []
  createEvent: []
}>()
</script>

<template>
  <MobileLedgerCard label="My Story" icon="i-lucide-milestone" class="mobile-today-story">
    <div class="mobile-today-story-actions">
      <button type="button" @click="emit('createEvent')">
        <span class="mobile-today-story-icon"><UIcon name="i-lucide-bookmark-plus" class="size-5" /></span>
        <span><strong>Add a memory</strong><small>Capture a moment from today</small></span>
        <UIcon name="i-lucide-chevron-right" class="size-4" aria-hidden="true" />
      </button>
      <button type="button" @click="emit('createPhase')">
        <span class="mobile-today-story-icon"><UIcon name="i-lucide-milestone" class="size-5" /></span>
        <span><strong>Start a phase</strong><small>Mark a new chapter</small></span>
        <UIcon name="i-lucide-chevron-right" class="size-4" aria-hidden="true" />
      </button>
    </div>
  </MobileLedgerCard>
</template>
