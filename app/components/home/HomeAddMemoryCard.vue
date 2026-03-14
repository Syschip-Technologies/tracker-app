<script setup lang="ts">
const emit = defineEmits<{
  open: [];
}>();

// Format today's date as a friendly string
const todayLabel = computed(() => {
  return new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
});
</script>

<template>
  <UCard
    :ui="{
      root: 'overflow-hidden rounded-[0.95rem] border-default/50 border-dashed bg-[color-mix(in_srgb,var(--ui-bg)_90%,rgb(255_255_255_/_0.3))]',
      body: 'px-5 py-4 sm:px-6',
    }"
  >
    <div class="flex flex-col gap-4">
      <div class="flex items-start justify-between gap-3">
        <div class="space-y-0.5">
          <div class="text-xs text-muted">{{ todayLabel }}</div>
          <h3 class="font-display text-[1.05rem] font-semibold leading-snug text-highlighted">
            Log a memory
          </h3>
        </div>
        <UIcon name="i-lucide-star" class="mt-0.5 size-4 shrink-0 text-muted/50" />
      </div>

      <p class="text-sm leading-relaxed text-toned">
        An achievement, milestone, or moment — captured while it's fresh.
      </p>

      <div class="flex justify-end">
        <UButton
          color="neutral"
          variant="soft"
          size="sm"
          trailing-icon="i-lucide-arrow-right"
          @click="emit('open')"
        >
          Add
        </UButton>
      </div>
    </div>
  </UCard>
</template>
