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
const resurfacingContentHidden = ref(false);

const supabaseUser = useSupabaseUser();

const VIEWPORT_BOTTOM_GUTTER_PX = 20;
const MIN_DUO_MEDIA_HEIGHT_PX = 220;
const DUO_TO_SINGLE_FALLBACK_DELTA = 0.12;

const mediaItems = computed(() => props.card.media ?? []);
const hasMedia = computed(() => mediaItems.value.length > 0);
const isTextFeature = computed(() => props.card.layout === 'text-feature');
const isMilestoneFeature = computed(() => props.card.layout === 'milestone-feature');
const isHabitMetric = computed(() => props.card.layout === 'habit-metric');

const resurfacingVisibilityStorageKey = computed(() => {
  const user = supabaseUser.value as { id?: string | null; sub?: string | null } | null;
  const userId = String(user?.id || user?.sub || '').trim() || 'anon';
  return `tracker.home.resurfacing.visibility.${userId}`;
});

const contentBlurClass = computed(() => (
  resurfacingContentHidden.value
    ? 'pointer-events-none select-none blur-md'
    : 'blur-0'
));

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

type ResurfacingTheme = {
  label: string;
  detailLabel: string;
  icon: string;
  accent: string;
  supportingLabel: string;
};

const sourceTheme = computed<ResurfacingTheme>(() => {
  switch (props.card.sourceKind) {
    case 'journal-day':
      return {
        label: 'Journal Entry',
        detailLabel: 'From your journal',
        icon: 'i-lucide-notebook-pen',
        accent: 'var(--ui-primary)',
        supportingLabel: 'Journal memory'
      };
    case 'media-day':
      return {
        label: 'Photo Memory',
        detailLabel: 'Captured that day',
        icon: 'i-lucide-image',
        accent: 'var(--ui-primary)',
        supportingLabel: 'Saved memory'
      };
    case 'milestone-event':
      return {
        label: 'Milestone Event',
        detailLabel: 'Recorded on your timeline',
        icon: 'i-lucide-flag',
        accent: 'var(--journal-yellow-bg)',
        supportingLabel: 'Timeline event'
      };
    case 'phase-start':
      return {
        label: 'Phase Start',
        detailLabel: 'A new phase began',
        icon: 'i-lucide-milestone',
        accent: 'var(--journal-yellow-bg)',
        supportingLabel: 'Timeline marker'
      };
    case 'phase-end':
      return {
        label: 'Phase End',
        detailLabel: 'A phase came to a close',
        icon: 'i-lucide-milestone',
        accent: 'var(--journal-yellow-bg)',
        supportingLabel: 'Timeline marker'
      };
    case 'habit-milestone':
      return {
        label: 'Habit Achievement',
        detailLabel: 'A consistency milestone',
        icon: 'i-lucide-sparkles',
        accent: 'var(--journal-green-bg)',
        supportingLabel: 'Achievement'
      };
    default:
      return {
        label: 'Memory',
        detailLabel: 'From your history',
        icon: 'i-lucide-history',
        accent: 'var(--ui-primary)',
        supportingLabel: 'Saved memory'
      };
  }
});

const cardToneStyle = computed<Record<string, string>>(() => ({
  '--resurface-accent': sourceTheme.value.accent,
  background: 'linear-gradient(180deg, color-mix(in srgb, var(--resurface-accent) var(--tracker-card-accent-top-strength), var(--tracker-card-accent-top-target)) 0%, color-mix(in srgb, var(--resurface-accent) var(--tracker-card-accent-bottom-strength), var(--tracker-card-accent-bottom-target)) 100%), radial-gradient(140% 74% at 50% -12%, var(--tracker-card-neutral-glow) 0%, transparent 60%), linear-gradient(145deg, var(--tracker-card-neutral-sheen) 0%, transparent 36%), linear-gradient(180deg, var(--tracker-card-top-wash) 0%, var(--tracker-card-bg) 20%, color-mix(in srgb, var(--tracker-card-bg) 96%, var(--tracker-card-bottom-wash)) 100%)',
  borderColor: 'color-mix(in srgb, var(--resurface-accent) 14%, var(--ui-border))'
}));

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

const photoCaptionKicker = computed(() => {
  if (!hasMedia.value || !captionHeadline.value || captionHeadline.value === bodyText.value) return '';
  return captionHeadline.value;
});

const photoCaptionText = computed(() => {
  if (!hasMedia.value) return '';
  return bodyText.value || captionHeadline.value;
});

