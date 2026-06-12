<script setup lang="ts">
import type { MediaKind } from '~~/lib/domain/media';
import { formatMediaDuration } from '~~/lib/domain/media';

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
  open: boolean;
  index: number;
  items: AppPhotoSlideshowItem[];
  title?: string;
  description?: string;
}>(), {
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
const activeVideoDurationLabel = computed(() => formatMediaDuration(activeItem.value?.durationMs ?? null));
const activeViewerKey = computed(() => `${activeItem.value?.id ?? 'none'}:${activeIndex.value}`);

function closeSlideshow() {
  modalOpen.value = false;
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
      <div class="relative h-full w-full overflow-hidden bg-black text-white [--slideshow-safe-x:12px] [--slideshow-safe-y:12px] sm:[--slideshow-safe-x:18px] sm:[--slideshow-safe-y:18px]">
        <div class="pointer-events-none absolute inset-0 z-10 bg-gradient-to-b from-black/45 via-transparent to-black/45" />

        <div class="pointer-events-none absolute left-[var(--slideshow-safe-x)] right-[var(--slideshow-safe-x)] top-[var(--slideshow-safe-y)] z-20 flex items-start justify-between gap-3">
          <div class="pointer-events-auto flex items-center gap-2">
            <div class="flex h-10 items-center rounded-full border border-white/20 bg-black/35 px-3 text-xs font-medium text-white/90 backdrop-blur-sm">
              {{ activeIndex + 1 }} / {{ itemCount }}
            </div>
            <div
              v-if="activeItemKind === 'video' && activeVideoDurationLabel"
              class="flex h-10 items-center rounded-full border border-white/20 bg-black/35 px-3 text-xs font-medium text-white/90 backdrop-blur-sm"
            >
              {{ activeVideoDurationLabel }}
            </div>
          </div>

          <button
            type="button"
            class="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/45 backdrop-blur-sm hover:bg-black/70 focus:outline-none focus:ring-2 focus:ring-white/70"
            aria-label="Close viewer"
            @click="closeSlideshow"
          >
            <UIcon name="i-lucide-x" class="h-5 w-5" />
          </button>
        </div>

        <div
          v-if="itemCount > 1"
          class="pointer-events-none absolute inset-y-0 left-[var(--slideshow-safe-x)] right-[var(--slideshow-safe-x)] z-20 flex items-center justify-between"
        >
          <button
            type="button"
            class="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/45 backdrop-blur-sm hover:bg-black/70 focus:outline-none focus:ring-2 focus:ring-white/70"
            aria-label="Previous media"
            @click="showPrevious"
          >
            <UIcon name="i-lucide-chevron-left" class="h-5 w-5" />
          </button>

          <button
            type="button"
            class="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/45 backdrop-blur-sm hover:bg-black/70 focus:outline-none focus:ring-2 focus:ring-white/70"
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
            autoplay
            class="h-full w-full object-contain"
          />
          <img
            v-else-if="activeItem"
            :key="activeViewerKey"
            :src="activeItem.url"
            :alt="activeItem.alt ?? ''"
            class="h-full w-full object-contain"
            loading="eager"
            decoding="async"
          >
        </div>
      </div>
    </template>
  </UModal>
</template>
