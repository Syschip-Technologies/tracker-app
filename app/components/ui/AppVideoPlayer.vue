<script setup lang="ts">
const props = defineProps<{
  src: string;
  poster?: string | null;
  title?: string;
  contentType?: string | null;
  autoplay?: boolean;
  playbackEnabled?: boolean;
  preload?: 'none' | 'metadata' | 'auto';
}>();

const emit = defineEmits<{
  play: [];
  pause: [];
  ended: [];
  'controls-change': [visible: boolean];
  'pending-change': [pending: boolean];
}>();

const player = ref<HTMLElement & {
  src?: unknown;
  poster?: string;
  autoplay?: boolean;
  muted?: boolean;
  paused?: boolean;
  play?: () => Promise<void>;
  pause?: () => Promise<void> | void;
} | null>(null);
const sourceType = computed(() => props.contentType || 'video/mp4');
const preloadMode = computed(() => props.preload || 'metadata');
const isMediaPending = ref(true);
const showPendingOverlay = ref(true);
const hasBeenPlayable = ref(false);
const runtimeError = ref(false);
const runtimeReady = ref(false);
let controlsObserver: MutationObserver | null = null;
let pendingOverlayTimer: ReturnType<typeof setTimeout> | null = null;
let appliedSourceKey = '';
let componentDisposed = false;
let mutedBeforeDisable: boolean | null = null;
let playbackEnabledOverride: boolean | null = null;

const playbackIsEnabled = () => playbackEnabledOverride ?? props.playbackEnabled !== false;

function clearPendingOverlayTimer() {
  if (!pendingOverlayTimer) return;
  clearTimeout(pendingOverlayTimer);
  pendingOverlayTimer = null;
}

function resetMediaPending() {
  clearPendingOverlayTimer();
  hasBeenPlayable.value = false;
  isMediaPending.value = true;
  showPendingOverlay.value = true;
}

function readControlsVisible() {
  const el = player.value;
  if (!el) return true;
  const layout = el.querySelector('media-plyr-layout');
  return el.hasAttribute('data-controls') && !layout?.classList.contains('plyr--hide-controls');
}

function emitControlsVisibility() {
  emit('controls-change', readControlsVisible());
}

function setupControlsObserver() {
  controlsObserver?.disconnect();
  const el = player.value;
  if (!el) return;
  controlsObserver = new MutationObserver(emitControlsVisibility);
  controlsObserver.observe(el, {
    attributes: true,
    childList: true,
    subtree: true
  });
  emitControlsVisibility();
}

function syncPlayerSource() {
  if (!runtimeReady.value) return;
  const el = player.value;
  if (!el) return;
  const sourceKey = `${props.src}\u0000${sourceType.value}\u0000${props.poster || ''}`;
  if (sourceKey === appliedSourceKey) return;
  appliedSourceKey = sourceKey;
  resetMediaPending();
  el.src = { src: props.src, type: sourceType.value };
  el.poster = props.poster || '';
  el.autoplay = props.autoplay === true;
  el.toggleAttribute('autoplay', props.autoplay === true);
}

function markMediaPending() {
  isMediaPending.value = true;
  if (!hasBeenPlayable.value) {
    showPendingOverlay.value = true;
    return;
  }

  clearPendingOverlayTimer();
  pendingOverlayTimer = setTimeout(() => {
    pendingOverlayTimer = null;
    if (isMediaPending.value) showPendingOverlay.value = true;
  }, 1000);
}

function markMediaPlayable() {
  clearPendingOverlayTimer();
  isMediaPending.value = false;
  hasBeenPlayable.value = true;
  showPendingOverlay.value = false;
}

async function playIfRequested(force = false) {
  const el = player.value;
  if (
    (!force && !props.autoplay)
    || !playbackIsEnabled()
    || el?.autoplay === false
    || !el?.play
  ) return;
  try {
    await el.play();
  } catch {
    // Browser autoplay policies can still reject if no user activation is available.
  } finally {
    if (
      componentDisposed
      || (!force && !props.autoplay)
      || !playbackIsEnabled()
      || !el.hasAttribute('autoplay')
    ) {
      await Promise.resolve(el.pause?.()).catch(() => undefined);
    }
  }
}

function pausePlayer() {
  const el = player.value;
  if (!el) return;
  el.autoplay = false;
  el.toggleAttribute('autoplay', false);
  // Pause the native provider immediately so inactive retained players cannot leak audio.
  el.querySelector<HTMLVideoElement>('video')?.pause();
  const pauseResult = el.pause?.();
  if (pauseResult instanceof Promise) void pauseResult.catch(() => undefined);
}