const metaLine = computed(() => `${sourceTheme.value.detailLabel} · ${props.card.badge}`);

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

type ResurfacingVisibilityPreference = {
  candidateKey: string;
  hidden: boolean;
};

function readResurfacingVisibilityPreference(): ResurfacingVisibilityPreference | null {
  if (!import.meta.client) return null;
  try {
    const raw = localStorage.getItem(resurfacingVisibilityStorageKey.value);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ResurfacingVisibilityPreference>;
    if (typeof parsed.candidateKey !== 'string' || typeof parsed.hidden !== 'boolean') return null;
    return {
      candidateKey: parsed.candidateKey,
      hidden: parsed.hidden
    };
  } catch {
    return null;
  }
}

function writeResurfacingVisibilityPreference(hidden: boolean) {
  if (!import.meta.client) return;
  try {
    localStorage.setItem(
      resurfacingVisibilityStorageKey.value,
      JSON.stringify({
        candidateKey: props.card.candidateKey,
        hidden
      } satisfies ResurfacingVisibilityPreference)
    );
  } catch {
    // ignore local storage failures
  }
}

function syncResurfacingVisibilityPreference() {
  const persisted = readResurfacingVisibilityPreference();
  if (persisted?.candidateKey === props.card.candidateKey) {
    resurfacingContentHidden.value = persisted.hidden;
    return;
  }
  resurfacingContentHidden.value = false;
  writeResurfacingVisibilityPreference(false);
}

function toggleResurfacingContentVisibility() {
  resurfacingContentHidden.value = !resurfacingContentHidden.value;
  writeResurfacingVisibilityPreference(resurfacingContentHidden.value);
}

watch(
  [() => props.card.candidateKey, () => resurfacingVisibilityStorageKey.value],
  () => {
    syncResurfacingVisibilityPreference();
  },
  { immediate: true }
);
</script>

