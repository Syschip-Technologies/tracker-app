<script setup lang="ts">
import type { ResurfacingCardPayload } from '~~/lib/domain/home';

const props = defineProps<{
  card: ResurfacingCardPayload;
}>();

const emit = defineEmits<{
  openSource: [sourceKind: ResurfacingCardPayload['sourceKind']];
}>();

const bodyText = computed(() => props.card.longText || props.card.snippet || '');
const imageClass = computed(() => {
  if (props.card.layout === 'portrait-photo-long-text' || props.card.layout === 'portrait-photo-snippet') {
    return 'aspect-[4/5]';
  }
  return 'aspect-[16/10]';
});

const ctaLabel = computed(() => {
  if (props.card.sourceKind === 'habit-milestone') return 'Open Habits';
  if (props.card.sourceKind === 'milestone-event' || props.card.sourceKind === 'phase-start' || props.card.sourceKind === 'phase-end') {
    return 'Open Milestones';
  }
  return 'Open Journal';
});
</script>

<template>
  <UCard
    :ui="{
      root: 'rounded-[1.75rem] border-default/70 bg-[color-mix(in_srgb,var(--ui-bg)_90%,rgb(255_255_255_/_0.4))] shadow-sm',
      header: 'px-5 pt-5 pb-0',
      body: 'px-5 py-5',
    }"
  >
    <template #header>
      <div class="space-y-1">
        <div class="text-xs font-semibold uppercase tracking-[0.18em] text-muted">On This Day</div>
        <div class="flex flex-wrap items-center gap-2 text-sm text-toned">
          <span class="rounded-full border border-default/70 bg-default/65 px-2.5 py-1">{{ card.badge }}</span>
          <span>{{ card.dateLabel }}</span>
        </div>
      </div>
    </template>

    <article class="space-y-4">
      <div v-if="card.media" class="overflow-hidden rounded-[1.4rem] border border-default/70 bg-default/60">
        <img
          :src="card.media.thumbUrl"
          alt=""
          class="h-full w-full object-cover"
          :class="imageClass"
        >
      </div>

      <div class="space-y-3">
        <h2 class="font-display text-xl leading-tight text-highlighted">{{ card.headline }}</h2>
        <p v-if="bodyText" class="text-sm leading-6 text-toned">
          {{ bodyText }}
        </p>
        <p v-if="card.supportingText" class="text-sm font-medium text-default">{{ card.supportingText }}</p>
      </div>

      <div class="flex items-center justify-between gap-3 pt-2">
        <div class="text-xs uppercase tracking-[0.16em] text-muted">Reflect / reward</div>
        <UButton color="neutral" variant="soft" @click="emit('openSource', card.sourceKind)">
          {{ ctaLabel }}
        </UButton>
      </div>
    </article>
  </UCard>
</template>
