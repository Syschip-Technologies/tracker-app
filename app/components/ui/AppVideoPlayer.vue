<script setup lang="ts">
const props = defineProps<{
  src: string;
  poster?: string | null;
  title?: string;
  contentType?: string | null;
}>();

const sourceType = computed(() => props.contentType || undefined);
</script>

<template>
  <ClientOnly>
    <media-player
      class="app-video-player"
      :title="title || 'Video'"
      :poster="poster || undefined"
      playsinline
      preload="metadata"
    >
      <media-provider>
        <source :src="src" :type="sourceType">
      </media-provider>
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
