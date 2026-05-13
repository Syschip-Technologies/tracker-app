<script setup lang="ts">
import { z } from 'zod';
import type { StoryEvent } from '~~/lib/domain/story';
import { storyEventCategoryMeta, type StoryEventCategory } from '~~/lib/domain/story';
import { dateKeySchema } from '~~/lib/domain/appData';
import { IMAGE_UPLOAD_ACCEPT } from '~~/app/utils/mediaClient';

type DraftMediaFile = {
  id: string;
  file: File;
  previewUrl: string;
};

const props = defineProps<{
  open: boolean;
  mode: 'create' | 'edit';
  event?: StoryEvent | null;
  defaultDate?: string | null;
  defaultDraft?: {
    title?: string;
    eventDate?: string | null;
    description?: string | null;
  } | null;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  save: [payload: {
    id?: string;
    create?: {
      title: string;
      eventDate: string;
      category: StoryEventCategory;
      colorKey: string;
      description: string | null;
    };
    patch?: {
      title?: string;
      eventDate?: string;
      category?: StoryEventCategory;
      colorKey?: string;
      description?: string | null;
    };
    addMediaFiles?: File[];
    removeMediaIds?: string[];
  }];
  delete: [id: string];
}>();

const open = computed({
  get: () => props.open,
  set: (value) => emit('update:open', value)
});
const { weekStartsOn } = useUserPreferences();

const title = ref('');
const eventDate = ref('');
const category = ref<StoryEventCategory>('none');
const description = ref<string>('');
const didAttemptSubmit = ref(false);
const error = ref<string | null>(null);
const draftFiles = ref<DraftMediaFile[]>([]);
const removeMediaIds = ref<string[]>([]);
const uploadInputEl = ref<HTMLInputElement | null>(null);
const captureInputEl = ref<HTMLInputElement | null>(null);

const categoryOptions = [
  { label: storyEventCategoryMeta.career.label, value: 'career' as const },
  { label: storyEventCategoryMeta.relationship.label, value: 'relationship' as const },
  { label: storyEventCategoryMeta.health.label, value: 'health' as const },
  { label: storyEventCategoryMeta.milestone.label, value: 'milestone' as const },
  { label: storyEventCategoryMeta.none.label, value: 'none' as const }
];

const existingMedia = computed(() => props.event?.media ?? []);
const visibleExistingMedia = computed(() => existingMedia.value.filter((item) => !mediaMarkedForRemoval(item.id)));
const mediaPreviewCount = computed(() => visibleExistingMedia.value.length + draftFiles.value.length);
const hasMediaRail = computed(() => existingMedia.value.length > 0 || draftFiles.value.length > 0);
const modalContentClass = computed(() => [
  '!p-0 overflow-hidden !ring-0 !border-0',
  hasMediaRail.value ? 'sm:max-w-[58rem]' : 'sm:max-w-[42rem]'
].join(' '));
const eventCategoryColor = (value: StoryEventCategory) => `var(--story-phase-${storyEventCategoryMeta[value].colorKey}-500)`;

const clearDraftFiles = () => {
  for (const item of draftFiles.value) {
    try { URL.revokeObjectURL(item.previewUrl); } catch { /* ignore */ }
  }
  draftFiles.value = [];
};

onBeforeUnmount(() => {
  clearDraftFiles();
});

watch(
  () => [
    props.open,
    props.mode,
    props.event?.id,
    props.defaultDate,
    props.defaultDraft?.title,
    props.defaultDraft?.eventDate,
    props.defaultDraft?.description
  ] as const,
  ([isOpen]) => {
    if (!isOpen) return;
    didAttemptSubmit.value = false;
    error.value = null;
    clearDraftFiles();
    removeMediaIds.value = [];

    if (props.mode === 'edit' && props.event) {
      title.value = props.event.title;
      eventDate.value = props.event.eventDate;
      category.value = props.event.category ?? 'none';
      description.value = props.event.description ?? '';
      return;
    }

    title.value = props.defaultDraft?.title?.trim() ?? '';
    eventDate.value = props.defaultDraft?.eventDate ?? props.defaultDate ?? '';
    category.value = 'none';
    description.value = props.defaultDraft?.description?.trim() ?? '';
  },
  { immediate: true }
);

const schema = z.object({
  title: z.string().min(1).max(120),
  eventDate: dateKeySchema
});

const titleInvalid = computed(() => didAttemptSubmit.value && title.value.trim().length === 0);
const dateInvalid = computed(() => didAttemptSubmit.value && !dateKeySchema.safeParse(eventDate.value).success);

