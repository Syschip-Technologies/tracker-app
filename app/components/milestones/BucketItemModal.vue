<script setup lang="ts">
import { z } from 'zod';
import type { MilestoneBucketItem } from '~~/lib/domain/milestones';
import { dateKeySchema } from '~~/lib/domain/appData';

const props = defineProps<{
  open: boolean;
  mode: 'create' | 'edit';
  item?: MilestoneBucketItem | null;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  save: [payload: { id?: string; create?: { title: string; targetDate: string | null; status: 'planned' | 'done' | 'dropped'; description: string | null }; patch?: { title?: string; targetDate?: string | null; status?: 'planned' | 'done' | 'dropped'; description?: string | null } }];
  delete: [id: string];
}>();

const open = computed({
  get: () => props.open,
  set: (value) => emit('update:open', value)
});

const title = ref('');
const targetDate = ref<string>('');
const status = ref<'planned' | 'done' | 'dropped'>('planned');
const description = ref<string>('');
const didAttemptSubmit = ref(false);
const error = ref<string | null>(null);

const statusOptions = [
  { label: 'Planned', value: 'planned' },
  { label: 'Done', value: 'done' },
  { label: 'Dropped', value: 'dropped' }
];

watch(
  () => [props.open, props.mode, props.item?.id] as const,
  ([isOpen]) => {
    if (!isOpen) return;
    didAttemptSubmit.value = false;
    error.value = null;

    if (props.mode === 'edit' && props.item) {
      title.value = props.item.title;
      targetDate.value = props.item.targetDate ?? '';
      status.value = props.item.status;
      description.value = props.item.description ?? '';
      return;
    }

    title.value = '';
    targetDate.value = '';
    status.value = 'planned';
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
    description: description.value.trim() ? description.value.trim() : null
  };

  if (props.mode === 'edit' && props.item) {
    emit('save', { id: props.item.id, patch: payload });
  } else {
    emit('save', { create: payload });
  }

  emit('update:open', false);
};

const handleDelete = () => {
  if (!props.item) return;
  if (!confirm('Delete this bucket item?')) return;
  emit('delete', props.item.id);
  emit('update:open', false);
};
</script>

<template>
  <UModal v-model:open="open">
    <template #content>
      <UCard class="w-full max-w-xl">
        <template #header>
          <div class="flex items-center justify-between">
            <h3 class="text-base font-semibold tracking-tight">{{ mode === 'edit' ? 'Edit Bucket Item' : 'New Bucket Item' }}</h3>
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
              <div class="text-sm font-medium text-default">Target date</div>
              <UInput v-model="targetDate" type="date" :ui="dateInvalid ? { base: 'ring-2 ring-error' } : undefined" />
              <div class="text-xs text-muted">Optional — anchors the item on the canvas.</div>
            </div>
            <div class="space-y-2">
              <div class="text-sm font-medium text-default">Status</div>
              <USelect v-model="status" :items="statusOptions" value-key="value" label-key="label" class="w-fit min-w-0" />
            </div>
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
              <UButton variant="ghost" color="neutral" @click="open = false">Cancel</UButton>
              <UButton color="primary" variant="solid" @click="handleSave">
                {{ mode === 'edit' ? 'Save' : 'Create' }}
              </UButton>
            </div>
          </div>
        </template>
      </UCard>
    </template>
  </UModal>
</template>

