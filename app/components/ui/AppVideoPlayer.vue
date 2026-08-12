<script setup lang="ts">
const props = defineProps<{
  src: string;
  poster?: string | null;
  title?: string;
  contentType?: string | null;
  autoplay?: boolean;
  preload?: 'none' | 'metadata' | 'auto';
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
  play?: () => Promise<void>;
  pause?: () => void;
} | null>(null);
const sourceType = computed(() => props.contentType || 'video/mp4');
const preloadMode = computed(() => props.preload || 'metadata');
const isMediaPending = ref(true);
const showPendingOverlay = ref(true);
const hasBeenPlayable = ref(false);
let controlsObserver: MutationObserver | null = null;
let pendingOverlayTimer: ReturnType<typeof setTimeout> | null = null;
let appliedSourceKey = '';
let componentDisposed = false;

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

async function playIfRequested() {
  if (!props.autoplay) return;
  const el = player.value;
  if (!el?.play) return;
  try {
    await el.play();
  } catch {
    // Browser autoplay policies can still reject if no user activation is available.
  }
}

function pausePlayer() {
  player.value?.pause?.();
}

onMounted(() => {
  componentDisposed = false;
  void customElements.whenDefined('media-player').then(() => {
    if (componentDisposed) return;
    syncPlayerSource();
    setupControlsObserver();
    void playIfRequested();
  });
});

onBeforeUnmount(() => {
  componentDisposed = true;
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
  () => props.autoplay,
  (autoplay) => nextTick(() => {
    const el = player.value;
    if (el) {
      el.autoplay = autoplay === true;
      el.toggleAttribute('autoplay', autoplay === true);
    }
    if (autoplay) void playIfRequested();
    else pausePlayer();
  }),
  { flush: 'post' }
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
      @playing="markMediaPlayable"
      @play="emit('play')"
      @pause="emit('pause')"
      @ended="emit('ended')"
    >
      <media-provider />
      <media-plyr-layout click-to-play />

      <div
        v-if="showPendingOverlay"
        class="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#020203]"
        aria-hidden="true"
      >
        <UIcon name="i-lucide-loader-2" class="h-6 w-6 animate-spin text-[color:var(--ui-primary)]" />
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
