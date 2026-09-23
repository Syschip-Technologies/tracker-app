<script setup lang="ts">
import { useToast } from '@nuxt/ui/composables/useToast';
import { getResurfacingExclusionIdentity, type ResurfacingCardPayload, type ResurfacingMedia } from '~~/lib/domain/home';
import { truncateTextAtWordBoundary } from '~~/lib/utils/textExcerpt';
import { chooseHomeResurfacingPhotoPresentation, getHomeResurfacingLayoutStyle } from '~/utils/homeResurfacingLayout';
import { formatStoryResurfacingRangeLabel } from '~/utils/storyPhaseDateDisplay';
import { resolveHomeResurfacingAccent } from '~/utils/homeAccent';
import { resolveHomeResurfacingTheme } from '~/utils/homeResurfacingTheme';
import { downloadImageBlob, renderElementToPngBlob } from '~/utils/exportElementImage';

const props = defineProps<{
  card: ResurfacingCardPayload;
  example?: boolean;
  exampleDate?: string;
  suppressing?: boolean;
}>();

const emit = defineEmits<{
  openSource: [card: ResurfacingCardPayload];
  seen: [card: ResurfacingCardPayload];
  hideExample: [];
  suppress: [card: ResurfacingCardPayload, action: 'dismiss' | 'never'];
}>();

const cardShell = ref<HTMLElement | null>(null);
const cardBody = ref<HTMLElement | null>(null);
const mediaFrame = ref<HTMLElement | null>(null);
const { markSeen: markResurfacingSeen } = useMeaningfulVisibility(
  cardShell,
  () => props.example ? null : props.card.resurfacingKey,
  () => emit('seen', props.card)
);
const slideshowOpen = ref(false);
const slideshowIndex = ref(0);
const exportingCard = ref(false);
const neverResurfaceConfirmOpen = ref(false);
const toast = useToast();

const mediaItems = computed(() => props.card.media ?? []);
const hasMedia = computed(() => mediaItems.value.length > 0);
const isTextFeature = computed(() => props.card.layout === 'text-feature');
const isStoryFeature = computed(() => props.card.layout === 'story-feature');
const isHabitMetric = computed(() => props.card.layout === 'habit-metric');
const isStorySource = computed(() => (
  props.card.sourceKind === 'story-event'
  || props.card.sourceKind === 'phase-start'
));
const canPermanentlyExclude = computed(() => Boolean(
  getResurfacingExclusionIdentity(props.card.sourceKind, props.card.sourceId)
));
const suppressionMenuItems = computed(() => [[
  {
    label: 'Dismiss for today',
    icon: 'i-lucide-eye-off',
    disabled: props.suppressing,
    onSelect: () => emit('suppress', props.card, 'dismiss')
  },
  ...(canPermanentlyExclude.value ? [{
    label: 'Never resurface this memory',
    icon: 'i-lucide-ban',
    color: 'error' as const,
    disabled: props.suppressing,
    onSelect: () => { neverResurfaceConfirmOpen.value = true; }
  }] : [])
]]);
const storyDateRangeLabel = computed(() => {
  const details = props.card.storyDetails;
  if (details?.kind !== 'phase') return '';
  return formatStoryResurfacingRangeLabel(details.startDate, details.endDate, details);
});

const bodyText = computed(() => {
  const text = props.card.snippet || props.card.longText || '';
  const normalised = text.trim().toLowerCase();
  if (!normalised || normalised === props.card.headline.trim().toLowerCase()) return '';
  return text;
});

const journalExcerpt = computed(() => (
  isTextFeature.value
    ? truncateTextAtWordBoundary(bodyText.value, 270, ' ...')
    : ''
));

const supportingText = computed(() => {
  const value = props.card.supportingText || '';
  if (!value) return '';
  const normalised = value.trim().toLowerCase();
  if (normalised === props.card.headline.trim().toLowerCase()) return '';
  if (bodyText.value && normalised === bodyText.value.trim().toLowerCase()) return '';
  return value;
});

const shortDateLabel = computed(() => {
  const displayDate = props.example && props.exampleDate ? props.exampleDate : props.card.sourceDate;
  const [year, month, day] = displayDate.split('-').map((value) => Number.parseInt(value, 10));
  const date = new Date(year || 1970, (month || 1) - 1, day || 1);
  return new Intl.DateTimeFormat('en-GB', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }).format(date);
});