const encodeFileId = () => globalThis.crypto?.randomUUID?.() ?? Math.random().toString(16).slice(2);

const onFilesPicked = (event: Event) => {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = '';
  if (!files.length) return;

  const next: DraftMediaFile[] = [];
  for (const file of files) {
    if (!file.type.startsWith('image/')) continue;
    const previewUrl = URL.createObjectURL(file);
    next.push({ id: encodeFileId(), file, previewUrl });
  }

  if (!next.length) return;
  draftFiles.value = [...draftFiles.value, ...next];
};

const removeDraftFile = (id: string) => {
  const idx = draftFiles.value.findIndex((item) => item.id === id);
  if (idx === -1) return;
  const [removed] = draftFiles.value.splice(idx, 1);
  if (removed) {
    try { URL.revokeObjectURL(removed.previewUrl); } catch { /* ignore */ }
  }
};

const toggleRemoveExistingMedia = (mediaId: string) => {
  const set = new Set(removeMediaIds.value);
  if (set.has(mediaId)) set.delete(mediaId);
  else set.add(mediaId);
  removeMediaIds.value = Array.from(set);
};

const mediaMarkedForRemoval = (mediaId: string) => removeMediaIds.value.includes(mediaId);

const resolveColorKey = (value: StoryEventCategory) => storyEventCategoryMeta[value].colorKey;

const handleSave = () => {
  didAttemptSubmit.value = true;
  error.value = null;

  const parsed = schema.safeParse({
    title: title.value.trim(),
    eventDate: eventDate.value
  });
  if (!parsed.success) {
    error.value = parsed.error.issues[0]?.message ?? 'Invalid values';
    return;
  }

  const payload = {
    title: parsed.data.title,
    eventDate: parsed.data.eventDate,
    category: category.value,
    colorKey: resolveColorKey(category.value),
    description: description.value.trim() ? description.value.trim() : null
  };

  const addMediaFiles = draftFiles.value.map((item) => item.file);
  const removeIds = [...removeMediaIds.value];

  if (props.mode === 'edit' && props.event) {
    emit('save', {
      id: props.event.id,
      patch: payload,
      addMediaFiles,
      removeMediaIds: removeIds
    });
  } else {
    emit('save', {
      create: payload,
      addMediaFiles,
      removeMediaIds: []
    });
  }

  emit('update:open', false);
};

const handleDelete = () => {
  if (!props.event) return;
  if (!confirm('Delete this memory?')) return;
  emit('delete', props.event.id);
  emit('update:open', false);
};
</script>

