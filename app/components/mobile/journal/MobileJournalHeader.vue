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
</script>

<template>
  <header class="-mt-[var(--mobile-shell-content-top-safe,0px)] px-[var(--mobile-page-x)] pb-4 pt-[max(14px,var(--native-safe-area-top))] text-[color:var(--mobile-ledger-header-text)] shadow-[0_10px_28px_rgba(15,23,42,0.16)]" style="background: var(--mobile-ledger-header)">
    <div class="flex items-center gap-2">
      <div class="flex min-w-0 flex-1 items-center gap-1">
        <button type="button" class="flex size-10 items-center justify-center rounded-xl bg-white/10 text-white active:bg-white/20" aria-label="Previous period" @click="emit('previous')">
          <UIcon name="i-lucide-chevron-left" class="size-4" />
        </button>
        <h1 class="min-w-0 px-1 font-display text-xl font-black tracking-tight">{{ props.label }}</h1>
        <button type="button" class="flex size-10 items-center justify-center rounded-xl bg-white/10 text-white active:bg-white/20 disabled:opacity-35" aria-label="Next period" :disabled="!props.canMoveForward" @click="emit('next')">
          <UIcon name="i-lucide-chevron-right" class="size-4" />
        </button>
      </div>

      <button type="button" class="flex size-10 items-center justify-center rounded-xl bg-white/10 text-white active:bg-white/20" aria-label="Search journal" @click="emit('search')">
        <UIcon name="i-lucide-search" class="size-[18px]" />
      </button>
      <button
        type="button"
        class="flex size-10 items-center justify-center rounded-xl bg-white/10 text-white active:bg-white/20"
        :aria-label="props.sortOrder === 'desc' ? 'Show oldest first' : 'Show newest first'"
        @click="emit('update:sortOrder', props.sortOrder === 'desc' ? 'asc' : 'desc')"
      >
        <UIcon :name="props.sortOrder === 'desc' ? 'i-lucide-arrow-down-wide-narrow' : 'i-lucide-arrow-up-narrow-wide'" class="size-[18px]" />
      </button>
      <div class="flex rounded-xl bg-black/15 p-1" aria-label="Journal view">
        <button
          v-for="option in [{ value: 'list', icon: 'i-lucide-list' }, { value: 'calendar', icon: 'i-lucide-calendar-days' }] as const"
          :key="option.value"
          type="button"
          class="flex size-8 items-center justify-center rounded-lg text-white/70"
          :class="props.view === option.value ? 'bg-white !text-[color:var(--mobile-ledger-header-solid)] shadow-sm' : ''"
          :aria-label="`${option.value} view`"
          :aria-pressed="props.view === option.value"
          @click="emit('update:view', option.value)"
        >
          <UIcon :name="option.icon" class="size-4" />
        </button>
      </div>
    </div>
  </header>
</template>
