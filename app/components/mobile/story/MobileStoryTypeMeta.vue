<script setup lang="ts">
defineProps<{ kind: 'memory' | 'phase' }>()
</script>

<template>
  <span class="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[color:var(--mobile-ledger-muted)]">
    <span v-if="kind === 'memory'" class="size-1.5 rounded-full bg-current" aria-hidden="true" />
    <span v-else class="relative h-2 w-4" aria-hidden="true">
      <span class="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-current" />
      <span class="absolute left-0 top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-current" />
      <span class="absolute right-0 top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-current" />
    </span>
    {{ kind === 'phase' ? 'Phase' : 'Memory' }}
  </span>
</template>