function setPlaybackEnabled(enabled: boolean) {
  playbackEnabledOverride = enabled;
  const el = player.value;
  if (!el) return;
  el.dataset.playbackEnabled = enabled ? 'true' : 'false';
  const video = el.querySelector<HTMLVideoElement>('video');

  if (!enabled) {
    if (mutedBeforeDisable === null) mutedBeforeDisable = el.muted ?? video?.muted ?? false;
    el.muted = true;
    if (video) video.muted = true;
    pausePlayer();
    return;
  }

  if (mutedBeforeDisable !== null) {
    el.muted = mutedBeforeDisable;
    if (video) video.muted = mutedBeforeDisable;
    mutedBeforeDisable = null;
  }
}

function handlePlay() {
  if (!playbackIsEnabled()) {
    setPlaybackEnabled(false);
    return;
  }
  emit('play');
}

function handlePlaying() {
  if (!playbackIsEnabled()) {
    setPlaybackEnabled(false);
    return;
  }
  markMediaPlayable();
}

function deactivatePlayback() {
  setPlaybackEnabled(false);
}

function activatePlayback(shouldPlay = props.autoplay === true) {
  setPlaybackEnabled(true);
  const el = player.value;
  if (el) {
    el.autoplay = shouldPlay;
    el.toggleAttribute('autoplay', shouldPlay);
  }
  if (shouldPlay) void playIfRequested(true);
}

defineExpose({
  activatePlayback,
  deactivatePlayback
});

async function initializePlayer() {
  runtimeError.value = false;
  try {
    const { loadVideoPlayerRuntime } = await import('~/utils/videoPlayerRuntime.client');
    await loadVideoPlayerRuntime();
    if (componentDisposed) return;
    runtimeReady.value = true;
    syncPlayerSource();
    setupControlsObserver();
    void playIfRequested();
  } catch {
    if (!componentDisposed) runtimeError.value = true;
  }
}

onMounted(() => {
  componentDisposed = false;
  void initializePlayer();
});

onBeforeUnmount(() => {
  componentDisposed = true;
  pausePlayer();
  clearPendingOverlayTimer();
  controlsObserver?.disconnect();
  controlsObserver = null;
});

watch(
  () => [props.src, props.poster, sourceType.value],
  () => nextTick(() => {
    syncPlayerSource();
    void playIfRequested();
  }),
  { flush: 'post' }
);

watch(
  () => [props.autoplay, props.playbackEnabled] as const,
  ([autoplay, enabled]) => {
    playbackEnabledOverride = null;
    const shouldPlay = autoplay === true && enabled !== false;
    const el = player.value;
    if (el) {
      el.autoplay = shouldPlay;
      el.toggleAttribute('autoplay', shouldPlay);
    }
    setPlaybackEnabled(shouldPlay);
    if (shouldPlay) void playIfRequested(true);
  },
  { immediate: true, flush: 'sync' }
);

watch(
  isMediaPending,
  (pending) => emit('pending-change', pending),
  { immediate: true }
);
</script>

<template>
  <ClientOnly>
    <media-player
      ref="player"
      class="app-video-player"
      :class="{ 'app-video-player--pending': isMediaPending }"
      :title="title || 'Video'"
      :autoplay="autoplay || undefined"
      playsinline
      :preload="preloadMode"
      @load-start="markMediaPending"
      @waiting="markMediaPending"
      @stalled="markMediaPending"
      @seeking="markMediaPending"
      @can-play="() => { markMediaPlayable(); void playIfRequested(); }"
      @loaded-data="markMediaPlayable"
      @seeked="markMediaPlayable"
      @playing="handlePlaying"
      @play="handlePlay"
      @pause="emit('pause')"
      @ended="emit('ended')"
    >
      <media-provider />
      <media-plyr-layout click-to-play />

      <div
        v-if="showPendingOverlay && !runtimeError"
        class="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#020203]"
        aria-hidden="true"
      >
        <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin text-[color:var(--ui-primary)]" />
      </div>
      <div v-if="runtimeError" class="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black p-4 text-center text-sm text-white" role="alert">
        <p>Video controls could not load.</p>
        <UButton color="neutral" variant="soft" label="Retry" @click="initializePlayer" />
      </div>
    </media-player>

    <template #fallback>
      <video
        :src="src"
        :poster="poster || undefined"
        class="h-full w-full object-contain"
        controls
        playsinline
        :preload="preloadMode"
      />
    </template>
  </ClientOnly>
</template>

<style scoped>
.app-video-player {
  --plyr-color-main: var(--ui-primary);
  display: block;
  position: relative;
  width: 100%;
  height: 100%;
  background: #020203;
  color: white;
}

.app-video-player--pending :deep(.plyr__control--overlaid),
.app-video-player--pending :deep(.plyr__poster) {
  opacity: 0;
  pointer-events: none;
}

.app-video-player :deep([data-media-provider]) {
  width: 100%;
  height: 100%;
  aspect-ratio: auto;
}

.app-video-player :deep([data-media-provider] video) {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
</style>
