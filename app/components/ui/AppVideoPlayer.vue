<!--
  Invariants:
  The media viewer's video surface (AppPhotoSlideshowModal only). Vidstack core: desktop uses the Plyr layout; mobile
  uses Vidstack primitives in the viewer's --viewer-chrome-fg: a centred play/pause disc and a bottom bar (full-width
  scrub row, then time, mute and fullscreen at 44px). A tap on the video toggles the controls, and the time slider
  never scrubs on a swipe, because the viewer owns horizontal swipes for moving between items.
  Fullscreen never locks orientation (WebKit rejects the lock): iOS opens its native player, which AppDelegate lets
  rotate; Capacitor's Android WebView cannot enter fullscreen, so the button is hidden there.
  Loading and rebuffering follow Vidstack's normalised state (data-buffering: not yet playable, or waiting while
  playing): on mobile a delayed spinning ring around the centred play/pause disc, which stays tappable, so a loading
  video can always be paused (owner, 2026-11-27); a pending autoplay start shows no play button first. The poster
  covers the video until its first frame is drawn (no black flash). A media error offers Retry.
  An explicit pause clears autoplay, so a later can-play or source/poster update never restarts playback.
  playback-enabled gates playback (an inactive retained player stays muted and paused); autoplay only decides whether
  enabling it starts playing.
-->
<script setup lang="ts">
const props = defineProps<{
  src: string;
  poster?: string | null;
  title?: string;
  contentType?: string | null;
  autoplay?: boolean;
  playbackEnabled?: boolean;
  preload?: 'none' | 'metadata' | 'auto';
  mobile?: boolean;
}>();

const emit = defineEmits<{
  play: [];
  pause: [];
  ended: [];
  'controls-change': [visible: boolean];
}>();

const player = ref<HTMLElement & {
  src?: unknown;
  poster?: string;
  autoplay?: boolean;
  muted?: boolean;
  paused?: boolean;
  currentTime?: number;
  play?: () => Promise<void>;
  pause?: () => Promise<void> | void;
} | null>(null);
const sourceType = computed(() => props.contentType || 'video/mp4');
const preloadMode = computed(() => props.preload || 'metadata');
const runtimeError = ref(false);
const mediaError = ref(false);
const runtimeReady = ref(false);
// Mobile: the poster stays over the video until a frame has been drawn (playing or seeked).
const frameShown = ref(false);
// Retry remounts the player element so a failed load starts from a clean provider.
const playerKey = ref(0);
let appliedSourceKey = '';
let componentDisposed = false;
let mutedBeforeDisable: boolean | null = null;
let playbackEnabledOverride: boolean | null = null;

const playbackIsEnabled = () => playbackEnabledOverride ?? props.playbackEnabled !== false;
// Capacitor's Android WebView ends every fullscreen request as it starts (BridgeWebChromeClient.onShowCustomView), so
// the button would do nothing there.
const fullscreenAvailable = getCapacitorNativePlatform() !== 'android';

function syncPlayerSource() {
  if (!runtimeReady.value) return;
  const el = player.value;
  if (!el) return;
  // A renewed poster URL must not reload the video, so the poster is applied separately.
  el.poster = props.poster || '';
  const sourceKey = `${props.src}\u0000${sourceType.value}`;
  if (sourceKey === appliedSourceKey) return;
  appliedSourceKey = sourceKey;
  mediaError.value = false;
  frameShown.value = false;
  el.src = { src: props.src, type: sourceType.value };
  const shouldPlay = props.autoplay === true && playbackIsEnabled();
  el.autoplay = shouldPlay;
  el.toggleAttribute('autoplay', shouldPlay);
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
  if (!playbackIsEnabled()) setPlaybackEnabled(false);
  markFrameShown();
}

function markFrameShown() {
  if (frameShown.value) return;
  const video = player.value?.querySelector<HTMLVideoElement>('video');
  if (video && typeof video.requestVideoFrameCallback === 'function') {
    video.requestVideoFrameCallback(() => { frameShown.value = true; });
    return;
  }
  frameShown.value = true;
}

