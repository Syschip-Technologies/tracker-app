<script setup lang="ts">
const emit = defineEmits<{
  createPhase: []
  createEvent: []
}>()
</script>

<template>
  <section class="mobile-today-story home-dashboard-card" aria-labelledby="mobile-today-story-label">
    <h2 id="mobile-today-story-label" class="mobile-today-story-label">My Story</h2>
    <div class="mobile-today-story-actions">
      <button type="button" @click="emit('createPhase')">
        <UIcon name="ri:signpost-line" class="size-4" aria-hidden="true" />
        <strong>New phase</strong>
      </button>
      <button type="button" @click="emit('createEvent')">
        <UIcon name="i-lucide-sparkles" class="size-4" aria-hidden="true" />
        <strong>Add event</strong>
      </button>
    </div>
  </section>
</template>
