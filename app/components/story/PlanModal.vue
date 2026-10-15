<script setup lang="ts">
import { z } from 'zod';
import type { StoryPlan } from '~~/lib/domain/story';
import { dateKeySchema } from '~~/lib/domain/appData';

const props = defineProps<{
  open: boolean;
  mode: 'create' | 'edit';
  plan?: StoryPlan | null;
  defaultDate?: string | null;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  save: [payload: { id?: string; create?: { title: string; targetDate: string | null; status: 'planned' | 'done' | 'dropped'; colorKey: string; description: string | null }; patch?: { title?: string; targetDate?: string | null; status?: 'planned' | 'done' | 'dropped'; colorKey?: string; description?: string | null } }];
  delete: [id: string];
}>();

const open = computed({
  get: () => props.open,
  set: (value) => emit('update:open', value)
});
const { weekStartsOn } = useUserPreferences();

const title = ref('');
const targetDate = ref<string>('');
const status = ref<'planned' | 'done' | 'dropped'>('planned');
const colorKey = ref('violet');
const description = ref<string>('');
const didAttemptSubmit = ref(false);
const error = ref<string | null>(null);

const categoryOptions = [
  { label: 'Work', value: 'blue' },
  { label: 'Relationships', value: 'rose' },
  { label: 'Health', value: 'emerald' },
  { label: 'Home', value: 'amber' },
  { label: 'Learning', value: 'violet' }
];

const statusOptions = [
  { label: 'Planned', value: 'planned' },
  { label: 'Done', value: 'done' },
  { label: 'Dropped', value: 'dropped' }
];

watch(
  () => [props.open, props.mode, props.plan?.id] as const,
  ([isOpen]) => {
    if (!isOpen) return;
    didAttemptSubmit.value = false;
    error.value = null;

    if (props.mode === 'edit' && props.plan) {
      title.value = props.plan.title;
      targetDate.value = props.plan.targetDate ?? '';
      status.value = props.plan.status;
      colorKey.value = props.plan.colorKey || 'violet';
      description.value = props.plan.description ?? '';
      return;
    }

    title.value = '';
    targetDate.value = props.defaultDate ?? '';
    status.value = 'planned';
    colorKey.value = 'violet';
    description.value = '';
  },
  { immediate: true }
);

const schema = z.object({
  title: z.string().min(1).max(120),
  targetDate: dateKeySchema.nullable()
});

const titleInvalid = computed(() => didAttemptSubmit.value && title.value.trim().length === 0);
const dateInvalid = computed(() => {
  if (!didAttemptSubmit.value) return false;
  if (!targetDate.value) return false;
  return !dateKeySchema.safeParse(targetDate.value).success;
});

const handleSave = () => {
  didAttemptSubmit.value = true;
  error.value = null;

  const parsed = schema.safeParse({
    title: title.value.trim(),
    targetDate: targetDate.value ? targetDate.value : null
  });
  if (!parsed.success) {
    error.value = parsed.error.issues[0]?.message ?? 'Invalid values';
    return;
  }

  const payload = {
    title: parsed.data.title,
    targetDate: parsed.data.targetDate,
    status: status.value,
    colorKey: colorKey.value,
    description: description.value.trim() ? description.value.trim() : null
  };

  if (props.mode === 'edit' && props.plan) {
    emit('save', { id: props.plan.id, patch: payload });
  } else {
    emit('save', { create: payload });
  }

  emit('update:open', false);
};

const handleDelete = () => {
  if (!props.plan) return;
  if (!confirm('Delete this plan?')) return;
  emit('delete', props.plan.id);
  emit('update:open', false);
};
</script>

<template>
  <UModal
    v-model:open="open"
    :title="mode === 'edit' ? 'Edit plan' : 'New plan'"
    :description="mode === 'edit' ? 'Update the target date, status, category, and notes for this plan.' : 'Create a new plan with an optional target date, status, category, and notes.'"
    :ui="{ content: 'app-modal-content w-[calc(100vw-2rem)] max-w-xl' }"
  >
    <template #content>
      <UCard class="w-full max-w-xl" :ui="{ root: 'app-modal-card' }">
        <template #header>
          <div class="flex items-center justify-between">
            <h3 class="text-base font-semibold text-highlighted">{{ mode === 'edit' ? 'Edit plan' : 'New plan' }}</h3>
            <UButton icon="i-lucide-x" variant="ghost" color="error" class="web-close-x" aria-label="Close plan editor" @click="open = false" />
          </div>
        </template>

        <div class="space-y-4">
          <div class="space-y-2">
            <label for="plan-title-input" class="block text-sm font-medium text-highlighted">Title</label>
            <UInput id="plan-title-input" v-model="title" :ui="titleInvalid ? { base: 'ring-2 ring-error' } : undefined" />
          </div>

          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div class="space-y-2">
              <div class="text-sm font-medium text-highlighted">Target date</div>
              <DatePopoverPicker
                v-model="targetDate"
                :week-starts-on="weekStartsOn"
                size="md"
                trigger-class="w-full"
                :invalid="dateInvalid"
                aria-label="Select target date"
              />
              <div class="text-note text-muted">Optional — anchors the plan on the canvas.</div>
            </div>
            <div class="space-y-2">
              <label for="plan-status-select" class="block text-sm font-medium text-highlighted">Status</label>
              <USelect id="plan-status-select" v-model="status" :items="statusOptions" value-key="value" label-key="label" class="w-fit min-w-0" />
            </div>
          </div>

          <div class="space-y-2">
            <label for="plan-category-select" class="block text-sm font-medium text-highlighted">Category</label>
            <USelect id="plan-category-select" v-model="colorKey" :items="categoryOptions" value-key="value" label-key="label" class="w-fit min-w-0" />
          </div>

          <div class="space-y-2">
            <label for="plan-description-input" class="block text-sm font-medium text-highlighted">Description</label>
            <UTextarea id="plan-description-input" v-model="description" :rows="4" placeholder="Optional" />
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
              <AppButton tone="secondary" @click="open = false">Cancel</AppButton>
              <AppButton @click="handleSave">
                {{ mode === 'edit' ? 'Save' : 'Create' }}
              </AppButton>
            </div>
          </div>
        </template>
      </UCard>
    </template>
  </UModal>
</template>
