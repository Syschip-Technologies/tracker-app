<!--
  Invariants:
  The media viewer's video surface (AppPhotoSlideshowModal only). Vidstack core: desktop uses the Plyr layout; mobile
  uses Vidstack primitives in the viewer's --viewer-chrome-fg: a centred play/pause disc and a bottom bar (full-width
  scrub row, then time, mute and fullscreen at 44px). A tap on the video toggles the controls, and the time slider
  never scrubs on a swipe, because the viewer owns horizontal swipes for moving between items.
  Fullscreen never locks orientation (WebKit rejects the lock): iOS opens its native player, which AppDelegate lets
  rotate; Capacitor's Android WebView cannot enter fullscreen, so the button is hidden there.
  Playback follows the viewer's intent (wantsPlayback), not the provider's readiness: autoplay or Play sets it, Pause,
  the end or deactivation clears it, and autoplay follows it, so can-play, a slow start or a renewed signed URL never
  restarts a paused video. Mobile has one centred play/pause disc showing the intent (a pending start shows Pause, so
  it can be cancelled; owner, 2026-11-27): with the controls, or alone after a short delay while loading (not yet
  playable, waiting, or a requested start not yet begun) with a spinning ring around it; hidden and unfocusable
  otherwise. Desktop shows a delayed spinner. The poster covers the video until its first frame is drawn (no black
  flash). A media error offers Retry.
  Slow connections (lib/media/videoBufferHold.ts; owner, 2026-11-30): a stall while playing holds playback, paused
  with the intent kept, until enough is buffered to reach the end without stalling again (estimated from how fast the
  buffer fills), instead of stopping and starting every few seconds. The mobile ring then fills toward that target;
  Pause cancels the hold, and Play on desktop overrides it.
  playback-enabled gates playback (an inactive retained player stays muted and paused); autoplay only decides whether
  enabling it starts playing.
-->
<script setup lang="ts">
import {
  bufferTargetSeconds, bufferedAhead, createFillRateMeter, shouldReleaseBufferHold
} from '~~/lib/media/videoBufferHold';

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

type PlayerState = { canPlay: boolean; waiting: boolean; started: boolean; controlsVisible: boolean };
const player = ref<HTMLElement & {
  src?: unknown;
  poster?: string;
  autoplay?: boolean;
  muted?: boolean;
  paused?: boolean;
  currentTime?: number;
  play?: () => Promise<void>;
  pause?: () => Promise<void> | void;
  subscribe?: (callback: (state: Readonly<PlayerState>) => void) => () => void;
} | null>(null);
const sourceType = computed(() => props.contentType || 'video/mp4');
const preloadMode = computed(() => props.preload || 'metadata');
const runtimeError = ref(false);
const mediaError = ref(false);
const runtimeReady = ref(false);
// Mobile: the poster stays over the video until a frame has been drawn (playing or seeked).
const frameShown = ref(false);
// The viewer's intent, apart from the provider's readiness: true once autoplay is requested or Play is pressed, false
// after Pause, the end or deactivation. Autoplay follows it, so a slow load, can-play or a renewed signed URL for the
// same item never overrides a pause (players are keyed by media id, so a new src here is the same item).
const wantsPlayback = ref(false);
// Vidstack's state, for the mobile centre button.
const canPlay = ref(false);
const waiting = ref(false);
const started = ref(false);
const controlsVisible = ref(false);
// Retry remounts the player element so a failed load starts from a clean provider.
const playerKey = ref(0);
let appliedSourceKey = '';
let componentDisposed = false;
let mutedBeforeDisable: boolean | null = null;
let playbackEnabledOverride: boolean | null = null;
// Between a new source and its can-play, a provider pause (from the reload) is not the viewer's.
let sourceSwitching = false;
let stopStateSubscription: (() => void) | null = null;
let subscribedPlayer: unknown = null;
let loadingTimer: ReturnType<typeof setTimeout> | null = null;
// Holding after a stall until enough is buffered; progress (0-1) toward the target fills the mobile ring.
const bufferHolding = ref(false);
const bufferHoldProgress = ref(0);
const fillRate = createFillRateMeter();
let bufferHoldTimer: ReturnType<typeof setInterval> | null = null;
let bufferHoldAhead = 0;
let bufferHoldGrewAt = 0;
// When the hold paused the video: that pause event (which can arrive after the hold ended) isn't the viewer's.
let holdPauseAt = 0;

