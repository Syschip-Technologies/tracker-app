<script setup lang="ts">
import { extForMediaContentType, type MediaKind } from '~~/lib/domain/media';
import { downloadBlob, safeDownloadFileName } from '~/utils/fileDownload';

export type AppPhotoSlideshowItem = {
  id: string;
  url: string;
  posterUrl?: string;
  kind?: MediaKind;
  contentType?: string | null;
  downloadName?: string | null;
  durationMs?: number | null;
  alt?: string;
};

type RetainedVideoPlayer = {
  activatePlayback: (shouldPlay?: boolean) => void;
  deactivatePlayback: () => void;
};

const props = withDefaults(defineProps<{
  open?: boolean;
  index?: number;
  items?: AppPhotoSlideshowItem[];
  title?: string;
  description?: string;
  mobile?: boolean;
}>(), {
  open: false,
  index: 0,
  items: () => [],
  title: 'Media viewer',
  description: 'Review attached media.',
  mobile: false
});

const emit = defineEmits<{
  'update:open': [value: boolean];
  'update:index': [value: number];
}>();

const modalOpen = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value)
});

const appApi = useAppApi();
const toast = useToast();
const downloadBusy = ref(false);
const downloadComplete = ref(false);
let downloadCompleteTimer: ReturnType<typeof setTimeout> | null = null;

useFullscreenViewportLock(modalOpen);

const itemCount = computed(() => props.items.length);
const activeIndex = computed(() => Math.min(Math.max(props.index, 0), Math.max(itemCount.value - 1, 0)));
const activeItem = computed(() => props.items[activeIndex.value] ?? null);
const activeItemKind = computed<MediaKind>(() => activeItem.value?.kind ?? 'image');
const activeViewerKey = computed(() => `${activeItem.value?.id ?? 'none'}:${activeIndex.value}`);
const activeVideoControlsVisible = ref(true);
const mobileChromeVisible = ref(true);
const retainedVideoIndices = ref<number[]>([]);
const videoPendingById = reactive(new Map<string, boolean>());
const renderedRetainedVideoIndices = computed(() =>
  [...retainedVideoIndices.value].sort((left, right) => left - right),
);
const slideshowShell = ref<HTMLElement | null>(null);
const retainedVideoPlayers = new Map<number, RetainedVideoPlayer>();
const adjacentPreloads = new Map<string, HTMLImageElement>();
let statusBarRequest = 0;
let nativeStatusBarHidden = false;
const mediaViewport = ref<HTMLElement | null>(null);
const activeImage = ref<HTMLImageElement | null>(null);
const zoomScale = ref(1);
const zoomPanX = ref(0);
const zoomPanY = ref(0);
const zoomTransitioning = ref(false);
const zoomPointers = new Map<number, { x: number; y: number }>();
const zoomed = computed(() => zoomScale.value > 1);
const mobileStillImage = computed(() => (
  props.mobile
  && activeItemKind.value === 'image'
  && Boolean(activeItem.value)
));
const imageZoomStyle = computed(() => {
  if (!mobileStillImage.value) return undefined;
  return {
    transform: `translate3d(${zoomPanX.value}px, ${zoomPanY.value}px, 0) scale(${zoomScale.value})`,
    transformOrigin: 'center center',
    willChange: zoomed.value ? 'transform' : undefined
  };
});
type PointerStart = {
  id: number;
  x: number;
  y: number;
  panX: number;
  panY: number;
  scale: number;
  playbackPaused: boolean;
};
let pointerStart: PointerStart | null = null;
let gestureMode: 'tap' | 'swipe' | 'pan' | 'pinch' | 'move' | null = null;
let pinchDistance = 0;
let chromeTapTimer: ReturnType<typeof setTimeout> | null = null;
let lastStillTap: { x: number; y: number; time: number } | null = null;
let suppressMediaClickUntil = 0;
let viewportResizeFrame: number | null = null;
let zoomTransitionTimer: ReturnType<typeof setTimeout> | null = null;
const pinchMaximumScale = 4;
const doubleTapScale = 2.5;
const doubleTapInterval = 280;
const doubleTapDistance = 28;

