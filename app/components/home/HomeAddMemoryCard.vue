<script setup lang="ts">
const emit = defineEmits<{
  open: [];
}>();
</script>

<template>
  <UCard
    :ui="{
      root: 'overflow-hidden rounded-[0.95rem] border-default/55 bg-[color-mix(in_srgb,var(--ui-bg)_94%,rgb(255_255_255_/_0.44))] shadow-[0_1px_0_rgb(255_255_255_/_0.38)]',
      body: 'px-4 py-4',
    }"
  >
    <div class="space-y-4">
      <div class="flex items-start justify-between gap-3">
        <div class="space-y-1">
          <div class="text-xs font-semibold uppercase tracking-[0.18em] text-muted">Add Memory</div>
          <h3 class="font-display text-lg leading-tight text-highlighted">Save today quickly</h3>
        </div>
        <div class="rounded-full border border-default/70 bg-default/65 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
          Today
        </div>
      </div>

      <div class="space-y-2 rounded-[0.75rem] border border-default/65 bg-default/50 p-3">
        <div class="h-2.5 w-24 rounded-full bg-default/80" />
        <div class="h-8 rounded-[0.8rem] border border-default/70 bg-default/70" />
        <div class="flex items-center gap-2">
          <div class="h-7 flex-1 rounded-[0.75rem] border border-default/70 bg-default/70" />
          <div class="h-7 w-9 rounded-[0.75rem] border border-default/70 bg-default/70" />
        </div>
      </div>

      <div class="flex items-center justify-between gap-3 border-t border-default/55 pt-3">
        <div class="text-xs uppercase tracking-[0.16em] text-muted">Opens full editor</div>
        <UButton color="neutral" variant="soft" @click="emit('open')">Add</UButton>
      </div>
    </div>
  </UCard>
</template>
