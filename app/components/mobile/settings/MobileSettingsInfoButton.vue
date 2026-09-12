<script setup lang="ts">
defineProps<{
  text: string
  label?: string
  plain?: boolean
  selected?: boolean
}>()

const open = ref(false)
const { content: tooltipContent } = useMobileFloatingContent({
  side: 'top',
  align: 'end',
  sideOffset: 8,
  mobile: true
})
</script>

<template>
  <span class="mobile-settings-info-button inline-flex shrink-0">
    <UTooltip
      v-model:open="open"
      :content="tooltipContent"
      :ui="{ content: 'z-[90] h-auto min-w-0 w-max max-w-[calc(100vw-2rem)] px-3 py-2 text-center text-xs leading-relaxed sm:max-w-72' }"
    >
      <template #content>
        <span class="block max-w-full whitespace-normal break-words [overflow-wrap:anywhere]">
          {{ text }}
        </span>
      </template>
      <UButton
        type="button"
        color="neutral"
        variant="ghost"
        size="xs"
        square
        icon="i-lucide-info"
        :class="plain
          ? [
              'relative size-6 min-h-6 min-w-6 shrink-0 rounded-full !bg-transparent p-0 before:absolute before:-inset-2.5 hover:!bg-transparent active:!bg-transparent focus-visible:!bg-transparent',
              selected ? '!text-[var(--mobile-segmented-selected-text)]' : '!text-[var(--mobile-ledger-muted)]'
            ]
          : 'mobile-icon-button mobile-icon-button--compact shrink-0'"
        :aria-label="label || `More information: ${text}`"
        :aria-expanded="open"
        @click.stop="open = !open"
      />
    </UTooltip>
  </span>
</template>
