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
const slideshowOpen = ref(false);
const slideshowIndex = ref(0);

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

const captionHeadline = computed(() => {
  const headline = props.card.headline.trim();
  if (!headline) return '';

  const normalisedHeadline = headline.toLowerCase();
  const sourceDateLabels = [props.card.dateLabel, shortDateLabel.value]
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  if (sourceDateLabels.includes(normalisedHeadline)) return '';
  return headline;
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

const isPhotoCaptionOnly = computed(() => hasMedia.value && !captionHeadline.value && Boolean(bodyText.value));
const slideshowActiveItem = computed(() => renderedMediaItems.value[slideshowIndex.value] ?? null);
const habitAchievementLabel = computed(() => isHabitMetric.value ? (props.card.snippet || '').trim() : '');
const habitAchievementMessage = computed(() => isHabitMetric.value ? (props.card.longText || '').trim() : '');
const habitAchievementContext = computed(() => isHabitMetric.value ? (props.card.supportingText || '').trim() : '');
const habitAchievementEyebrow = computed(() => {
  if (!isHabitMetric.value) return '';
  if (props.card.lookbackKind === 'elapsed-anniversary') return 'Milestone anniversary';
  if (habitAchievementLabel.value.toLowerCase().includes('streak')) return 'Streak milestone';
  if (habitAchievementLabel.value.toLowerCase().includes('logged')) return 'Volume milestone';
  return 'Consistency milestone';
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

const openSlideshow = (index: number) => {
  if (!renderedMediaItems.value.length) return;
  const maxIndex = renderedMediaItems.value.length - 1;
  slideshowIndex.value = Math.min(maxIndex, Math.max(0, index));
  slideshowOpen.value = true;
};

const closeSlideshow = () => {
  slideshowOpen.value = false;
};

const slideshowPrev = () => {
  const total = renderedMediaItems.value.length;
  if (total <= 1) return;
  slideshowIndex.value = (slideshowIndex.value - 1 + total) % total;
};

const slideshowNext = () => {
  const total = renderedMediaItems.value.length;
  if (total <= 1) return;
  slideshowIndex.value = (slideshowIndex.value + 1) % total;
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

watch(renderedMediaItems, (items) => {
  if (!items.length) {
    slideshowOpen.value = false;
    slideshowIndex.value = 0;
    return;
  }

  if (slideshowIndex.value >= items.length) {
    slideshowIndex.value = items.length - 1;
  }
});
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

          <div class="flex min-w-[8.75rem] flex-col items-end justify-center gap-1 text-right">
            <span class="text-sm italic tracking-[0.03em] text-toned">{{ card.badge }}</span>
            <span class="text-base font-semibold leading-tight text-highlighted md:text-lg">{{ shortDateLabel }}</span>
          </div>
        </div>
      </template>

      <article>
        <div
          v-if="hasMedia"
          ref="mediaFrame"
          class="overflow-hidden rounded-sm pt-2 pb-4"
          :style="mediaFrameStyle"
        >
          <div
            v-if="isRenderedPhotoDuo"
            class="grid h-full min-h-0 gap-3"
            :class="duoGridClass"
          >
            <div
              v-for="item in renderedMediaItems"
              :key="item.mediaId"
              class="min-h-0 overflow-hidden rounded-sm"
            >
              <button
                type="button"
                class="block h-full w-full cursor-zoom-in"
                :aria-label="`Open photo ${renderedMediaItems.findIndex((candidate) => candidate.mediaId === item.mediaId) + 1}`"
                @click="openSlideshow(renderedMediaItems.findIndex((candidate) => candidate.mediaId === item.mediaId))"
              >
                <img
                  :src="item.originalUrl"
                  alt=""
                  class="block h-full w-full object-cover"
                  loading="lazy"
                  decoding="async"
                  @load="handleMediaLoad(item.mediaId, $event)"
                >
              </button>
            </div>
          </div>

          <button
            v-else-if="primaryMediaItem"
            type="button"
            class="block h-full w-full cursor-zoom-in "
            aria-label="Open photo slideshow"
            @click="openSlideshow(0)"
          >
            <img
              :src="primaryMediaItem.originalUrl"
              alt=""
              class="block h-full w-full object-cover rounded-sm"
              loading="lazy"
              decoding="async"
              @load="handleMediaLoad(primaryMediaItem.mediaId, $event)"
            >
          </button>
        </div>

        <div
          v-if="isHabitMetric"
          class="relative overflow-hidden rounded-[1rem] border border-[color:color-mix(in_srgb,var(--ui-primary)_24%,var(--ui-border))] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--ui-primary)_10%,var(--ui-bg))_0%,color-mix(in_srgb,var(--ui-primary)_4%,var(--ui-bg-muted))_100%)] px-4 py-4 shadow-[0_12px_30px_rgb(79_70_229_/_0.08)]"
        >
          <div class="pointer-events-none absolute inset-y-[-24%] left-[-8%] w-32 rounded-full bg-[color:color-mix(in_srgb,var(--ui-primary)_14%,transparent)] blur-3xl" />
          <div class="relative grid gap-3 md:grid-cols-[minmax(11rem,0.88fr)_minmax(0,1.12fr)] md:items-stretch">
            <div class="rounded-[0.95rem] border border-[color:color-mix(in_srgb,var(--ui-primary)_18%,transparent)] bg-[color:color-mix(in_srgb,var(--ui-bg)_80%,var(--ui-primary)_8%)] px-4 py-4 text-center md:text-left">
              <div class="inline-flex items-center gap-2 rounded-full border border-[color:color-mix(in_srgb,var(--ui-primary)_22%,transparent)] bg-[color:color-mix(in_srgb,var(--ui-primary)_8%,var(--ui-bg))] px-3 py-1 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-[color:color-mix(in_srgb,var(--ui-primary)_72%,var(--ui-text-muted))]">
                <UIcon name="i-lucide-sparkles" class="size-3.5" />
                <span>{{ habitAchievementEyebrow }}</span>
              </div>
              <div class="mt-4 text-[3rem] font-semibold leading-none tracking-[-0.05em] text-highlighted">{{ card.headline }}</div>
              <div v-if="habitAchievementLabel" class="mt-2 text-[1.02rem] font-semibold leading-snug text-highlighted">{{ habitAchievementLabel }}</div>
            </div>

            <div class="flex min-h-full flex-col justify-between gap-3 px-1 py-1 text-left">
              <p v-if="habitAchievementMessage" class="text-[1.06rem] font-medium leading-snug text-highlighted md:pt-1">
                {{ habitAchievementMessage }}
              </p>
              <div class="space-y-2">
                <p class="text-sm leading-relaxed text-toned">
                  {{ shortDateLabel }} · {{ card.badge }}
                </p>
                <div v-if="habitAchievementContext">
                  <span class="inline-flex items-center rounded-full border border-[color:color-mix(in_srgb,var(--ui-primary)_20%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--ui-bg)_82%,var(--ui-primary)_6%)] px-3 py-1 text-sm font-medium text-default">
                    {{ habitAchievementContext }}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div v-else-if="isMilestoneFeature" class="space-y-1.5">
          <h3 class="line-clamp-2 text-[1.2rem] font-semibold leading-snug text-highlighted">{{ card.headline }}</h3>
          <p v-if="bodyText" class="line-clamp-2 text-sm leading-relaxed text-toned">{{ bodyText }}</p>
          <p v-if="supportingText" class="line-clamp-2 text-xs text-muted">{{ supportingText }}</p>
        </div>

        <div v-else-if="isTextFeature" class="space-y-2">
          <h3 v-if="captionHeadline" class="line-clamp-2 text-[1.2rem] font-semibold leading-snug text-highlighted">{{ captionHeadline }}</h3>
          <p v-if="bodyText" class="line-clamp-5 text-[1.02rem] leading-relaxed text-toned">{{ bodyText }}</p>
          <p v-if="supportingText" class="line-clamp-2 text-xs text-muted">{{ supportingText }}</p>
        </div>

        <div v-else-if="isPhotoCaptionOnly" class="space-y-1.5 text-center">
          <p class="line-clamp-3 text-[1.16rem] font-light leading-snug text-toned">{{ bodyText }}</p>
          <p v-if="supportingText" class="line-clamp-2 text-sm text-muted">{{ supportingText }}</p>
        </div>

        <div v-else class="space-y-1.5 text-center">
          <h3 v-if="captionHeadline" class=" line-clamp-2 text-[1.32rem] font-light leading-snug text-toned">{{ captionHeadline }}</h3>
          <p v-if="bodyText" class="line-clamp-3 text-base font-light leading-relaxed text-toned">{{ bodyText }}</p>
          <p v-if="supportingText" class="line-clamp-2 text-xs text-muted">{{ supportingText }}</p>
        </div>
      </article>
    </UCard>

    <UModal
      v-model:open="slideshowOpen"
      :close="false"
      title="Resurfacing photos"
      description="Browse the photos shown on this On This Day card."
      :ui="{ content: 'p-0 overflow-hidden bg-black/90 w-[96vw] max-w-[96vw] sm:w-[92vw] sm:max-w-[92vw]', body: 'p-0 overflow-hidden', header: 'hidden' }"
    >
      <template #body>
        <div class="relative h-[88dvh] max-h-[88dvh] w-full overflow-hidden bg-black text-white [--slideshow-inset:18px] sm:[--slideshow-inset:22px]">
          <div class="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/45" />

          <div class="absolute inset-[var(--slideshow-inset)] z-20 pointer-events-none flex flex-col">
            <div class="flex items-start justify-between">
              <div class="pointer-events-auto flex h-10 items-center rounded-full border border-white/20 bg-black/35 px-3 text-xs font-medium text-white/90 backdrop-blur-sm">
                {{ slideshowIndex + 1 }} / {{ renderedMediaItems.length }}
              </div>

              <button
                type="button"
                class="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/45 backdrop-blur-sm hover:bg-black/70 focus:outline-none focus:ring-2 focus:ring-white/70"
                aria-label="Close slideshow"
                @click="closeSlideshow"
              >
                <UIcon name="i-lucide-x" class="h-5 w-5" />
              </button>
            </div>

            <div class="flex flex-1 items-center justify-between">
              <button
                v-if="renderedMediaItems.length > 1"
                type="button"
                class="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/45 backdrop-blur-sm hover:bg-black/70 focus:outline-none focus:ring-2 focus:ring-white/70"
                aria-label="Previous photo"
                @click="slideshowPrev"
              >
                <UIcon name="i-lucide-chevron-left" class="h-5 w-5" />
              </button>
              <span v-else />

              <button
                v-if="renderedMediaItems.length > 1"
                type="button"
                class="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/45 backdrop-blur-sm hover:bg-black/70 focus:outline-none focus:ring-2 focus:ring-white/70"
                aria-label="Next photo"
                @click="slideshowNext"
              >
                <UIcon name="i-lucide-chevron-right" class="h-5 w-5" />
              </button>
            </div>
          </div>

          <div class="flex h-full w-full items-center justify-center overflow-hidden px-5 py-14 sm:px-8 sm:py-16">
            <img
              v-if="slideshowActiveItem"
              :src="slideshowActiveItem.originalUrl"
              alt=""
              class="max-h-full max-w-full object-contain"
              loading="eager"
              decoding="async"
            >
          </div>
        </div>
      </template>
    </UModal>
  </div>
</template>