// A pause (by the viewer or at the end) clears autoplay, so can-play and source/poster updates don't restart it.
function handlePause() {
  const el = player.value;
  if (el) {
    el.autoplay = false;
    el.toggleAttribute('autoplay', false);
  }
  emit('pause');
}

function handleCanPlay() {
  mediaError.value = false;
  void playIfRequested();
}

function handleControlsChange(event: Event) {
  emit('controls-change', (event as CustomEvent<boolean>).detail !== false);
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

// Back to the first frame without touching the source, so a retained player keeps what it has loaded.
function rewind() {
  const el = player.value;
  if (!el) return;
  try {
    el.currentTime = 0;
  } catch {
    // Not seekable yet: it has not played, so it is already at the start.
  }
}

defineExpose({
  activatePlayback,
  deactivatePlayback,
  rewind
});

async function initializePlayer() {
  runtimeError.value = false;
  try {
    const { loadVideoPlayerRuntime } = await import('~/utils/videoPlayerRuntime.client');
    await loadVideoPlayerRuntime();
    if (componentDisposed) return;
    runtimeReady.value = true;
    syncPlayerSource();
    void playIfRequested();
  } catch {
    if (!componentDisposed) runtimeError.value = true;
  }
}

function retry() {
  if (runtimeError.value) {
    void initializePlayer();
    return;
  }
  mediaError.value = false;
  frameShown.value = false;
  appliedSourceKey = '';
  playerKey.value += 1;
}

onMounted(() => {
  componentDisposed = false;
  void initializePlayer();
});

onBeforeUnmount(() => {
  componentDisposed = true;
  pausePlayer();
});

// A remounted element (retry) needs its source again.
watch(player, (el) => {
  if (!el) return;
  syncPlayerSource();
  void playIfRequested();
}, { flush: 'post' });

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
    setPlaybackEnabled(enabled !== false);
    if (shouldPlay) void playIfRequested(true);
  },
  { immediate: true, flush: 'sync' }
);
</script>

<template>
  <ClientOnly>
    <media-player
      :key="playerKey"
      ref="player"
      class="app-video-player"
      :class="{ 'app-video-player--mobile': mobile }"
      :title="title || 'Video'"
      :autoplay="autoplay || undefined"
      playsinline
      fullscreen-orientation="none"
      :preload="preloadMode"
      @can-play="handleCanPlay"
      @playing="handlePlaying"
      @play="handlePlay"
      @pause="handlePause"
      @seeked="markFrameShown"
      @ended="emit('ended')"
      @error="mediaError = true"
      @controls-change="handleControlsChange"
    >
      <media-provider />
      <template v-if="mobile">
        <img v-if="poster && !frameShown" :src="poster" alt="" aria-hidden="true" decoding="async" class="app-video-poster">
        <media-gesture class="app-video-gesture" event="pointerup" action="toggle:controls" />
        <media-controls class="app-video-controls">
          <media-play-button class="app-video-center-button" aria-label="Play or pause">
            <UIcon name="i-lucide-play" class="app-video-center-icon app-video-icon-play" />
            <UIcon name="i-lucide-pause" class="app-video-center-icon app-video-icon-pause" />
          </media-play-button>
          <div class="app-video-bar">
            <media-controls-group class="app-video-controls-scrub">
              <media-time-slider class="app-video-slider" no-swipe-gesture>
                <div class="app-video-slider-track" />
                <div class="app-video-slider-progress" />
                <div class="app-video-slider-fill" />
                <div class="app-video-slider-thumb" />
              </media-time-slider>
            </media-controls-group>
            <media-controls-group class="app-video-controls-row">
              <span class="app-video-time">
                <media-time type="current" /> / <media-time type="duration" />
              </span>
              <media-mute-button class="app-video-button ml-auto" aria-label="Mute or unmute">
                <UIcon name="i-lucide-volume-2" class="app-video-icon app-video-icon-sound" />
                <UIcon name="i-lucide-volume-x" class="app-video-icon app-video-icon-muted" />
              </media-mute-button>
              <media-fullscreen-button v-if="fullscreenAvailable" class="app-video-button" aria-label="Full screen">
                <UIcon name="i-lucide-maximize" class="app-video-icon app-video-icon-enter" />
                <UIcon name="i-lucide-minimize" class="app-video-icon app-video-icon-exit" />
              </media-fullscreen-button>
            </media-controls-group>
          </div>
        </media-controls>
      </template>
      <media-plyr-layout v-else click-to-play />

      <div v-if="!runtimeError && !mediaError" class="app-video-buffering">
        <template v-if="mobile">
          <span class="app-video-buffering-ring" aria-hidden="true" />
          <media-play-button class="app-video-center-disc app-video-buffering-button" aria-label="Play or pause">
            <UIcon name="i-lucide-play" class="app-video-center-icon app-video-icon-play" />
            <UIcon name="i-lucide-pause" class="app-video-center-icon app-video-icon-pause" />
          </media-play-button>
        </template>
        <span v-else class="app-video-center-disc" aria-hidden="true">
          <UIcon name="i-lucide-loader-circle" class="app-video-center-icon animate-spin" />
        </span>
      </div>
      <div v-if="runtimeError || mediaError" class="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black p-4 text-center text-sm text-white" role="alert">
        <p>{{ runtimeError ? 'Video controls could not load.' : 'This video could not be played.' }}</p>
        <UButton color="neutral" variant="soft" label="Retry" @click="retry" />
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

