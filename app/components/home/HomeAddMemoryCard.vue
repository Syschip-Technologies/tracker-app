<script setup lang="ts">
import { appIcons } from '~/utils/appIcons'
defineProps<{
  pageTo: string;
}>();

const emit = defineEmits<{
  createPhase: [];
  createEvent: [];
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
        class="-ml-1 inline-flex min-h-6 items-center gap-1.5 rounded-full px-1 py-0.5 text-left align-middle transition-colors duration-150 hover:text-[color:color-mix(in_srgb,var(--ui-text)_84%,transparent)] focus:outline-none focus-visible:text-[color:color-mix(in_srgb,var(--ui-text)_84%,transparent)] focus-visible:ring-2 focus-visible:ring-primary/30"
        aria-label="Open My Story page"
      >
        <UIcon :name="appIcons.story" class="size-4 mr-1" />
        <h2 class="text-xs font-semibold uppercase tracking-[0.12em] text-default">My Story</h2>
      </NuxtLink>
    </template>

    <div class="grid grid-cols-2 gap-2">
      <button
        type="button"
        class="group relative flex w-full items-center gap-3 rounded-sm border border-transparent bg-[var(--home-story-tile-bg)] p-3 text-left ring-0 [box-shadow:none] transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-[var(--home-story-tile-hover-bg)]"
        @click="emit('createEvent')"
      >
        <UIcon :name="appIcons.memory" class="size-4 shrink-0 self-center text-default" />
        <span class="min-w-0 flex-1 text-[0.94rem] font-semibold leading-snug text-default">Something memorable happened today</span>
      </button>

      <button
        type="button"
        class="group relative flex w-full items-center gap-3 rounded-sm border border-transparent bg-[var(--home-story-tile-bg)] p-3 text-left ring-0 [box-shadow:none] transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-[var(--home-story-tile-hover-bg)]"
        @click="emit('createPhase')"
      >
        <UIcon :name="appIcons.phase" class="size-4 shrink-0 self-center text-default" />
        <span class="min-w-0 flex-1 text-[0.94rem] font-semibold leading-snug text-default">I started a new chapter in my life today</span>
      </button>
    </div>
  </UCard>
</template>
