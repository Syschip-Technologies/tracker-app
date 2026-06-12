<script setup lang="ts">
const props = defineProps<{
  src: string;
  poster?: string | null;
  title?: string;
  contentType?: string | null;
}>();

const player = ref<HTMLElement & { src?: unknown; poster?: string } | null>(null);
const sourceType = computed(() => props.contentType || 'video/mp4');

function syncPlayerSource() {
  const el = player.value;
  if (!el) return;
  el.src = { src: props.src, type: sourceType.value };
  el.poster = props.poster || '';
}

onMounted(() => {
  syncPlayerSource();
  void customElements.whenDefined('media-player').then(syncPlayerSource);
});

watch(
  () => [props.src, props.poster, sourceType.value],
  () => nextTick(syncPlayerSource),
  { flush: 'post' }
);
</script>

<template>
  <ClientOnly>
    <media-player
      ref="player"
      class="app-video-player"
      :title="title || 'Video'"
      playsinline
      preload="metadata"
    >
      <media-provider />
      <media-video-layout />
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
  --media-brand: var(--ui-primary);
  --media-focus-ring-color: var(--ui-primary);
  --video-border-radius: 0;
  display: block;
  width: 100%;
  height: 100%;
  background: #020203;
  color: white;
}
</style>
