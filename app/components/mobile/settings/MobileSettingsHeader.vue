<script setup lang="ts">
const props = defineProps<{
  title: string
  backTo?: string
}>()

const route = useRoute()

const resolvedBackTo = computed(() => {
  if (!props.backTo) return undefined
  return route.query.mobileShell === '1'
    ? { path: props.backTo, query: { mobileShell: '1' } }
    : props.backTo
})
</script>

<template>
  <header
    class="mobile-root-tab-header -mx-[var(--mobile-page-x)] -mb-0.5 -mt-2.5 bg-[var(--mobile-ledger-header)] shadow-[var(--mobile-ledger-header-shadow)]"
  >
    <div
      class="mobile-root-tab-header-inner grid items-center gap-x-2.5"
      :class="resolvedBackTo ? 'grid-cols-[38px_minmax(0,1fr)_auto]' : 'grid-cols-[minmax(0,1fr)_auto]'"
    >
      <div v-if="resolvedBackTo" class="flex min-h-[38px] min-w-[38px] items-center">
        <UButton
          :to="resolvedBackTo"
          color="neutral"
          variant="soft"
          icon="i-lucide-chevron-left"
          aria-label="Back"
          class="mobile-icon-button mobile-icon-button--header directional-chevron-button"
        />
      </div>
      <h1 class="max-w-[190px] justify-self-start truncate text-left font-display text-xl font-black leading-[1.15] tracking-[-0.025em] text-[var(--mobile-ledger-header-text)]">{{ title }}</h1>
      <div class="flex min-h-[38px] min-w-[38px] items-center justify-end">
        <slot name="actions" />
      </div>
    </div>
  </header>
</template>
