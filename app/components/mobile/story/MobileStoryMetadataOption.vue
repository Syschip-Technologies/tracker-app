<script setup lang="ts">
import { storyDotStyle, storySelectedStyle } from '~/utils/storyUi'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  label: string
  swatch?: string | null
  selected: boolean
}>()
</script>

<template>
  <button
    v-bind="$attrs"
    type="button"
    class="inline-flex min-h-11 w-full min-w-0 items-center gap-2 rounded-md border px-3 text-left text-sm font-semibold transition-[background-color,color,transform] active:scale-[0.98]"
    :class="props.selected
      ? 'border-transparent text-[color:var(--mobile-ledger-heading)]'
      : 'border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] text-[color:var(--mobile-ledger-text)]'"
    :style="props.selected && props.swatch ? storySelectedStyle(props.swatch) : undefined"
  >
    <span
      v-if="props.swatch"
      class="size-3 shrink-0 rounded-full border border-black/10 dark:border-white/15"
      :style="storyDotStyle(props.swatch)"
      aria-hidden="true"
    />
    <span
      v-else
      class="size-3 shrink-0 rounded-full border border-dashed border-[color:var(--mobile-ledger-muted)]"
      aria-hidden="true"
    />
    <span class="min-w-0 flex-1 break-words leading-snug [overflow-wrap:anywhere]">{{ props.label }}</span>
  </button>
</template>