const sourceTheme = computed(() => resolveHomeResurfacingTheme(props.card.sourceKind));
const sourceActionLabel = computed(() => {
  if (props.card.sourceKind === 'journal-day' || props.card.sourceKind === 'media-day') return 'Open journal entry';
  if (props.card.sourceKind === 'story-event') return 'Open story event';
  if (props.card.sourceKind === 'phase-start') return 'Open phase';
  if (props.card.sourceKind === 'habit-milestone') return 'Open habits';
  return 'Open source';
});

const resurfacingToneClass = computed(() => (
  `home-resurfacing-card--${resolveHomeResurfacingAccent(props.card.sourceKind)}`
));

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

const photoCaptionText = computed(() => {
  if (!hasMedia.value) return '';
  return bodyText.value || captionHeadline.value;
});

const metaLine = computed(() => `${sourceTheme.value.detailLabel} · ${props.card.badge}`);
const bodySectionLabelClass = 'whitespace-nowrap text-[0.8rem] font-semibold uppercase tracking-[0.16em] text-[color:var(--resurface-section-label)]';
const bodySectionLabelRowClass = 'flex items-center justify-center gap-2 text-center';
const bodySectionLabelOrnamentClass = 'home-resurfacing-section-ornament inline-flex items-center';
const bodySectionLabelLineClass = 'h-px w-3 bg-current/75';
const resurfacingTextSectionClass = 'space-y-2.5 pt-2 text-center';
const photoResurfacingTextSectionClass = 'space-y-2.5 text-center';
const resurfacingBodyTextClass = 'line-clamp-4 text-[0.98rem] leading-relaxed text-toned';
const resurfacingSupportingTextClass = 'line-clamp-2 text-xs text-muted';
const storyDescriptionClass = 'line-clamp-3 text-sm leading-relaxed text-toned';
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
const videoPreloader = useVideoPreloadPool(4);
const isVideoMediaItem = (item: ResurfacingMedia) => item.mediaKind === 'video';
const renderedVideoUrls = computed(() => renderedMediaItems.value
  .filter(isVideoMediaItem)
  .map((item) => item.originalUrl));

function scheduleVideoWarmup() {
  videoPreloader.schedule(renderedVideoUrls.value, renderedVideoUrls.value[0]);
}

function warmVideo(item: ResurfacingMedia) {
  if (isVideoMediaItem(item)) videoPreloader.preloadAuto(item.originalUrl);
}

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
const habitName = computed(() => isHabitMetric.value ? (props.card.supportingText || '').trim() : '');
const habitMetricValueClass = computed(() => {
  const length = props.card.headline.replace(/\s+/g, '').length;
  if (length <= 5) return 'text-[3.25rem] sm:text-[3.75rem]';
  if (length <= 8) return 'text-[2.75rem] sm:text-[3.25rem]';
  return 'text-[2.25rem] sm:text-[2.75rem]';
});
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
  markResurfacingSeen();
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

watch(() => props.card.candidateKey, () => {
  videoPreloader.dispose();
  nextTick(scheduleVideoWarmup);
});

onMounted(scheduleVideoWarmup);

async function downloadCardImage() {
  if (!import.meta.client || exportingCard.value) return;
  markResurfacingSeen();

  const exportRoot = cardShell.value?.querySelector('[data-resurface-export-root="true"]') as HTMLElement | null;
  if (!exportRoot) return;

  exportingCard.value = true;

  try {
    exportRoot.dataset.exportSnapshot = 'true';
    await nextTick();
    const blob = await renderElementToPngBlob(exportRoot);
    if (!blob) throw new Error('Failed to render card image');
    downloadImageBlob(blob, exportFileName.value);
  } catch (error) {
    toast.add({
      title: 'Download failed',
      description: error instanceof Error ? error.message : 'Could not export this card.',
      color: 'error'
    });
  } finally {
    delete exportRoot.dataset.exportSnapshot;
    exportingCard.value = false;
  }
}

</script>

