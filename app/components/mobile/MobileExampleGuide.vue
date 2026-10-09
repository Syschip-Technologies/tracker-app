<!--
  Invariants:
  First-use example guide (mobile; mirrors ExampleGuide):
  - Place the guide immediately above a preview that stays faithful to the real card. Left context, right action column with a centered three-quarter-height divider sized by the widest action; equal action widths; a lone action keeps its normal touch-safe height. Create above Hide; Hide only when the preview already offers exploration.
  - Examples are read-only and local: sample history/chart data never changes account data or preferences. Creating from an open example detail raises the editor over it; cancel returns to the example, save reveals the new item.
  - Journal: a divider separates guide and preview; a full day row above the current list month and a date-and-indicators squircle above the current calendar year; neither enters real records or totals.
  - Display dates follow today (including return/midnight); resurfacing keeps a one-year-old source behind today's date. Story guides join measured row height while connectors stay on the cards; Hide on either card dismisses the pair.
  - Dismissal is account-level, and examples disappear automatically once real content exists.
-->
<script setup lang="ts">
const props = defineProps<{
  label: string
  actionLabel?: string
  description?: string
  dismissible?: boolean
  dismissLabel?: string
  placement?: 'internal-header' | 'internal-footer' | 'attached-header' | 'standalone'
}>()

const emit = defineEmits<{ create: []; dismiss: [] }>()

const placementClass = computed(() => {
  switch (props.placement) {
    case 'internal-header':
      return 'border-b border-default/70'
    case 'attached-header':
      return 'rounded-t-md border border-b-0 border-default/70'
    case 'standalone':
      return 'border border-default/70 shadow-sm'
    default:
      return 'border-t border-default/70'
  }
})
</script>

<template>
  <div
    class="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-stretch overflow-hidden bg-[color:var(--example-helper-bg)]"
    :class="placementClass"
  >
    <div class="flex min-w-0 flex-col justify-center px-3 py-2.5">
      <p class="text-[13px] font-semibold leading-snug text-default">{{ props.label }}</p>
      <p v-if="props.description" class="mt-0.5 text-xs leading-snug text-toned">{{ props.description }}</p>
    </div>

    <div class="relative flex flex-col items-stretch justify-center gap-[0.5625rem] px-[0.5625rem] py-3">
      <span aria-hidden="true" class="pointer-events-none absolute left-0 top-1/2 h-3/4 -translate-y-1/2 border-l border-default/70" />
      <AppButton
        v-if="props.actionLabel"
        size="xs"
        class="min-h-9 w-full justify-center whitespace-nowrap px-2.5 py-1 text-center text-xs leading-tight"
        @click="emit('create')"
      >
        <span>{{ props.actionLabel }}</span>
      </AppButton>
      <AppButton
        v-if="props.dismissible"
        tone="example"
        size="xs"
        class="min-h-9 w-full justify-center whitespace-nowrap px-2.5 py-1 text-center text-xs leading-tight"
        :aria-label="props.dismissLabel ?? `Hide ${props.label.toLowerCase()}`"
        @click="emit('dismiss')"
      >
        Hide
      </AppButton>
    </div>
  </div>
</template>