type SlideshowMediaPlayer = HTMLElement & {
  autoplay?: boolean;
  paused?: boolean;
  play?: () => Promise<void>;
  pause?: () => Promise<void> | void;
};

const activeVideoPending = computed(() => (
  activeItemKind.value === 'video'
    ? videoPendingById.get(activeItem.value?.id ?? '') ?? true
    : false
));
const viewerChromeVisibilityClass = computed(() => (
  activeVideoPending.value
  || (mobileChromeVisible.value && (activeItemKind.value !== 'video' || activeVideoControlsVisible.value))
    ? 'opacity-100 translate-y-0'
    : 'pointer-events-none opacity-0 -translate-y-1'
));

const viewerChromeLabelClass = 'flex items-center justify-center text-[color:rgba(255,255,255,0.72)] drop-shadow-[0_1px_2px_rgb(0_0_0_/_0.7)]';
const viewerChromeIconButtonClass = 'flex items-center justify-center rounded-[4px] bg-transparent text-zinc-400 drop-shadow-[0_1px_2px_rgb(0_0_0_/_0.7)] transition-colors duration-150 hover:bg-[color:var(--ui-primary)]/60 active:bg-[color:var(--ui-primary)] focus:outline-none';

function closeSlideshow() {
  resetZoom(false);
  pauseActiveVideo();
  modalOpen.value = false;
}

async function downloadActiveMedia() {
  const item = activeItem.value;
  if (!item || downloadBusy.value) return;

  downloadBusy.value = true;
  try {
    const response = item.url.startsWith('/api/')
      ? await appApi.fetchApi<Blob>(item.url, { responseType: 'blob' })
      : await fetch(item.url, { credentials: 'include' }).then(async (result) => {
          if (!result.ok) throw new Error('Could not download this media.')
          return await result.blob()
        });
    const extension = extForMediaContentType(item.contentType || response.type || (item.kind === 'video' ? 'video/mp4' : 'image/jpeg'));
    const fallback = `all-my-days-media-${item.id.slice(0, 8)}.${extension}`;
    const baseName = safeDownloadFileName(item.downloadName, fallback.replace(/\.[^.]+$/, ''));
    const fileName = /\.[a-z0-9]{2,5}$/i.test(baseName) ? baseName : `${baseName}.${extension}`;
    await downloadBlob(response, fileName);
    downloadComplete.value = true;
    if (downloadCompleteTimer) clearTimeout(downloadCompleteTimer);
    downloadCompleteTimer = setTimeout(() => {
      downloadComplete.value = false;
      downloadCompleteTimer = null;
    }, 1400);
  } catch (error) {
    toast.add({ title: 'Download failed', description: error instanceof Error ? error.message : 'Could not download this media.', color: 'error' });
  } finally {
    downloadBusy.value = false;
  }
}

function handleVideoControlsChange(visible: boolean) {
  activeVideoControlsVisible.value = visible;
}

function handleRetainedVideoControlsChange(index: number, visible: boolean) {
  if (index === activeIndex.value) handleVideoControlsChange(visible);
}

function handleRetainedVideoPendingChange(index: number, pending: boolean) {
  const itemId = props.items[index]?.id;
  if (itemId) videoPendingById.set(itemId, pending);
}

function retainActiveVideo() {
  if (!modalOpen.value || activeItemKind.value !== 'video') return;
  retainedVideoIndices.value = [
    ...retainedVideoIndices.value.filter((index) => index !== activeIndex.value),
    activeIndex.value
  ].slice(-2);
}

function isGestureControlTarget(event: PointerEvent | MouseEvent) {
  return event.composedPath().some((node) => node instanceof HTMLElement && node.matches(
    'button, a, [role="button"], input, select, textarea, media-control-bar, media-control-button, media-time-range, media-volume-range, media-play-button, media-mute-button, media-fullscreen-button, media-plyr-control, media-plyr-play-button, media-plyr-progress, media-plyr-volume, media-plyr-settings, media-plyr-captions, media-plyr-menu, [data-media-control]'
  ));
}

