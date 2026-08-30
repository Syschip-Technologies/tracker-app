<script setup lang="ts">
defineProps<{
  title: string
  description?: string
}>()
</script>

<template>
  <div class="flex min-h-[62px] items-center gap-3 border-b border-[var(--mobile-ledger-divider)] px-[13px] py-2.5 last:border-b-0 max-[370px]:gap-2 max-[370px]:px-[11px]">
    <div class="min-w-0 flex-1">
      <p class="text-sm font-semibold leading-tight text-[var(--mobile-ledger-heading)]">{{ title }}</p>
      <p v-if="description" class="mt-0.5 max-w-[210px] text-[11.5px] leading-[1.35] text-[var(--mobile-ledger-muted)]">{{ description }}</p>
    </div>
    <div class="flex min-w-0 flex-[0_1_auto] items-center justify-end">
      <slot />
    </div>
  </div>
</template>
