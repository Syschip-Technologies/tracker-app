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
} | null>(null);
const sourceType = computed(() => props.contentType || 'video/mp4');
const preloadMode = computed(() => props.preload || 'metadata');
const isMediaPending = ref(true);
let controlsObserver: MutationObserver | null = null;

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
  isMediaPending.value = true;
  el.src = { src: props.src, type: sourceType.value };
  el.poster = props.poster || '';
  el.autoplay = props.autoplay === true;
  el.toggleAttribute('autoplay', props.autoplay === true);
}

function markMediaPending() {
  isMediaPending.value = true;
}

function markMediaPlayable() {
  isMediaPending.value = false;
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

onMounted(() => {
  syncPlayerSource();
  void customElements.whenDefined('media-player').then(() => {
    syncPlayerSource();
    setupControlsObserver();
    void playIfRequested();
  });
});

onBeforeUnmount(() => {
  controlsObserver?.disconnect();
  controlsObserver = null;
});

watch(
  () => [props.src, props.poster, sourceType.value, props.autoplay, preloadMode.value],
  () => nextTick(() => {
    syncPlayerSource();
    void playIfRequested();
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
      @playing="markMediaPlayable"
      @play="emit('play')"
      @pause="emit('pause')"
      @ended="emit('ended')"
    >
      <media-provider />
      <media-plyr-layout click-to-play />

      <div
        v-if="isMediaPending"
        class="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/10"
        aria-hidden="true"
      >
        <div class="flex h-14 w-14 items-center justify-center rounded-full bg-black/45 shadow-[0_10px_30px_rgb(0_0_0_/_0.35)]">
          <UIcon name="i-lucide-loader-2" class="h-6 w-6 animate-spin text-[color:var(--ui-primary)]" />
        </div>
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
