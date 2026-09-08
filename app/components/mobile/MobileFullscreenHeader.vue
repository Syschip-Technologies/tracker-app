<script setup lang="ts">
const props = withDefaults(defineProps<{
  title: string
  description?: string
  titleIcon?: string
  tone?: 'surface' | 'ledger'
  layout?: 'balanced' | 'title-leading'
  edge?: boolean
}>(), {
  tone: 'surface',
  layout: 'balanced',
  edge: false
})
</script>

<template>
  <header
    class="mobile-fullscreen-header relative shrink-0"
    :data-tone="props.tone"
    :class="props.tone === 'ledger'
      ? 'border-b border-[color:var(--mobile-ledger-header-border)] bg-[var(--mobile-ledger-header)] text-[var(--mobile-ledger-header-text)] shadow-[var(--mobile-ledger-header-shadow)]'
      : ['mobile-secondary-header', props.edge ? 'mobile-secondary-header--edge' : null]"
  >
    <div
      class="mobile-secondary-header-inner grid items-center"
      :class="props.layout === 'title-leading'
        ? 'grid-cols-[28px_minmax(0,1fr)_auto] gap-x-3'
        : 'grid-cols-[minmax(44px,1fr)_minmax(0,20rem)_minmax(44px,1fr)] gap-x-5'"
    >
      <div class="flex min-h-[38px] items-center justify-start" :class="props.layout === 'title-leading' ? 'min-w-7' : 'min-w-[38px]'">
        <slot name="leading" />
      </div>
      <div class="min-w-0 flex flex-col" :class="props.layout === 'title-leading' ? 'items-start' : 'items-center'">
        <div class="inline-flex max-w-full items-center gap-1.5" :class="props.layout === 'title-leading' ? 'justify-start' : 'justify-center'">
          <UIcon
            v-if="props.titleIcon"
            :name="props.titleIcon"
            class="size-[18px] shrink-0"
            :class="props.tone === 'ledger' ? 'text-[var(--mobile-ledger-header-text)]' : 'text-[var(--mobile-ledger-heading)]'"
            aria-hidden="true"
          />
          <h2
            class="mobile-header-title line-clamp-2 text-balance font-display text-[15px] font-extrabold"
            :class="[props.tone === 'ledger' ? 'text-[var(--mobile-ledger-header-text)]' : 'text-[var(--mobile-ledger-heading)]', props.layout === 'title-leading' ? 'text-left' : 'text-center']"
          >
            {{ props.title }}
          </h2>
        </div>
        <p
          v-if="props.description"
          class="mt-1 line-clamp-2 text-pretty text-[11px] font-semibold leading-tight"
          :class="[props.tone === 'ledger' ? 'text-[var(--mobile-ledger-header-muted)]' : 'text-[var(--mobile-ledger-muted)]', props.layout === 'title-leading' ? 'text-left' : 'text-center']"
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
