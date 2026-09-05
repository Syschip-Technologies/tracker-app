<script setup lang="ts">
import type { StoryTimelineDensity } from '~~/lib/domain/storyMobileTimeline'

const props = withDefaults(defineProps<{ loading?: boolean; density?: StoryTimelineDensity }>(), {
  loading: false,
  density: 'compact'
})
const emit = defineEmits<{ density: []; add: []; search: []; year: []; life: [] }>()
const menuOpen = ref(false)
const menuItems = computed(() => [[
  { label: 'Search', icon: 'i-lucide-search', onSelect: () => { menuOpen.value = false; emit('search') } },
  { label: 'Jump to year', icon: 'i-lucide-calendar-search', onSelect: () => { menuOpen.value = false; emit('year') } },
  { label: 'Life Arc', icon: 'i-lucide-chart-no-axes-column-increasing', onSelect: () => { menuOpen.value = false; emit('life') } }
]])
</script>

<template>
  <header class="mobile-root-tab-header mobile-root-tab-header--edge relative z-20 bg-[var(--mobile-ledger-header)] text-[color:var(--mobile-ledger-header-text)] shadow-[var(--mobile-ledger-header-shadow)]">
    <div class="mobile-root-tab-header-inner flex items-center gap-2 px-[var(--mobile-page-x)]">
      <template v-if="loading">
        <USkeleton class="h-5 w-24 flex-1 rounded" />
        <USkeleton class="size-[38px] rounded-full" />
        <USkeleton class="size-[38px] rounded-full" />
        <USkeleton class="size-[38px] rounded-full" />
      </template>
      <template v-else>
        <h1 class="mobile-header-title min-w-0 flex-1 font-display text-xl font-black tracking-tight">My Story</h1>
        <UButton class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header" color="neutral" variant="soft" size="sm" square :icon="props.density === 'compact' ? 'i-lucide-maximize-2' : 'i-lucide-minimize-2'" :aria-label="props.density === 'compact' ? 'Expand timeline cards' : 'Compact timeline cards'" @click="emit('density')" />
        <UButton class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header" color="neutral" variant="soft" size="sm" square icon="i-lucide-plus" aria-label="Add to My Story" @click="emit('add')" />
        <UDropdownMenu v-model:open="menuOpen" :items="menuItems" :content="{ align: 'end', sideOffset: 6 }">
          <UButton class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header" color="neutral" variant="soft" size="sm" square icon="i-lucide-ellipsis-vertical" aria-label="Story options" />
        </UDropdownMenu>
      </template>
    </div>
  </header>
</template>
