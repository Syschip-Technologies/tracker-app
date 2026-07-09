<script setup lang="ts">
import { useToast } from '@nuxt/ui/composables/useToast';
import type { ResurfacingCardPayload, ResurfacingMedia } from '~~/lib/domain/home';
import { chooseHomeResurfacingPhotoPresentation, getHomeResurfacingLayoutStyle } from '~/utils/homeResurfacingLayout';

const props = defineProps<{
  card: ResurfacingCardPayload;
  example?: boolean;
}>();

const emit = defineEmits<{
  openSource: [card: ResurfacingCardPayload];
  seen: [card: ResurfacingCardPayload];
  hideExample: [];
}>();

const cardShell = ref<HTMLElement | null>(null);
const cardBody = ref<HTMLElement | null>(null);
const mediaFrame = ref<HTMLElement | null>(null);
const slideshowOpen = ref(false);
const slideshowIndex = ref(0);
const resurfacingContentHidden = ref(false);
const exportingCard = ref(false);
let exportFontEmbedCss: string | null = null;
const supabaseUser = useSupabaseUser();
const toast = useToast();

const mediaItems = computed(() => props.card.media ?? []);
const hasMedia = computed(() => mediaItems.value.length > 0);
const isTextFeature = computed(() => props.card.layout === 'text-feature');
const isStoryFeature = computed(() => props.card.layout === 'story-feature');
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
  return new Intl.DateTimeFormat('en-GB', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }).format(date);
});

type ResurfacingTheme = {
  label: string;
  detailLabel: string;
  icon: string;
  supportingLabel: string;
};

const sourceTheme = computed<ResurfacingTheme>(() => {
  switch (props.card.sourceKind) {
    case 'journal-day':
      return {
        label: 'Journal Entry',
        detailLabel: 'From your journal',
        icon: 'i-lucide-notebook-pen',
        supportingLabel: 'Journal memory'
      };
    case 'media-day':
      return {
        label: 'Journal Memory',
        detailLabel: 'Captured that day',
        icon: 'i-lucide-image',
        supportingLabel: 'Saved memory'
      };
    case 'story-event':
      return {
        label: 'Story Event',
        detailLabel: 'Saved in My Story',
        icon: 'i-lucide-flag',
        supportingLabel: 'Story event'
      };
    case 'phase-start':
      return {
        label: 'Phase Start',
        detailLabel: 'A new phase began',
        icon: 'i-lucide-signpost',
        supportingLabel: 'Story marker'
      };
    case 'phase-end':
      return {
        label: 'Phase End',
        detailLabel: 'A phase came to a close',
        icon: 'i-lucide-signpost',
        supportingLabel: 'Story marker'
      };
    case 'habit-milestone':
      return {
        label: 'Habit Achievement',
        detailLabel: 'A consistency achievement',
        icon: 'i-lucide-sparkles',
        supportingLabel: 'Achievement'
      };
    default:
      return {
        label: 'Memory',
        detailLabel: 'From your history',
        icon: 'i-lucide-history',
        supportingLabel: 'Saved memory'
      };
  }
});

