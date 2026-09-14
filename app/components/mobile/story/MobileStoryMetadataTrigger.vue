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
    class="flex min-h-11 w-full min-w-0 items-center gap-2.5 rounded-md border-0 appearance-none bg-default px-3 py-2 text-left text-highlighted ring ring-inset ring-accented transition-colors active:bg-elevated focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary md:text-sm"
  >
    <span
      v-if="selected && props.swatch"
      class="size-3.5 shrink-0 rounded-full border border-black/10 dark:border-white/15"
      :style="storyDotStyle(props.swatch)"
      aria-hidden="true"
    />
    <span v-else class="size-3.5 shrink-0 rounded-full border border-dashed border-[color:var(--mobile-ledger-muted)]" aria-hidden="true" />
    <span class="min-w-0 flex-1 truncate text-sm font-medium text-highlighted">{{ props.value || 'No category' }}</span>
    <UIcon name="i-lucide-chevron-down" class="size-4 shrink-0 text-dimmed" aria-hidden="true" />
  </button>
</template>
