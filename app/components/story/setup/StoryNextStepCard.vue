<!--
  Invariants:
  Shown once per account after the first Life Setup save (T0049, choice A): one slim card above the timeline with
  "Add today's memory" and, where daily reminders exist (native push), "Turn on daily reminder", plus a close.
  Emits shown on mount; the owner writes the once-per-account marker then.
  Same radial card family as StoryInitialSetup; never a modal or a multi-step sequence.
-->
<script setup lang="ts">
const props = withDefaults(defineProps<{
  reminderAvailable?: boolean
  mobile?: boolean
}>(), {
  reminderAvailable: false,
  mobile: false
})

const emit = defineEmits<{
  'add-memory': []
  reminder: []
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
      body: 'p-4 sm:p-5'
    }"
    aria-labelledby="story-next-step-title"
  >
    <div class="flex flex-col gap-3.5">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0 space-y-1">
          <h2 id="story-next-step-title" class="text-pretty font-display text-lg font-bold tracking-tight text-highlighted">
            Your story has begun
          </h2>
          <p class="text-pretty text-sm leading-relaxed text-muted">
            Keep it going with today. {{ props.reminderAvailable ? 'A daily reminder helps you come back.' : '' }}
          </p>
        </div>
        <UButton
          :class="props.mobile ? 'mobile-icon-button' : 'web-close-x'"
          color="neutral"
          variant="ghost"
          square
          icon="i-lucide-x"
          aria-label="Dismiss next step"
          @click="emit('dismiss')"
        />
      </div>
      <div
        class="flex flex-col gap-2 border-t border-[color:var(--home-panel-divider)] pt-3.5 sm:flex-row sm:justify-end"
      >
        <AppButton
          v-if="props.reminderAvailable"
          tone="secondary"
          class="justify-center text-sm"
          @click="emit('reminder')"
        >
          Turn on daily reminder
        </AppButton>
        <AppButton tone="primary" class="justify-center text-sm" @click="emit('add-memory')">
          Add today's memory
        </AppButton>
      </div>
    </div>
  </UCard>
</template>