const resurfacingToneClass = computed(() => {
  switch (props.card.sourceKind) {
    case 'journal-day':
      return 'home-resurfacing-card--journal';
    case 'media-day':
      return 'home-resurfacing-card--media';
    case 'story-event':
      return 'home-resurfacing-card--story';
    case 'phase-start':
    case 'phase-end':
      return 'home-resurfacing-card--phase';
    case 'habit-milestone':
      return 'home-resurfacing-card--habit';
    default:
      return 'home-resurfacing-card--default';
  }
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

const photoCaptionKicker = computed(() => {
  if (!hasMedia.value || !captionHeadline.value || captionHeadline.value === bodyText.value) return '';
  return captionHeadline.value;
});

const photoCaptionText = computed(() => {
  if (!hasMedia.value) return '';
  return bodyText.value || captionHeadline.value;
});

const metaLine = computed(() => `${sourceTheme.value.detailLabel} · ${props.card.badge}`);
const bodySectionLabelClass = 'text-[0.8rem] font-semibold uppercase tracking-[0.16em] text-[color:var(--resurface-section-label)]';
const bodySectionLabelRowClass = 'flex items-center justify-center gap-2 text-center';
const bodySectionLabelOrnamentClass = 'home-resurfacing-section-ornament inline-flex items-center';
const bodySectionLabelLineClass = 'h-px w-3 bg-current/75';
const resurfacingTextSectionClass = 'space-y-2.5 pt-2 text-center';
const photoResurfacingTextSectionClass = 'space-y-2.5 text-center';
const resurfacingBodyTextClass = 'line-clamp-4 text-[0.98rem] leading-relaxed text-toned';
const resurfacingSupportingTextClass = 'line-clamp-2 text-xs text-muted';
const hasPhotoText = computed(() => Boolean(photoCaptionText.value || supportingText.value));
const photoFrameClass = computed(() => [
  'home-resurfacing-media-frame relative overflow-hidden rounded-t-sm border-[color:var(--resurface-photo-surface)] bg-[var(--home-panel-elevated-bg)]',
  `home-resurfacing-media-frame--${activePhotoPresentation.value.mode}`,
  hasPhotoText.value ? 'rounded-b-none border-b-0' : 'rounded-b-sm'
].join(' '));

const bestSinglePhoto = computed(() => {
  const items = mediaItems.value;
  return items[0] ?? null;
});

const activePhotoPresentation = computed(() => chooseHomeResurfacingPhotoPresentation(props.card));
const isRenderedPhotoGrid = computed(() => activePhotoPresentation.value.mode !== 'single' && activePhotoPresentation.value.items.length >= 2);
const primaryMediaItem = computed(() => activePhotoPresentation.value.items[0] ?? bestSinglePhoto.value ?? mediaItems.value[0] ?? null);
const renderedMediaItems = computed(() => {
  if (isRenderedPhotoGrid.value) return activePhotoPresentation.value.items;
  return primaryMediaItem.value ? [primaryMediaItem.value] : [];
});

const slideshowItems = computed(() => renderedMediaItems.value.map((item) => ({
  id: item.mediaId,
  url: item.originalUrl,
  posterUrl: item.thumbUrl,
  kind: item.mediaKind,
  contentType: item.contentType,
  durationMs: item.durationMs,
  alt: ''
})));
const habitAchievementLabel = computed(() => isHabitMetric.value ? (props.card.snippet || '').trim() : '');

function sentenceCaseLabel(value: string) {
  const normalised = value.trim().replace(/\s+/g, ' ');
  if (!normalised) return '';
  return `${normalised.charAt(0).toUpperCase()}${normalised.slice(1)}`;
}

const habitAchievementDisplayLabel = computed(() => {
  if (!isHabitMetric.value) return '';
  const label = habitAchievementLabel.value.trim().replace(/\s+/g, ' ');
  if (/^(?:limit|within[-\s]limit(?:\s+day)?)\s+streak$/i.test(label)) return 'Days on target in a row';
  if (/^goal\s+met\s+in\s+a\s+row$/i.test(label)) return 'Days on target in a row';
  if (/^avoidance\s+goal\s+met\s+in\s+a\s+row$/i.test(label)) return 'Clear days in a row';
  if (/^(?:days?|weeks?|months?|periods?)\s+within\s+limit\s+in\s+a\s+row$/i.test(label)) {
    return label.replace(/\s+within\s+limit\s+/i, ' on target ');
  }
  if (/^clear[-\s]day\s+streak$/i.test(label)) return 'Clear days in a row';
  if (/^day\s+streak$/i.test(label)) return 'Completed days in a row';
  if (/^completion\s+streak$/i.test(label)) return 'Completed days in a row';
  if (/^check-?in$/i.test(label)) return 'Check-in logged';
  if (/^check-?ins$/i.test(label)) return 'Check-ins logged';
  return sentenceCaseLabel(label);
});
const habitAchievementMessage = computed(() => isHabitMetric.value ? (props.card.longText || '').trim() : '');
const habitAchievementContext = computed(() => isHabitMetric.value ? (props.card.supportingText || '').trim() : '');
const exportFileName = computed(() => {
  const datePart = props.card.sourceDate || 'on-this-day';
  const sourcePart = props.card.sourceKind.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  return `from-your-journey-${sourcePart}-${datePart}.png`;
});
const photoGridClass = computed(() => `home-resurfacing-photo-grid home-resurfacing-photo-grid--${activePhotoPresentation.value.mode}`);
const photoCellClass = (index: number) => [
  'home-resurfacing-photo-cell flex min-h-0 items-center justify-center overflow-hidden rounded-none',
  index === 0 ? 'home-resurfacing-photo-cell--primary' : '',
  index >= 2 ? 'home-resurfacing-photo-cell--optional' : '',
  index >= 3 ? 'home-resurfacing-photo-cell--large-only' : ''
].filter(Boolean).join(' ');

const photoLayoutStyle = computed<Record<string, string>>(() => getHomeResurfacingLayoutStyle(props.card));

function isVideoMediaItem(item: ResurfacingMedia | null | undefined) {
  return item?.mediaKind === 'video';
}

function displayMediaSrc(item: ResurfacingMedia) {
  return item.mediaKind === 'video' ? item.thumbUrl : item.originalUrl;
}

function mediaLoading(index: number) {
  return index < 2 ? 'eager' : 'lazy';
}

function mediaFetchPriority(index: number) {
  if (index === 0) return 'high';
  if (index === 1) return 'auto';
  return 'low';
}

useHead(() => ({
  link: renderedMediaItems.value.slice(0, 2).map((item, index) => ({
    key: `resurfacing-media-${props.card.candidateKey}-${item.mediaId}`,
    rel: 'preload',
    as: 'image',
    href: displayMediaSrc(item),
    fetchpriority: index === 0 ? 'high' : 'low'
  }))
}));

const openSlideshow = (index: number) => {
  if (!renderedMediaItems.value.length) return;
  const maxIndex = renderedMediaItems.value.length - 1;
  slideshowIndex.value = Math.min(maxIndex, Math.max(0, index));
  slideshowOpen.value = true;
  if (props.example) return;
  emit('seen', props.card);
};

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
  if (props.example) return;
  emit('seen', props.card);
}

async function downloadCardImage() {
  if (!import.meta.client || exportingCard.value) return;
  if (!props.example) {
    emit('seen', props.card);
  }

  const exportRoot = cardShell.value?.querySelector('[data-resurface-export-root="true"]') as HTMLElement | null;
  if (!exportRoot) return;

  exportingCard.value = true;

  try {
    await document.fonts?.ready;
    const { getFontEmbedCSS, toBlob } = await import('html-to-image');
    const pixelRatio = Math.max(2, Math.min(3, window.devicePixelRatio || 1));
    const rect = exportRoot.getBoundingClientRect();
    if (!exportFontEmbedCss) {
      exportFontEmbedCss = await getFontEmbedCSS(exportRoot);
    }
    const blob = await toBlob(exportRoot, {
      cacheBust: true,
      pixelRatio,
      width: Math.ceil(rect.width),
      height: Math.ceil(rect.height),
      canvasWidth: Math.ceil(rect.width * pixelRatio),
      canvasHeight: Math.ceil(rect.height * pixelRatio),
      skipFonts: false,
      preferredFontFormat: 'woff2',
      fontEmbedCSS: exportFontEmbedCss,
      fetchRequestInit: { credentials: 'include' },
      filter: (node) => !(node instanceof HTMLElement && node.dataset.exportIgnore === 'true')
    });

    if (!blob) throw new Error('Failed to render card image');

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = exportFileName.value;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    toast.add({
      title: 'Download failed',
      description: error instanceof Error ? error.message : 'Could not export this card.',
      color: 'error'
    });
  } finally {
    exportingCard.value = false;
  }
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
  <div
    ref="cardShell"
    :class="['home-resurfacing-card-shell w-full', resurfacingToneClass]"
    :style="photoLayoutStyle"
  >
    <div
      v-if="example"
      class="home-resurfacing-example-panel grid grid-cols-[minmax(0,1fr)_5.75rem] items-stretch overflow-hidden rounded-t-md border border-b-0 px-4 py-3 sm:px-5"
      data-export-ignore="true"
    >
      <p class="self-center text-sm leading-relaxed text-toned sm:text-[0.95rem]">
        This is an example "From Your Journey" card. <br> As you add journal, my story and habit entries, this space reminds you of your memories and achievements.
      </p>
      <div class="ml-3 flex items-stretch border-l border-[color:var(--example-panel-divider)] pl-3">
        <button
          type="button"
          class="inline-flex w-full items-center justify-center rounded-md bg-[color:var(--example-panel-button-bg)] px-2 py-1.5 text-center text-[11px] font-semibold leading-tight text-default transition-colors hover:bg-[color:var(--example-panel-button-hover-bg)] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
          @click="emit('hideExample')"
        >
          <span>Clear<br>Example</span>
        </button>
      </div>
    </div>

    <UCard
      :ui="{
        root: `home-dashboard-card group overflow-hidden ${example ? 'rounded-t-none rounded-b-md' : 'rounded-md'} border border-transparent ring-0 shadow-none`,
        header: 'relative px-5 py-4 sm:px-6',
        body: 'px-5 pb-5 pt-4 sm:px-6',
      }"
      data-resurface-export-root="true"
    >
      <template #header>
        <div class="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5">
          <button
            type="button"
            class="relative z-0 col-start-1 row-start-1 -m-1 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
            aria-label="Open resurfacing source"
            :disabled="example"
            @click="!example && emit('openSource', card)"
          >
            <span class="sr-only">Open resurfacing source</span>
          </button>
          <div class="relative z-10 col-start-1 row-start-1 grid min-w-0 w-fit max-w-full grid-cols-[auto_minmax(0,max-content)_auto] items-center gap-x-2">
            <UIcon name="game-icons:journey" class="pointer-events-none size-5 shrink-0 text-default" />
            <h2 class="min-w-0 text-xs font-semibold uppercase leading-[1.18] tracking-[0.12em] text-default">
              From Your Journey
            </h2>
            <div class="flex shrink-0 items-center gap-0.5">
              <UButton
                v-if="!example"
                :icon="resurfacingContentHidden ? 'i-lucide-eye-off' : 'i-lucide-eye'"
                color="neutral"
                variant="ghost"
                size="xs"
                class="rounded-full"
                :aria-label="resurfacingContentHidden ? 'Show resurfacing content' : 'Hide resurfacing content'"
                @click="toggleResurfacingContentVisibility"
              />
              <UButton
                v-if="!example"
                :icon="exportingCard ? 'i-lucide-loader-circle' : 'i-lucide-download'"
                color="neutral"
                variant="ghost"
                size="xs"
                class="rounded-full"
                :class="exportingCard ? 'animate-spin' : ''"
                :disabled="exportingCard"
                aria-label="Download resurfacing card"
                data-export-ignore="true"
                @click="downloadCardImage"
              />
            </div>
          </div>
          <div class="col-start-2 row-start-1 grid grid-rows-2 items-center justify-items-end gap-1 text-right">
            <span class="self-center text-sm italic leading-none tracking-[0.03em] text-toned">{{ card.badge }}</span>
            <span class="self-center text-base font-semibold leading-none text-highlighted text-md">{{ shortDateLabel }}</span>
          </div>
        </div>
      </template>

      <article ref="cardBody" class="space-y-4 transition-[filter] duration-200 ease-out" :class="contentBlurClass">
        <div v-if="hasMedia" class="space-y-1.5 text-center">
          <div :class="bodySectionLabelRowClass">
            <span :class="bodySectionLabelOrnamentClass"><span :class="bodySectionLabelLineClass" /></span>
            <div :class="bodySectionLabelClass">{{ sourceTheme.label }}</div>
            <span :class="bodySectionLabelOrnamentClass"><span :class="bodySectionLabelLineClass" /></span>
          </div>
          <p v-if="photoCaptionKicker" class="text-[0.74rem] font-semibold uppercase tracking-[0.18em] text-muted">
            {{ photoCaptionKicker }}
          </p>
        </div>

        <div
          v-if="hasMedia"
          ref="mediaFrame"
          data-home-resurfacing-media-frame="true"
          :class="photoFrameClass"
        >
          <div class="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-24 bg-gradient-to-t from-black/28 via-black/6 to-transparent" />

          <div
            v-if="isRenderedPhotoGrid"
            :class="photoGridClass"
          >
            <div
              v-for="(item, index) in renderedMediaItems"
              :key="item.mediaId"
              :class="photoCellClass(index)"
            >
              <button
                type="button"
                class="home-resurfacing-photo-button relative block h-full w-full overflow-hidden"
                :class="isVideoMediaItem(item) ? 'cursor-pointer' : 'cursor-zoom-in'"
                :aria-label="`Open media ${index + 1}`"
                @click="openSlideshow(index)"
              >
                <img
                  :src="displayMediaSrc(item)"
                  :data-resurfacing-media-id="item.mediaId"
                  alt=""
                  class="app-image-cover-bleed"
                  :loading="mediaLoading(index)"
                  decoding="async"
                  :fetchpriority="mediaFetchPriority(index)"
                >
                <div
                  v-if="isVideoMediaItem(item)"
                  class="pointer-events-none absolute inset-0 flex items-center justify-center bg-gradient-to-t from-black/24 via-transparent to-black/8"
                >
                  <div class="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-white shadow-lg">
                    <UIcon name="i-lucide-play" class="ml-0.5 h-5 w-5" />
                  </div>
                </div>
              </button>
            </div>
          </div>

          <button
            v-else-if="primaryMediaItem"
            type="button"
            class="home-resurfacing-photo-button relative block h-full w-full overflow-hidden"
            :class="isVideoMediaItem(primaryMediaItem) ? 'cursor-pointer' : 'cursor-zoom-in'"
            aria-label="Open media viewer"
            @click="openSlideshow(0)"
          >
            <img
              :src="displayMediaSrc(primaryMediaItem)"
              :data-resurfacing-media-id="primaryMediaItem.mediaId"
              alt=""
              class="app-image-cover-bleed"
              loading="eager"
              decoding="async"
              fetchpriority="high"
            >
            <div
              v-if="isVideoMediaItem(primaryMediaItem)"
              class="pointer-events-none absolute inset-0 flex items-center justify-center bg-gradient-to-t from-black/24 via-transparent to-black/8"
            >
              <div class="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-white shadow-lg">
                <UIcon name="i-lucide-play" class="ml-0.5 h-5 w-5" />
              </div>
            </div>
          </button>
        </div>

        <div
          v-if="isHabitMetric"
          class="relative pt-1"
        >
          <div class="pointer-events-none absolute inset-x-[18%] top-[24%] h-24 rounded-full bg-[color:var(--resurface-accent-glow)] blur-3xl" />
          <div class="relative mx-auto max-w-full space-y-3 text-center">
            <div class="space-y-2 text-center">
              <div class="flex justify-center">
                <UIcon name="i-noto:glowing-star" class="h-6 w-6 text-yellow-500"/>
              </div>
              <div :class="bodySectionLabelRowClass">
                <span :class="bodySectionLabelOrnamentClass"><span :class="bodySectionLabelLineClass" /></span>
                <div :class="bodySectionLabelClass">{{ sourceTheme.label }}</div>
                <span :class="bodySectionLabelOrnamentClass"><span :class="bodySectionLabelLineClass" /></span>
              </div>
            </div>

            <div class="space-y-3 pt-1">
              <div class="flex justify-center">
                <div class="inline-grid aspect-square max-w-full place-items-center rounded-full bg-[color:var(--resurface-habit-surface)] p-7 shadow-[inset_0_1px_0_color-mix(in_srgb,white_14%,transparent)]">
                  <div class="grid max-w-[10rem] place-items-center overflow-hidden text-center">
                    <div class="max-w-full break-words font-display text-[clamp(1.65rem,3.3vw,2.25rem)] leading-none tracking-[-0.045em] text-highlighted">
                      {{ card.headline }}
                    </div>
                  </div>
                </div>
              </div>

              <div class="mx-auto max-w-[24rem] space-y-1 text-center">
                <p v-if="habitAchievementDisplayLabel" class="text-[1.05rem] leading-snug tracking-[-0.01em] text-highlighted [text-wrap:balance]">
                  {{ habitAchievementDisplayLabel }}
                </p>
                <p v-if="habitAchievementContext" class="text-[1.05rem] leading-snug tracking-[-0.01em] text-toned [text-wrap:balance]">
                  in your
                  <span class="home-resurfacing-habit-context font-semibold text-highlighted underline underline-offset-4 decoration-dotted">
                    {{ habitAchievementContext }}
                  </span>
                  habit!
                </p>
              </div>
            </div>

            <div v-if="habitAchievementMessage" class="-mx-5 w-auto pb-2 pt-3 sm:-mx-6">
              <div class="home-resurfacing-habit-message w-full px-5 py-3 sm:px-6">
                <p class="text-center text-[clamp(0.98rem,1.08vw,1.05rem)] italic leading-relaxed tracking-[-0.005em] text-toned [text-wrap:pretty]">
                  {{ habitAchievementMessage }}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div
          v-else-if="hasMedia"
          class="-mt-4 pt-0 text-center"
        >
          <div
            v-if="hasPhotoText"
            class="home-resurfacing-photo-caption mx-auto w-full rounded-b-sm rounded-t-none px-5 py-4"
          >
            <div :class="photoResurfacingTextSectionClass">
              <p v-if="photoCaptionText" :class="resurfacingBodyTextClass">
                {{ photoCaptionText }}
              </p>
              <p v-if="supportingText" :class="resurfacingSupportingTextClass">{{ supportingText }}</p>
            </div>
          </div>
        </div>

        <div
          v-else-if="isStoryFeature"
          class="py-1 text-center"
        >
          <div :class="bodySectionLabelRowClass">
            <span :class="bodySectionLabelOrnamentClass"><span :class="bodySectionLabelLineClass" /></span>
            <div :class="bodySectionLabelClass">{{ sourceTheme.label }}</div>
            <span :class="bodySectionLabelOrnamentClass"><span :class="bodySectionLabelLineClass" /></span>
          </div>
          <div :class="resurfacingTextSectionClass">
            <h3 class="line-clamp-2 text-[1.2rem] font-semibold leading-snug text-highlighted">{{ card.headline }}</h3>
            <p v-if="bodyText" :class="resurfacingBodyTextClass">{{ bodyText }}</p>
            <p v-if="supportingText" :class="resurfacingSupportingTextClass">{{ supportingText }}</p>
          </div>
        </div>

        <div
          v-else-if="isTextFeature"
          class="pb-5 [--journal-quote-size:2.35rem]"
        >
          <div class="relative space-y-3">
            <div class="text-center" :class="bodySectionLabelClass">
              {{ sourceTheme.label }}
            </div>

            <div class="flex-1">
              <div class="pointer-events-none flex h-2 justify-start">
                <span class="font-display text-[length:var(--journal-quote-size)] leading-none text-[color:var(--resurface-quote)]">“</span>
              </div>
              <div
                v-if="bodyText"
                class="pl-8 pr-8 font-display text-[clamp(1.04rem,1.5vw,1.28rem)] leading-[1.55] tracking-[-0.01em] text-highlighted"
              >
                <p class="line-clamp-6 hyphens-auto text-justify  [text-justify:inter-word] [text-wrap:pretty]">
                  {{ bodyText }}
                </p>
              </div>
              <h3
                v-else-if="captionHeadline"
                class="pl-8 pr-7 font-display text-[clamp(1.06rem,1.55vw,1.3rem)] leading-[1.42] tracking-[-0.015em] text-highlighted line-clamp-4"
              >
                {{ captionHeadline }}
              </h3>
              <div class="pointer-events-none flex -mt-4 h-2 justify-end">
                <span class="font-display text-[length:var(--journal-quote-size)] leading-none text-[color:var(--resurface-quote)]">”</span>
              </div>

              <p v-if="supportingText" class="line-clamp-2 pl-8 pr-7 text-sm text-muted">{{ supportingText }}</p>
            </div>
          </div>
        </div>

        <div v-else class="py-1 text-center">
          <div :class="bodySectionLabelRowClass">
            <span :class="bodySectionLabelOrnamentClass"><span :class="bodySectionLabelLineClass" /></span>
            <div :class="bodySectionLabelClass">{{ sourceTheme.label }}</div>
            <span :class="bodySectionLabelOrnamentClass"><span :class="bodySectionLabelLineClass" /></span>
          </div>
          <div :class="resurfacingTextSectionClass">
            <h3 v-if="captionHeadline" class="line-clamp-2 text-[1.2rem] font-semibold leading-snug text-highlighted">{{ captionHeadline }}</h3>
            <p v-if="bodyText" :class="resurfacingBodyTextClass">{{ bodyText }}</p>
            <p class="text-sm text-toned">{{ metaLine }}</p>
            <p v-if="supportingText" :class="resurfacingSupportingTextClass">{{ supportingText }}</p>
          </div>
        </div>
      </article>
    </UCard>

    <AppPhotoSlideshowModal
      v-model:open="slideshowOpen"
      v-model:index="slideshowIndex"
      :items="slideshowItems"
      title="Resurfacing media"
      description="Browse the media shown on this resurfacing card."
    />
  </div>
</template>

<style scoped>
.home-resurfacing-card-shell {
  container-type: inline-size;
  max-width: var(--resurface-card-max-width, 100%);
  min-width: var(--resurface-card-min-width, 0);
  margin-inline: auto;
}

.home-resurfacing-example-panel {
  --example-panel-divider: color-mix(in srgb, var(--ui-border) 72%, transparent);
  --example-panel-button-bg: color-mix(in srgb, var(--ui-text-muted) 24%, var(--ui-bg-elevated));
  --example-panel-button-hover-bg: color-mix(in srgb, var(--ui-text-muted) 32%, var(--ui-bg-elevated));
  background:
    linear-gradient(
      180deg,
      color-mix(in srgb, var(--ui-bg-elevated) 90%, var(--ui-text-muted) 10%),
      color-mix(in srgb, var(--ui-bg) 88%, var(--ui-text-muted) 12%)
    );
  border-color: color-mix(in srgb, var(--ui-border) 72%, transparent);
}

.home-resurfacing-media-frame {
  aspect-ratio: var(--resurface-frame-ratio, 1.333);
  height: auto;
  max-height: max(14rem, var(--resurface-media-max-height, 34rem));
  max-width: 100%;
  width: 100%;
}

.home-resurfacing-photo-grid {
  background: var(--resurface-photo-surface);
  display: grid;
  gap: 8px;
  height: 100%;
  min-height: 0;
  width: 100%;
}

.home-resurfacing-photo-grid--duo-columns {
  grid-template-columns: minmax(0, var(--resurface-duo-col-a)) minmax(0, var(--resurface-duo-col-b));
}

.home-resurfacing-photo-grid--mosaic-three {
  grid-template-columns: minmax(0, var(--resurface-feature-col, 2fr)) minmax(0, var(--resurface-side-col, 1fr));
  grid-template-rows: repeat(2, minmax(0, 1fr));
}

.home-resurfacing-photo-grid--mosaic-three .home-resurfacing-photo-cell--primary {
  grid-row: span 2;
}

.home-resurfacing-photo-grid--quad-grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-template-rows: repeat(2, minmax(0, 1fr));
}

