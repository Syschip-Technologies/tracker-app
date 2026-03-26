<script setup lang="ts">
import type { ResurfacingCardPayload, ResurfacingMedia } from '~~/lib/domain/home';

const props = defineProps<{
  card: ResurfacingCardPayload;
}>();

const emit = defineEmits<{
  openSource: [card: ResurfacingCardPayload];
}>();

const cardShell = ref<HTMLElement | null>(null);
const mediaFrame = ref<HTMLElement | null>(null);
const mediaHeightPx = ref<number | null>(null);
const mediaWidthPx = ref<number | null>(null);
const mediaRatios = ref<Record<string, number>>({});

const VIEWPORT_BOTTOM_GUTTER_PX = 20;
const MIN_DUO_MEDIA_HEIGHT_PX = 220;
const DUO_TO_SINGLE_FALLBACK_DELTA = 0.12;

const mediaItems = computed(() => props.card.media ?? []);
const hasMedia = computed(() => mediaItems.value.length > 0);
const isTextFeature = computed(() => props.card.layout === 'text-feature');
const isMilestoneFeature = computed(() => props.card.layout === 'milestone-feature');
const isHabitMetric = computed(() => props.card.layout === 'habit-metric');

type PhotoLayoutMode = 'single' | 'duo-columns' | 'duo-stack' | 'duo-feature-left' | 'duo-feature-right';
type PhotoPresentation = {
  mode: PhotoLayoutMode;
  items: ResurfacingMedia[];
};

const bodyText = computed(() => {
  const text = props.card.snippet || props.card.longText || '';
  const normalised = text.trim().toLowerCase();
  if (!normalised || normalised === props.card.headline.trim().toLowerCase()) return '';
  return text;
});

