<script setup lang="ts">
withDefaults(defineProps<{
  title: string
  description?: string
  icon?: string
  showIcon?: boolean
}>(), {
  icon: 'i-lucide-inbox',
  showIcon: true
})
</script>

<template>
  <div class="mobile-state grid place-items-center rounded-[var(--mobile-surface-radius)] border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] px-[18px] text-center shadow-[var(--mobile-ledger-shadow)]" :class="showIcon ? 'gap-3 py-6' : 'gap-2 py-4'">
    <span v-if="showIcon" class="mobile-row-icon size-12 rounded-[14px] border-0 bg-[color:var(--mobile-ledger-habit-track)]">
      <UIcon :name="icon" class="size-6 text-muted" aria-hidden="true" />
    </span>
    <div>
      <p class="font-display text-base font-extrabold text-[color:var(--mobile-ledger-heading)]">{{ title }}</p>
      <p v-if="description" class="mt-1 text-sm leading-5 text-[color:var(--mobile-ledger-muted)]">{{ description }}</p>
    </div>
    <slot />
  </div>
</template>
