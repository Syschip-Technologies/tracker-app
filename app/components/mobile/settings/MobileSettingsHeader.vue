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
  <MobileFullscreenHeader
    v-if="resolvedBackTo"
    :title="title"
    edge
  >
    <template #leading>
      <UButton
        :to="resolvedBackTo"
        color="neutral"
        variant="soft"
        size="xs"
        square
        icon="i-lucide-chevron-left"
        aria-label="Back"
        class="mobile-icon-button directional-chevron-button"
      />
    </template>
    <template #actions>
      <slot name="actions" />
    </template>
  </MobileFullscreenHeader>

  <header
    v-else
    class="shrink-0 mobile-root-tab-header mobile-root-tab-header--edge bg-[var(--mobile-ledger-header)] shadow-[var(--mobile-ledger-header-shadow)]"
  >
    <div class="mobile-root-tab-header-inner grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5">
      <h1 class="mobile-header-title min-w-0 justify-self-start line-clamp-2 text-left font-display text-xl font-black tracking-[-0.025em] text-[var(--mobile-ledger-header-text)]">
        {{ title }}
      </h1>
      <div class="flex min-h-[38px] min-w-[38px] items-center justify-end">
        <slot name="actions" />
      </div>
    </div>
  </header>
</template>
