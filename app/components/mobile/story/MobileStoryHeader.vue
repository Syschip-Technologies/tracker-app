<script setup lang="ts">
defineProps<{ loading?: boolean }>()
const emit = defineEmits<{ life: []; menu: [] }>()
</script>

<template>
  <header class="mobile-root-tab-header mobile-root-tab-header--edge relative z-20 bg-[var(--mobile-ledger-header)] text-[color:var(--mobile-ledger-header-text)] shadow-[var(--mobile-ledger-header-shadow)]">
    <div class="mobile-root-tab-header-inner flex items-center gap-2 px-[var(--mobile-page-x)]">
      <template v-if="loading">
        <USkeleton class="h-5 w-24 flex-1 rounded" />
        <USkeleton class="size-[38px] rounded-full" />
        <USkeleton class="size-[38px] rounded-full" />
      </template>
      <template v-else>
        <h1 class="mobile-header-title min-w-0 flex-1 font-display text-xl font-black tracking-tight">My Story</h1>
        <UButton class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header" color="neutral" variant="soft" size="sm" square icon="i-lucide-chart-no-axes-column-increasing" aria-label="Open Life Arc" @click="emit('life')" />
        <UButton class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header" color="neutral" variant="soft" size="sm" square icon="i-lucide-ellipsis-vertical" aria-label="Story options" @click="emit('menu')" />
      </template>
    </div>
  </header>
</template>
