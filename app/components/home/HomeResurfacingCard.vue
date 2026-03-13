<script setup lang="ts">
import type { ResurfacingCardPayload } from '~~/lib/domain/home';

const props = defineProps<{
  card: ResurfacingCardPayload;
}>();

const emit = defineEmits<{
  openSource: [sourceKind: ResurfacingCardPayload['sourceKind']];
}>();

const detailText = computed(() => {
  const preferred = props.card.snippet || props.card.longText || '';
  const normalizedHeadline = props.card.headline.trim().toLowerCase();
  if (preferred.trim().toLowerCase() === normalizedHeadline) return '';
  return preferred;
});
const supportingText = computed(() => {
  const value = props.card.supportingText || '';
  if (!value) return '';
  const normalizedHeadline = props.card.headline.trim().toLowerCase();
  if (value.trim().toLowerCase() === normalizedHeadline) return '';
  if (value.trim().toLowerCase() === detailText.value.trim().toLowerCase()) return '';
  return value;
});
const isSplitLayout = computed(() => Boolean(props.card.media && props.card.layout.startsWith('portrait-photo')));
const isLandscapeLayout = computed(() => Boolean(props.card.media && props.card.layout === 'landscape-photo-snippet'));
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
      root: 'overflow-hidden rounded-[0.95rem] border-default/55 bg-[color-mix(in_srgb,var(--ui-bg)_94%,rgb(255_255_255_/_0.48))] shadow-[0_1px_0_rgb(255_255_255_/_0.42)]',
      header: 'border-b border-default/60 px-5 py-4',
      body: 'px-5 py-4',
    }"
  >
    <template #header>
      <div class="space-y-1.5">
        <div class="text-xs font-semibold uppercase tracking-[0.18em] text-muted">On This Day</div>
        <div class="flex flex-wrap items-center gap-2 text-xs text-toned">
          <span class="rounded-full border border-default/70 bg-default/60 px-2.5 py-1 font-semibold">{{ card.badge }}</span>
          <span>{{ card.dateLabel }}</span>
        </div>
      </div>
    </template>

    <article
      class="space-y-4"
      :class="{
        'grid gap-3 md:grid-cols-[7.5rem_minmax(0,1fr)] md:items-stretch md:space-y-0': isSplitLayout
      }"
    >
      <div
        v-if="card.media"
        class="overflow-hidden rounded-[0.75rem] border border-default/65 bg-default/60"
        :class="{
          'md:h-full': isSplitLayout,
          'max-h-44': isLandscapeLayout
        }"
      >
        <img
          :src="card.media.thumbUrl"
          alt=""
          class="h-full w-full object-cover"
          :class="imageClass"
        >
      </div>

      <div class="flex min-w-0 flex-col justify-between gap-3">
        <div class="space-y-2">
          <h2 class="line-clamp-3 font-display text-[1.22rem] leading-tight text-highlighted">{{ card.headline }}</h2>
          <p v-if="detailText" class="line-clamp-3 text-sm leading-6 text-toned">
            {{ detailText }}
          </p>
          <p v-if="supportingText" class="line-clamp-2 text-xs font-medium uppercase tracking-[0.12em] text-muted">{{ supportingText }}</p>
        </div>

        <div class="flex items-center justify-between gap-3 border-t border-default/55 pt-3">
          <div class="text-[11px] uppercase tracking-[0.16em] text-muted">Reflect / reward</div>
          <UButton color="neutral" variant="soft" size="sm" @click="emit('openSource', card.sourceKind)">
            {{ ctaLabel }}
          </UButton>
        </div>
      </div>
    </article>
  </UCard>
</template>
