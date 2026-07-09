<script setup lang="ts">
import type { JournalExample } from '~~/lib/domain/firstLoadExamples';

defineProps<{
  example: JournalExample;
  pageTo: string;
}>();

const emit = defineEmits<{
  start: [];
  hide: [];
}>();
</script>

<template>
  <UCard
    :ui="{
      root: 'home-dashboard-card overflow-hidden rounded-md border border-transparent ring-0 shadow-none',
      header: 'relative px-5 py-3 sm:px-6',
      body: '-mt-0'
    }"
  >
    <template #header>
      <div class="flex items-center justify-between gap-3">
        <NuxtLink
          :to="pageTo"
          class="home-section-link focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
          aria-label="Open Journal page"
        >
          <UIcon name="i-lucide-notebook-pen" class="size-4 mr-1" />
          <h2 class="text-xs font-semibold uppercase tracking-[0.12em] text-default">Journal</h2>
        </NuxtLink>
        <span class="rounded-full bg-muted/40 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
          Example
        </span>
      </div>
    </template>

    <div class="space-y-5">
      <div class="flex items-center justify-between gap-3 text-sm">
        <span class="font-semibold text-toned">{{ example.weekdayLabel }}</span>
        <span class="text-muted">{{ example.dateLabel }}</span>
      </div>

      <div class="rounded-sm bg-[var(--home-panel-input-bg)] px-4 py-3">
        <p class="text-base leading-relaxed text-default">{{ example.summary }}</p>
      </div>

      <div v-if="example.media.length" class="grid grid-cols-2 gap-2">
        <div
          v-for="item in example.media"
          :key="item.id"
          class="aspect-[4/3] overflow-hidden rounded-sm bg-muted/30"
        >
          <img
            :src="item.thumbUrl"
            :alt="item.id"
            class="h-full w-full object-cover"
            loading="lazy"
          >
        </div>
      </div>

      <p class="line-clamp-5 text-sm leading-relaxed text-toned">
        {{ example.journalEntry }}
      </p>

      <div class="flex flex-wrap justify-end gap-2">
        <UButton
          color="neutral"
          variant="ghost"
          size="sm"
          class="home-journal-primary-action inline-flex h-9 min-w-[8.75rem] items-center justify-center rounded-md px-4 text-xs font-semibold leading-none whitespace-nowrap"
          :ui="{ base: '!border-0 !ring-0 !shadow-none outline-none focus:outline-none focus-visible:!ring-0 focus-visible:outline-none' }"
          trailing-icon="i-lucide-arrow-up-right"
          @click="emit('start')"
        >
          Start Today's Entry
        </UButton>
        <UButton
          color="neutral"
          variant="ghost"
          size="sm"
          class="home-journal-secondary-action inline-flex h-9 min-w-[7.5rem] items-center justify-center rounded-md px-4 text-xs font-semibold leading-none whitespace-nowrap"
          :ui="{ base: '!border-0 !ring-0 !shadow-none outline-none focus:outline-none focus-visible:!ring-0 focus-visible:outline-none' }"
          @click="emit('hide')"
        >
          Hide Example
        </UButton>
      </div>
    </div>
  </UCard>
</template>
