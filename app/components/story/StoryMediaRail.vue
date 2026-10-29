<script setup lang="ts">
import type { MediaKind } from '~~/lib/domain/media';
import { formatMediaDuration } from '~~/lib/domain/media';
import type { StoryEventMediaItem } from '~~/lib/domain/story';
import type { MediaUploadProgress as MediaUploadProgressState } from '~/types/mediaUpload';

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
  progress?: MediaUploadProgressState | null;
  readonly?: boolean;
}>(), {
  panelClass: '',
  title: 'Media',
  readonly: false,
  progress: null
});

const emit = defineEmits<{
  'add-computer': [];
  'add-phone': [];
  'remove-existing': [id: string];
  'remove-draft': [id: string];
  'remove-phone': [id: string];
  'reorder-existing': [ids: string[]];
  'reorder-draft': [ids: string[]];
  'reorder-phone': [ids: string[]];
  'dismiss-progress': [];
}>();

const loadedByKey = ref<Record<string, boolean>>({});
const slideshowOpen = ref(false);
const slideshowIndex = ref(0);
const addMediaPopoverOpen = ref(false);
const railViewportRef = ref<HTMLElement | null>(null);
const MEDIA_RAIL_GRID_GAP_PX = 12;
const MEDIA_RAIL_THREE_COLUMN_MIN_COUNT = 9;
const MEDIA_RAIL_TWO_COLUMN_MAX_HEIGHT_MULTIPLIER = 1.55;
const masonryColumnCount = ref<2 | 3>(2);
const dragState = ref<{
  key: string;
  source: RailItem['source'];
  overKey: string | null;
  after: boolean;
} | null>(null);
let railMeasureRaf: number | null = null;
let railResizeObserver: ResizeObserver | null = null;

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

function buildMasonryColumns(items: RailItem[], columnCount: number) {
  const columns: RailItem[][] = Array.from({ length: columnCount }, () => []);
  const columnHeights = Array.from({ length: columnCount }, () => 0);

  items.forEach((item) => {
    const nextColumn = columnHeights.reduce(
      (shortestIndex, height, index) => (height < columnHeights[shortestIndex]! ? index : shortestIndex),
      0
    );
    columns[nextColumn]!.push(item);
    columnHeights[nextColumn] += 1 / Math.max(0.72, item.aspectRatio);
  });

  return columns;
}

const masonryColumns = computed(() => (
  buildMasonryColumns(railItems.value, masonryColumnCount.value)
));

function estimateMasonryHeight(width: number, columnCount: number) {
  if (!railItems.value.length) return 0;

  const columnWidth = (width - MEDIA_RAIL_GRID_GAP_PX * (columnCount - 1)) / columnCount;
  const estimatedHeights = Array.from({ length: columnCount }, () => 0);

  railItems.value.forEach((item) => {
    const nextColumn = estimatedHeights.reduce(
      (shortestIndex, height, index) => (height < estimatedHeights[shortestIndex]! ? index : shortestIndex),
      0
    );
    const itemHeight = columnWidth / Math.max(0.72, item.aspectRatio);
    if (estimatedHeights[nextColumn]! > 0) estimatedHeights[nextColumn] += MEDIA_RAIL_GRID_GAP_PX;
    estimatedHeights[nextColumn] += itemHeight;
  });

  return Math.max(...estimatedHeights);
}

function measureMasonryColumns() {
  const viewport = railViewportRef.value;
  if (!viewport || railItems.value.length === 0) {
    masonryColumnCount.value = 2;
    return;
  }

  const width = viewport.clientWidth;
  const height = viewport.clientHeight;
  if (width <= 0 || height <= 0) return;

  const twoColumnHeight = estimateMasonryHeight(width, 2);
  const shouldUseThreeColumns = railItems.value.length >= MEDIA_RAIL_THREE_COLUMN_MIN_COUNT
    && twoColumnHeight > height * MEDIA_RAIL_TWO_COLUMN_MAX_HEIGHT_MULTIPLIER;

  masonryColumnCount.value = shouldUseThreeColumns ? 3 : 2;
}

function scheduleMasonryMeasure() {
  if (!import.meta.client) return;
  if (railMeasureRaf != null) {
    window.cancelAnimationFrame(railMeasureRaf);
  }
  railMeasureRaf = window.requestAnimationFrame(() => {
    railMeasureRaf = null;
    measureMasonryColumns();
  });
}

function observeRailViewport(viewport: HTMLElement | null) {
  if (railResizeObserver) {
    railResizeObserver.disconnect();
    railResizeObserver = null;
  }
  if (!import.meta.client || !viewport || typeof ResizeObserver === 'undefined') {
    scheduleMasonryMeasure();
    return;
  }
  railResizeObserver = new ResizeObserver(() => scheduleMasonryMeasure());
  railResizeObserver.observe(viewport);
  scheduleMasonryMeasure();
}