const playbackIsEnabled = () => playbackEnabledOverride ?? props.playbackEnabled !== false;
// Capacitor's Android WebView ends every fullscreen request as it starts (BridgeWebChromeClient.onShowCustomView), so
// the button would do nothing there.
const fullscreenAvailable = getCapacitorNativePlatform() !== 'android';

// Not yet playable, waiting while meant to play, or a requested start that hasn't begun.
const loading = computed(() => !runtimeError.value && !mediaError.value
  && (!canPlay.value || bufferHolding.value || (wantsPlayback.value && (waiting.value || !started.value))));
// Shown after a short delay, so quick waits stay silent.
const loadingShown = ref(false);
// One centre button (mobile): with the controls, or alone while loading; never focusable while hidden.
const centerVisible = computed(() => controlsVisible.value || loadingShown.value);

function applyAutoplayIntent() {
  const el = player.value;
  if (!el) return;
  const shouldPlay = wantsPlayback.value && playbackIsEnabled();
  el.autoplay = shouldPlay;
  el.toggleAttribute('autoplay', shouldPlay);
}

function subscribePlayerState() {
  const el = player.value;
  if (!el || subscribedPlayer === el || typeof el.subscribe !== 'function') return;
  stopStateSubscription?.();
  subscribedPlayer = el;
  stopStateSubscription = el.subscribe((state) => {
    canPlay.value = state.canPlay;
    waiting.value = state.waiting;
    started.value = state.started;
    controlsVisible.value = state.controlsVisible;
  });
}

function syncPlayerSource() {
  if (!runtimeReady.value) return;
  const el = player.value;
  if (!el) return;
  subscribePlayerState();
  // A renewed poster URL must not reload the video, so the poster is applied separately.
  el.poster = props.poster || '';
  const sourceKey = `${props.src}\u0000${sourceType.value}`;
  if (sourceKey === appliedSourceKey) return;
  appliedSourceKey = sourceKey;
  mediaError.value = false;
  frameShown.value = false;
  sourceSwitching = true;
  endBufferHold(false);
  fillRate.reset();
  el.src = { src: props.src, type: sourceType.value };
  applyAutoplayIntent();
}

