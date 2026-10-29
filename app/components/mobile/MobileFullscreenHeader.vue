<!--
  Invariants:
  The one secondary header: 15px extrabold Outfit title, 11px semibold muted description; centred unless layout="title-leading" (search screens: chevron-left back in #leading, the search field in #title).
  #title replaces the visible title block and keeps the title as a screen-reader heading.
-->
<script setup lang="ts">
import type { StyleValue } from 'vue'

const props = withDefaults(defineProps<{
  title: string
  description?: string
  titleIcon?: string
  tone?: 'surface' | 'ledger'
  layout?: 'balanced' | 'title-leading' | 'centered-actions'
  titleSize?: 'default' | 'large'
  headerStyle?: StyleValue
  edge?: boolean
}>(), {
  tone: 'surface',
  layout: 'balanced',
  titleSize: 'default',
  edge: false
})
</script>

<template>
  <header
    class="mobile-fullscreen-header relative w-full min-w-0 max-w-full shrink-0"
    :data-tone="props.tone"
    :style="props.headerStyle"
    :class="props.tone === 'ledger'
      ? 'border-b border-[color:var(--mobile-ledger-header-border)] bg-[var(--mobile-ledger-header)] text-[var(--mobile-ledger-header-text)] shadow-[var(--mobile-ledger-header-shadow)]'
      : ['mobile-secondary-header', props.edge ? 'mobile-secondary-header--edge' : null]"
  >
    <div
      class="mobile-secondary-header-inner w-full min-w-0 max-w-full items-center"
      :class="props.layout === 'centered-actions'
        ? 'relative flex justify-center'
        : props.layout === 'title-leading'
          ? ['grid gap-x-3', $slots.actions ? 'grid-cols-[28px_minmax(0,1fr)_auto]' : 'grid-cols-[28px_minmax(0,1fr)]']
          : 'grid grid-cols-[minmax(44px,1fr)_minmax(0,20rem)_minmax(44px,1fr)] gap-x-5'"
    >
      <div
        class="flex min-h-[38px] min-w-0 items-center justify-start"
        :class="props.layout === 'centered-actions'
          ? 'absolute bottom-3 left-[max(var(--mobile-page-x),var(--native-safe-area-left))] top-[calc(var(--native-safe-area-top)+10px)] min-w-7'
          : props.layout === 'title-leading' ? 'min-w-7' : 'min-w-[38px]'"
      >
        <slot name="leading" />
      </div>
      <div
        class="min-w-0 flex flex-col"
        :class="props.layout === 'centered-actions' ? 'mx-11 flex-1 items-center' : props.layout === 'title-leading' ? 'items-start' : 'items-center'"
      >
        <h2 v-if="$slots.title" class="sr-only">{{ props.title }}</h2>
        <slot name="title">
        <div class="inline-flex min-w-0 max-w-full items-center gap-1.5" :class="props.layout === 'title-leading' ? 'justify-start' : 'justify-center'">
          <UIcon
            v-if="props.titleIcon"
            :name="props.titleIcon"
            class="size-[18px] shrink-0"
            :class="props.tone === 'ledger' ? 'text-[var(--mobile-ledger-header-text)]' : 'text-[var(--mobile-ledger-heading)]'"
            aria-hidden="true"
          />
          <h2
            class="mobile-header-title min-w-0 line-clamp-2 text-balance font-display font-extrabold"
            :class="[
              props.titleSize === 'large' ? 'text-xl' : 'text-[15px]',
              props.layout === 'centered-actions' ? '[overflow-wrap:anywhere]' : '',
              props.tone === 'ledger' ? 'text-[var(--mobile-ledger-header-text)]' : 'text-[var(--mobile-ledger-heading)]',
              props.layout === 'title-leading' ? 'text-left' : 'text-center'
            ]"
          >
            {{ props.title }}
          </h2>
        </div>
        <p
          v-if="props.description"
          class="mt-1 line-clamp-2 text-pretty text-caption font-semibold leading-tight"
          :class="[props.tone === 'ledger' ? 'text-[var(--mobile-ledger-header-muted)]' : 'text-[var(--mobile-ledger-muted)]', props.layout === 'title-leading' ? 'text-left' : 'text-center']"
        >
          {{ props.description }}
        </p>
        </slot>
      </div>
      <div
        v-if="$slots.actions || props.layout !== 'title-leading'"
        class="flex min-h-[38px] min-w-0 items-center justify-end"
        :class="props.layout === 'centered-actions'
          ? 'absolute bottom-3 right-[max(var(--mobile-page-x),var(--native-safe-area-right))] top-[calc(var(--native-safe-area-top)+10px)] min-w-7'
          : 'min-w-[38px]'"
      >
        <div class="mobile-fullscreen-header-actions flex shrink-0 items-center gap-2">
          <slot name="actions" />
        </div>
      </div>
    </div>
  </header>
</template>
