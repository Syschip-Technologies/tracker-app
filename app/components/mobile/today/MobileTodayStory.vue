<script setup lang="ts">
import { appIcons } from '~/utils/appIcons'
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
  <MobileLedgerCard label="My Story" :icon="appIcons.story" context="today" class="home-dashboard-card mobile-today-story-card">
    <template #action>
      <NuxtLink
        :to="storyDestination"
        class="relative inline-flex size-10 items-center justify-center rounded-lg before:absolute before:-inset-0.5 text-[var(--mobile-today-accent)] focus-visible:shadow-[inset_0_0_0_2px_color-mix(in_srgb,var(--ui-primary)_45%,transparent)]"
        aria-label="View My Story"
        title="View My Story"
      >
        <UIcon name="i-lucide-arrow-up-right" class="size-5" aria-hidden="true" />
      </NuxtLink>
    </template>

    <div class="mobile-today-story-actions grid grid-cols-2 gap-[7px] px-2 py-2">
      <button type="button" class="inline-flex min-h-11 items-center justify-center gap-[7px] rounded-[7px] bg-[var(--mobile-today-field)] px-[9px] text-[var(--mobile-ledger-text)]" @click="emit('createEvent')">
        <UIcon :name="appIcons.memory" class="size-4 text-[var(--mobile-today-accent)]" aria-hidden="true" />
        <strong class="font-sans text-xs font-bold leading-tight">New memory</strong>
      </button>
      <button type="button" class="inline-flex min-h-11 items-center justify-center gap-[7px] rounded-[7px] bg-[var(--mobile-today-field)] px-[9px] text-[var(--mobile-ledger-text)]" @click="emit('createPhase')">
        <UIcon :name="appIcons.phase" class="size-4 text-[var(--mobile-today-accent)]" aria-hidden="true" />
        <strong class="font-sans text-xs font-bold leading-tight">New phase</strong>
      </button>
    </div>
  </MobileLedgerCard>
</template>

<style scoped>
.mobile-today-story-card { container-type: inline-size; }
@container (max-width: 18rem) {
  .mobile-today-story-actions { grid-template-columns: minmax(0, 1fr); }
}
</style>