const supportingText = computed(() => {
  const value = props.card.supportingText || '';
  if (!value) return '';
  const normalised = value.trim().toLowerCase();
  if (normalised === props.card.headline.trim().toLowerCase()) return '';
  if (bodyText.value && normalised === bodyText.value.trim().toLowerCase()) return '';
  return value;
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

const mediaFrameStyle = computed(() => {
  if (!hasMedia.value || mediaHeightPx.value == null) return undefined;
  return {
    height: `${Math.max(0, Math.floor(mediaHeightPx.value))}px`
  };
});

const estimateRatio = (item: ResurfacingMedia): number => {
  const measured = mediaRatios.value[item.mediaId];
  if (measured && Number.isFinite(measured)) return measured;
  if (item.aspect === 'portrait') return 0.74;
  if (item.aspect === 'square') return 1;
  return 1.42;
};

const coverPenalty = (imageRatio: number, containerRatio: number): number => {
  if (imageRatio <= 0 || containerRatio <= 0) return 1;
  const visibleFraction = imageRatio > containerRatio
    ? containerRatio / imageRatio
    : imageRatio / containerRatio;
  return 1 - Math.max(0, Math.min(1, visibleFraction));
};

const mediaFrameRatio = computed(() => {
  if (mediaWidthPx.value && mediaHeightPx.value && mediaHeightPx.value > 0) {
    return mediaWidthPx.value / mediaHeightPx.value;
  }
  return 1;
});

const bestSinglePhoto = computed(() => {
  const items = mediaItems.value;
  if (!items.length) return null;

  let best = {
    item: items[0],
    penalty: coverPenalty(estimateRatio(items[0]), mediaFrameRatio.value)
  };

  for (const item of items.slice(1)) {
    const penalty = coverPenalty(estimateRatio(item), mediaFrameRatio.value);
    if (penalty < best.penalty) {
      best = { item, penalty };
    }
  }

  return best;
});

const bestPhotoPresentation = computed<PhotoPresentation>(() => {
  if (!hasMedia.value) return { mode: 'single', items: [] };

  const bestSingle = bestSinglePhoto.value;
  if (!bestSingle) return { mode: 'single', items: [] };

  const prefersDuo = props.card.layout === 'photo-duo' && mediaItems.value.length >= 2 && (mediaHeightPx.value ?? 0) >= MIN_DUO_MEDIA_HEIGHT_PX;
  if (!prefersDuo) {
    return { mode: 'single', items: [bestSingle.item] };
  }

  let bestDuo: { mode: PhotoLayoutMode; items: ResurfacingMedia[]; penalty: number } | null = null;
  const candidates = mediaItems.value.slice(0, 4);

  for (let firstIndex = 0; firstIndex < candidates.length; firstIndex += 1) {
    for (let secondIndex = firstIndex + 1; secondIndex < candidates.length; secondIndex += 1) {
      const first = candidates[firstIndex];
      const second = candidates[secondIndex];
      const firstRatio = estimateRatio(first);
      const secondRatio = estimateRatio(second);
      const frameRatio = mediaFrameRatio.value;
      const layouts: Array<{ mode: PhotoLayoutMode; items: ResurfacingMedia[]; penalty: number }> = [
        {
          mode: 'duo-columns',
          items: [first, second],
          penalty: coverPenalty(firstRatio, frameRatio / 2) + coverPenalty(secondRatio, frameRatio / 2)
        },
        {
          mode: 'duo-stack',
          items: [first, second],
          penalty: coverPenalty(firstRatio, frameRatio * 2) + coverPenalty(secondRatio, frameRatio * 2)
        },
        {
          mode: 'duo-feature-left',
          items: [first, second],
          penalty: coverPenalty(firstRatio, frameRatio * 0.62) + coverPenalty(secondRatio, frameRatio * 0.38)
        },
        {
          mode: 'duo-feature-right',
          items: [first, second],
          penalty: coverPenalty(firstRatio, frameRatio * 0.38) + coverPenalty(secondRatio, frameRatio * 0.62)
        }
      ];

      for (const layout of layouts) {
        if (!bestDuo || layout.penalty < bestDuo.penalty) bestDuo = layout;
      }
    }
  }

  if (!bestDuo || bestDuo.penalty > bestSingle.penalty + DUO_TO_SINGLE_FALLBACK_DELTA) {
    return { mode: 'single', items: [bestSingle.item] };
  }

  return {
    mode: bestDuo.mode,
    items: bestDuo.items
  };
});

const isRenderedPhotoDuo = computed(() => bestPhotoPresentation.value.mode !== 'single' && bestPhotoPresentation.value.items.length >= 2);
const primaryMediaItem = computed(() => bestPhotoPresentation.value.items[0] ?? bestSinglePhoto.value?.item ?? mediaItems.value[0] ?? null);
const renderedMediaItems = computed(() => {
  if (isRenderedPhotoDuo.value) return bestPhotoPresentation.value.items.slice(0, 2);
  return primaryMediaItem.value ? [primaryMediaItem.value] : [];
});

const duoGridClass = computed(() => {
  if (bestPhotoPresentation.value.mode === 'duo-stack') return 'grid-rows-2';
  if (bestPhotoPresentation.value.mode === 'duo-feature-left') return 'grid-cols-[1.24fr_0.76fr]';
  if (bestPhotoPresentation.value.mode === 'duo-feature-right') return 'grid-cols-[0.76fr_1.24fr]';
  return 'grid-cols-2';
});

const syncMediaHeight = () => {
  if (!import.meta.client || !hasMedia.value) return;

  const shell = cardShell.value;
  const media = mediaFrame.value;
  if (!shell || !media) {
    mediaHeightPx.value = null;
    return;
  }

  const shellRect = shell.getBoundingClientRect();
  const mediaRect = media.getBoundingClientRect();
  mediaWidthPx.value = mediaRect.width;
  const nonMediaHeight = Math.max(0, shellRect.height - mediaRect.height);
  const remainingHeight = window.innerHeight - shellRect.top - VIEWPORT_BOTTOM_GUTTER_PX - nonMediaHeight;
  mediaHeightPx.value = Math.max(0, remainingHeight);
};

const handleMediaLoad = (mediaId: string, event: Event) => {
  const target = event.target as HTMLImageElement | null;
  if (!target?.naturalWidth || !target?.naturalHeight) {
    syncMediaHeight();
    return;
  }

  mediaRatios.value = {
    ...mediaRatios.value,
    [mediaId]: target.naturalWidth / target.naturalHeight
  };
  syncMediaHeight();
};

let resizeObserver: ResizeObserver | null = null;

onMounted(() => {
  nextTick(() => {
    syncMediaHeight();

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        syncMediaHeight();
      });

      if (cardShell.value) resizeObserver.observe(cardShell.value);
      if (mediaFrame.value) resizeObserver.observe(mediaFrame.value);
    }
  });

  window.addEventListener('resize', syncMediaHeight);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', syncMediaHeight);
  resizeObserver?.disconnect();
});