function setZoomTransition(enabled: boolean) {
  if (zoomTransitionTimer) clearTimeout(zoomTransitionTimer);
  zoomTransitioning.value = enabled;
  if (!enabled) return;
  zoomTransitionTimer = setTimeout(() => {
    zoomTransitioning.value = false;
    zoomTransitionTimer = null;
  }, 200);
}

function cancelChromeTap() {
  if (chromeTapTimer) clearTimeout(chromeTapTimer);
  chromeTapTimer = null;
  lastStillTap = null;
}

function clearGesturePointers() {
  zoomPointers.clear();
  pointerStart = null;
  gestureMode = null;
  pinchDistance = 0;
}

function imageContainBounds(scale = zoomScale.value) {
  const viewport = mediaViewport.value?.getBoundingClientRect();
  const image = activeImage.value;
  if (!viewport || !image?.naturalWidth || !image.naturalHeight) return { x: 0, y: 0 };

  const containScale = Math.min(viewport.width / image.naturalWidth, viewport.height / image.naturalHeight);
  const renderedWidth = image.naturalWidth * containScale;
  const renderedHeight = image.naturalHeight * containScale;
  return {
    x: Math.max(0, (renderedWidth * scale - viewport.width) / 2),
    y: Math.max(0, (renderedHeight * scale - viewport.height) / 2)
  };
}

function clampZoomPan(x = zoomPanX.value, y = zoomPanY.value, scale = zoomScale.value) {
  const bounds = imageContainBounds(scale);
  zoomPanX.value = Math.min(bounds.x, Math.max(-bounds.x, x));
  zoomPanY.value = Math.min(bounds.y, Math.max(-bounds.y, y));
}

function updateZoomAround(scale: number, clientX: number, clientY: number, animate = false) {
  const viewport = mediaViewport.value?.getBoundingClientRect();
  const nextScale = Math.min(pinchMaximumScale, Math.max(1, scale));
  if (!viewport) {
    zoomScale.value = nextScale;
    clampZoomPan();
    return;
  }

  setZoomTransition(animate);
  const previousScale = zoomScale.value;
  const focalX = clientX - viewport.left - viewport.width / 2;
  const focalY = clientY - viewport.top - viewport.height / 2;
  const ratio = nextScale / previousScale;
  zoomScale.value = nextScale;
  clampZoomPan(
    focalX - (focalX - zoomPanX.value) * ratio,
    focalY - (focalY - zoomPanY.value) * ratio,
    nextScale
  );
}

function resetZoom(animate = true) {
  cancelChromeTap();
  clearGesturePointers();
  setZoomTransition(animate);
  zoomScale.value = 1;
  zoomPanX.value = 0;
  zoomPanY.value = 0;
}

function clampZoomForViewport() {
  if (!mobileStillImage.value || !zoomed.value) return;
  clampZoomPan();
}

function handleImageLoad() {
  clampZoomForViewport();
}

function setActiveImage(image: Element | null) {
  activeImage.value = image as HTMLImageElement | null;
}

function toggleStillZoom(clientX: number, clientY: number) {
  if (zoomed.value) {
    resetZoom();
    return;
  }
  updateZoomAround(doubleTapScale, clientX, clientY, true);
}

function handleStillTap(clientX: number, clientY: number) {
  const now = Date.now();
  const previousTap = lastStillTap;
  const isDoubleTap = previousTap
    && now - previousTap.time <= doubleTapInterval
    && Math.hypot(clientX - previousTap.x, clientY - previousTap.y) <= doubleTapDistance;

  if (isDoubleTap) {
    cancelChromeTap();
    suppressMediaClickUntil = now + 500;
    toggleStillZoom(clientX, clientY);
    return;
  }

  lastStillTap = { x: clientX, y: clientY, time: now };
  if (chromeTapTimer) clearTimeout(chromeTapTimer);
  chromeTapTimer = setTimeout(() => {
    mobileChromeVisible.value = !mobileChromeVisible.value;
    chromeTapTimer = null;
    lastStillTap = null;
  }, doubleTapInterval);
}

function handleMediaTap(event: MouseEvent) {
  if (!props.mobile || Date.now() < suppressMediaClickUntil || isGestureControlTarget(event)) return;
  if (mobileStillImage.value) return;
  mobileChromeVisible.value = !mobileChromeVisible.value;
}

