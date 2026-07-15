<script setup lang="ts">
import type { MediaKind } from '~~/lib/domain/media';

export type AppPhotoSlideshowItem = {
  id: string;
  url: string;
  posterUrl?: string;
  kind?: MediaKind;
  contentType?: string | null;
  durationMs?: number | null;
  alt?: string;
};

const props = withDefaults(defineProps<{
  open?: boolean;
  index?: number;
  items?: AppPhotoSlideshowItem[];
  title?: string;
  description?: string;
}>(), {
  open: false,
  index: 0,
  items: () => [],
  title: 'Media viewer',
  description: 'Review attached media.'
});

const emit = defineEmits<{
  'update:open': [value: boolean];
  'update:index': [value: number];
}>();

const modalOpen = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value)
});

useFullscreenViewportLock(modalOpen);

const itemCount = computed(() => props.items.length);
const activeIndex = computed(() => Math.min(Math.max(props.index, 0), Math.max(itemCount.value - 1, 0)));
const activeItem = computed(() => props.items[activeIndex.value] ?? null);
const activeItemKind = computed<MediaKind>(() => activeItem.value?.kind ?? 'image');
const activeViewerKey = computed(() => `${activeItem.value?.id ?? 'none'}:${activeIndex.value}`);
const activeVideoControlsVisible = ref(true);

const viewerChromeVisibilityClass = computed(() => (
  activeItemKind.value !== 'video' || activeVideoControlsVisible.value
    ? 'opacity-100 translate-y-0'
    : 'pointer-events-none opacity-0 -translate-y-1'
));

const viewerChromeLabelClass = 'flex items-center justify-center text-[color:rgba(255,255,255,0.72)] drop-shadow-[0_1px_2px_rgb(0_0_0_/_0.7)]';
const viewerChromeIconButtonClass = 'flex items-center justify-center rounded-[4px] bg-transparent text-zinc-400 drop-shadow-[0_1px_2px_rgb(0_0_0_/_0.7)] transition-colors duration-150 hover:bg-[color:var(--ui-primary)]/60 active:bg-[color:var(--ui-primary)] focus:outline-none';

function closeSlideshow() {
  modalOpen.value = false;
}

function handleVideoControlsChange(visible: boolean) {
  activeVideoControlsVisible.value = visible;
}

function wrappedIndex(index: number) {
  const total = itemCount.value;
  if (!total) return 0;
  return (index % total + total) % total;
}

function showIndex(index: number) {
  if (itemCount.value <= 0) return;
  emit('update:index', wrappedIndex(index));
}

function showPrevious() {
  showIndex(activeIndex.value - 1);
}

function showNext() {
  showIndex(activeIndex.value + 1);
}

function toggleActiveVideoPlayback() {
  const player = document.querySelector<HTMLElement & {
    paused?: boolean;
    play?: () => Promise<void>;
    pause?: () => void;
  }>('media-player');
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

watch(
  [modalOpen, activeIndex, activeItemKind],
  () => {
    activeVideoControlsVisible.value = true;
  },
  { flush: 'post' }
);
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
        class="app-photo-slideshow-shell relative h-full w-full overflow-hidden bg-black text-white [--slideshow-safe-x:12px] sm:[--slideshow-safe-x:18px]"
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

          <button
            type="button"
            class="pointer-events-auto h-8.5 w-8.5"
            :class="viewerChromeIconButtonClass"
            aria-label="Close viewer"
            @click="closeSlideshow"
          >
            <UIcon name="i-solar-close-circle-bold" class="h-6 w-6" />
          </button>
        </div>

        <div
          v-if="itemCount > 1"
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

        <div class="flex h-full w-full items-center justify-center overflow-hidden">
          <AppVideoPlayer
            v-if="activeItem && activeItemKind === 'video'"
            :key="activeViewerKey"
            :src="activeItem.url"
            :poster="activeItem.posterUrl"
            :content-type="activeItem.contentType"
            :title="activeItem.alt || 'Video'"
            preload="auto"
            autoplay
            class="h-full w-full object-contain object-center"
            @controls-change="handleVideoControlsChange"
          />
          <img
            v-else-if="activeItem"
            :key="activeViewerKey"
            :src="activeItem.url"
            :alt="activeItem.alt ?? ''"
            class="h-full w-full object-contain object-center"
            loading="eager"
            decoding="async"
          >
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
