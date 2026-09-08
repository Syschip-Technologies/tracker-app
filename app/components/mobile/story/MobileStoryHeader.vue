<script setup lang="ts">
import type { StoryTimelineDensity } from '~~/lib/domain/storyMobileTimeline'

const props = withDefaults(defineProps<{
  loading?: boolean
  density?: StoryTimelineDensity
  lifeProgress?: number | null
}>(), {
  loading: false,
  density: 'compact',
  lifeProgress: null
})
const emit = defineEmits<{ density: []; add: []; search: []; life: [] }>()
const menuOpen = ref(false)
const isExpanded = computed(() => props.density === 'expanded')
const densityToggleIcon = computed(() => isExpanded.value ? 'i-lucide-minimize-2' : 'i-lucide-maximize-2')
const densityToggleLabel = computed(() => isExpanded.value ? 'Compact timeline cards' : 'Expand timeline cards')
const normalizedLifeProgress = computed(() => props.lifeProgress == null
  ? null
  : Math.min(100, Math.max(0, Math.round(props.lifeProgress))))
const menuItems = computed(() => [[
  { label: 'Search', icon: 'i-lucide-search', onSelect: () => { menuOpen.value = false; emit('search') } },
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
        <UButton
          :key="props.density"
          class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header"
          color="neutral"
          variant="soft"
          size="sm"
          square
          :icon="densityToggleIcon"
          :aria-label="densityToggleLabel"
          :aria-pressed="isExpanded"
          @click="emit('density')"
        />
        <UButton class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header" color="neutral" variant="soft" size="sm" square icon="i-lucide-plus" aria-label="Add to My Story" @click="emit('add')" />
        <UDropdownMenu v-model:open="menuOpen" :items="menuItems" :content="{ align: 'end', sideOffset: 6 }">
          <UButton class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header" color="neutral" variant="soft" size="sm" square icon="i-lucide-ellipsis-vertical" aria-label="Story options" />
        </UDropdownMenu>
      </template>
    </div>
    <div
      v-if="normalizedLifeProgress != null && !loading"
      class="pointer-events-none absolute bottom-[-1px] left-[max(var(--mobile-page-x),var(--native-safe-area-left))] right-[max(var(--mobile-page-x),var(--native-safe-area-right))] z-20 h-px"
      role="progressbar"
      aria-label="Life progress"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="normalizedLifeProgress"
    >
      <span class="absolute left-0 top-0 h-0.5 bg-[color:var(--mobile-ledger-header-text)]" :style="{ width: `${normalizedLifeProgress}%` }" />
      <span
        class="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[color:var(--mobile-ledger-header-text)] ring-2 ring-[color:var(--mobile-ledger-header)]"
        :style="{ left: `${normalizedLifeProgress}%` }"
      />
      <span
        class="absolute top-1.5 -translate-x-1/2 text-[9px] font-extrabold tabular-nums leading-none text-[color:var(--mobile-ledger-heading)]"
        :style="{ left: `${normalizedLifeProgress}%` }"
      >{{ normalizedLifeProgress }}%</span>
    </div>
  </header>
</template>