.app-video-player[data-buffering] :deep(.plyr__control--overlaid) {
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

/* Shown only while not yet playable, waiting while meant to play, or before a requested autoplay starts; the delay
   keeps short waits silent. */
.app-video-buffering {
  position: absolute;
  inset: 0;
  z-index: 15;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  opacity: 0;
  transition: opacity 150ms ease;
}

.app-video-player[data-buffering]:not([data-can-play]) .app-video-buffering,
.app-video-player[data-buffering]:not([data-paused]) .app-video-buffering,
.app-video-player[data-autoplay]:not([data-started], [data-autoplay-error]) .app-video-buffering {
  opacity: 1;
  transition-delay: 400ms;
}

/* The loading disc is the play/pause button itself (mobile), tappable only while it shows. */
.app-video-buffering-button {
  position: relative;
  pointer-events: none;
  -webkit-tap-highlight-color: transparent;
}

.app-video-player[data-buffering]:not([data-can-play]) .app-video-buffering-button,
.app-video-player[data-buffering]:not([data-paused]) .app-video-buffering-button,
.app-video-player[data-autoplay]:not([data-started], [data-autoplay-error]) .app-video-buffering-button {
  pointer-events: auto;
}

.app-video-buffering-ring {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 66px;
  height: 66px;
  translate: -50% -50%;
  border-radius: 9999px;
  border: 3px solid rgb(255 255 255 / 0.22);
  border-top-color: var(--viewer-chrome-fg);
  animation: app-video-ring-spin 0.9s linear infinite;
}

@keyframes app-video-ring-spin {
  to {
    rotate: 360deg;
  }
}

/* Over the video until its first frame is drawn; removed then, so a paused frame shows as is. */
.app-video-poster {
  position: absolute;
  inset: 0;
  z-index: 1;
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  pointer-events: none;
}

.app-video-gesture {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: block;
}

/* A full-size layer that taps pass through, except on its buttons and bar; the provider's gesture toggles it. */
.app-video-controls {
  position: absolute;
  inset: 0;
  z-index: 10;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  pointer-events: none;
  transition: opacity 200ms ease;
}

.app-video-controls:not([data-visible]) {
  opacity: 0;
}

.app-video-controls[data-visible] :is(.app-video-bar, .app-video-center-button) {
  pointer-events: auto;
}

.app-video-bar {
  display: flex;
  flex-direction: column;
  padding: 32px max(12px, var(--native-safe-area-right)) calc(8px + var(--native-safe-area-bottom)) max(12px, var(--native-safe-area-left));
  background: linear-gradient(to top, rgb(0 0 0 / 0.72), rgb(0 0 0 / 0));
}

/* Play/pause and the loading disc share one centred position; the controls' button gives way to the loading disc
   (itself a play/pause button with a spinning ring) while loading. */
.app-video-center-button,
.app-video-center-disc {
  display: inline-flex;
  width: 56px;
  height: 56px;
  align-items: center;
  justify-content: center;
  border-radius: 9999px;
  background: rgb(0 0 0 / 0.45);
  color: var(--viewer-chrome-fg);
}

.app-video-center-button {
  position: absolute;
  top: 50%;
  left: 50%;
  translate: -50% -50%;
  transition: opacity 150ms ease;
  -webkit-tap-highlight-color: transparent;
}

.app-video-center-button:active {
  background: rgb(0 0 0 / 0.6);
}

.app-video-player[data-buffering]:not([data-can-play]) .app-video-center-button,
.app-video-player[data-buffering]:not([data-paused]) .app-video-center-button {
  opacity: 0;
  pointer-events: none;
  transition-delay: 400ms;
}

/* A requested autoplay shows no play button before it starts (the loading disc takes over if it is slow). */
.app-video-player[data-autoplay]:not([data-started], [data-autoplay-error]) .app-video-center-button {
  opacity: 0;
  pointer-events: none;
  transition-delay: 0ms;
}

.app-video-center-icon {
  width: 28px;
  height: 28px;
}

.app-video-controls-row {
  display: flex;
  align-items: center;
  gap: 4px;
}

.app-video-button {
  display: inline-flex;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 9999px;
  color: var(--viewer-chrome-fg);
  -webkit-tap-highlight-color: transparent;
}

.app-video-button:active {
  background: rgb(255 255 255 / 0.16);
}

.app-video-icon {
  width: 24px;
  height: 24px;
}

media-play-button[data-paused] .app-video-icon-pause,
media-play-button:not([data-paused]) .app-video-icon-play,
media-mute-button[data-muted] .app-video-icon-sound,
media-mute-button:not([data-muted]) .app-video-icon-muted,
media-fullscreen-button[data-active] .app-video-icon-enter,
media-fullscreen-button:not([data-active]) .app-video-icon-exit,
media-fullscreen-button:not([data-supported]) {
  display: none;
}

.app-video-time {
  padding: 0 6px;
  font-size: 0.875rem;
  font-variant-numeric: tabular-nums;
  color: var(--viewer-chrome-fg);
  white-space: nowrap;
}

.app-video-slider {
  position: relative;
  display: flex;
  width: 100%;
  height: 44px;
  align-items: center;
  touch-action: none;
}

.app-video-slider-track,
.app-video-slider-progress,
.app-video-slider-fill {
  position: absolute;
  top: 50%;
  left: 0;
  height: 4px;
  border-radius: 9999px;
  transform: translateY(-50%);
}

.app-video-slider-track {
  width: 100%;
  background: rgb(255 255 255 / 0.25);
}

.app-video-slider-progress {
  width: var(--slider-progress, 0%);
  background: rgb(255 255 255 / 0.4);
}

.app-video-slider-fill {
  width: var(--slider-fill, 0%);
  background: var(--ui-primary);
}

.app-video-slider-thumb {
  position: absolute;
  top: 50%;
  left: var(--slider-fill, 0%);
  width: 16px;
  height: 16px;
  border-radius: 9999px;
  background: white;
  box-shadow: 0 1px 3px rgb(0 0 0 / 0.4);
  transform: translate(-50%, -50%);
  transition: width 120ms ease, height 120ms ease;
}

.app-video-slider[data-dragging] .app-video-slider-thumb {
  width: 22px;
  height: 22px;
}
</style>