watch(
  () => railItems.value.map((item) => `${item.key}:${item.src}`).join('|'),
  () => {
    const keys = new Set(railItems.value.map((item) => item.key));
    loadedByKey.value = Object.fromEntries(
      Object.entries(loadedByKey.value).filter(([key]) => keys.has(key))
    );
    scheduleMasonryMeasure();
  }
);

watch(railViewportRef, observeRailViewport, { flush: 'post' });

onMounted(() => scheduleMasonryMeasure());

onBeforeUnmount(() => {
  if (railMeasureRaf != null) {
    window.cancelAnimationFrame(railMeasureRaf);
    railMeasureRaf = null;
  }
  if (railResizeObserver) {
    railResizeObserver.disconnect();
    railResizeObserver = null;
  }
});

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
  if (props.readonly) return;
  if (item.source === 'existing') emit('remove-existing', item.id);
  else if (item.source === 'draft') emit('remove-draft', item.id);
  else emit('remove-phone', item.id);
}

function openSlideshow(item: RailItem) {
  if (dragState.value) return;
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

function orderedIdsForSource(source: RailItem['source']) {
  return railItems.value
    .filter((item) => item.source === source)
    .map((item) => item.id);
}

function emitReorder(source: RailItem['source'], ids: string[]) {
  if (source === 'existing') emit('reorder-existing', ids);
  else if (source === 'draft') emit('reorder-draft', ids);
  else emit('reorder-phone', ids);
}

function startMediaDrag(item: RailItem, event: DragEvent) {
  if (props.readonly) return;
  dragState.value = {
    key: item.key,
    source: item.source,
    overKey: item.key,
    after: false
  };
  event.dataTransfer?.setData('text/plain', item.key);
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
}

function updateMediaDragTarget(item: RailItem, event: DragEvent) {
  if (props.readonly) return;
  const current = dragState.value;
  if (!current || current.source !== item.source) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';

  const after = mediaDropAfterFromEvent(event);
  dragState.value = { ...current, overKey: item.key, after };
  autoScrollMediaRail(event);
}

function mediaDropAfterFromEvent(event: DragEvent) {
  const target = event.currentTarget as HTMLElement | null;
  const rect = target?.getBoundingClientRect();
  return rect ? event.clientX > rect.left + rect.width / 2 : false;
}

function dropMediaItem(item: RailItem, event: DragEvent) {
  if (props.readonly) return;
  const current = dragState.value;
  if (!current || current.source !== item.source) return;
  event.preventDefault();
  const sourceItems = railItems.value.filter((candidate) => candidate.source === current.source);
  const fromIndex = sourceItems.findIndex((candidate) => candidate.key === current.key);
  const targetIndex = sourceItems.findIndex((candidate) => candidate.key === item.key);
  if (fromIndex === -1 || targetIndex === -1) {
    dragState.value = null;
    return;
  }

  const next = [...sourceItems];
  const [moved] = next.splice(fromIndex, 1);
  if (!moved) {
    dragState.value = null;
    return;
  }
  const after = mediaDropAfterFromEvent(event);
  let insertIndex = targetIndex + (after ? 1 : 0);
  if (fromIndex < insertIndex) insertIndex -= 1;
  next.splice(Math.max(0, Math.min(next.length, insertIndex)), 0, moved);

  const nextIds = next.map((candidate) => candidate.id);
  if (nextIds.join('|') !== orderedIdsForSource(current.source).join('|')) {
    emitReorder(current.source, nextIds);
  }
  dragState.value = null;
}

function endMediaDrag() {
  dragState.value = null;
}

function dragIndicatorPosition(item: RailItem) {
  const current = dragState.value;
  if (!current || current.source !== item.source || current.overKey == null) return null;
  if (current.overKey === current.key) return null;

  const sourceItems = railItems.value.filter((candidate) => candidate.source === current.source);
  const fromIndex = sourceItems.findIndex((candidate) => candidate.key === current.key);
  const targetIndex = sourceItems.findIndex((candidate) => candidate.key === current.overKey);
  if (fromIndex === -1 || targetIndex === -1) return null;

  return current.overKey === item.key ? (current.after ? 'right-0' : 'left-0') : null;
}

function autoScrollMediaRail(event: DragEvent) {
  const viewport = railViewportRef.value;
  if (!viewport) return;
  const rect = viewport.getBoundingClientRect();
  const edge = 72;
  const distanceTop = event.clientY - rect.top;
  const distanceBottom = rect.bottom - event.clientY;
  if (distanceTop < edge) {
    viewport.scrollTop -= Math.max(3, Math.round((edge - distanceTop) / 4));
  } else if (distanceBottom < edge) {
    viewport.scrollTop += Math.max(3, Math.round((edge - distanceBottom) / 4));
  }
}

function chooseMediaSource(source: 'phone' | 'computer') {
  addMediaPopoverOpen.value = false;
  queueMicrotask(() => {
    if (source === 'phone') emit('add-phone');
    else emit('add-computer');
  });
}

function handleRailDragOver(event: DragEvent) {
  if (props.readonly) return;
  if (!dragState.value) return;
  event.preventDefault();
  autoScrollMediaRail(event);
}
</script>

<template>
  <section :class="panelClass">
    <div class="relative flex h-16 items-center justify-between gap-3 bg-default/95 px-4 sm:px-5">
      <div class="flex min-w-32" />

      <div class="pointer-events-none absolute inset-0 flex items-center justify-center">
        <h3 class="inline-flex items-center gap-2 text-base font-semibold text-highlighted">
          <span>{{ title }}</span>
          <span class="inline-flex size-6 items-center justify-center rounded-full border border-primary/20 bg-primary/10 font-display text-caption font-semibold text-primary">
            {{ mediaCount }}
          </span>
        </h3>
      </div>

      <div class="flex min-w-32 justify-end">
        <UPopover v-if="!props.readonly" v-model:open="addMediaPopoverOpen" :content="{ side: 'bottom', align: 'end', sideOffset: 6 }">
          <AppButton
            trailing-icon="i-lucide-chevron-down"
          >
            Add
          </AppButton>
          <template #content>
            <div class="w-44 space-y-1 p-1.5">
              <button
                type="button"
                class="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-default transition-colors hover:bg-muted/20"
                @click="chooseMediaSource('phone')"
              >
                <UIcon name="i-lucide-smartphone" class="h-4 w-4 text-primary" />
                <span>From phone</span>
              </button>
              <button
                type="button"
                class="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-default transition-colors hover:bg-muted/20"
                @click="chooseMediaSource('computer')"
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
      <div v-if="progress" class="mx-auto mb-4 w-fit min-w-[min(18rem,100%)] max-w-full rounded-md border border-default bg-default/90 p-3">
        <MediaUploadProgress :progress="progress">
          <template #actions>
            <UButton
              v-if="progress.stage === 'failed'"
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-lucide-x"
              aria-label="Dismiss upload notice"
              @click="emit('dismiss-progress')"
            />
          </template>
        </MediaUploadProgress>
      </div>
      <div
        v-if="railItems.length > 0"
        ref="railViewportRef"
        class="min-h-0 flex-1 overflow-y-auto pr-1"
        @dragover="handleRailDragOver"
      >
        <div class="flex items-start gap-3">
          <div
            v-for="(columnItems, columnIndex) in masonryColumns"
            :key="`story-media-column-${columnIndex}`"
            class="flex min-w-0 flex-1 flex-col gap-3"
          >
            <div
              v-for="item in columnItems"
              :key="item.key"
              :draggable="!props.readonly"
              class="group relative"
              :class="[
                props.readonly ? 'cursor-zoom-in' : 'cursor-grab active:cursor-grabbing',
                dragState?.key === item.key ? 'opacity-55' : ''
              ]"
              @dragstart="startMediaDrag(item, $event)"
              @dragover="updateMediaDragTarget(item, $event)"
              @drop="dropMediaItem(item, $event)"
              @dragend="endMediaDrag"
            >
              <div
                v-if="dragIndicatorPosition(item)"
                class="pointer-events-none absolute inset-y-0 z-30 w-1 rounded-full bg-primary shadow-sm"
                :class="dragIndicatorPosition(item)"
              />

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
                  draggable="false"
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
                  draggable="false"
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
                  class="pointer-events-none absolute bottom-2 left-2 rounded-full bg-black/72 px-2 py-0.5 font-display text-caption font-medium text-white"
                >
                  {{ durationLabel(item) }}
                </div>
              </button>

              <div
                v-if="!props.readonly"
                aria-hidden="true"
                class="pointer-events-none absolute left-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-white opacity-0 shadow-sm transition-opacity group-hover:opacity-100"
              >
                <UIcon name="i-lucide-grip-vertical" class="h-4 w-4" />
              </div>

              <button
                v-if="!props.readonly"
                type="button"
                draggable="false"
                class="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white opacity-0 transition-opacity hover:bg-black focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-primary group-hover:opacity-100"
                :aria-label="removeLabel(item)"
                @click.stop="removeItem(item)"
              >
                <UIcon name="i-lucide-x" class="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
      <div v-else class="flex min-h-0 flex-1 items-center justify-center rounded-card border border-dashed border-default/60 bg-default/40 px-4 py-6 text-sm text-muted">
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
