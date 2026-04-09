<script setup lang="ts">
import { z } from 'zod';
import type { StoryEvent, StoryPhase } from '~~/lib/domain/story';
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
  phases: StoryPhase[];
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
      phaseId: string | null;
    };
    patch?: {
      title?: string;
      eventDate?: string;
      category?: StoryEventCategory;
      colorKey?: string;
      description?: string | null;
      phaseId?: string | null;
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
const phaseId = ref<string | null>(null);
const didAttemptSubmit = ref(false);
const error = ref<string | null>(null);
const draftFiles = ref<DraftMediaFile[]>([]);
const removeMediaIds = ref<string[]>([]);
const fileInputEl = ref<HTMLInputElement | null>(null);

const categoryOptions = [
  { label: storyEventCategoryMeta.career.label, value: 'career' as const },
  { label: storyEventCategoryMeta.relationship.label, value: 'relationship' as const },
  { label: storyEventCategoryMeta.health.label, value: 'health' as const },
  { label: storyEventCategoryMeta.milestone.label, value: 'milestone' as const },
  { label: storyEventCategoryMeta.none.label, value: 'none' as const }
];

const phaseOptions = computed(() => {
  const items = (props.phases || []).map((p) => ({ label: p.title, value: p.id }));
  return [{ label: 'None', value: null as any }, ...items];
});

const existingMedia = computed(() => props.event?.media ?? []);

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
      phaseId.value = props.event.phaseId ?? null;
      return;
    }

    title.value = props.defaultDraft?.title?.trim() ?? '';
    eventDate.value = props.defaultDraft?.eventDate ?? props.defaultDate ?? '';
    category.value = 'none';
    description.value = props.defaultDraft?.description?.trim() ?? '';
    phaseId.value = null;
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
    description: description.value.trim() ? description.value.trim() : null,
    phaseId: phaseId.value ?? null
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
  >
    <template #content>
      <UCard class="w-full max-w-2xl">
        <template #header>
          <div class="flex items-center justify-between">
            <h3 class="text-base font-semibold tracking-tight">{{ mode === 'edit' ? 'Edit Memory' : 'New Memory' }}</h3>
            <UButton icon="i-lucide-x" variant="ghost" color="neutral" size="sm" @click="open = false" />
          </div>
        </template>

        <div class="space-y-4">
          <div class="space-y-2">
            <div class="text-sm font-medium text-default">Title</div>
            <UInput v-model="title" :ui="titleInvalid ? { base: 'ring-2 ring-error' } : undefined" />
          </div>

          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div class="space-y-2">
              <div class="text-sm font-medium text-default">Date</div>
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
              <div class="text-sm font-medium text-default">Category</div>
              <USelect v-model="category" :items="categoryOptions" value-key="value" label-key="label" class="w-full" />
            </div>
          </div>

          <div class="space-y-2">
            <div class="text-sm font-medium text-default">Phase (optional)</div>
            <USelect v-model="phaseId" :items="phaseOptions" value-key="value" label-key="label" class="w-full" />
          </div>

          <div class="space-y-2">
            <div class="text-sm font-medium text-default">Description</div>
            <UTextarea v-model="description" :rows="4" placeholder="Optional" />
          </div>

          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div class="text-sm font-medium text-default">Photos</div>
              <UButton
                size="xs"
                color="neutral"
                variant="outline"
                icon="i-lucide-camera"
                class="app-soft-primary-action"
                @click="fileInputEl?.click()"
              >
                Add / Capture
              </UButton>
            </div>
            <input
              ref="fileInputEl"
              type="file"
              class="hidden"
              :accept="IMAGE_UPLOAD_ACCEPT"
              capture="environment"
              multiple
              @change="onFilesPicked"
            >

            <div v-if="mode === 'create'" class="text-xs text-muted">
              New photos are uploaded after this memory is created.
            </div>

            <div v-if="existingMedia.length || draftFiles.length" class="grid grid-cols-3 gap-2 sm:grid-cols-4">
              <div
                v-for="item in existingMedia"
                :key="item.id"
                class="relative overflow-hidden rounded-md border border-default"
                :class="mediaMarkedForRemoval(item.id) ? 'opacity-40' : ''"
              >
                <img
                  :src="item.thumbUrl"
                  alt=""
                  class="h-20 w-full object-cover"
                >
                <button
                  type="button"
                  class="absolute right-1 top-1 rounded-full bg-default/90 p-1 text-xs"
                  :aria-label="mediaMarkedForRemoval(item.id) ? 'Restore photo' : 'Remove photo'"
                  @click="toggleRemoveExistingMedia(item.id)"
                >
                  <UIcon :name="mediaMarkedForRemoval(item.id) ? 'i-lucide-undo-2' : 'i-lucide-trash-2'" class="h-3.5 w-3.5" />
                </button>
              </div>

              <div
                v-for="item in draftFiles"
                :key="item.id"
                class="relative overflow-hidden rounded-md border border-primary/30"
              >
                <img
                  :src="item.previewUrl"
                  alt=""
                  class="h-20 w-full object-cover"
                >
                <button
                  type="button"
                  class="absolute right-1 top-1 rounded-full bg-default/90 p-1 text-xs"
                  aria-label="Remove pending photo"
                  @click="removeDraftFile(item.id)"
                >
                  <UIcon name="i-lucide-x" class="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          <UAlert v-if="error" color="error" variant="soft" :title="error" />
        </div>

        <template #footer>
          <div class="flex items-center justify-between">
            <UButton
              v-if="mode === 'edit'"
              color="error"
              variant="ghost"
              @click="handleDelete"
            >
              Delete
            </UButton>
            <div v-else />
            <div class="flex items-center gap-2">
              <UButton variant="ghost" color="neutral" @click="open = false">Cancel</UButton>
              <UButton color="neutral" variant="outline" class="app-soft-primary-action" @click="handleSave">
                {{ mode === 'edit' ? 'Save' : 'Create' }}
              </UButton>
            </div>
          </div>
        </template>
      </UCard>
    </template>
  </UModal>
</template>
