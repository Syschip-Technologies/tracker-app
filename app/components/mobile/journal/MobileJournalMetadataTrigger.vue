<!--
  Invariants:
  One chip spec (the Today card's): 28px visible with a 44px touch target; density only picks the surface token (Today field vs ledger field).
-->
<script setup lang="ts">
import type { JournalSwatch } from '~~/lib/domain/journal'
import { journalDotStyle, journalSelectedStyle } from '~/utils/journalUi'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{
  label: string
  value?: string | null
  swatch?: JournalSwatch | null
  emptyIcon?: string
  density?: 'compact' | 'sheet'
}>(), {
  value: null,
  swatch: null,
  emptyIcon: 'i-lucide-plus',
  density: 'sheet'
})

const selected = computed(() => Boolean(props.value && props.swatch))
</script>

<template>
  <button
    v-bind="$attrs"
    type="button"
    class="relative inline-flex min-h-7 max-w-full min-w-0 items-center justify-center gap-1 rounded-[7px] px-[9px] text-caption font-bold leading-none transition-[background-color,color,box-shadow] before:absolute before:inset-x-0 before:-inset-y-2 data-[active=true]:shadow-[0_0_0_2px_color-mix(in_srgb,var(--ui-primary)_13%,transparent)]"
    :class="[
      props.density === 'compact' ? 'bg-[var(--mobile-today-field)]' : 'bg-[color:var(--mobile-ledger-field)]',
      selected ? 'text-[color:var(--mobile-ledger-heading)]' : 'text-[color:var(--mobile-ledger-muted)]'
    ]"
    :style="selected && props.swatch ? journalSelectedStyle(props.swatch) : undefined"
  >
    <span
      v-if="selected && props.swatch"
      class="size-3 shrink-0 rounded-full border border-black/10 dark:border-white/15"
      :style="journalDotStyle(props.swatch)"
      aria-hidden="true"
    />
    <UIcon v-else :name="props.emptyIcon" class="size-3.5 shrink-0 text-primary" aria-hidden="true" />
    <span class="shrink-0 font-semibold text-[color-mix(in_srgb,currentColor_72%,var(--mobile-ledger-muted))]">{{ props.label }}</span>
    <span v-if="props.value" class="min-w-0 truncate font-extrabold">· {{ props.value }}</span>
  </button>
</template>
