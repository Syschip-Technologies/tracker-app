<script setup lang="ts">
import type { JournalMobileView, JournalSortOrder } from '~~/lib/domain/userPreferences'

const props = defineProps<{
  label: string
  view: JournalMobileView
  sortOrder: JournalSortOrder
  canMoveForward: boolean
}>()

const emit = defineEmits<{
  previous: []
  next: []
  search: []
  'update:view': [value: JournalMobileView]
  'update:sortOrder': [value: JournalSortOrder]
}>()

const alternateView = computed(() => props.view === 'list'
  ? { value: 'calendar' as const, label: 'calendar', icon: 'i-lucide-calendar-days' }
  : { value: 'list' as const, label: 'list', icon: 'i-lucide-list' })
</script>

<template>
  <header class="-mt-[var(--mobile-shell-content-top-safe,0px)] px-[var(--mobile-page-x)] pb-4 pt-[max(14px,var(--native-safe-area-top))] text-[color:var(--mobile-ledger-header-text)] shadow-[0_10px_28px_rgba(15,23,42,0.16)]" style="background: var(--mobile-ledger-header)">
    <div class="flex items-center gap-2">
      <div class="flex min-w-0 flex-1 items-center gap-2">
        <UButton
          icon="i-lucide-chevron-left"
          size="xs"
          color="neutral"
          variant="soft"
          class="justify-center rounded-lg bg-white/10 text-white hover:bg-white/15 active:bg-white/20"
          aria-label="Previous period"
          @click="emit('previous')"
        />
        <h1 class="min-w-0 px-1 font-display text-xl font-black tracking-tight">{{ props.label }}</h1>
        <UButton
          icon="i-lucide-chevron-right"
          size="xs"
          color="neutral"
          variant="soft"
          class="justify-center rounded-lg bg-white/10 text-white hover:bg-white/15 active:bg-white/20 disabled:opacity-35"
          aria-label="Next period"
          :disabled="!props.canMoveForward"
          @click="emit('next')"
        />
      </div>

      <UButton
        icon="i-lucide-search"
        size="sm"
        color="neutral"
        variant="soft"
        class="size-9 justify-center rounded-xl bg-white/10 text-white hover:bg-white/15 active:bg-white/20"
        aria-label="Search journal"
        @click="emit('search')"
      />
      <UButton
        :icon="props.sortOrder === 'desc' ? 'i-lucide-arrow-down-wide-narrow' : 'i-lucide-arrow-up-narrow-wide'"
        size="sm"
        color="neutral"
        variant="soft"
        class="size-9 justify-center rounded-xl bg-white/10 text-white hover:bg-white/15 active:bg-white/20"
        :aria-label="props.sortOrder === 'desc' ? 'Show oldest first' : 'Show newest first'"
        @click="emit('update:sortOrder', props.sortOrder === 'desc' ? 'asc' : 'desc')"
      />
      <UButton
        :icon="alternateView.icon"
        size="sm"
        color="neutral"
        variant="soft"
        class="size-9 justify-center rounded-xl bg-white/10 text-white hover:bg-white/15 active:bg-white/20"
        :aria-label="`Switch to ${alternateView.label} view`"
        @click="emit('update:view', alternateView.value)"
      />
    </div>
  </header>
</template>
