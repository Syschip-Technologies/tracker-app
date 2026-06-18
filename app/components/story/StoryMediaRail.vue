<script setup lang="ts">
import type { MediaKind } from '~~/lib/domain/media';
import { formatMediaDuration } from '~~/lib/domain/media';
import type { StoryEventMediaItem } from '~~/lib/domain/story';

type DraftMediaFile = {
  id: string;
  mediaKind: MediaKind;
  previewUrl: string;
};

type RailItem = {
  key: string;
  id: string;
  source: 'existing' | 'draft' | 'phone';
  mediaKind: MediaKind;
  src: string;
  viewUrl: string;
  posterUrl: string | null;
  contentType: string | null;
  aspectRatio: number;
  durationMs: number | null;
};

const props = withDefaults(defineProps<{
  panelClass?: string;
  title?: string;
  existingMedia: StoryEventMediaItem[];
  draftFiles: DraftMediaFile[];
  phoneDraftMedia: StoryEventMediaItem[];
}>(), {
  panelClass: '',
  title: 'Media'
});

const emit = defineEmits<{
  'add-computer': [];
  'add-phone': [];
  'remove-existing': [id: string];
  'remove-draft': [id: string];
  'remove-phone': [id: string];
}>();

const loadedByKey = ref<Record<string, boolean>>({});
const slideshowOpen = ref(false);
const slideshowIndex = ref(0);

function aspectForMedia(item: Pick<StoryEventMediaItem, 'aspectRatio' | 'width' | 'height'>) {
  if (typeof item.aspectRatio === 'number' && Number.isFinite(item.aspectRatio) && item.aspectRatio > 0) {
    return item.aspectRatio;
  }
  if (
    typeof item.width === 'number'
    && typeof item.height === 'number'
    && item.width > 0
    && item.height > 0
  ) {
    return item.width / item.height;
  }
  return 1;
}

const railItems = computed<RailItem[]>(() => [
  ...props.existingMedia.map((item) => ({
    key: `existing:${item.id}`,
    id: item.id,
    source: 'existing' as const,
    mediaKind: item.mediaKind,
    src: item.thumbUrl,
    viewUrl: item.originalUrl,
    posterUrl: item.thumbUrl,
    contentType: item.originalContentType,
    aspectRatio: aspectForMedia(item),
    durationMs: item.durationMs
  })),
  ...props.draftFiles.map((item) => ({
    key: `draft:${item.id}`,
    id: item.id,
    source: 'draft' as const,
    mediaKind: item.mediaKind,
    src: item.previewUrl,
    viewUrl: item.previewUrl,
    posterUrl: null,
    contentType: null,
    aspectRatio: 1,
    durationMs: null
  })),
  ...props.phoneDraftMedia.map((item) => ({
    key: `phone:${item.id}`,
    id: item.id,
    source: 'phone' as const,
    mediaKind: item.mediaKind,
    src: item.thumbUrl,
    viewUrl: item.originalUrl,
    posterUrl: item.thumbUrl,
    contentType: item.originalContentType,
    aspectRatio: aspectForMedia(item),
    durationMs: item.durationMs
  }))
]);

const mediaCount = computed(() => railItems.value.length);
const slideshowItems = computed(() => railItems.value.map((item) => ({
  id: item.key,
  url: item.viewUrl,
  posterUrl: item.posterUrl ?? undefined,
  kind: item.mediaKind,
  contentType: item.contentType,
  durationMs: item.durationMs,
  alt: props.title
})));

const masonryColumns = computed(() => {
  const columns: RailItem[][] = [[], []];
  const heights = [0, 0];

  for (const item of railItems.value) {
    const columnIndex = heights[0] <= heights[1] ? 0 : 1;
    columns[columnIndex]!.push(item);
    heights[columnIndex] += 1 / Math.max(0.72, item.aspectRatio);
  }

  return columns;
});

watch(
  () => railItems.value.map((item) => `${item.key}:${item.src}`).join('|'),
  () => {
    const keys = new Set(railItems.value.map((item) => item.key));
    loadedByKey.value = Object.fromEntries(
      Object.entries(loadedByKey.value).filter(([key]) => keys.has(key))
    );
  }
);

function markLoaded(key: string) {
  loadedByKey.value = { ...loadedByKey.value, [key]: true };
}

function isLoaded(item: RailItem) {
  return !!loadedByKey.value[item.key];
}

function removeLabel(item: RailItem) {
  if (item.source === 'existing') return 'Remove media';
  return 'Remove pending media';
}

function removeItem(item: RailItem) {
  if (item.source === 'existing') emit('remove-existing', item.id);
  else if (item.source === 'draft') emit('remove-draft', item.id);
  else emit('remove-phone', item.id);
}

function openSlideshow(item: RailItem) {
  const index = railItems.value.findIndex((candidate) => candidate.key === item.key);
  if (index === -1) return;
  slideshowIndex.value = index;
  slideshowOpen.value = true;
}

