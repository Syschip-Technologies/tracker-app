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
    <div class="flex min-w-0 items-baseline gap-2">
      <h3 class="min-w-0 text-sm font-semibold leading-tight text-[color:var(--mobile-ledger-heading)]">
        {{ props.title }}
      </h3>
      <span class="shrink-0 tabular-nums text-xs font-semibold text-[color:var(--mobile-ledger-muted)]">
        {{ props.count }}/{{ props.limit }}
      </span>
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
      :disabled="props.disabled || atLimit"
      :aria-label="atLimit ? `Media limit reached (${props.limit})` : 'Add media'"
      @click="emit('add')"
    />
  </div>
</template>
