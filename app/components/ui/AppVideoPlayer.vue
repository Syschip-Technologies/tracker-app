<script setup lang="ts">
const props = defineProps<{
  src: string;
  poster?: string | null;
  title?: string;
  contentType?: string | null;
  autoplay?: boolean;
}>();

const player = ref<HTMLElement & {
  src?: unknown;
  poster?: string;
  autoplay?: boolean;
  play?: () => Promise<void>;
} | null>(null);
const sourceType = computed(() => props.contentType || 'video/mp4');

function syncPlayerSource() {
  const el = player.value;
  if (!el) return;
  el.src = { src: props.src, type: sourceType.value };
  el.poster = props.poster || '';
  el.autoplay = props.autoplay === true;
  el.toggleAttribute('autoplay', props.autoplay === true);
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
    void playIfRequested();
  });
});

watch(
  () => [props.src, props.poster, sourceType.value, props.autoplay],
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
      :title="title || 'Video'"
      :autoplay="autoplay || undefined"
      playsinline
      preload="metadata"
      @can-play="playIfRequested"
    >
      <media-provider />
      <media-plyr-layout click-to-play />
    </media-player>

    <template #fallback>
      <video
        :src="src"
        :poster="poster || undefined"
        class="h-full w-full object-contain"
        controls
        playsinline
        preload="metadata"
      />
    </template>
  </ClientOnly>
</template>

<style scoped>
.app-video-player {
  --plyr-color-main: var(--ui-primary);
  display: block;
  width: 100%;
  height: 100%;
  background: #020203;
  color: white;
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
