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

const headerButtonClass = 'border !border-white/15 !bg-white/10 !text-white hover:!border-white/20 hover:!bg-white/15 active:!bg-white/20 disabled:!border-white/[0.06] disabled:!bg-white/[0.04] disabled:!text-white/30 disabled:!opacity-100'
</script>

<template>
  <header class="-mt-[var(--native-safe-area-top)] px-[var(--mobile-page-x)] pb-3 pt-[max(8px,var(--native-safe-area-top))] text-[color:var(--mobile-ledger-header-text)] shadow-[0_10px_28px_rgba(15,23,42,0.16)]" style="background: var(--mobile-ledger-header)">
    <div class="flex flex-wrap items-center gap-2">
      <div class="grid min-w-0 flex-1 grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center">
        <UButton
          icon="i-lucide-chevron-left"
          size="xs"
          color="neutral"
          variant="link"
          class="size-11 shrink-0 justify-center rounded-lg !border-0 !bg-transparent !ring-0 !text-white hover:!border-0 hover:!bg-transparent hover:!ring-0 active:!border-0 active:!bg-transparent active:!ring-0 disabled:!border-0 disabled:!bg-transparent disabled:!ring-0 disabled:!text-white/30 disabled:!opacity-100 focus-visible:!outline focus-visible:!outline-2 focus-visible:!outline-offset-[-2px] focus-visible:!outline-white"
          aria-label="Previous period"
          @click="emit('previous')"
        />
        <h1 class="min-w-0 px-1 font-display text-xl font-black leading-tight tracking-tight">{{ props.label }}</h1>
        <UButton
          icon="i-lucide-chevron-right"
          size="xs"
          color="neutral"
          variant="link"
          class="size-11 shrink-0 justify-center rounded-lg !border-0 !bg-transparent !ring-0 !text-white hover:!border-0 hover:!bg-transparent hover:!ring-0 active:!border-0 active:!bg-transparent active:!ring-0 disabled:!border-0 disabled:!bg-transparent disabled:!ring-0 disabled:!text-white/30 disabled:!opacity-100 focus-visible:!outline focus-visible:!outline-2 focus-visible:!outline-offset-[-2px] focus-visible:!outline-white"
          aria-label="Next period"
          :disabled="!props.canMoveForward"
          @click="emit('next')"
        />
      </div>

      <div class="flex shrink-0 items-center gap-2 max-[359px]:w-full max-[359px]:justify-end">
        <UButton
          icon="i-lucide-search"
          size="sm"
          color="neutral"
          variant="soft"
          :class="[headerButtonClass, 'size-9 justify-center rounded-xl']"
          aria-label="Search journal"
          @click="emit('search')"
        />
        <UButton
          :icon="props.sortOrder === 'desc' ? 'i-lucide-arrow-down-wide-narrow' : 'i-lucide-arrow-up-narrow-wide'"
          size="sm"
          color="neutral"
          variant="soft"
          :class="[headerButtonClass, 'size-9 justify-center rounded-xl']"
          :aria-label="props.sortOrder === 'desc' ? 'Show oldest first' : 'Show newest first'"
          @click="emit('update:sortOrder', props.sortOrder === 'desc' ? 'asc' : 'desc')"
        />
        <UButton
          :icon="alternateView.icon"
          size="sm"
          color="neutral"
          variant="soft"
          :class="[headerButtonClass, 'size-9 justify-center rounded-xl']"
          :aria-label="`Switch to ${alternateView.label} view`"
          @click="emit('update:view', alternateView.value)"
        />
      </div>
    </div>
  </header>
</template>