function tileStyle(item: RailItem) {
  return {
    aspectRatio: String(Math.max(0.72, item.aspectRatio))
  };
}

function durationLabel(item: RailItem) {
  return formatMediaDuration(item.durationMs);
}
</script>

<template>
  <section :class="panelClass">
    <div class="relative flex h-16 items-center justify-between gap-3 bg-default/95 px-4 sm:px-5">
      <div class="flex min-w-[8rem]" />

      <div class="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div class="inline-flex items-center gap-2 text-lg font-semibold text-default">
          <span>{{ title }}</span>
          <span class="inline-flex size-6 items-center justify-center rounded-full border border-primary/20 bg-primary/10 text-[11px] font-semibold text-primary">
            {{ mediaCount }}
          </span>
        </div>
      </div>

      <div class="flex min-w-[8rem] justify-end">
        <UPopover :content="{ side: 'bottom', align: 'end', sideOffset: 6 }">
          <UButton
            color="neutral"
            variant="outline"
            trailing-icon="i-lucide-chevron-down"
            class="app-soft-primary-action"
          >
            Add
          </UButton>
          <template #content>
            <div class="w-44 space-y-1 p-1.5">
              <button
                type="button"
                class="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-default transition-colors hover:bg-muted/20"
                @click="emit('add-phone')"
              >
                <UIcon name="i-lucide-smartphone" class="h-4 w-4 text-primary" />
                <span>From phone</span>
              </button>
              <button
                type="button"
                class="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-default transition-colors hover:bg-muted/20"
                @click="emit('add-computer')"
              >
                <UIcon name="i-lucide-computer" class="h-4 w-4 text-primary" />
                <span>From computer</span>
              </button>
            </div>
          </template>
        </UPopover>
      </div>
    </div>

    <div class="flex min-h-0 flex-1 flex-col p-4 sm:p-5">
      <div v-if="railItems.length > 0" class="min-h-0 flex-1 overflow-y-auto pr-1">
        <div class="flex items-start gap-3">
          <div
            v-for="(columnItems, columnIndex) in masonryColumns"
            :key="`story-media-column-${columnIndex}`"
            class="flex min-w-0 flex-1 flex-col gap-3"
          >
            <div v-for="item in columnItems" :key="item.key" class="group relative">
              <button
                type="button"
                class="relative block w-full overflow-hidden rounded-md border text-left"
                :class="[
                  isLoaded(item) ? 'border-default bg-default' : 'border-transparent bg-transparent'
                ]"
                :style="tileStyle(item)"
                @click="openSlideshow(item)"
              >
                <div v-if="!isLoaded(item)" class="absolute inset-0 overflow-hidden rounded-md">
                  <div class="app-skeleton app-skeleton-card h-full w-full rounded-md" />
                </div>

                <img
                  v-if="item.mediaKind === 'image' || item.source !== 'draft'"
                  :src="item.src"
                  alt=""
                  class="absolute inset-0 block h-full w-full object-cover"
                  :class="isLoaded(item) ? 'opacity-100' : 'opacity-0'"
                  loading="lazy"
                  decoding="async"
                  @load="markLoaded(item.key)"
                  @error="markLoaded(item.key)"
                >
                <video
                  v-else
                  :src="item.src"
                  class="absolute inset-0 block h-full w-full object-cover"
                  :class="isLoaded(item) ? 'opacity-100' : 'opacity-0'"
                  muted
                  playsinline
                  preload="metadata"
                  @loadedmetadata="markLoaded(item.key)"
                  @error="markLoaded(item.key)"
                />

                <div
                  v-if="item.mediaKind === 'video' && isLoaded(item)"
                  class="pointer-events-none absolute inset-0 flex items-center justify-center bg-gradient-to-t from-black/28 via-black/0 to-black/12"
                >
                  <div class="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-white shadow-lg">
                    <UIcon name="i-lucide-play" class="ml-0.5 h-5 w-5" />
                  </div>
                </div>
                <div
                  v-if="item.mediaKind === 'video' && isLoaded(item) && durationLabel(item)"
                  class="pointer-events-none absolute bottom-2 left-2 rounded-full bg-black/72 px-2 py-0.5 text-[11px] font-medium text-white"
                >
                  {{ durationLabel(item) }}
                </div>
              </button>

              <button
                type="button"
                class="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black focus:outline-none focus:ring-2 focus:ring-primary"
                :aria-label="removeLabel(item)"
                @click.stop="removeItem(item)"
              >
                <UIcon name="i-lucide-x" class="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
      <div v-else class="flex min-h-0 flex-1 items-center justify-center rounded-lg border border-dashed border-default/70 bg-default/70 text-sm text-muted">
        No media yet.
      </div>
    </div>

    <AppPhotoSlideshowModal
      v-model:open="slideshowOpen"
      v-model:index="slideshowIndex"
      :items="slideshowItems"
      title="Media viewer"
      :description="title"
    />
  </section>
</template>
