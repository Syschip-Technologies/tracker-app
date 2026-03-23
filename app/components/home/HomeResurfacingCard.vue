<script setup lang="ts">
import type { ResurfacingCardPayload } from '~~/lib/domain/home';

const props = defineProps<{
  card: ResurfacingCardPayload;
}>();

const emit = defineEmits<{
  openSource: [sourceKind: ResurfacingCardPayload['sourceKind']];
}>();

const bodyText = computed(() => {
  const text = props.card.snippet || props.card.longText || '';
  const normalised = text.trim().toLowerCase();
  if (!normalised || normalised === props.card.headline.trim().toLowerCase()) return '';
  return text;
});

const supportingText = computed(() => {
  const v = props.card.supportingText || '';
  if (!v) return '';
  const n = v.trim().toLowerCase();
  if (n === props.card.headline.trim().toLowerCase()) return '';
  if (bodyText.value && n === bodyText.value.trim().toLowerCase()) return '';
  return v;
});

const isSplit     = computed(() => Boolean(props.card.media && props.card.layout.startsWith('portrait-photo')));
const isLandscape = computed(() => Boolean(props.card.media && props.card.layout === 'landscape-photo-snippet'));

const ctaLabel = computed(() => {
  if (props.card.sourceKind === 'habit-milestone') return 'Open Habits';
  if (['milestone-event', 'phase-start', 'phase-end'].includes(props.card.sourceKind)) return 'Open Milestones';
  return 'Go To Day';
});

const shortDateLabel = computed(() => {
  const [year, month, day] = props.card.sourceDate.split('-').map((value) => Number.parseInt(value, 10));
  const date = new Date(year || 1970, (month || 1) - 1, day || 1);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }).format(date);
});
</script>

<template>
  <UCard
    :ui="{
      root: 'overflow-hidden rounded-[1rem] border border-[color:color-mix(in_srgb,var(--ui-border)_70%,transparent)] bg-[color:color-mix(in_srgb,var(--ui-bg)_90%,var(--ui-bg-muted))] shadow-[0_8px_18px_rgb(15_23_42_/_0.04)] ring-1 ring-[color:color-mix(in_srgb,var(--ui-border)_28%,transparent)]',
      header: 'relative px-5 py-3.5 sm:px-6 after:pointer-events-none after:absolute after:inset-x-5 after:bottom-0 after:h-px after:bg-gradient-to-r after:from-transparent after:via-default/75 after:to-transparent sm:after:inset-x-6',
      body: 'px-5 py-5 sm:px-6',
    }"
  >
    <template #header>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex min-h-6 items-center gap-1.5 self-center">
          <UIcon name="i-lucide-history" class="size-4 text-primary" />
          <h2 class="text-xs font-semibold uppercase tracking-[0.12em] text-default">On This Day</h2>
        </div>

        <div class="flex min-w-[6.75rem] flex-col items-end justify-center gap-1.5 text-right leading-none">
          <span class="text-[11px] font-semibold italic tracking-[0.03em] text-toned">{{ card.badge }}</span>
          <span class="text-[10px] font-medium italic text-muted">{{ shortDateLabel }}</span>
        </div>
      </div>
    </template>

    <article
      class="space-y-3"
      :class="{ 'grid gap-3 md:grid-cols-[7rem_minmax(0,1fr)] md:items-stretch md:space-y-0': isSplit }"
    >
      <!-- Media -->
      <div
        v-if="card.media"
        class="overflow-hidden rounded-xl border border-default/55 bg-default/50"
        :class="{ 'md:h-full': isSplit, 'max-h-40': isLandscape }"
      >
        <img
          :src="card.media.thumbUrl"
          alt=""
          class="h-full w-full object-cover"
          :class="card.layout === 'portrait-photo-long-text' || card.layout === 'portrait-photo-snippet' ? 'aspect-[4/5]' : 'aspect-[16/10]'"
        >
      </div>

      <div class="flex min-w-0 flex-col justify-between gap-3">
        <div class="space-y-1.5">
          <h3 class="font-display text-[1.25rem] leading-snug text-highlighted">{{ card.headline }}</h3>
          <p v-if="bodyText" class="line-clamp-3 text-sm leading-relaxed text-toned">{{ bodyText }}</p>
          <p v-if="supportingText" class="line-clamp-2 text-xs text-muted">{{ supportingText }}</p>
        </div>

        <div class="flex justify-end border-t border-default/45 pt-3">
          <UButton
            color="neutral"
            variant="soft"
            size="sm"
            class="inline-flex h-9 w-[6.3rem] items-center justify-center rounded-full px-4 text-xs font-semibold leading-none whitespace-nowrap sm:w-[6.9rem]"
            trailing-icon="i-lucide-arrow-up-right"
            @click="emit('openSource', card.sourceKind)"
          >
            {{ ctaLabel }}
          </UButton>
        </div>
      </div>
    </article>
  </UCard>
</template>
