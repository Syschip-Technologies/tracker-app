<script setup lang="ts">
const emit = defineEmits<{
  createPhase: []
  createEvent: []
}>()
</script>

<template>
  <MobileLedgerCard label="My Story" icon="ri:signpost-line" class="mobile-today-story home-dashboard-card">
    <div class="mobile-today-story-actions">
      <button type="button" @click="emit('createPhase')">
        <UIcon name="i-lucide-signpost" class="size-4" aria-hidden="true" />
        <strong>New phase</strong>
      </button>
      <button type="button" @click="emit('createEvent')">
        <UIcon name="i-lucide-sparkles" class="size-4" aria-hidden="true" />
        <strong>Add event</strong>
      </button>
    </div>
  </MobileLedgerCard>
</template>