<template>
  <UModal
    v-model:open="open"
    :title="mode === 'edit' ? 'Edit Memory' : 'New Memory'"
    :description="mode === 'edit' ? 'Update memory details and media.' : 'Capture a memory with optional media.'"
    :close="false"
    :ui="{ header: 'sr-only', content: modalContentClass, body: '!p-0' }"
  >
    <template #body>
      <div class="max-h-[85vh] overflow-y-auto bg-default px-3 py-2" style="scrollbar-gutter: stable both-edges">
        <div class="p-0 pb-3" :class="hasMediaRail ? 'md:grid md:grid-cols-[minmax(0,1fr)_18rem] md:gap-3' : ''">
          <div class="min-w-0">
            <div class="border-b border-default pb-3 pt-3">
              <div class="flex items-start justify-between gap-4">
                <div>
                  <div class="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Memory</div>
                  <h3 class="mt-1 text-xl font-semibold tracking-tight text-default">{{ mode === 'edit' ? 'Edit memory' : 'New memory' }}</h3>
                  <p class="mt-1 text-sm text-muted">Capture what happened, when it happened, and the photos that belong with it.</p>
                </div>
                <UButton icon="i-lucide-x" variant="ghost" color="neutral" size="sm" @click="open = false" />
              </div>
            </div>

            <input
              ref="uploadInputEl"
              type="file"
              class="absolute pointer-events-none h-px w-px opacity-0 -z-10"
              :accept="IMAGE_UPLOAD_ACCEPT"
              multiple
              tabindex="-1"
              aria-hidden="true"
              @change="onFilesPicked"
            >
            <input
              ref="captureInputEl"
              type="file"
              class="absolute pointer-events-none h-px w-px opacity-0 -z-10"
              :accept="IMAGE_UPLOAD_ACCEPT"
              capture="environment"
              multiple
              tabindex="-1"
              aria-hidden="true"
              @change="onFilesPicked"
            >

            <div class="space-y-4 py-3">
              <div class="space-y-2">
                <label class="block text-sm font-medium text-default">Title</label>
                <UInput v-model="title" autofocus class="w-full" :ui="titleInvalid ? { base: 'ring-2 ring-error' } : undefined" />
              </div>

              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div class="space-y-2">
                  <label class="block text-sm font-medium text-default">Date</label>
                  <DatePopoverPicker
                    v-model="eventDate"
                    :week-starts-on="weekStartsOn"
                    size="md"
                    trigger-class="w-full"
                    :invalid="dateInvalid"
                    aria-label="Select date"
                  />
                </div>
                <div class="space-y-2">
                  <label class="block text-sm font-medium text-default">Category</label>
                  <USelectMenu v-model="category" :items="categoryOptions" value-key="value" label-key="label" :search-input="false" class="w-full">
                    <template #leading>
                      <span class="h-2.5 w-2.5 rounded-full" :style="{ backgroundColor: eventCategoryColor(category) }" />
                    </template>
                    <template #item-leading="{ item }">
                      <span class="h-2.5 w-2.5 rounded-full" :style="{ backgroundColor: eventCategoryColor(item.value) }" />
                    </template>
                  </USelectMenu>
                </div>
              </div>

              <div class="space-y-2">
                <label class="block text-sm font-medium text-default">Description</label>
                <UTextarea v-model="description" :rows="7" autoresize class="w-full" placeholder="Add context, detail, or the part you want to remember." />
              </div>

              <div class="rounded-xl bg-muted/20 p-3">
                <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div class="text-sm font-medium text-default">Photos</div>
                    <div class="text-xs text-muted">{{ mode === 'create' ? 'Photos upload after the memory is created.' : 'Add new photos or remove existing ones.' }}</div>
                  </div>
                  <div class="flex flex-wrap gap-2">
                    <UButton size="sm" color="neutral" variant="outline" icon="i-lucide-upload" class="app-soft-primary-action" @click="uploadInputEl?.click()">
                      Upload photos
                    </UButton>
                    <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-camera" @click="captureInputEl?.click()">
                      Take photo
                    </UButton>
                  </div>
                </div>
              </div>

              <UAlert v-if="error" color="error" variant="soft" :title="error" />
            </div>
          </div>

          <aside v-if="hasMediaRail" class="pt-0">
            <div class="space-y-3 rounded-xl bg-muted/15 p-3 md:sticky md:top-0">
              <div class="flex items-center justify-between">
                <div class="text-sm font-medium text-default">Photos</div>
                <div class="text-xs text-muted">{{ mediaPreviewCount }}</div>
              </div>

              <div class="grid grid-cols-2 gap-2">
                <div v-for="item in existingMedia" :key="item.id" class="group relative">
                  <div class="aspect-square overflow-hidden rounded-lg bg-muted/20" :class="mediaMarkedForRemoval(item.id) ? 'opacity-35 grayscale' : ''">
                    <img :src="item.thumbUrl" alt="" class="h-full w-full object-cover" loading="lazy" decoding="async">
                  </div>
                  <button
                    type="button"
                    class="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black"
                    :aria-label="mediaMarkedForRemoval(item.id) ? 'Restore photo' : 'Remove photo'"
                    @click="toggleRemoveExistingMedia(item.id)"
                  >
                    <UIcon :name="mediaMarkedForRemoval(item.id) ? 'i-lucide-undo-2' : 'i-lucide-x'" class="h-3.5 w-3.5" />
                  </button>
                </div>

                <div v-for="item in draftFiles" :key="item.id" class="group relative">
                  <div class="aspect-square overflow-hidden rounded-lg bg-muted/20 ring-1 ring-primary/25">
                    <img :src="item.previewUrl" alt="" class="h-full w-full object-cover" loading="lazy" decoding="async">
                  </div>
                  <button
                    type="button"
                    class="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black"
                    aria-label="Remove pending photo"
                    @click="removeDraftFile(item.id)"
                  >
                    <UIcon name="i-lucide-x" class="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </div>

        <div class="flex items-center justify-between border-t border-default bg-default py-3">
          <UButton v-if="mode === 'edit'" color="error" variant="ghost" @click="handleDelete">Delete</UButton>
          <div v-else />
          <div class="flex items-center gap-2">
            <UButton variant="ghost" color="neutral" @click="open = false">Cancel</UButton>
            <UButton color="neutral" variant="outline" class="app-soft-primary-action" @click="handleSave">
              {{ mode === 'edit' ? 'Save' : 'Create' }}
            </UButton>
          </div>
        </div>
      </div>
    </template>
  </UModal>
</template>
