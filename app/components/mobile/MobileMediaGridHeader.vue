<!--
  Invariants:
  Section header for editable media grids: title plus Add. Add stays enabled at the limit (only its aria-label announces the limit); callers explain via a "Media limit reached" toast, so never disable it on atLimit.
  Add never spins: during an upload callers disable it, and their progress card holds the only spinner (owner, 2026-11-30).
  Callers make it sticky (top-0) so Add stays available while a long gallery scrolls beneath, own the two-column grid inside the page/sheet scroll (no nested gallery scroller, no final Add tile), the quiet empty state, and two-axis reordering via useMobileListReorder.
-->
<script setup lang="ts">
const props = withDefaults(defineProps<{
  title?: string
  count: number
  limit: number
  disabled?: boolean
}>(), {
  title: 'Photos and videos',
  disabled: false
})

const emit = defineEmits<{ add: [] }>()
const atLimit = computed(() => props.count >= props.limit)
</script>

<template>
  <div class="flex w-full min-w-0 items-center justify-between gap-3 border-b border-[color:var(--mobile-ledger-divider)] pb-2.5">
    <div class="min-w-0">
      <h3 class="min-w-0 text-sm font-semibold leading-tight text-[color:var(--mobile-ledger-heading)]">
        {{ props.title }}
      </h3>
    </div>
    <UButton
      type="button"
      label="Add"
      icon="i-lucide-plus"
      color="primary"
      variant="soft"
      size="sm"
      class="min-h-10 shrink-0 justify-center rounded-full px-3.5 font-bold"
      :disabled="props.disabled"
      :aria-label="atLimit ? `Media limit reached (${props.limit})` : 'Add media'"
      @click="emit('add')"
    />
  </div>
</template>