function preloadAdjacentItems() {
  if (!props.mobile || itemCount.value < 2) return;
  for (const index of [activeIndex.value - 1, activeIndex.value + 1]) {
    const item = props.items[Math.min(Math.max(index, 0), itemCount.value - 1)];
    if (!item || item.kind === 'video' || adjacentPreloads.has(item.url)) continue;
    const image = new Image();
    image.src = item.url;
    adjacentPreloads.set(item.url, image);
  }
}

function wrappedIndex(index: number) {
  const total = itemCount.value;
  if (!total) return 0;
  return (index % total + total) % total;
}

function activeVideoPlayer() {
  return slideshowShell.value?.querySelector<SlideshowMediaPlayer>(
    '[data-active-video="true"] media-player'
  );
}

function setRetainedVideoPlayer(
  index: number,
  player: RetainedVideoPlayer | null
) {
  if (player) retainedVideoPlayers.set(index, player);
  else retainedVideoPlayers.delete(index);
}

function pauseActiveVideo() {
  const retainedPlayer = retainedVideoPlayers.get(activeIndex.value);
  if (retainedPlayer) {
    retainedPlayer.deactivatePlayback();
    return;
  }

  const player = activeVideoPlayer();
  if (!player) return;
  player.autoplay = false;
  player.removeAttribute('autoplay');
  player.querySelector<HTMLVideoElement>('video')?.pause();
  const pauseResult = player.pause?.();
  if (pauseResult instanceof Promise) void pauseResult.catch(() => undefined);
}

function resumeActiveVideo() {
  if (activeItemKind.value !== 'video') return;
  retainedVideoPlayers.get(activeIndex.value)?.activatePlayback(true);
}

function showIndex(index: number) {
  if (itemCount.value <= 0) return;
  const nextIndex = wrappedIndex(index);
  if (nextIndex === activeIndex.value) return;
  resetZoom(false);
  pauseActiveVideo();
  emit('update:index', nextIndex);
}

function showPrevious() {
  showIndex(activeIndex.value - 1);
}

function showNext() {
  showIndex(activeIndex.value + 1);
}

function showSwipeIndex(index: number) {
  if (itemCount.value <= 0) return;
  const nextIndex = Math.min(Math.max(index, 0), itemCount.value - 1);
  if (nextIndex === activeIndex.value) return;
  resetZoom(false);
  pauseActiveVideo();
  emit('update:index', nextIndex);
}

function handlePointerDown(event: PointerEvent) {
  if (!props.mobile || isGestureControlTarget(event)) return;
  const canZoom = mobileStillImage.value;
  if (!canZoom && activeItemKind.value !== 'video') return;

  if (canZoom) event.preventDefault();
  zoomPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  try {
    mediaViewport.value?.setPointerCapture(event.pointerId);
  } catch {
    // Pointer capture is unavailable for some embedded media controls.
  }

  if (canZoom && zoomPointers.size >= 2) {
    const pointers = [...zoomPointers.values()];
    const first = pointers[0];
    const second = pointers[1];
    if (!first || !second) return;
    cancelChromeTap();
    gestureMode = 'pinch';
    pinchDistance = Math.hypot(second.x - first.x, second.y - first.y);
    suppressMediaClickUntil = Date.now() + 500;
    return;
  }

  pointerStart = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    panX: zoomPanX.value,
    panY: zoomPanY.value,
    scale: zoomScale.value,
    playbackPaused: false
  };
  gestureMode = 'tap';
  setZoomTransition(false);
}

