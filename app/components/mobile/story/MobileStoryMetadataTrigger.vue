<script setup lang="ts">
import { storyDotStyle, storySelectedStyle } from '~/utils/storyUi'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{
  label: string
  value?: string | null
  swatch?: string | null
  emptyIcon?: string
}>(), {
  value: null,
  swatch: null,
  emptyIcon: 'i-lucide-plus'
})

const selected = computed(() => Boolean(props.value && props.swatch))
</script>

<template>
  <button
    v-bind="$attrs"
    type="button"
    class="inline-flex max-w-full min-w-0 min-h-9 items-center justify-center gap-1.5 rounded-full border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] px-3 text-[11px] font-bold leading-none shadow-none transition-[background-color,color,box-shadow]"
    :class="selected ? 'text-[color:var(--mobile-ledger-heading)]' : 'text-[color:var(--mobile-ledger-muted)]'"
    :style="selected && props.swatch ? storySelectedStyle(props.swatch) : undefined"
  >
    <span
      v-if="selected && props.swatch"
      class="size-3 shrink-0 rounded-full border border-black/10 dark:border-white/15"
      :style="storyDotStyle(props.swatch)"
      aria-hidden="true"
    />
    <UIcon v-else :name="props.emptyIcon" class="size-3.5 shrink-0 text-primary" aria-hidden="true" />
    <span class="shrink-0 font-semibold text-[color-mix(in_srgb,currentColor_72%,var(--mobile-ledger-muted))]">{{ props.label }}</span>
    <span v-if="props.value" class="min-w-0 truncate font-extrabold">· {{ props.value }}</span>
  </button>
</template>
