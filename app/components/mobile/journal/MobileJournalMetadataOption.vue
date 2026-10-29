<script setup lang="ts">
import type { JournalSwatch } from '~~/lib/domain/journal'
import { journalDotStyle, journalSelectedStyle } from '~/utils/journalUi'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{
  label: string
  swatch: JournalSwatch
  selected: boolean
  density?: 'compact' | 'grid'
}>(), {
  density: 'grid'
})
</script>

<template>
  <button
    v-bind="$attrs"
    type="button"
    class="inline-flex min-w-0 items-center border font-semibold transition-[background-color,color,transform] active:scale-[0.98]"
    :class="[
      props.density === 'compact'
        ? 'min-h-7 gap-1.5 whitespace-nowrap rounded-md px-2.5 text-xs'
        : 'min-h-11 w-full gap-2 rounded-md px-3 text-left text-sm',
      props.selected
        ? 'border-transparent text-[color:var(--mobile-ledger-heading)]'
        : 'border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] text-[color:var(--mobile-ledger-text)]'
    ]"
    :style="props.selected ? journalSelectedStyle(props.swatch) : undefined"
  >
    <span class="size-3 shrink-0 rounded-full border border-black/10 dark:border-white/15" :style="journalDotStyle(props.swatch)" aria-hidden="true" />
    <span class="min-w-0 flex-1 truncate">{{ props.label }}</span>
  </button>
</template>