.home-resurfacing-photo-button {
  position: relative;
}

.home-resurfacing-photo-button::after {
  background:
    linear-gradient(
      180deg,
      color-mix(in srgb, white 7%, transparent) 0%,
      transparent 34%,
      color-mix(in srgb, black 8%, transparent) 100%
    );
  content: "";
  inset: 0;
  opacity: 0;
  pointer-events: none;
  position: absolute;
  transition: opacity 180ms ease-out;
}

.home-resurfacing-photo-button:hover::after,
.home-resurfacing-photo-button:focus-visible::after {
  opacity: 1;
}

@media (min-width: 64rem) {
  .home-resurfacing-card-shell {
    margin-inline: auto 0;
    width: 100%;
  }
}

@container (max-width: 37.99rem) {
  .home-resurfacing-media-frame--mosaic-three,
  .home-resurfacing-media-frame--quad-grid {
    aspect-ratio: var(--resurface-single-frame-ratio, var(--resurface-frame-ratio, 1.333));
  }

  .home-resurfacing-photo-grid--mosaic-three,
  .home-resurfacing-photo-grid--quad-grid {
    display: block;
  }

  .home-resurfacing-photo-grid--mosaic-three .home-resurfacing-photo-cell,
  .home-resurfacing-photo-grid--quad-grid .home-resurfacing-photo-cell {
    height: 100%;
  }

  .home-resurfacing-photo-grid--mosaic-three .home-resurfacing-photo-cell:nth-child(n+2),
  .home-resurfacing-photo-grid--quad-grid .home-resurfacing-photo-cell:nth-child(n+2) {
    display: none;
  }
}