function handlePointerMove(event: PointerEvent) {
  const position = zoomPointers.get(event.pointerId);
  if (!props.mobile || !position || !pointerStart) return;
  position.x = event.clientX;
  position.y = event.clientY;

  const canZoom = mobileStillImage.value;
  if (canZoom && zoomPointers.size >= 2 && gestureMode === 'pinch') {
    const pointers = [...zoomPointers.values()];
    const first = pointers[0];
    const second = pointers[1];
    if (!first || !second || !pinchDistance) return;
    event.preventDefault();
    const midpointX = (first.x + second.x) / 2;
    const midpointY = (first.y + second.y) / 2;
    const distance = Math.hypot(second.x - first.x, second.y - first.y);
    updateZoomAround(zoomScale.value * distance / pinchDistance, midpointX, midpointY);
    pinchDistance = distance;
    suppressMediaClickUntil = Date.now() + 500;
    return;
  }

  if (event.pointerId !== pointerStart.id) return;
  const deltaX = event.clientX - pointerStart.x;
  const deltaY = event.clientY - pointerStart.y;
  const moved = Math.hypot(deltaX, deltaY) > 8;

  if (canZoom && pointerStart.scale > 1) {
    event.preventDefault();
    if (moved) {
      gestureMode = 'pan';
      suppressMediaClickUntil = Date.now() + 500;
    }
    clampZoomPan(pointerStart.panX + deltaX, pointerStart.panY + deltaY, pointerStart.scale);
    return;
  }

  if (moved && gestureMode === 'tap' && (Math.abs(deltaX) < 16 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.15)) {
    gestureMode = 'move';
    suppressMediaClickUntil = Date.now() + 500;
    return;
  }
  if (gestureMode === 'move' || itemCount.value <= 1) return;
  if (Math.abs(deltaX) < 16 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.15) return;

  gestureMode = 'swipe';
  suppressMediaClickUntil = Date.now() + 500;
  pointerStart.playbackPaused = true;
  pauseActiveVideo();
}

function handlePointerUp(event: PointerEvent) {
  const position = zoomPointers.get(event.pointerId);
  const wasPinching = mobileStillImage.value && (gestureMode === 'pinch' || zoomPointers.size >= 2);
  zoomPointers.delete(event.pointerId);
  try {
    mediaViewport.value?.releasePointerCapture(event.pointerId);
  } catch {
    // The pointer can already be released by the browser.
  }

  if (!props.mobile || !position) return;
  if (wasPinching) {
    suppressMediaClickUntil = Date.now() + 500;
    const remainingPointer = [...zoomPointers.entries()][0];
    if (remainingPointer) {
      const [id, remaining] = remainingPointer;
      pointerStart = {
        id,
        x: remaining.x,
        y: remaining.y,
        panX: zoomPanX.value,
        panY: zoomPanY.value,
        scale: zoomScale.value,
        playbackPaused: false
      };
      gestureMode = 'pan';
    } else {
      clearGesturePointers();
    }
    return;
  }

  const start = pointerStart;
  const mode = gestureMode;
  if (!start || start.id !== event.pointerId) return;
  pointerStart = null;
  gestureMode = null;
  const deltaX = event.clientX - start.x;
  const deltaY = event.clientY - start.y;

  if (mode === 'swipe') {
    if (Math.abs(deltaX) >= Math.max(44, window.innerWidth * 0.12) && Math.abs(deltaX) > Math.abs(deltaY) * 1.15) {
      showSwipeIndex(activeIndex.value + (deltaX < 0 ? 1 : -1));
    } else if (start.playbackPaused) {
      resumeActiveVideo();
    }
    return;
  }
  if (Math.hypot(deltaX, deltaY) > 8) suppressMediaClickUntil = Date.now() + 500;
  if (mode === 'pan' || mode === 'move') return;
  if (mobileStillImage.value && Math.hypot(deltaX, deltaY) <= 8) handleStillTap(event.clientX, event.clientY);
}

function handlePointerCancel() {
  const playbackPaused = pointerStart?.playbackPaused;
  const hadGesture = gestureMode && gestureMode !== 'tap';
  clearGesturePointers();
  if (hadGesture) suppressMediaClickUntil = Date.now() + 500;
  if (playbackPaused) resumeActiveVideo();
}

async function syncNativeStatusBar(hidden: boolean) {
  const request = ++statusBarRequest;
  if (!isCapacitorNativeRuntime()) return;

  const { StatusBar } = await import('@capacitor/status-bar');
  if (request !== statusBarRequest) return;

  if (hidden) {
    await StatusBar.hide().catch(() => undefined);
    nativeStatusBarHidden = true;
    if (request !== statusBarRequest || !modalOpen.value || !props.mobile) {
      await StatusBar.show().catch(() => undefined);
      nativeStatusBarHidden = false;
    }
    return;
  }

  if (!nativeStatusBarHidden) return;
  await StatusBar.show().catch(() => undefined);
  nativeStatusBarHidden = false;
}

