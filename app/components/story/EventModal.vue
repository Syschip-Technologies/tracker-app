<script setup lang="ts">
import { z } from 'zod';
import type { StoryEvent, StoryPhase } from '~~/lib/domain/story';
import { dateKeySchema } from '~~/lib/domain/appData';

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
  save: [payload: { id?: string; create?: { title: string; eventDate: string; colorKey: string; description: string | null; phaseId: string | null }; patch?: { title?: string; eventDate?: string; colorKey?: string; description?: string | null; phaseId?: string | null } }];
  delete: [id: string];
}>();

const open = computed({
  get: () => props.open,
  set: (value) => emit('update:open', value)
});
const { weekStartsOn } = useUserPreferences();

const title = ref('');
const eventDate = ref('');
const colorKey = ref('violet');
const description = ref<string>('');
const phaseId = ref<string | null>(null);
const didAttemptSubmit = ref(false);
const error = ref<string | null>(null);

const categoryOptions = [
  { label: 'Work', value: 'blue' },
  { label: 'Relationships', value: 'rose' },
  { label: 'Health', value: 'emerald' },
  { label: 'Home', value: 'amber' },
  { label: 'Learning', value: 'violet' }
];

const phaseOptions = computed(() => {
  const items = (props.phases || []).map((p) => ({ label: p.title, value: p.id }));
  return [{ label: 'None', value: null as any }, ...items];
});

watch(
  () => [props.open, props.mode, props.event?.id, props.defaultDate, props.defaultDraft?.title, props.defaultDraft?.eventDate, props.defaultDraft?.description] as const,
  ([isOpen]) => {
    if (!isOpen) return;
    didAttemptSubmit.value = false;
    error.value = null;

    if (props.mode === 'edit' && props.event) {
      title.value = props.event.title;
      eventDate.value = props.event.eventDate;
      colorKey.value = props.event.colorKey || 'violet';
      description.value = props.event.description ?? '';
      phaseId.value = props.event.phaseId ?? null;
      return;
    }

    title.value = props.defaultDraft?.title?.trim() ?? '';
    eventDate.value = props.defaultDraft?.eventDate ?? props.defaultDate ?? '';
    colorKey.value = 'violet';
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
    colorKey: colorKey.value,
    description: description.value.trim() ? description.value.trim() : null,
    phaseId: phaseId.value ?? null
  };

  if (props.mode === 'edit' && props.event) {
    emit('save', { id: props.event.id, patch: payload });
  } else {
    emit('save', { create: payload });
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
    :description="mode === 'edit' ? 'Update the date, category, phase, and notes for this memory.' : 'Capture a new memory with a date, category, optional phase, and notes.'"
    :ui="{ content: 'app-modal-content w-[calc(100vw-2rem)] max-w-xl' }"
  >
    <template #content>
      <UCard class="w-full max-w-xl" :ui="{ root: 'app-modal-card' }">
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
              <USelect v-model="colorKey" :items="categoryOptions" value-key="value" label-key="label" class="w-fit min-w-0" />
            </div>
          </div>

          <div class="space-y-2">
            <div class="text-sm font-medium text-default">Phase (optional)</div>
            <USelect v-model="phaseId" :items="phaseOptions" value-key="value" label-key="label" class="w-fit min-w-0" />
          </div>

          <div class="space-y-2">
            <div class="text-sm font-medium text-default">Description</div>
            <UTextarea v-model="description" :rows="4" placeholder="Optional" />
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
              <UButton variant="outline" color="neutral" class="app-soft-secondary-action" @click="open = false">Cancel</UButton>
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
