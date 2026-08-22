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
const swipeOrigin = ref<{ x: number; y: number; playbackPaused: boolean } | null>(null);
const adjacentPreloads = new Map<string, HTMLImageElement>();
let statusBarRequest = 0;
let nativeStatusBarHidden = false;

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
    downloadCompleteTimer = setTimeout(() => { downloadComplete.value = false; }, 1400);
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

function handleMediaTap(event: MouseEvent) {
  if (!props.mobile) return;
  const target = event.target as HTMLElement | null;
  if (target?.closest('button, a, [role="button"], media-control-bar')) return;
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
  pauseActiveVideo();
  emit('update:index', nextIndex);
}

function handleTouchStart(event: TouchEvent) {
  if (!props.mobile || itemCount.value <= 1 || event.touches.length !== 1) return;
  const touch = event.touches[0];
  if (!touch) return;
  swipeOrigin.value = { x: touch.clientX, y: touch.clientY, playbackPaused: false };
}

function handleTouchMove(event: TouchEvent) {
  const origin = swipeOrigin.value;
  if (!props.mobile || !origin || origin.playbackPaused) return;
  const touch = event.touches[0];
  if (!touch) return;
  const deltaX = touch.clientX - origin.x;
  const deltaY = touch.clientY - origin.y;
  if (Math.abs(deltaX) < 16 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.15) return;
  origin.playbackPaused = true;
  pauseActiveVideo();
}

function handleTouchEnd(event: TouchEvent) {
  const origin = swipeOrigin.value;
  swipeOrigin.value = null;
  if (!props.mobile || !origin) return;

  const touch = event.changedTouches[0];
  if (!touch) return;
  const deltaX = touch.clientX - origin.x;
  const deltaY = touch.clientY - origin.y;
  const threshold = Math.max(44, window.innerWidth * 0.12);
  if (Math.abs(deltaX) < threshold || Math.abs(deltaX) <= Math.abs(deltaY) * 1.15) {
    if (origin.playbackPaused) resumeActiveVideo();
    return;
  }

  showSwipeIndex(activeIndex.value + (deltaX < 0 ? 1 : -1));
}

function handleTouchCancel() {
  const origin = swipeOrigin.value;
  swipeOrigin.value = null;
  if (origin?.playbackPaused) resumeActiveVideo();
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

function handleViewerKeydown(event: KeyboardEvent) {
  if (!modalOpen.value) return;
  if (event.key === 'ArrowLeft') {
    event.preventDefault();
    event.stopPropagation();
    showPrevious();
    return;
  }
  if (event.key === 'ArrowRight') {
    event.preventDefault();
    event.stopPropagation();
    showNext();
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

onBeforeUnmount(() => {
  if (downloadCompleteTimer) clearTimeout(downloadCompleteTimer);
});

watch(
  [modalOpen, activeIndex, activeItemKind],
  () => {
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
        @touchstart.passive="handleTouchStart"
        @touchmove.passive="handleTouchMove"
        @touchend.passive="handleTouchEnd"
        @touchcancel="handleTouchCancel"
      >
        <div class="pointer-events-none absolute inset-0 z-10 bg-gradient-to-b from-black/45 via-transparent to-black/45" />

        <Transition
          enter-active-class="transition duration-150 ease-out motion-reduce:transition-none"
          enter-from-class="scale-95 opacity-0"
          leave-active-class="transition duration-150 ease-in motion-reduce:transition-none"
          leave-to-class="scale-95 opacity-0"
        >
          <div v-if="downloadComplete" class="pointer-events-none absolute inset-0 z-30 flex items-center justify-center" role="status" aria-live="polite">
            <div class="flex items-center gap-2 rounded-full bg-black/72 px-4 py-2.5 text-sm font-bold text-white shadow-lg">
              <UIcon name="i-lucide-check" class="size-4 text-emerald-300" />
              <span>Download complete</span>
            </div>
          </div>
        </Transition>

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

        <div class="relative h-full w-full overflow-hidden" @click="handleMediaTap">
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
            class="absolute inset-0 z-[1] h-full w-full object-contain object-center"
            loading="eager"
            decoding="async"
          >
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
