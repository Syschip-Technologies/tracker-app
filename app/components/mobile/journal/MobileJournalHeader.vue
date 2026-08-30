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
  <header class="mobile-journal-page-header mobile-root-tab-header mobile-root-tab-header--edge text-[color:var(--mobile-ledger-header-text)] shadow-[0_10px_28px_rgba(15,23,42,0.16)]" style="background: var(--mobile-ledger-header)">
    <div class="mobile-root-tab-header-inner flex items-center gap-2 px-[var(--mobile-page-x)]">
      <div class="flex min-w-0 flex-1 items-center gap-3">
        <UButton
          icon="i-lucide-chevron-left"
          size="xs"
          color="neutral"
          variant="ghost"
          class="mobile-icon-button mobile-icon-button--header directional-chevron-button mobile-date-chevron-button shrink-0"
          aria-label="Previous period"
          @click="emit('previous')"
        />
        <h1 class="min-w-0 text-balance font-display text-xl font-black tracking-tight">{{ props.label }}</h1>
        <UButton
          icon="i-lucide-chevron-right"
          size="xs"
          color="neutral"
          variant="ghost"
          class="mobile-icon-button mobile-icon-button--header directional-chevron-button mobile-date-chevron-button shrink-0"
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
        class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header"
        aria-label="Search journal"
        @click="emit('search')"
      />
      <UButton
        :icon="props.sortOrder === 'desc' ? 'i-lucide-arrow-down-wide-narrow' : 'i-lucide-arrow-up-narrow-wide'"
        size="sm"
        color="neutral"
        variant="soft"
        class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header"
        :aria-label="props.sortOrder === 'desc' ? 'Show oldest first' : 'Show newest first'"
        @click="emit('update:sortOrder', props.sortOrder === 'desc' ? 'asc' : 'desc')"
      />
      <UButton
        :icon="alternateView.icon"
        size="sm"
        color="neutral"
        variant="soft"
        class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header"
        :aria-label="`Switch to ${alternateView.label} view`"
        @click="emit('update:view', alternateView.value)"
      />
    </div>
  </header>
</template>