<template>
  <div
    ref="cardShell"
    :class="['home-resurfacing-card-shell w-full', resurfacingToneClass]"
    :style="photoLayoutStyle"
  >
    <div
      v-if="example"
      class="grid grid-cols-[minmax(0,1fr)_5.75rem] items-stretch overflow-hidden rounded-t-md border border-b-0 border-default/70 bg-[color:var(--example-helper-bg)] px-4 py-3 sm:px-5"
      data-export-ignore="true"
    >
      <p class="self-center text-sm leading-relaxed text-toned sm:text-[0.95rem]">
        This is an example "From Your Journey" card. <br> As you add journal, my story and habit entries, this space reminds you of your memories and achievements.
      </p>
      <div class="ml-3 flex items-stretch border-l border-default/70 pl-3">
        <AppButton
          tone="example"
          type="button"
          class="mx-auto inline-flex h-fit self-center rounded-md px-2.5 py-2.5 text-center text-[12px] font-semibold leading-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
          @click="emit('hideExample')"
        >
          <span>Hide<br>Example</span>
        </AppButton>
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
          <div class="relative z-10 col-start-1 row-start-1 grid min-w-0 w-fit max-w-full grid-cols-[auto_minmax(0,max-content)_auto] items-center gap-x-2">
            <UIcon name="i-ion-footsteps" class="pointer-events-none size-5 shrink-0 text-default" />
            <h2 class="min-w-0 text-xs font-semibold uppercase leading-[1.18] tracking-[0.12em] text-default">
              From Your Journey
            </h2>
            <div class="flex shrink-0 items-center gap-1">
              <UTooltip text="Download card" :content="{ side: 'bottom' }">
                <UButton
                  v-if="!example"
                  :icon="exportingCard ? 'i-lucide-loader-circle' : 'i-lucide-download'"
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  class="rounded-full !p-0.5"
                  :class="exportingCard ? 'animate-spin' : ''"
                  :disabled="exportingCard"
                  aria-label="Download From Your Journey card"
                  data-export-ignore="true"
                  @click="downloadCardImage"
                />
              </UTooltip>
              <UDropdownMenu
                v-if="!example"
                :items="suppressionMenuItems"
                :content="{ align: 'start', side: 'bottom', sideOffset: 6 }"
              >
                <UButton
                  icon="i-lucide-x"
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  class="rounded-full !p-0.5"
                  :loading="suppressing"
                  aria-label="Resurfacing options"
                  title="Resurfacing options"
                  data-export-ignore="true"
                />
              </UDropdownMenu>
            </div>
          </div>
          <div class="col-start-2 row-start-1 flex items-center justify-end gap-2">
            <div class="grid grid-rows-2 items-center justify-items-end gap-0 text-right">
              <span class="self-center text-sm italic leading-[1.08] tracking-[0.03em] text-toned">{{ example ? `From ${card.badge}` : card.badge }}</span>
              <span class="self-center text-base font-semibold leading-[1.08] text-highlighted text-md">{{ shortDateLabel }}</span>
            </div>
            <UTooltip :text="sourceActionLabel" :content="{ side: 'bottom' }">
              <UButton
                v-if="!example"
                icon="i-lucide-arrow-up-right"
                color="neutral"
                variant="ghost"
                size="xs"
                class="rounded-full"
                :aria-label="sourceActionLabel"
                data-export-ignore="true"
                @click="emit('openSource', card)"
              />
            </UTooltip>
          </div>
        </div>
      </template>

      <article ref="cardBody" class="space-y-4">
        <div v-if="hasMedia" class="space-y-1.5 text-center">
          <div :class="bodySectionLabelRowClass">
            <span :class="bodySectionLabelOrnamentClass"><span :class="bodySectionLabelLineClass" /></span>
            <div :class="bodySectionLabelClass">{{ sourceTheme.label }}</div>
            <span :class="bodySectionLabelOrnamentClass"><span :class="bodySectionLabelLineClass" /></span>
          </div>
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
                @pointerenter="warmVideo(item)"
                @pointerdown="warmVideo(item)"
                @focus="warmVideo(item)"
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
            @pointerenter="warmVideo(primaryMediaItem)"
            @pointerdown="warmVideo(primaryMediaItem)"
            @focus="warmVideo(primaryMediaItem)"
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
          class="home-resurfacing-habit pt-1"
        >
          <div class="mx-auto max-w-full space-y-4 text-center">
            <div class="space-y-2 text-center">
              <div class="flex justify-center">
                <UIcon name="i-noto:glowing-star" class="size-6" />
              </div>
              <div :class="bodySectionLabelRowClass">
                <span :class="bodySectionLabelOrnamentClass"><span :class="bodySectionLabelLineClass" /></span>
                <div :class="bodySectionLabelClass">{{ sourceTheme.label }}</div>
                <span :class="bodySectionLabelOrnamentClass"><span :class="bodySectionLabelLineClass" /></span>
              </div>
            </div>

            <div class="space-y-3 pt-1">
              <h3
                v-if="habitName"
                class="mx-auto max-w-[30rem] break-words font-display text-xl font-semibold leading-tight text-highlighted sm:text-2xl"
              >
                {{ habitName }}
              </h3>

              <div class="home-resurfacing-habit-metric isolate mx-auto grid max-w-full justify-items-center px-4 py-1">
                <strong
                  class="home-resurfacing-habit-metric-value max-w-full whitespace-nowrap font-display font-semibold leading-none text-highlighted"
                  :class="habitMetricValueClass"
                  :data-echo="card.headline"
                >
                  {{ card.headline }}
                </strong>
                <p
                  v-if="habitAchievementDisplayLabel"
                  class="mt-2 text-xs font-semibold uppercase leading-snug tracking-[0.08em] text-[color:var(--resurface-habit-metric-label)]"
                >
                  {{ habitAchievementDisplayLabel }}
                </p>
              </div>
            </div>

            <div v-if="habitAchievementMessage" class="-mx-5 w-auto pt-2 sm:-mx-6">
              <div class="home-resurfacing-habit-message w-full px-5 py-3.5 sm:px-6">
                <p class="text-center text-base italic leading-relaxed text-toned [text-wrap:pretty]">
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
            <div v-if="isStorySource" class="space-y-2 text-center">
              <h3 v-if="captionHeadline" class="line-clamp-2 text-[1.2rem] font-semibold leading-snug text-highlighted">
                {{ captionHeadline }}
              </h3>
              <p
                v-if="storyDateRangeLabel"
                class="inline-flex items-center justify-center gap-1.5 text-sm font-medium italic leading-snug text-[color:color-mix(in_srgb,var(--resurface-accent)_72%,var(--ui-text-muted))]"
              >
                <UIcon name="i-lucide-calendar-range" class="size-3.5" />
                <span>{{ storyDateRangeLabel }}</span>
              </p>
              <p v-if="supportingText" :class="storyDescriptionClass">{{ supportingText }}</p>
            </div>
            <div v-else :class="photoResurfacingTextSectionClass">
              <p v-if="photoCaptionText" :class="resurfacingBodyTextClass">{{ photoCaptionText }}</p>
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
            <p
              v-if="storyDateRangeLabel"
              class="inline-flex items-center justify-center gap-1.5 text-sm font-medium italic leading-snug text-[color:color-mix(in_srgb,var(--resurface-accent)_72%,var(--ui-text-muted))]"
            >
              <UIcon name="i-lucide-calendar-range" class="size-3.5" />
              <span>{{ storyDateRangeLabel }}</span>
            </p>
            <p v-if="bodyText" :class="resurfacingBodyTextClass">{{ bodyText }}</p>
            <p v-if="supportingText" :class="storyDescriptionClass">{{ supportingText }}</p>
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
                v-if="journalExcerpt"
                class="pl-8 pr-8 font-display text-[clamp(1.04rem,1.5vw,1.28rem)] leading-[1.55] tracking-normal text-highlighted"
              >
                <p class="hyphens-none break-normal [overflow-wrap:normal] [text-align:justify] [text-align-last:auto] [text-justify:inter-word]">
                  {{ journalExcerpt }}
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

        <div class="home-resurfacing-export-brand" aria-hidden="true">
          <AppExportBrand class="w-full" />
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

    <UModal
      v-model:open="neverResurfaceConfirmOpen"
      title="Never show this memory again?"
      description="This journal day or My Story item will remain in your archive, but it will no longer appear in From Your Journey."
      :ui="{ content: 'app-modal-content w-[calc(100vw-2rem)] max-w-md' }"
    >
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <AppButton tone="secondary" size="sm" :disabled="suppressing" @click="neverResurfaceConfirmOpen = false">
            Cancel
          </AppButton>
          <UButton
            color="error"
            variant="solid"
            size="sm"
            icon="i-lucide-ban"
            :loading="suppressing"
            @click="emit('suppress', card, 'never'); neverResurfaceConfirmOpen = false"
          >
            Never resurface
          </UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>