function toggleActiveVideoPlayback() {
  const player = activeVideoPlayer();
  if (!player) return;
  if (player.paused) {
    void player.play?.();
  } else {
    player.pause?.();
  }
}

function panZoomHorizontally(direction: -1 | 1) {
  const viewport = mediaViewport.value?.getBoundingClientRect();
  if (!viewport) return;
  const step = Math.min(96, Math.max(44, viewport.width * 0.15));
  clampZoomPan(zoomPanX.value + direction * step, zoomPanY.value);
}

function handleViewportResize() {
  if (viewportResizeFrame !== null) return;
  viewportResizeFrame = window.requestAnimationFrame(() => {
    viewportResizeFrame = null;
    clampZoomForViewport();
  });
}

function handleViewerKeydown(event: KeyboardEvent) {
  if (!modalOpen.value) return;
  if (event.key === 'Escape' && props.mobile) {
    event.preventDefault();
    event.stopPropagation();
    if (zoomed.value) {
      resetZoom();
    } else {
      closeSlideshow();
    }
    return;
  }
  if (event.key === 'ArrowLeft') {
    event.preventDefault();
    event.stopPropagation();
    if (mobileStillImage.value && zoomed.value) {
      panZoomHorizontally(-1);
    } else {
      showPrevious();
    }
    return;
  }
  if (event.key === 'ArrowRight') {
    event.preventDefault();
    event.stopPropagation();
    if (mobileStillImage.value && zoomed.value) {
      panZoomHorizontally(1);
    } else {
      showNext();
    }
    return;
  }
  if (event.key === ' ' || event.key === 'Spacebar') {
    event.preventDefault();
    event.stopPropagation();
    if (activeItemKind.value === 'video') {
      toggleActiveVideoPlayback();
    }
  }
}

watch(
  [() => props.open, () => props.index, itemCount],
  ([isOpen]) => {
    if (!isOpen) return;
    if (itemCount.value <= 0) {
      modalOpen.value = false;
      return;
    }
    if (props.index !== activeIndex.value) {
      emit('update:index', activeIndex.value);
    }
  },
  { immediate: true, flush: 'sync' }
);


onMounted(() => {
  window.addEventListener('resize', handleViewportResize);
  window.addEventListener('orientationchange', handleViewportResize);
  window.visualViewport?.addEventListener('resize', handleViewportResize);
});

onBeforeUnmount(() => {
  if (downloadCompleteTimer) clearTimeout(downloadCompleteTimer);
  if (zoomTransitionTimer) clearTimeout(zoomTransitionTimer);
  cancelChromeTap();
  if (viewportResizeFrame !== null) {
    window.cancelAnimationFrame(viewportResizeFrame);
    viewportResizeFrame = null;
  }
  window.removeEventListener('resize', handleViewportResize);
  window.removeEventListener('orientationchange', handleViewportResize);
  window.visualViewport?.removeEventListener('resize', handleViewportResize);
});

watch(
  [modalOpen, activeIndex, activeItemKind],
  () => {
    resetZoom(false);
    downloadBusy.value = false;
    downloadComplete.value = false;
    activeVideoControlsVisible.value = true;
    retainActiveVideo();
    mobileChromeVisible.value = true;
    preloadAdjacentItems();
  },
  { immediate: true, flush: 'post' }
);

watch(modalOpen, (open) => {
  if (open) return;
  resetZoom(false);
  retainedVideoIndices.value = [];
  videoPendingById.clear();
});

watch(
  () => props.items.map((item) => `${item.id}\u0000${item.url}`).join('\u0001'),
  () => videoPendingById.clear()
);

watch(
  [modalOpen, () => props.mobile],
  ([open, mobile]) => {
    void syncNativeStatusBar(Boolean(open && mobile));
  },
  { immediate: true, flush: 'post' }
);