@container (min-width: 38rem) and (max-width: 51.99rem) {
  .home-resurfacing-media-frame--mosaic-three,
  .home-resurfacing-media-frame--quad-grid {
    aspect-ratio: var(--resurface-compact-frame-ratio, var(--resurface-frame-ratio, 1.333));
  }

  .home-resurfacing-photo-grid--mosaic-three,
  .home-resurfacing-photo-grid--quad-grid {
    grid-template-columns: minmax(0, var(--resurface-duo-col-a)) minmax(0, var(--resurface-duo-col-b));
    grid-template-rows: minmax(0, 1fr);
  }

  .home-resurfacing-photo-grid--mosaic-three .home-resurfacing-photo-cell--primary,
  .home-resurfacing-photo-grid--quad-grid .home-resurfacing-photo-cell--primary {
    grid-row: auto;
  }

  .home-resurfacing-photo-grid--mosaic-three .home-resurfacing-photo-cell:nth-child(n+3),
  .home-resurfacing-photo-grid--quad-grid .home-resurfacing-photo-cell:nth-child(n+3) {
    display: none;
  }
}

@container (min-width: 52rem) and (max-width: 61.99rem) {
  .home-resurfacing-media-frame--quad-grid {
    aspect-ratio: var(--resurface-medium-frame-ratio, var(--resurface-frame-ratio, 1.333));
  }

  .home-resurfacing-photo-grid--quad-grid {
    grid-template-columns: minmax(0, var(--resurface-feature-col, 2fr)) minmax(0, var(--resurface-side-col, 1fr));
    grid-template-rows: repeat(2, minmax(0, 1fr));
  }

  .home-resurfacing-photo-grid--quad-grid .home-resurfacing-photo-cell--primary {
    grid-row: span 2;
  }

  .home-resurfacing-photo-grid--quad-grid .home-resurfacing-photo-cell:nth-child(n+4) {
    display: none;
  }
}
</style>