<style scoped>
.home-resurfacing-card-shell {
  --resurface-accent: var(--home-resurfacing-accent-journal);
  --home-card-accent: var(--resurface-accent);
  --home-panel-bg: var(--home-resurfacing-panel-bg);
  --home-panel-elevated-bg: var(--home-resurfacing-panel-elevated-bg);
  --home-panel-shadow: var(--home-resurfacing-panel-shadow);
  --home-panel-highlight: var(--home-resurfacing-panel-highlight);
  --home-panel-glass-top: var(--home-resurfacing-panel-glass-top);
  --home-panel-glass-mid: var(--home-resurfacing-panel-glass-mid);
  --home-panel-glass-bottom: var(--home-resurfacing-panel-glass-bottom);
  --resurface-photo-surface: color-mix(in srgb, var(--home-card-accent) 12%, var(--home-panel-elevated-bg));
  --home-card-accent-top-strength: var(--home-resurfacing-card-accent-top-strength);
  --home-card-accent-bottom-strength: var(--home-resurfacing-card-accent-bottom-strength);
  container-type: inline-size;
  max-width: var(--resurface-card-max-width, 100%);
  min-width: min(100%, var(--resurface-card-min-width, 24rem));
  margin-inline: auto;
}

.home-resurfacing-export-brand {
  display: none;
}

