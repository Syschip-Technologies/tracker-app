<script setup lang="ts">
import type { CSSProperties } from 'vue';
import { formatMediaDuration } from '~~/lib/domain/media';
import type { StoryEventMediaItem } from '~~/lib/domain/story';

const props = defineProps<{
  media: StoryEventMediaItem;
  src: string;
  itemStyle: CSSProperties;
  ariaLabel: string;
}>();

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

const isVideo = computed(() => props.media.mediaKind === 'video');
const videoPreviewSrc = computed(() => (isVideo.value ? props.media.originalUrl : null));
const videoContentType = computed(() => props.media.originalContentType || 'video/mp4');
const durationLabel = computed(() => (isVideo.value ? formatMediaDuration(props.media.durationMs) : ''));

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
  if (!canHoverPreview.value || !videoPreviewSrc.value) return;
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

const openTile = () => {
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
  () => [props.media.id, props.src, props.media.originalUrl],
  () => stopPreview()
);
</script>

<template>
  <button
    type="button"
    class="group/media-tile relative flex h-full shrink-0 snap-center items-center justify-center overflow-visible bg-transparent"
    :style="itemStyle"
    :aria-label="ariaLabel"
    @mouseenter="queuePreview"
    @mouseleave="stopPreview"
    @blur="stopPreview"
    @click.stop="openTile"
  >
    <img
      :src="src"
      alt=""
      draggable="false"
      class="absolute inset-0 block h-full w-full max-w-none rounded-card object-cover transition-opacity duration-150"
      :class="previewActive ? 'opacity-0' : 'opacity-100'"
      loading="lazy"
      decoding="async"
    >
    <video
      v-if="isVideo && videoPreviewSrc"
      ref="videoEl"
      class="absolute inset-0 block h-full w-full max-w-none rounded-card object-cover opacity-0 transition-opacity duration-150"
      :class="previewActive ? 'opacity-100' : 'opacity-0'"
      :poster="src"
      muted
      playsinline
      preload="none"
      tabindex="-1"
      aria-hidden="true"
      @ended="stopPreview"
      @error="stopPreview"
    >
      <source :src="videoPreviewSrc" :type="videoContentType">
    </video>

    <span
      v-if="isVideo"
      class="pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-150"
      :class="previewActive ? 'opacity-0' : 'opacity-100'"
    >
      <span class="flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md">
        <UIcon name="i-lucide-play" class="ml-0.5 h-3.5 w-3.5 fill-current" />
      </span>
    </span>
    <span
      v-if="isVideo && durationLabel"
      class="pointer-events-none absolute bottom-1.5 left-1.5 rounded-full bg-black/65 px-1.5 py-0.5 font-display text-micro font-semibold leading-none text-white opacity-90 backdrop-blur-sm transition-opacity duration-150"
      :class="previewActive ? 'opacity-0' : 'opacity-90'"
    >
      {{ durationLabel }}
    </span>
  </button>
</template>
