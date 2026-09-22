<script setup lang="ts">
import type { StoryTimelineDensity } from '~~/lib/domain/storyMobileTimeline'

const props = withDefaults(defineProps<{
  loading?: boolean
  density?: StoryTimelineDensity
  progress?: number | null
  progressLabel?: string
  showActions?: boolean
}>(), {
  loading: false,
  density: 'expanded',
  progress: null,
  progressLabel: 'Life progress',
  showActions: true
})
const emit = defineEmits<{ density: []; add: []; search: []; life: [] }>()
const isExpanded = computed(() => props.density === 'expanded')
const densityToggleIcon = computed(() => isExpanded.value ? 'i-lucide-list-chevrons-down-up' : 'i-lucide-list-chevrons-up-down')
const densityToggleLabel = computed(() => isExpanded.value ? 'Compact timeline cards' : 'Expand timeline cards')
const normalizedProgress = computed(() => props.progress == null
  ? null
  : Math.min(100, Math.max(0, Math.round(props.progress))))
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
        <div class="flex min-w-0 flex-1 items-center">
          <slot name="title">
            <button
              type="button"
              class="group flex min-w-0 items-center gap-0.5 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
              aria-label="Open Life Arc"
              @click="emit('life')"
            >
              <h1 class="mobile-header-title min-w-0 truncate font-display text-xl font-black tracking-tight">My Story</h1>
              <UIcon name="i-lucide-chevrons-up-down" class="size-4 shrink-0 text-[color:var(--mobile-ledger-header-muted)] transition-colors group-active:text-[color:var(--mobile-ledger-header-text)]" aria-hidden="true" />
            </button>
          </slot>
        </div>
        <UButton
          v-if="showActions"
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
        <UButton v-if="showActions" class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header" color="neutral" variant="soft" size="sm" square icon="i-lucide-search" aria-label="Search My Story" @click="emit('search')" />
        <UButton v-if="showActions" class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header" color="neutral" variant="soft" size="sm" square icon="i-lucide-plus" aria-label="Add to My Story" @click="emit('add')" />
      </template>
    </div>
    <div
      v-if="normalizedProgress != null && !loading"
      class="pointer-events-none absolute bottom-[-1px] left-0 right-0 z-20 h-px"
      role="progressbar"
      :aria-label="props.progressLabel"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="normalizedProgress"
    >
      <span class="absolute left-0 top-0 h-0.5 bg-[color:var(--story-header-progress)]" :style="{ width: `${normalizedProgress}%` }" />
      <span
        class="absolute top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-transparent bg-[color:var(--story-header-progress)]"
        :style="{ left: `clamp(3px, ${normalizedProgress}%, calc(100% - 3px))` }"
      />
      <span
        class="absolute top-2 -translate-x-1/2 text-[9px] font-extrabold tabular-nums leading-none text-[color:var(--mobile-ledger-heading)]"
        :style="{ left: `clamp(18px, ${normalizedProgress}%, calc(100% - 18px))` }"
      >{{ normalizedProgress }}%</span>
    </div>
  </header>
</template>

<style scoped>
header {
  --story-header-progress: color-mix(in srgb, var(--story-phase-amber-500) 86%, var(--mobile-ledger-header-text));
}
</style>