watch(
  () => [props.card.candidateKey, props.card.layout, bodyText.value, supportingText.value, mediaItems.value.length] as const,
  () => {
    nextTick(() => {
      syncMediaHeight();
    });
  },
  { immediate: true }
);
</script>

<template>
  <div ref="cardShell" class="w-full">
    <UCard
      :ui="{
        root: 'overflow-hidden rounded-[1rem] border border-[color:color-mix(in_srgb,var(--ui-border)_70%,transparent)] bg-[color:color-mix(in_srgb,var(--ui-bg)_90%,var(--ui-bg-muted))] shadow-[0_8px_18px_rgb(15_23_42_/_0.04)] ring-1 ring-[color:color-mix(in_srgb,var(--ui-border)_28%,transparent)]',
        body: '-my-2 -mx-1',
      }"
    >
      <template #header>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex min-h-6 items-center gap-1.5 self-center">
            <UIcon name="i-lucide-history" class="mr-1 size-4" />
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

      <article class="space-y-3 pt-2">
        <div
          v-if="hasMedia"
          ref="mediaFrame"
          class="overflow-hidden rounded-xl border border-default/55 bg-[color:color-mix(in_srgb,var(--ui-bg-muted)_82%,black)]"
          :style="mediaFrameStyle"
        >
          <div
            v-if="isRenderedPhotoDuo"
            class="grid h-full min-h-0 gap-2"
            :class="duoGridClass"
          >
            <div
              v-for="item in renderedMediaItems"
              :key="item.mediaId"
              class="min-h-0 overflow-hidden rounded-[0.85rem] bg-black/15"
            >
              <img
                :src="item.originalUrl"
                alt=""
                class="block h-full w-full object-cover"
                loading="lazy"
                decoding="async"
                @load="handleMediaLoad(item.mediaId, $event)"
              >
            </div>
          </div>

          <img
            v-else-if="primaryMediaItem"
            :src="primaryMediaItem.originalUrl"
            alt=""
            class="block h-full w-full object-cover"
            loading="lazy"
            decoding="async"
            @load="handleMediaLoad(primaryMediaItem.mediaId, $event)"
          >
        </div>

        <div
          v-if="isHabitMetric"
          class="space-y-1 rounded-[0.9rem] border border-default/55 bg-default/30 px-4 py-3"
        >
          <div class="text-[2rem] font-semibold leading-none text-highlighted">{{ card.headline }}</div>
          <div class="text-sm font-medium uppercase tracking-[0.08em] text-toned">{{ bodyText }}</div>
          <p v-if="supportingText" class="text-sm text-muted">{{ supportingText }}</p>
        </div>

        <div v-else-if="isMilestoneFeature" class="space-y-1.5">
          <h3 class="line-clamp-2 text-[1.2rem] font-semibold leading-snug text-highlighted">{{ card.headline }}</h3>
          <p v-if="bodyText" class="line-clamp-2 text-sm leading-relaxed text-toned">{{ bodyText }}</p>
          <p v-if="supportingText" class="line-clamp-2 text-xs text-muted">{{ supportingText }}</p>
        </div>

        <div v-else-if="isTextFeature" class="space-y-1.5">
          <h3 class="line-clamp-2 text-[1.2rem] font-semibold leading-snug text-highlighted">{{ card.headline }}</h3>
          <p v-if="bodyText" class="line-clamp-3 text-sm leading-relaxed text-toned">{{ bodyText }}</p>
          <p v-if="supportingText" class="line-clamp-2 text-xs text-muted">{{ supportingText }}</p>
        </div>

        <div v-else class="space-y-1.5">
          <h3 class="line-clamp-2 text-[1.35rem] font-semibold leading-snug text-highlighted">{{ card.headline }}</h3>
          <p v-if="bodyText" class="line-clamp-2 text-sm leading-relaxed text-toned">{{ bodyText }}</p>
          <p v-if="supportingText" class="line-clamp-2 text-xs text-muted">{{ supportingText }}</p>
        </div>
      </article>
    </UCard>
  </div>
</template>
