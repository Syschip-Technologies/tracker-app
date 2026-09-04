<script setup lang="ts">
const props = withDefaults(defineProps<{
  loading?: boolean
}>(), {
  loading: false
})

const emit = defineEmits<{
  add: []
  manage: []
}>()
</script>

<template>
  <header
    class="mobile-root-tab-header mobile-root-tab-header--edge relative z-20 bg-[var(--mobile-ledger-header)] text-[color:var(--mobile-ledger-header-text)] shadow-[var(--mobile-ledger-header-shadow)]"
  >
    <div class="mobile-root-tab-header-inner flex items-center gap-2 px-[var(--mobile-page-x)]">
      <template v-if="props.loading">
        <USkeleton class="h-4 w-16 flex-1 rounded" />
        <USkeleton class="size-[38px] rounded-full" />
        <USkeleton class="size-[38px] rounded-full" />
      </template>
      <template v-else>
        <h1 class="mobile-header-title min-w-0 flex-1 font-display text-xl font-black tracking-tight">Habits</h1>
        <UButton
          class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header"
          color="neutral"
          variant="soft"
          size="sm"
          square
          icon="i-lucide-list"
          aria-label="Manage habits"
          @click="emit('manage')"
        />
        <UButton
          class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header"
          color="neutral"
          variant="soft"
          size="sm"
          square
          icon="i-lucide-plus"
          aria-label="Add habit"
          @click="emit('add')"
        />
      </template>
    </div>
  </header>
</template>
