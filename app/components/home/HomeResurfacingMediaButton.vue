<script setup lang="ts">
import type { ResurfacingMedia } from '~~/lib/domain/home';

const props = withDefaults(defineProps<{
  item: ResurfacingMedia;
  loading?: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'low' | 'auto';
  largePlayButton?: boolean;
  ariaLabel: string;
}>(), {
  loading: 'lazy',
  fetchPriority: 'auto',
  largePlayButton: false
});

const emit = defineEmits<{
  open: [];
}>();

const videoEl = ref<HTMLVideoElement | null>(null);
const previewActive = ref(false);
const canHoverPreview = ref(false);

let hoverTimer: ReturnType<typeof setTimeout> | null = null;
let previewTimer: ReturnType<typeof setTimeout> | null = null;
let hoverQuery: MediaQueryList | null = null;
let reducedMotionQuery: MediaQueryList | null = null;

const isVideo = computed(() => props.item.mediaKind === 'video');
const posterSrc = computed(() => (isVideo.value ? props.item.thumbUrl : props.item.originalUrl));
const videoContentType = computed(() => props.item.contentType || 'video/mp4');
const cursorClass = computed(() => (isVideo.value ? 'cursor-pointer' : 'cursor-zoom-in'));
const playButtonClass = computed(() => (
  props.largePlayButton
    ? 'flex h-12 w-12 items-center justify-center rounded-full bg-primary text-white shadow-lg'
    : 'flex h-11 w-11 items-center justify-center rounded-full bg-primary text-white shadow-lg'
));

const clearHoverTimer = () => {
  if (!hoverTimer) return;
  clearTimeout(hoverTimer);
  hoverTimer = null;
};

const clearPreviewTimer = () => {
  if (!previewTimer) return;
  clearTimeout(previewTimer);
  previewTimer = null;
};

const stopPreview = () => {
  clearHoverTimer();
  clearPreviewTimer();
  const video = videoEl.value;
  if (video) {
    video.pause();
    try {
      video.currentTime = 0;
    } catch {
      // Some browsers reject currentTime changes before metadata is available.
    }
  }
  previewActive.value = false;
};

const startPreview = async () => {
  if (!canHoverPreview.value || !isVideo.value) return;
  const video = videoEl.value;
  if (!video) return;

  clearPreviewTimer();
  previewActive.value = true;
  video.muted = true;
  video.playsInline = true;

  try {
    video.currentTime = 0;
  } catch {
    // Current time can only be reset after metadata is ready in some browsers.
  }

  try {
    await video.play();
    previewTimer = setTimeout(stopPreview, 5000);
  } catch {
    stopPreview();
  }
};

const queuePreview = () => {
  if (!isVideo.value || !canHoverPreview.value) return;
  clearHoverTimer();
  hoverTimer = setTimeout(() => {
    hoverTimer = null;
    void startPreview();
  }, 320);
};

const openMedia = () => {
  stopPreview();
  emit('open');
};

const syncHoverPreviewCapability = () => {
  canHoverPreview.value = Boolean(hoverQuery?.matches && !reducedMotionQuery?.matches);
  if (!canHoverPreview.value) stopPreview();
};

onMounted(() => {
  hoverQuery = window.matchMedia('(hover: hover) and (pointer: fine)');
  reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  syncHoverPreviewCapability();
  hoverQuery.addEventListener('change', syncHoverPreviewCapability);
  reducedMotionQuery.addEventListener('change', syncHoverPreviewCapability);
});

onBeforeUnmount(() => {
  stopPreview();
  hoverQuery?.removeEventListener('change', syncHoverPreviewCapability);
  reducedMotionQuery?.removeEventListener('change', syncHoverPreviewCapability);
});

watch(
  () => [props.item.mediaId, props.item.originalUrl, props.item.thumbUrl],
  () => stopPreview()
);
</script>

<template>
  <button
    type="button"
    class="home-resurfacing-photo-button relative block h-full w-full overflow-hidden"
    :class="cursorClass"
    :aria-label="ariaLabel"
    @mouseenter="queuePreview"
    @mouseleave="stopPreview"
    @blur="stopPreview"
    @click="openMedia"
  >
    <img
      :src="posterSrc"
      :data-resurfacing-media-id="item.mediaId"
      data-resurfacing-export-poster="true"
      alt=""
      class="app-image-cover-bleed transition-opacity duration-150"
      :class="previewActive ? 'opacity-0' : 'opacity-100'"
      :loading="loading"
      decoding="async"
      :fetchpriority="fetchPriority"
    >
    <video
      v-if="isVideo"
      ref="videoEl"
      data-resurfacing-export-video="true"
      class="absolute inset-0 block h-full w-full object-cover opacity-0 transition-opacity duration-150"
      :class="previewActive ? 'opacity-100' : 'opacity-0'"
      :poster="item.thumbUrl"
      muted
      playsinline
      preload="none"
      tabindex="-1"
      aria-hidden="true"
      @ended="stopPreview"
      @error="stopPreview"
    >
      <source :src="item.originalUrl" :type="videoContentType">
    </video>
    <div
      v-if="isVideo"
      data-resurfacing-export-video-overlay="true"
      class="pointer-events-none absolute inset-0 flex items-center justify-center bg-gradient-to-t from-black/24 via-transparent to-black/8 transition-opacity duration-150"
      :class="previewActive ? 'opacity-0' : 'opacity-100'"
    >
      <div :class="playButtonClass">
        <UIcon name="i-lucide-play" class="ml-0.5 h-5 w-5" />
      </div>
    </div>
  </button>
</template>
