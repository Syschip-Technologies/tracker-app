<script setup lang="ts">
import type { ResurfacingCardPayload } from '~~/lib/domain/home';

const props = defineProps<{
  card: ResurfacingCardPayload;
}>();

const emit = defineEmits<{
  openSource: [card: ResurfacingCardPayload];
}>();

const cardShell = ref<HTMLElement | null>(null);
const mediaFrame = ref<HTMLElement | null>(null);
const mediaMaxHeightPx = ref<number | null>(null);

const VIEWPORT_BOTTOM_GUTTER_PX = 20;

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

const isSplit = computed(() => Boolean(props.card.media && props.card.layout.startsWith('portrait-photo')));

const shortDateLabel = computed(() => {
  const [year, month, day] = props.card.sourceDate.split('-').map((value) => Number.parseInt(value, 10));
  const date = new Date(year || 1970, (month || 1) - 1, day || 1);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }).format(date);
});

const mediaFrameStyle = computed(() => {
  if (!props.card.media || mediaMaxHeightPx.value == null) return undefined;
  return {
    maxHeight: `${Math.max(0, Math.floor(mediaMaxHeightPx.value))}px`
  };
});

const syncMediaMaxHeight = () => {
  if (!import.meta.client) return;

  const shell = cardShell.value;
  const media = mediaFrame.value;
  if (!shell || !media) {
    mediaMaxHeightPx.value = null;
    return;
  }

  const shellRect = shell.getBoundingClientRect();
  const mediaRect = media.getBoundingClientRect();
  const nonMediaHeight = Math.max(0, shellRect.height - mediaRect.height);
  const remainingHeight = window.innerHeight - shellRect.top - VIEWPORT_BOTTOM_GUTTER_PX - nonMediaHeight;
  mediaMaxHeightPx.value = Math.max(0, remainingHeight);
};

let resizeObserver: ResizeObserver | null = null;

onMounted(() => {
  nextTick(() => {
    syncMediaMaxHeight();

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        syncMediaMaxHeight();
      });

      if (cardShell.value) resizeObserver.observe(cardShell.value);
      if (mediaFrame.value) resizeObserver.observe(mediaFrame.value);
    }
  });

  window.addEventListener('resize', syncMediaMaxHeight);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', syncMediaMaxHeight);
  resizeObserver?.disconnect();
});

watch(
  () => [props.card.candidateKey, bodyText.value, supportingText.value] as const,
  () => {
    nextTick(() => {
      syncMediaMaxHeight();
    });
  },
  { immediate: true }
);
</script>

<template>
  <div ref="cardShell">
    <UCard
      :ui="{
        root: 'overflow-hidden rounded-[1rem] border border-[color:color-mix(in_srgb,var(--ui-border)_70%,transparent)] bg-[color:color-mix(in_srgb,var(--ui-bg)_90%,var(--ui-bg-muted))] shadow-[0_8px_18px_rgb(15_23_42_/_0.04)] ring-1 ring-[color:color-mix(in_srgb,var(--ui-border)_28%,transparent)]',
        body: '-my-2 -mx-1',
      }"
    >
      <template #header>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex min-h-6 items-center gap-1.5 self-center">
            <UIcon name="i-lucide-history" class="size-4 mr-1" />
            <h2 class="text-xs font-semibold uppercase tracking-[0.12em] text-default">On This Day</h2>
            <UButton
              icon="i-lucide-arrow-up-right"
              color="neutral"
              variant="ghost"
              size="xs"
              aria-label="Open resurfacing source"
              @click="emit('openSource', card)"
            />
          </div>

          <div class="flex min-w-[6.75rem] flex-col items-end justify-center gap-1.5 text-right leading-none">
            <span class="text-sm italic tracking-[0.03em] text-toned">{{ card.badge }}</span>
            <span class="text-xs text-muted">{{ shortDateLabel }}</span>
          </div>
        </div>
      </template>

      <article
        class="space-y-3 pt-2"
        :class="{ 'grid gap-3 md:grid-cols-[7rem_minmax(0,1fr)] md:items-stretch md:space-y-0': isSplit }"
      >
        <div
          v-if="card.media"
          ref="mediaFrame"
          class="flex items-center justify-center overflow-hidden rounded-xl border border-default/55 bg-[color:color-mix(in_srgb,var(--ui-bg-muted)_82%,black)]"
          :style="mediaFrameStyle"
        >
          <img
            :src="card.media.originalUrl"
            alt=""
            class="block h-full w-full object-contain"
            loading="lazy"
            decoding="async"
            @load="syncMediaMaxHeight"
          >
        </div>

        <div class="flex min-w-0 flex-col justify-between gap-3">
          <div class="space-y-1.5">
            <h3 class="line-clamp-2 font-display text-[1.25rem] leading-snug text-highlighted">{{ card.headline }}</h3>
            <p v-if="bodyText" class="line-clamp-3 text-sm leading-relaxed text-toned">{{ bodyText }}</p>
            <p v-if="supportingText" class="line-clamp-2 text-xs text-muted">{{ supportingText }}</p>
          </div>
        </div>
      </article>
    </UCard>
  </div>
</template>
