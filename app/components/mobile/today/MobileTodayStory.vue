<script setup lang="ts">
const route = useRoute()
const storyDestination = computed(() => route.query.mobileShell === '1'
  ? { path: '/app/story', query: { mobileShell: '1' } }
  : '/app/story')

const emit = defineEmits<{
  createPhase: []
  createEvent: []
}>()
</script>

<template>
  <MobileLedgerCard label="My Story" icon="ri:signpost-line" class="mobile-today-story home-dashboard-card">
    <template #action>
      <NuxtLink
        :to="storyDestination"
        class="mobile-today-card-action"
        aria-label="View My Story"
        title="View My Story"
      >
        <UIcon name="i-lucide-arrow-up-right" class="size-5" aria-hidden="true" />
      </NuxtLink>
    </template>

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