<template>
  <div ref="cardShell" class="w-full">
    <UCard
      :style="cardToneStyle"
      :ui="{
        root: 'tracker-card-surface group overflow-hidden rounded-[1rem] border border-transparent ring-0 shadow-none',
        header: 'relative px-5 py-4 sm:px-6 after:pointer-events-none after:absolute after:inset-x-5 after:bottom-0 after:h-px after:bg-gradient-to-r after:from-transparent after:via-[color:color-mix(in_srgb,var(--resurface-accent)_18%,var(--ui-border))] after:to-transparent sm:after:inset-x-6',
        body: 'px-5 pb-5 pt-4 sm:px-6',
      }"
    >
      <template #header>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="min-w-0 space-y-2">
            <div class="flex min-h-6 items-center gap-1.5 self-center">
              <UIcon name="i-lucide-history" class="mr-1 size-4" />
              <h2 class="text-xs font-semibold uppercase tracking-[0.12em] text-default">On This Day</h2>
              <div class="ml-1 flex items-center gap-0.5">
                <UButton
                  icon="i-lucide-arrow-up-right"
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  class="rounded-full"
                  aria-label="Open resurfacing source"
                  @click="emit('openSource', card)"
                />
                <UButton
                  :icon="resurfacingContentHidden ? 'i-lucide-eye-off' : 'i-lucide-eye'"
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  class="rounded-full"
                  :aria-label="resurfacingContentHidden ? 'Show On This Day content' : 'Hide On This Day content'"
                  @click="toggleResurfacingContentVisibility"
                />
              </div>
            </div>

            <div
              v-if="!isTextFeature"
              class="flex min-w-0 items-center gap-2 text-[0.72rem] uppercase tracking-[0.16em] text-muted"
            >
              <UIcon :name="sourceTheme.icon" class="size-3.5 text-[color:color-mix(in_srgb,var(--resurface-accent)_64%,var(--ui-text-muted))]" />
              <span class="truncate">{{ sourceTheme.label }}</span>
            </div>
          </div>

          <div class="flex min-w-[8.75rem] flex-col items-end justify-center gap-1 text-right">
            <span class="text-sm italic tracking-[0.03em] text-toned">{{ card.badge }}</span>
            <span class="text-base font-semibold leading-tight text-highlighted md:text-lg">{{ shortDateLabel }}</span>
          </div>
        </div>
      </template>

      <article class="space-y-4 transition-[filter] duration-200 ease-out" :class="contentBlurClass">
        <div
          v-if="hasMedia"
          ref="mediaFrame"
          class="relative overflow-hidden rounded-[0.7rem] border border-[color:color-mix(in_srgb,var(--resurface-accent)_12%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--resurface-accent)_5%,var(--ui-bg-muted))]"
          :style="mediaFrameStyle"
        >
          <div class="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-2 p-3">
            <span class="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/35 px-3 py-1 text-[0.68rem] font-medium uppercase tracking-[0.14em] text-white/90 backdrop-blur-sm">
              <UIcon :name="sourceTheme.icon" class="size-3.5" />
              <span>{{ sourceTheme.supportingLabel }}</span>
            </span>
            <span
              v-if="isRenderedPhotoDuo"
              class="inline-flex items-center rounded-full border border-white/15 bg-black/35 px-3 py-1 text-[0.68rem] font-medium uppercase tracking-[0.14em] text-white/85 backdrop-blur-sm"
            >
              2 photos
            </span>
          </div>
          <div class="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-24 bg-gradient-to-t from-black/28 via-black/6 to-transparent" />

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
                  class="block h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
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
            class="block h-full w-full cursor-zoom-in"
            aria-label="Open photo slideshow"
            @click="openSlideshow(0)"
          >
            <img
              :src="primaryMediaItem.originalUrl"
              alt=""
              class="block h-full w-full rounded-[0.7rem] object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              loading="lazy"
              decoding="async"
              @load="handleMediaLoad(primaryMediaItem.mediaId, $event)"
            >
          </button>
        </div>

        <div
          v-if="isHabitMetric"
          class="relative py-1"
        >
          <div class="pointer-events-none absolute inset-y-[-24%] left-[-8%] w-32 rounded-full bg-[color:color-mix(in_srgb,var(--resurface-accent)_12%,transparent)] blur-3xl" />
          <div class="relative grid gap-4 md:grid-cols-[minmax(11rem,0.92fr)_minmax(0,1.08fr)] md:items-start">
            <div class="text-center md:text-left">
              <div class="inline-flex items-center gap-2 rounded-full border border-[color:color-mix(in_srgb,var(--resurface-accent)_20%,transparent)] bg-[color:color-mix(in_srgb,var(--resurface-accent)_8%,var(--ui-bg))] px-3 py-1 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-[color:color-mix(in_srgb,var(--resurface-accent)_72%,var(--ui-text-muted))]">
                <UIcon name="i-lucide-sparkles" class="size-3.5" />
                <span>{{ habitAchievementEyebrow }}</span>
              </div>
              <div class="mt-4 font-display text-[3.2rem] leading-none tracking-[-0.06em] text-highlighted">{{ card.headline }}</div>
              <div v-if="habitAchievementLabel" class="mt-2 text-[1rem] font-medium leading-snug text-highlighted">{{ habitAchievementLabel }}</div>
            </div>

            <div class="flex min-h-full flex-col justify-between gap-3 px-1 py-1 text-left">
              <p v-if="habitAchievementMessage" class="text-[1.04rem] leading-snug text-highlighted md:pt-1">
                {{ habitAchievementMessage }}
              </p>
              <div class="space-y-2.5">
                <div class="flex flex-wrap items-center gap-2 text-sm leading-relaxed text-toned">
                  <span>{{ card.badge }}</span>
                  <span class="h-1 w-1 rounded-full bg-default/55" />
                  <span>{{ shortDateLabel }}</span>
                </div>
                <div v-if="habitAchievementContext">
                  <span class="inline-flex items-center rounded-full border border-[color:color-mix(in_srgb,var(--resurface-accent)_18%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--ui-bg)_84%,var(--resurface-accent)_6%)] px-3 py-1 text-sm font-medium text-default">
                    {{ habitAchievementContext }}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div
          v-else-if="hasMedia"
          class="space-y-3 text-center"
        >
          <div class="flex justify-center">
            <span class="inline-flex items-center gap-2 rounded-full border border-[color:color-mix(in_srgb,var(--resurface-accent)_14%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--resurface-accent)_7%,var(--ui-bg))] px-3 py-1 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-default">
              <UIcon :name="sourceTheme.icon" class="size-3.5 text-[color:color-mix(in_srgb,var(--resurface-accent)_68%,var(--ui-text-muted))]" />
              <span>{{ sourceTheme.detailLabel }}</span>
            </span>
          </div>
          <p v-if="photoCaptionKicker" class="text-[0.74rem] font-semibold uppercase tracking-[0.18em] text-muted">
            {{ photoCaptionKicker }}
          </p>
          <p v-if="photoCaptionText" class="mx-auto max-w-[32rem] line-clamp-3 text-[1.14rem] font-light leading-[1.55] text-toned">
            {{ photoCaptionText }}
          </p>
          <p v-if="supportingText" class="line-clamp-2 text-sm text-muted">{{ supportingText }}</p>
        </div>

        <div
          v-else-if="isMilestoneFeature"
          class="py-1"
        >
          <div class="flex gap-4">
            <div class="flex flex-col items-center pt-1">
              <span class="h-2.5 w-2.5 rounded-full bg-[color:color-mix(in_srgb,var(--resurface-accent)_84%,var(--ui-border))]" />
              <span class="mt-2 h-full min-h-8 w-px bg-[color:color-mix(in_srgb,var(--resurface-accent)_24%,var(--ui-border))]" />
            </div>

            <div class="min-w-0 space-y-2">
              <div class="inline-flex items-center gap-2 rounded-full border border-[color:color-mix(in_srgb,var(--resurface-accent)_14%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--ui-bg)_80%,var(--resurface-accent)_5%)] px-3 py-1 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-default">
                <UIcon :name="sourceTheme.icon" class="size-3.5 text-[color:color-mix(in_srgb,var(--resurface-accent)_68%,var(--ui-text-muted))]" />
                <span>{{ sourceTheme.label }}</span>
              </div>
              <h3 class="line-clamp-2 font-display text-[1.45rem] leading-[1.18] tracking-[-0.02em] text-highlighted">{{ card.headline }}</h3>
              <p v-if="bodyText" class="line-clamp-3 text-[1rem] leading-relaxed text-toned">{{ bodyText }}</p>
              <div class="flex flex-wrap items-center gap-2 text-sm text-toned">
                <span>{{ sourceTheme.detailLabel }}</span>
                <span class="h-1 w-1 rounded-full bg-default/55" />
                <span>{{ card.badge }}</span>
              </div>
              <p v-if="supportingText" class="line-clamp-2 text-sm text-muted">{{ supportingText }}</p>
            </div>
          </div>
        </div>

        <div
          v-else-if="isTextFeature"
          class="relative py-1 [--journal-quote-size:2.35rem]"
        >
          <div class="pointer-events-none absolute left-2 top-4 font-display text-[length:var(--journal-quote-size)] leading-none text-[color:color-mix(in_srgb,var(--resurface-accent)_18%,transparent)]">“</div>

          <div class="relative space-y-3">
            <div class="text-center text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-[color:color-mix(in_srgb,var(--resurface-accent)_70%,var(--ui-text-muted))]">
              {{ sourceTheme.detailLabel }}
            </div>

            <div
              v-if="bodyText"
              class="pl-8 pr-8 font-display text-[clamp(1.04rem,1.5vw,1.28rem)] leading-[1.55] tracking-[-0.01em] text-highlighted"
            >
              <p class="line-clamp-6 text-justify">
                {{ bodyText }}
              </p>
              <div class="pointer-events-none -mr-5 -mt-1 -mb-2 flex justify-end">
                <span class="font-display text-[length:var(--journal-quote-size)] leading-none text-[color:color-mix(in_srgb,var(--resurface-accent)_18%,transparent)]">”</span>
              </div>
            </div>
            <h3
              v-else-if="captionHeadline"
              class="pl-8 pr-7 font-display text-[clamp(1.06rem,1.55vw,1.3rem)] leading-[1.42] tracking-[-0.015em] text-highlighted line-clamp-4"
            >
              {{ captionHeadline }}
            </h3>

            <p v-if="supportingText" class="line-clamp-2 pl-8 pr-7 text-sm text-muted">{{ supportingText }}</p>
          </div>
        </div>

        <div v-else class="space-y-2">
          <div class="inline-flex items-center gap-2 rounded-full border border-[color:color-mix(in_srgb,var(--resurface-accent)_14%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--resurface-accent)_6%,var(--ui-bg))] px-3 py-1 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-default">
            <UIcon :name="sourceTheme.icon" class="size-3.5 text-[color:color-mix(in_srgb,var(--resurface-accent)_68%,var(--ui-text-muted))]" />
            <span>{{ sourceTheme.label }}</span>
          </div>
          <h3 v-if="captionHeadline" class="line-clamp-2 font-display text-[1.32rem] leading-[1.25] tracking-[-0.02em] text-highlighted">{{ captionHeadline }}</h3>
          <p v-if="bodyText" class="line-clamp-3 text-base font-light leading-relaxed text-toned">{{ bodyText }}</p>
          <p class="text-sm text-toned">{{ metaLine }}</p>
          <p v-if="supportingText" class="line-clamp-2 text-sm text-muted">{{ supportingText }}</p>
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
