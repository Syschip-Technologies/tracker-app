<script setup lang="ts">
defineProps<{ dateRange: string; mobile?: boolean }>()
</script>

<template>
  <MobileLedgerCard v-if="mobile" label="Weekly Review" icon="i-lucide-calendar-days">
    <div class="flex min-w-0 items-center justify-between gap-3">
      <p class="min-w-0 text-sm text-[var(--mobile-ledger-muted)]">{{ dateRange }}</p>
      <UButton to="/app/review" color="neutral" variant="outline" size="sm" class="shrink-0">Open</UButton>
    </div>
  </MobileLedgerCard>
  <section v-else class="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-bg)] px-4 py-3">
    <div class="min-w-0">
      <h2 class="font-display text-base font-semibold text-highlighted">Weekly Review</h2>
      <p class="mt-0.5 text-sm text-muted">{{ dateRange }}</p>
    </div>
    <UButton to="/app/review" color="neutral" variant="outline" size="sm" icon="i-lucide-arrow-right">Open review</UButton>
  </section>
</template>