[data-export-snapshot='true'] .home-resurfacing-export-brand {
  --story-export-muted: var(--ui-text-muted);
  --story-export-heading: var(--ui-text-highlighted);
  display: block;
  margin-top: 1rem;
  padding-top: 0.75rem;
  border-top: 1px solid color-mix(in srgb, var(--resurface-accent) 18%, transparent);
}

.home-resurfacing-card--journal,
.home-resurfacing-card--media,
.home-resurfacing-card--default {
  --resurface-accent: var(--home-resurfacing-accent-journal);
  --home-card-accent: var(--resurface-accent);
  --home-panel-bg: var(--home-resurfacing-journal-surface);
  --home-panel-elevated-bg: var(--home-resurfacing-journal-elevated-surface);
}

.home-resurfacing-card--story {
  --resurface-accent: var(--home-resurfacing-accent-story);
  --home-card-accent: var(--resurface-accent);
  --home-panel-bg: var(--home-resurfacing-story-surface);
  --home-panel-elevated-bg: var(--home-resurfacing-story-elevated-surface);
}

.home-resurfacing-card--phase {
  --resurface-accent: var(--home-resurfacing-accent-phase);
  --home-card-accent: var(--resurface-accent);
  --home-panel-bg: var(--home-resurfacing-phase-surface);
  --home-panel-elevated-bg: var(--home-resurfacing-phase-elevated-surface);
}

.home-resurfacing-card--habit {
  --resurface-accent: var(--home-resurfacing-accent-habit);
  --home-card-accent: var(--resurface-accent);
  --home-panel-bg: var(--home-resurfacing-habit-surface);
  --home-panel-elevated-bg: var(--home-resurfacing-habit-elevated-surface);
}

.home-resurfacing-section-ornament {
  color: color-mix(in srgb, var(--resurface-accent) 42%, var(--ui-text-muted));
}

.home-resurfacing-habit-context {
  text-decoration-color: color-mix(in srgb, var(--resurface-accent) 46%, transparent);
}

.home-resurfacing-habit-message {
  background: radial-gradient(
    136% 124% at 50% 14%,
    var(--resurface-habit-surface) 0%,
    var(--resurface-habit-surface) 44%,
    var(--resurface-habit-surface-soft) 100%
  );
}

.home-resurfacing-photo-caption {
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--resurface-photo-surface) 96%, var(--home-panel-elevated-bg) 4%) 0%,
    var(--resurface-photo-surface) 100%
  );
  box-shadow: inset 0 1px 0 color-mix(in srgb, white 12%, transparent);
}

.home-resurfacing-habit {
  --resurface-habit-metric-label: color-mix(in srgb, var(--resurface-accent) 72%, var(--ui-text));
}

.home-resurfacing-habit-metric-value {
  position: relative;
  z-index: 0;
  display: inline-block;
}

.home-resurfacing-habit-metric-value::before {
  position: absolute;
  z-index: -1;
  top: 0;
  left: 50%;
  color: color-mix(in srgb, var(--resurface-accent) 54%, transparent);
  content: attr(data-echo);
  transform: translate(calc(-50% + 4px), 4px);
  white-space: nowrap;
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
