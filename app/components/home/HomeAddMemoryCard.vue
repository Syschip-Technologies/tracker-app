<script setup lang="ts">
const emit = defineEmits<{
  open: [];
}>();
</script>

<template>
  <UCard
    :ui="{
      root: 'rounded-[1.75rem] border-default/70 bg-[color-mix(in_srgb,var(--ui-bg)_90%,rgb(255_255_255_/_0.36))] shadow-sm',
      body: 'px-5 py-5',
    }"
  >
    <div class="space-y-4">
      <div class="space-y-1">
        <div class="text-xs font-semibold uppercase tracking-[0.18em] text-muted">Add Memory</div>
        <h3 class="font-display text-lg text-highlighted">Capture an event worth keeping</h3>
      </div>

      <p class="text-sm leading-6 text-toned">
        This creates a milestone event and defaults the date to today, so Home stays quick while Milestones keeps the full editing flow.
      </p>

      <div class="flex items-center justify-between gap-3">
        <div class="text-xs uppercase tracking-[0.16em] text-muted">Defaults to today</div>
        <UButton color="neutral" variant="soft" @click="emit('open')">Add Memory</UButton>
      </div>
    </div>
  </UCard>
</template>