async function playIfRequested() {
  const el = player.value;
  if (!wantsPlayback.value || !playbackIsEnabled() || bufferHolding.value || !el?.play) return;
  try {
    await el.play();
  } catch {
    // Browser autoplay policies can still reject if no user activation is available.
  } finally {
    // Paused (or deactivated) while the start was pending: stay paused.
    if (componentDisposed || !wantsPlayback.value || !playbackIsEnabled()) {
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
  if (!enabled) {
    wantsPlayback.value = false;
    endBufferHold(false);
  }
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

// The mobile centre button acts on the intent, so it can cancel a start that is still loading.
function togglePlayback() {
  if (wantsPlayback.value) {
    wantsPlayback.value = false;
    endBufferHold(false);
    pausePlayer();
    return;
  }
  if (!playbackIsEnabled()) return;
  wantsPlayback.value = true;
  applyAutoplayIntent();
  void playIfRequested();
}

function handlePlay() {
  if (!playbackIsEnabled()) {
    setPlaybackEnabled(false);
    return;
  }
  // A play while holding is the viewer's own (the hold resumes only after ending): it overrides the hold.
  endBufferHold(false);
  wantsPlayback.value = true;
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

// A pause by the viewer (or at the end) ends the intent, so can-play and source/poster updates don't restart it.
function handlePause() {
  if (holdPauseAt && performance.now() - holdPauseAt < 2000) {
    holdPauseAt = 0;
    emit('pause');
    return;
  }
  if (!sourceSwitching && !bufferHolding.value) {
    wantsPlayback.value = false;
    applyAutoplayIntent();
  }
  emit('pause');
}

function handleCanPlay() {
  sourceSwitching = false;
  mediaError.value = false;
  void playIfRequested();
}

const nativeVideo = () => player.value?.querySelector<HTMLVideoElement>('video') ?? null;

// Records how far ahead is buffered, feeding the fill-rate estimate.
function sampleBuffer(video: HTMLVideoElement) {
  const ahead = bufferedAhead(video.buffered, video.currentTime);
  fillRate.sample(performance.now(), video.currentTime + ahead);
  return ahead;
}

function handleProgress() {
  const video = nativeVideo();
  if (video) sampleBuffer(video);
}

// A stall while meant to play: pause (keeping the intent) and wait for enough buffer, rather than resuming on the
// first few frames that arrive.
function handleWaiting() {
  const video = nativeVideo();
  if (!video || bufferHolding.value || sourceSwitching || !started.value || !wantsPlayback.value || !playbackIsEnabled()) return;
  const ahead = sampleBuffer(video);
  const remaining = Number.isFinite(video.duration) ? Math.max(0, video.duration - video.currentTime) : Infinity;
  // Already enough (or at the very end): no hold, since pausing would only race the browser's own resume.
  if (shouldReleaseBufferHold({ ahead, remaining, target: bufferTargetSeconds(remaining, fillRate.rate()), idleMs: 0 })) return;
  bufferHolding.value = true;
  bufferHoldAhead = ahead;
  bufferHoldGrewAt = performance.now();
  if (!video.paused) {
    holdPauseAt = performance.now();
    video.pause();
  }
  bufferHoldTimer = setInterval(updateBufferHold, 250);
  updateBufferHold();
}

function updateBufferHold() {
  if (!bufferHolding.value) return;
  const video = nativeVideo();
  if (!video || !wantsPlayback.value || !playbackIsEnabled()) {
    endBufferHold(false);
    return;
  }
  const now = performance.now();
  const ahead = sampleBuffer(video);
  if (ahead > bufferHoldAhead + 0.05) {
    bufferHoldAhead = ahead;
    bufferHoldGrewAt = now;
  }
  const remaining = Number.isFinite(video.duration) ? Math.max(0, video.duration - video.currentTime) : Infinity;
  const target = bufferTargetSeconds(remaining, fillRate.rate());
  bufferHoldProgress.value = target > 0 ? Math.min(1, ahead / target) : 1;
  if (shouldReleaseBufferHold({ ahead, remaining, target, idleMs: now - bufferHoldGrewAt })) endBufferHold(true);
}

function endBufferHold(resume: boolean) {
  if (bufferHoldTimer) clearInterval(bufferHoldTimer);
  bufferHoldTimer = null;
  if (!bufferHolding.value) return;
  bufferHolding.value = false;
  bufferHoldProgress.value = 0;
  if (resume) resumeAfterHold();
}

// Resumes the element the hold paused. Vidstack may not have seen that pause yet, and its play() would then do nothing.
function resumeAfterHold() {
  if (!wantsPlayback.value || !playbackIsEnabled()) return;
  const video = nativeVideo();
  if (video?.paused) void video.play().catch(() => playIfRequested());
  else void playIfRequested();
}

function handleMediaError() {
  sourceSwitching = false;
  mediaError.value = true;
}

function handleControlsChange(event: Event) {
  emit('controls-change', (event as CustomEvent<boolean>).detail !== false);
}

function deactivatePlayback() {
  setPlaybackEnabled(false);
}

function activatePlayback(shouldPlay = props.autoplay === true) {
  setPlaybackEnabled(true);
  wantsPlayback.value = shouldPlay;
  applyAutoplayIntent();
  if (shouldPlay) void playIfRequested();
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
  endBufferHold(false);
  playerKey.value += 1;
}

onMounted(() => {
  componentDisposed = false;
  void initializePlayer();
});

onBeforeUnmount(() => {
  componentDisposed = true;
  if (loadingTimer) clearTimeout(loadingTimer);
  endBufferHold(false);
  stopStateSubscription?.();
  stopStateSubscription = null;
  pausePlayer();
});

watch(loading, (value) => {
  if (loadingTimer) clearTimeout(loadingTimer);
  loadingTimer = null;
  if (!value) {
    loadingShown.value = false;
    return;
  }
  loadingTimer = setTimeout(() => {
    loadingTimer = null;
    loadingShown.value = true;
  }, 400);
}, { immediate: true });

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

// The parent (de)activating this player, or changing autoplay, sets a new intent.
watch(
  () => [props.autoplay, props.playbackEnabled] as const,
  ([autoplay, enabled]) => {
    playbackEnabledOverride = null;
    wantsPlayback.value = autoplay === true && enabled !== false;
    applyAutoplayIntent();
    setPlaybackEnabled(enabled !== false);
    if (wantsPlayback.value) void playIfRequested();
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
      :class="{ 'app-video-player--mobile': mobile, 'is-buffer-holding': bufferHolding }"
      :title="title || 'Video'"
      playsinline
      fullscreen-orientation="none"
      :preload="preloadMode"
      @can-play="handleCanPlay"
      @playing="handlePlaying"
      @play="handlePlay"
      @pause="handlePause"
      @seeked="markFrameShown"
      @seeking="fillRate.reset()"
      @waiting="handleWaiting"
      @progress="handleProgress"
      @ended="emit('ended')"
      @error="handleMediaError"
      @controls-change="handleControlsChange"
    >
      <media-provider />
      <template v-if="mobile">
        <img v-if="poster && !frameShown" :src="poster" alt="" aria-hidden="true" decoding="async" class="app-video-poster">
        <media-gesture class="app-video-gesture" event="pointerup" action="toggle:controls" />
        <media-controls class="app-video-controls">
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

      <button
        v-if="mobile && !runtimeError && !mediaError"
        type="button"
        class="app-video-center-disc app-video-center-button"
        :class="{ 'is-visible': centerVisible }"
        :tabindex="centerVisible ? undefined : -1"
        :aria-hidden="centerVisible ? undefined : 'true'"
        :aria-label="wantsPlayback ? 'Pause' : 'Play'"
        @click="togglePlayback"
      >
        <span
          v-if="loadingShown"
          class="app-video-buffering-ring"
          :class="{ 'is-determinate': bufferHolding }"
          :style="bufferHolding ? { '--buffer-hold-progress': `${Math.round(bufferHoldProgress * 100)}%` } : undefined"
          aria-hidden="true"
        />
        <UIcon :name="wantsPlayback ? 'i-lucide-pause' : 'i-lucide-play'" class="app-video-center-icon" />
      </button>
      <div v-if="!mobile && !runtimeError && !mediaError" class="app-video-buffering" aria-hidden="true">
        <span class="app-video-center-disc">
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

.app-video-player[data-buffering] :deep(.plyr__control--overlaid),
.app-video-player.is-buffer-holding :deep(.plyr__control--overlaid) {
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

/* Desktop: shown only while not yet playable, waiting while meant to play, or before a requested autoplay starts;
   the delay keeps short waits silent. (Mobile uses the centre button's ring instead.) */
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
.app-video-player[data-autoplay]:not([data-started], [data-autoplay-error]) .app-video-buffering,
.app-video-player.is-buffer-holding .app-video-buffering {
  opacity: 1;
  transition-delay: 400ms;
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

/* Holding after a stall: the ring fills toward the buffer the rest of the video needs. */
.app-video-buffering-ring.is-determinate {
  border: 0;
  animation: none;
  background: conic-gradient(var(--viewer-chrome-fg) var(--buffer-hold-progress, 0%), rgb(255 255 255 / 0.22) 0);
  -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 3px));
  mask: radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 3px));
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

.app-video-controls[data-visible] .app-video-bar {
  pointer-events: auto;
}

.app-video-bar {
  display: flex;
  flex-direction: column;
  padding: 32px max(12px, var(--native-safe-area-right)) calc(8px + var(--native-safe-area-bottom)) max(12px, var(--native-safe-area-left));
  background: linear-gradient(to top, rgb(0 0 0 / 0.72), rgb(0 0 0 / 0));
}

/* One centred play/pause disc (mobile): shown with the controls, or alone while loading with a spinning ring around
   it; hidden (and out of the tab order) otherwise. Its icon follows the viewer's intent, so Pause can cancel a start
   that is still loading and a pending autoplay never flashes Play. */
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
  z-index: 15;
  translate: -50% -50%;
  opacity: 0;
  pointer-events: none;
  transition: opacity 150ms ease;
  -webkit-tap-highlight-color: transparent;
}

.app-video-center-button.is-visible {
  opacity: 1;
  pointer-events: auto;
}

.app-video-center-button:active {
  background: rgb(0 0 0 / 0.6);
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
