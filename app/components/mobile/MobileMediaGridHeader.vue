<!--
  Invariants:
  Editable media wraps into a two-column grid inside the owning page or sheet scroll; never a nested gallery scroller. Add and the count/limit live in this section header, which stays available while a long gallery passes beneath it (no final Add tile). Empty state is quiet and non-interactive. Grid reordering follows both pointer axes.
-->
<script setup lang="ts">
const props = withDefaults(defineProps<{
  title?: string
  count: number
  limit: number
  disabled?: boolean
  loading?: boolean
}>(), {
  title: 'Photos and videos',
  disabled: false,
  loading: false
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
      :loading="props.loading"
      :disabled="props.disabled"
      :aria-label="atLimit ? `Media limit reached (${props.limit})` : 'Add media'"
      @click="emit('add')"
    />
  </div>
</template>