onBeforeUnmount(() => {
  statusBarRequest += 1;
  adjacentPreloads.clear();
  if (!nativeStatusBarHidden || !isCapacitorNativeRuntime()) return;
  void import('@capacitor/status-bar').then(({ StatusBar }) => StatusBar.show()).catch(() => undefined);
  nativeStatusBarHidden = false;
});
</script>

<template>
  <UModal
    v-model:open="modalOpen"
    :title="title"
    :description="description"
    :close="false"
    :transition="false"
    fullscreen
    :ui="{ overlay: 'z-[90] p-0', content: 'fixed inset-0 z-[95] m-0 h-dvh min-h-dvh max-h-dvh w-auto min-w-0 max-w-none rounded-none border-0 bg-black/95 p-0 shadow-none ring-0 overflow-hidden sm:rounded-none', header: 'hidden', body: 'h-full p-0 overflow-hidden' }"
  >
    <template #content>
      <div
        ref="slideshowShell"
        class="app-photo-slideshow-shell relative h-full w-full overflow-hidden bg-black text-white [--slideshow-safe-x:12px] [touch-action:pan-y] sm:[--slideshow-safe-x:18px]"
        :data-mobile="props.mobile"
        tabindex="-1"
        @keydown.capture="handleViewerKeydown"
      >
        <div class="pointer-events-none absolute inset-0 z-10 bg-gradient-to-b from-black/45 via-transparent to-black/45" />


        <div
          class="pointer-events-none absolute left-[var(--slideshow-safe-x)] right-[var(--slideshow-safe-x)] top-[var(--slideshow-safe-y)] z-20 flex items-start justify-between gap-3 transition-[opacity,transform] duration-200 ease-out"
          :class="viewerChromeVisibilityClass"
        >
          <div class="pointer-events-auto flex items-center gap-2">
            <div
              class="h-10 px-3 text-xs font-semibold"
              :class="viewerChromeLabelClass"
            >
              {{ activeIndex + 1 }} / {{ itemCount }}
            </div>
          </div>

          <div class="pointer-events-auto flex items-center gap-2">
            <UButton
              icon="i-lucide-download"
              color="neutral"
              variant="ghost"
              size="xs"
              class="h-9 w-9 justify-center rounded-full text-zinc-300 drop-shadow-[0_1px_2px_rgb(0_0_0_/_0.7)] hover:bg-[color:var(--ui-primary)]/60 hover:text-white"
              :loading="downloadBusy"
              :disabled="downloadBusy"
              :ui="{ base: 'items-center justify-center', leadingIcon: 'size-4 shrink-0' }"
              aria-label="Download media"
              @click="downloadActiveMedia"
            />
            <UButton
              icon="i-lucide-x"
              color="neutral"
              variant="ghost"
              size="xs"
              class="h-9 w-9 justify-center rounded-full text-zinc-300 drop-shadow-[0_1px_2px_rgb(0_0_0_/_0.7)] hover:bg-[color:var(--ui-primary)]/60 hover:text-white"
              :ui="{ base: 'items-center justify-center', leadingIcon: 'size-4 shrink-0' }"
              aria-label="Close viewer"
              @click="closeSlideshow"
            />
          </div>
        </div>

        <div
          v-if="itemCount > 1 && !props.mobile"
          class="pointer-events-none absolute inset-y-0 left-[var(--slideshow-safe-x)] right-[var(--slideshow-safe-x)] z-20 flex items-center justify-between transition-[opacity,transform] duration-200 ease-out"
          :class="viewerChromeVisibilityClass"
        >
          <button
            type="button"
            class="pointer-events-auto h-8.5 w-8.5"
            :class="viewerChromeIconButtonClass"
            aria-label="Previous media"
            @click="showPrevious"
          >
            <UIcon name="i-lucide-chevron-left" class="h-5 w-5" />
          </button>

          <button
            type="button"
            class="pointer-events-auto h-8.5 w-8.5"
            :class="viewerChromeIconButtonClass"
            aria-label="Next media"
            @click="showNext"
          >
            <UIcon name="i-lucide-chevron-right" class="h-5 w-5" />
          </button>
        </div>

        <div
          ref="mediaViewport"
          class="relative h-full w-full overflow-hidden"
          :class="{ 'touch-none': mobileStillImage }"
          @click="handleMediaTap"
          @pointerdown="handlePointerDown"
          @pointermove="handlePointerMove"
          @pointerup="handlePointerUp"
          @pointercancel="handlePointerCancel"
        >
          <div
            v-for="videoIndex in renderedRetainedVideoIndices"
            :key="items[videoIndex]?.id ?? videoIndex"
            v-show="activeItemKind === 'video' && activeIndex === videoIndex"
            class="absolute inset-0 z-0 h-full w-full"
            :class="{ 'z-[1]': activeItemKind === 'video' && activeIndex === videoIndex }"
            :data-active-video="activeItemKind === 'video' && activeIndex === videoIndex ? 'true' : undefined"
          >
            <AppVideoPlayer
              v-if="items[videoIndex]?.kind === 'video'"
              :ref="(player) => setRetainedVideoPlayer(videoIndex, player as RetainedVideoPlayer | null)"
              :src="items[videoIndex]!.url"
              :poster="items[videoIndex]!.posterUrl"
              :content-type="items[videoIndex]!.contentType"
              :title="items[videoIndex]!.alt || 'Video'"
              preload="auto"
              :autoplay="activeItemKind === 'video' && activeIndex === videoIndex"
              :playback-enabled="activeItemKind === 'video' && activeIndex === videoIndex"
              class="h-full w-full object-contain object-center"
              @controls-change="handleRetainedVideoControlsChange(videoIndex, $event)"
              @pending-change="handleRetainedVideoPendingChange(videoIndex, $event)"
            />
          </div>
          <img
            v-if="activeItem && activeItemKind !== 'video'"
            :key="activeViewerKey"
            :src="activeItem.url"
            :alt="activeItem.alt ?? ''"
            :ref="setActiveImage"
            :style="imageZoomStyle"
            class="absolute inset-0 z-[1] h-full w-full object-contain object-center"
            :class="{ 'transition-transform duration-200 ease-out motion-reduce:transition-none': zoomTransitioning }"
            loading="eager"
            decoding="async"
            @load="handleImageLoad"
          >
        </div>

        <div
          v-if="mobileStillImage && zoomed"
          class="absolute bottom-[max(64px,calc(var(--native-safe-area-bottom)+44px))] left-1/2 z-30 -translate-x-1/2"
        >
          <UButton
            type="button"
            color="neutral"
            variant="ghost"
            size="sm"
            class="h-11 min-w-11 rounded-full bg-black/55 px-4 text-white shadow-sm ring-1 ring-white/20 hover:bg-black/75"
            aria-label="Reset zoom"
            @click="resetZoom()"
          >
            Reset zoom
          </UButton>
        </div>

        <div
          v-if="props.mobile && itemCount > 1"
          class="pointer-events-none absolute bottom-[max(18px,var(--native-safe-area-bottom))] left-0 right-0 z-20 flex justify-center gap-1.5 transition-opacity duration-200"
          :class="mobileChromeVisible ? 'opacity-100' : 'opacity-0'"
        >
          <span
            v-for="index in itemCount"
            :key="index"
            class="h-1.5 rounded-full bg-white/45 transition-[width,background-color]"
            :class="index - 1 === activeIndex ? 'w-4 bg-white' : 'w-1.5'"
          />
        </div>
      </div>
    </template>
  </UModal>
  <Teleport to="body">
    <Transition name="mobile-download-confirmation">
      <div v-if="downloadComplete" class="mobile-download-confirmation-layer" role="status" aria-live="polite">
        <div class="mobile-download-confirmation-pill">
          <span class="mobile-download-confirmation-icon" aria-hidden="true">
            <UIcon name="i-lucide-check" />
          </span>
          <span class="mobile-download-confirmation-label">Download complete</span>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.app-photo-slideshow-shell {
  --slideshow-safe-y: max(12px, calc(var(--native-safe-area-top) + 8px));
}

@media (min-width: 40rem) {
  .app-photo-slideshow-shell {
    --slideshow-safe-y: max(18px, calc(var(--native-safe-area-top) + 8px));
  }
}
</style>
