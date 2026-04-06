<script setup lang="ts">
const emit = defineEmits<{
  createPhase: [];
  createEvent: [];
  openPage: [];
}>();
</script>

<template>
  <UCard
    :ui="{
      root: 'home-dashboard-card overflow-hidden rounded-md border border-transparent ring-0 shadow-none',
      header: 'relative px-5 py-3.5 sm:px-6',
      body: '-my-2 -mx-1'
    }"
  >
    <template #header>
      <div class="flex items-center justify-between gap-3">
        <div class="flex items-center gap-1">
          <UIcon name="i-lucide-book-heart" class="size-4 mr-1" />
          <h2 class="text-xs font-semibold uppercase tracking-[0.12em] text-default">My Story</h2>
          <UButton
            icon="i-lucide-arrow-up-right"
            color="neutral"
            variant="ghost"
            size="xs"
            aria-label="Open My Story page"
            @click="emit('openPage')"
          />
        </div>
      </div>
    </template>

    <div class="grid grid-cols-2 gap-2">
      <button
        type="button"
        class="flex w-full items-center gap-3 rounded-sm border border-transparent bg-[var(--home-panel-elevated-bg)] px-3 py-3 text-left [box-shadow:none] transition-[background-color,transform] duration-150 hover:-translate-y-0.5 hover:bg-[color-mix(in_srgb,var(--home-panel-elevated-bg)_88%,var(--ui-bg))]"
        @click="emit('createPhase')"
      >
        <UIcon name="i-lucide-signpost" class="size-4 shrink-0 self-center text-[var(--ui-text-toned)]" />
        <span class="min-w-0 flex-1 inline-flex items-center gap-1.5 text-[0.94rem] font-semibold leading-snug text-toned">
          <span class="min-w-0">I started a new chapter in my life today</span>
          <span class="inline-flex shrink-0 self-center text-muted pointer-events-none">
            <UIcon name="i-lucide-arrow-up-right" class="size-3.5" />
          </span>
        </span>
      </button>

      <button
        type="button"
        class="flex w-full items-center gap-3 rounded-sm border border-transparent bg-[var(--home-panel-elevated-bg)] px-3 py-3 text-left [box-shadow:none] transition-[background-color,transform] duration-150 hover:-translate-y-0.5 hover:bg-[color-mix(in_srgb,var(--home-panel-elevated-bg)_88%,var(--ui-bg))]"
        @click="emit('createEvent')"
      >
        <UIcon name="i-lucide-camera" class="size-4 shrink-0 self-center text-[var(--ui-text-toned)]" />
        <span class="min-w-0 flex-1 inline-flex items-center gap-1.5 text-[0.94rem] font-semibold leading-snug text-toned">
          <span class="min-w-0">Something memorable happened today</span>
          <span class="inline-flex shrink-0 self-center text-muted pointer-events-none">
            <UIcon name="i-lucide-arrow-up-right" class="size-3.5" />
          </span>
        </span>
      </button>
    </div>
  </UCard>
</template>
