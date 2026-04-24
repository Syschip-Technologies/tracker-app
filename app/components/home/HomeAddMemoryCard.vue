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
      root: 'home-dashboard-card overflow-hidden rounded-2xl border border-transparent ring-0 shadow-none',
      header: 'relative px-5 py-3.5 sm:px-6',
      body: '-my-2 -mx-1'
    }"
  >
    <template #header>
      <button
        type="button"
        class="inline-flex min-h-6 items-center self-center gap-1 rounded-full -ml-1 px-1 py-0.5 text-left align-middle transition-colors hover:text-default/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        aria-label="Open My Story page"
        @click="emit('openPage')"
      >
        <UIcon name="i-lucide-book-heart" class="size-4 mr-1" />
        <h2 class="text-xs font-semibold uppercase tracking-[0.12em] text-default">My Story</h2>
      </button>
    </template>

    <div class="grid grid-cols-2 gap-2">
      <button
        type="button"
        class="group relative flex w-full items-center gap-3 rounded-xl border border-transparent bg-[var(--home-story-tile-bg)] p-3 text-left ring-0 [box-shadow:none] transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-[var(--home-story-tile-hover-bg)]"
        @click="emit('createPhase')"
      >
        <UIcon name="i-lucide-signpost" class="size-4 shrink-0 self-center text-default" />
        <span class="min-w-0 flex-1 text-[0.94rem] font-semibold leading-snug text-default">I started a new chapter in my life today</span>
      </button>

      <button
        type="button"
        class="group relative flex w-full items-center gap-3 rounded-xl border border-transparent bg-[var(--home-story-tile-bg)] p-3 text-left ring-0 [box-shadow:none] transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-[var(--home-story-tile-hover-bg)]"
        @click="emit('createEvent')"
      >
        <UIcon name="i-lucide-camera" class="size-4 shrink-0 self-center text-default" />
        <span class="min-w-0 flex-1 text-[0.94rem] font-semibold leading-snug text-default">Something memorable happened today</span>
      </button>
    </div>
  </UCard>
</template>
