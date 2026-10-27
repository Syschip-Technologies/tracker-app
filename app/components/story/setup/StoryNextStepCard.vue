<!--
  Invariants:
  Shown once per account after the first Life Setup save (T0049; owner, 2026-10-27): one brief line above the timeline
  saying photos can be added to its moments, with a close. No actions: photos are added from a moment itself (web
  event/phase modal, MobileStoryDetail). Emits shown on mount; the owner writes the once-per-account marker then.
  Same radial card family as StoryInitialSetup; never a modal or a multi-step sequence.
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
    class="w-full"
    :style="{ '--home-card-accent': 'var(--ui-primary)' }"
    :ui="{
      root: `home-dashboard-card overflow-hidden border border-transparent ring-0 shadow-none ${props.mobile ? 'rounded-[var(--mobile-surface-radius)]' : 'rounded-md'}`,
      body: props.mobile ? 'py-2 pl-4 pr-1.5' : 'py-2.5 pl-4 pr-2'
    }"
    role="note"
    aria-label="Tip"
  >
    <div class="flex items-center gap-3">
      <span class="grid size-8 shrink-0 place-items-center rounded-full bg-primary/12 text-primary">
        <UIcon name="i-lucide-image-plus" class="size-4" />
      </span>
      <p class="min-w-0 flex-1 text-pretty text-sm leading-snug text-muted">
        <span class="font-semibold text-highlighted">Your story has begun.</span>
        Open any moment to add photos and make your timeline more visual.
      </p>
      <UButton
        :class="props.mobile ? 'mobile-icon-button' : 'web-close-x'"
        color="neutral"
        variant="ghost"
        square
        icon="i-lucide-x"
        aria-label="Dismiss tip"
        @click="emit('dismiss')"
      />
    </div>
  </UCard>
</template>
