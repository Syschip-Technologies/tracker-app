<script setup lang="ts">
const props = withDefaults(defineProps<{
  title: string
  description?: string
  tone?: 'surface' | 'ledger'
}>(), {
  tone: 'surface'
})
</script>

<template>
  <header
    class="shrink-0 border-b"
    :class="props.tone === 'ledger'
      ? 'border-[color:var(--mobile-ledger-header-border)] bg-[var(--mobile-ledger-header)] text-[var(--mobile-ledger-header-text)] shadow-[var(--mobile-ledger-header-shadow)]'
      : 'border-[color:var(--mobile-ledger-divider)] bg-[var(--mobile-ledger-card)] text-[var(--mobile-ledger-heading)] shadow-[inset_0_1px_0_var(--mobile-ledger-divider)]'"
  >
    <div class="grid min-h-[calc(var(--mobile-page-header-height)+var(--native-safe-area-top))] grid-cols-[minmax(44px,1fr)_minmax(0,20rem)_minmax(44px,1fr)] items-center gap-x-2 px-[var(--mobile-page-x)] pb-[13px] pt-[calc(var(--native-safe-area-top)+9px)]">
      <div class="flex min-h-[38px] min-w-[38px] items-center justify-start">
        <slot name="leading" />
      </div>
      <div class="min-w-0 text-center">
        <h2
          class="line-clamp-2 text-balance font-display text-[15px] font-extrabold leading-tight"
          :class="props.tone === 'ledger' ? 'text-[var(--mobile-ledger-header-text)]' : 'text-[var(--mobile-ledger-heading)]'"
        >
          {{ props.title }}
        </h2>
        <p
          v-if="props.description"
          class="mt-1 line-clamp-2 text-pretty text-[11px] font-semibold leading-tight"
          :class="props.tone === 'ledger' ? 'text-[var(--mobile-ledger-header-muted)]' : 'text-[var(--mobile-ledger-muted)]'"
        >
          {{ props.description }}
        </p>
      </div>
      <div class="flex min-h-[38px] min-w-[38px] items-center justify-end">
        <slot name="actions" />
      </div>
    </div>
  </header>
</template>
