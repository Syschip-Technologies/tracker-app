<!--
  Invariants:
  Shown once per account after the first Life Setup save (T0049; owner, 2026-10-27): a photo tip above the timeline
  with StoryInitialSetup's card styling (centred display title, body text below) and a top-right close (the app's
  close X: plain white directly on the card on mobile, error ghost web-close-x on web). No actions: photos are added from a moment itself
  (web event/phase modal, MobileStoryDetail). The host draws the divider between it and the timeline.
  Emits shown on mount; the owner writes the once-per-account marker then. Never a modal or a multi-step sequence.
-->
<script setup lang="ts">
const props = withDefaults(defineProps<{
  mobile?: boolean
}>(), {
  mobile: false
})

const emit = defineEmits<{
  dismiss: []
  shown: []
}>()

// The once-per-account marker means "seen", so it is written when the card mounts, not when it is requested.
onMounted(() => emit('shown'))
</script>

<template>
  <UCard
    class="relative w-full"
    :style="{ '--home-card-accent': 'var(--ui-primary)' }"
    :ui="{
      root: `home-dashboard-card overflow-hidden border border-transparent ring-0 shadow-none ${props.mobile ? 'rounded-[var(--mobile-surface-radius)]' : 'rounded-md'}`,
      body: 'px-12 py-4 sm:py-5'
    }"
    aria-labelledby="story-next-step-title"
  >
    <UButton
      :color="props.mobile ? 'neutral' : 'error'"
      variant="ghost"
      square
      icon="i-lucide-x"
      class="!absolute"
      :class="props.mobile ? 'mobile-icon-button mobile-story-next-step-close right-2 top-2' : 'web-close-x right-2 top-2'"
      aria-label="Dismiss tip"
      @click="emit('dismiss')"
    />
    <div class="min-w-0 space-y-2 text-center">
      <h2 id="story-next-step-title" class="text-balance font-display text-xl font-bold tracking-tight text-highlighted">
        Your story has begun
      </h2>
      <p class="text-pretty text-sm leading-relaxed text-highlighted sm:text-base">
        Open any moment to add photos and make your timeline more visual.
      </p>
    </div>
  </UCard>
</template>

<style scoped>
.mobile-story-next-step-close {
  background: transparent !important;
  color: #fff !important;
}

.mobile-story-next-step-close:hover {
  background: color-mix(in srgb, #fff 10%, transparent) !important;
}

.mobile-story-next-step-close:active {
  background: color-mix(in srgb, #fff 16%, transparent) !important;
}
</style>
