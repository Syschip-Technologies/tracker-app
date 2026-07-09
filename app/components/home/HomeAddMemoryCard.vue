<script setup lang="ts">
import type { StoryExample } from '~~/lib/domain/firstLoadExamples';

defineProps<{
  pageTo: string;
  example?: StoryExample | null;
}>();

const emit = defineEmits<{
  createPhase: [];
  createEvent: [];
  hideExample: [];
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
      <NuxtLink
        :to="pageTo"
        class="home-section-link focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        aria-label="Open My Story page"
      >
        <UIcon name="ri:signpost-line" class="size-4 mr-1" />
        <h2 class="text-xs font-semibold uppercase tracking-[0.12em] text-default">My Story</h2>
      </NuxtLink>
    </template>

    <div v-if="example" class="mb-3 rounded-sm bg-[var(--home-story-tile-bg)] p-3">
      <div class="mb-3 flex items-center justify-between gap-3">
        <span class="rounded-full bg-muted/40 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
          Example
        </span>
        <button
          type="button"
          class="text-xs font-semibold text-muted transition-colors hover:text-default"
          @click="emit('hideExample')"
        >
          Hide Example
        </button>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <div class="overflow-hidden rounded-sm bg-muted/30">
          <img :src="example.phase.media[0]?.thumbUrl" alt="" class="aspect-[4/3] w-full object-cover">
          <div class="flex items-center gap-1.5 px-2 py-2 text-sm font-semibold text-default">
            <span>{{ example.phase.title }}</span>
            <UIcon name="i-lucide-heart" class="size-3.5 text-muted" />
          </div>
        </div>
        <div class="overflow-hidden rounded-sm bg-muted/30">
          <img :src="example.event.media[0]?.thumbUrl" alt="" class="aspect-[4/3] w-full object-cover">
          <div class="flex items-center gap-1.5 px-2 py-2 text-sm font-semibold text-default">
            <span>{{ example.event.title }}</span>
            <UIcon name="i-lucide-plane" class="size-3.5 text-muted" />
          </div>
        </div>
      </div>
    </div>

    <div class="grid grid-cols-2 gap-2">
      <button
        type="button"
        class="group relative flex w-full items-center gap-3 rounded-sm border border-transparent bg-[var(--home-story-tile-bg)] p-3 text-left ring-0 [box-shadow:none] transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-[var(--home-story-tile-hover-bg)]"
        @click="emit('createPhase')"
      >
        <UIcon name="bi:bookmark" class="size-4 shrink-0 self-center text-default" />
        <span class="min-w-0 flex-1 text-[0.94rem] font-semibold leading-snug text-default">I started a new chapter in my life today</span>
      </button>

      <button
        type="button"
        class="group relative flex w-full items-center gap-3 rounded-sm border border-transparent bg-[var(--home-story-tile-bg)] p-3 text-left ring-0 [box-shadow:none] transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-[var(--home-story-tile-hover-bg)]"
        @click="emit('createEvent')"
      >
        <UIcon name="i-lucide-camera" class="size-4 shrink-0 self-center text-default" />
        <span class="min-w-0 flex-1 text-[0.94rem] font-semibold leading-snug text-default">Something memorable happened today</span>
      </button>
    </div>
  </UCard>
</template>
