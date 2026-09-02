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
    class="shrink-0"
    :class="resolvedBackTo
      ? 'mobile-secondary-header mobile-secondary-header--edge'
      : 'mobile-root-tab-header mobile-root-tab-header--edge bg-[var(--mobile-ledger-header)] shadow-[var(--mobile-ledger-header-shadow)]'"
  >
    <div
      class="grid items-center"
      :class="resolvedBackTo
        ? 'mobile-secondary-header-inner grid-cols-[28px_minmax(0,1fr)_auto] gap-x-5'
        : 'mobile-root-tab-header-inner grid-cols-[minmax(0,1fr)_auto] gap-x-2.5'"
    >
      <div v-if="resolvedBackTo" class="flex size-7 items-center">
        <UButton
          :to="resolvedBackTo"
          color="neutral"
          variant="soft"
          icon="i-lucide-chevron-left"
          aria-label="Back"
          class="mobile-icon-button directional-chevron-button"
        />
      </div>
      <h1
        class="min-w-0 justify-self-start line-clamp-2 text-left font-display text-xl font-black leading-[1.1] tracking-[-0.025em]"
        :class="resolvedBackTo ? 'text-[var(--mobile-ledger-heading)]' : 'text-[var(--mobile-ledger-header-text)]'"
      >{{ title }}</h1>
      <div class="flex min-h-[38px] min-w-[38px] items-center justify-end">
        <slot name="actions" />
      </div>
    </div>
  </header>
</template>
