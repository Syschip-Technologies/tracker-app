<script setup lang="ts">
import { storyDotStyle } from '~/utils/storyUi'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{
  label: string
  value?: string | null
  swatch?: string | null
}>(), {
  value: null,
  swatch: null
})

const selected = computed(() => Boolean(props.value && props.swatch))
</script>

<template>
  <button
    v-bind="$attrs"
    type="button"
    class="flex min-h-12 w-full min-w-0 items-center gap-3 rounded-md border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] px-3 py-2.5 text-left text-[color:var(--mobile-ledger-heading)] shadow-none transition-colors active:bg-[color:color-mix(in_srgb,var(--ui-primary)_8%,var(--mobile-ledger-field))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
  >
    <span
      v-if="selected && props.swatch"
      class="size-3.5 shrink-0 rounded-full border border-black/10 dark:border-white/15"
      :style="storyDotStyle(props.swatch)"
      aria-hidden="true"
    />
    <span v-else class="size-3.5 shrink-0 rounded-full border border-dashed border-[color:var(--mobile-ledger-muted)]" aria-hidden="true" />
    <span class="min-w-0 flex-1">
      <span class="block text-[11px] font-semibold leading-none text-[color:var(--mobile-ledger-muted)]">{{ props.label }}</span>
      <span class="mt-1 block min-w-0 text-pretty text-sm font-bold leading-snug">{{ props.value || 'No category' }}</span>
    </span>
    <UIcon name="i-lucide-chevron-down" class="size-4 shrink-0 text-[color:var(--mobile-ledger-muted)]" aria-hidden="true" />
  </button>
</template>
