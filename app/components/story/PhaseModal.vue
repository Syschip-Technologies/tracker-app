<script setup lang="ts">
import { useTodayKeyState } from '~/composables/useTodayState';
import { z } from 'zod';
import type { StoryPhase } from '~~/lib/domain/story';
import { dateKeySchema } from '~~/lib/domain/appData';

const props = defineProps<{
  open: boolean;
  mode: 'create' | 'edit';
  phase?: StoryPhase | null;
  defaultStartDate?: string | null;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  save: [payload: { id?: string; create?: { title: string; startDate: string; endDate: string | null; colorKey: string; description: string | null }; patch?: { title?: string; startDate?: string; endDate?: string | null; colorKey?: string; description?: string | null } }];
  delete: [id: string];
}>();

const open = computed({
  get: () => props.open,
  set: (value) => emit('update:open', value)
});
const { weekStartsOn } = useUserPreferences();

const title = ref('');
const startDate = ref('');
const endDate = ref<string>('');
const isOngoing = ref(false);
const colorKey = ref('violet');
const description = ref<string>('');
const didAttemptSubmit = ref(false);
const error = ref<string | null>(null);
const todayDateKey = useTodayKeyState();

const categoryOptions = [
  { label: 'Work', value: 'blue' },
  { label: 'Relationships', value: 'rose' },
  { label: 'Health', value: 'emerald' },
  { label: 'Home', value: 'amber' },
  { label: 'Learning', value: 'violet' }
];

const dateKeyToUTC = (key: string) => {
  const [yStr = '0', mStr = '1', dStr = '1'] = key.split('-');
  const y = Number.parseInt(yStr, 10);
  const m = Number.parseInt(mStr, 10);
  const d = Number.parseInt(dStr, 10);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
};
const utcDateToKey = (dt: Date) => {
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};
const addYearsToKey = (key: string, years: number) => {
  const base = dateKeyToUTC(key);
  const next = new Date(base.getTime());
  next.setUTCFullYear(next.getUTCFullYear() + years);
  return utcDateToKey(next);
};
const shouldDefaultOngoing = (startKey: string) => {
  const today = todayDateKey.value;
  if (!startKey || startKey > today) return false;
  const msPerDay = 86400000;
  const deltaDays = Math.floor((dateKeyToUTC(today).getTime() - dateKeyToUTC(startKey).getTime()) / msPerDay);
  return deltaDays >= 0 && deltaDays < 365;
};

watch(
  () => [props.open, props.mode, props.phase?.id] as const,
  ([isOpen]) => {
    if (!isOpen) return;
    didAttemptSubmit.value = false;
    error.value = null;

    if (props.mode === 'edit' && props.phase) {
      title.value = props.phase.title;
      startDate.value = props.phase.startDate;
      endDate.value = props.phase.endDate ?? '';
      isOngoing.value = !props.phase.endDate;
      colorKey.value = props.phase.colorKey || 'violet';
      description.value = props.phase.description ?? '';
    } else {
      title.value = '';
      startDate.value = props.defaultStartDate ?? '';
      isOngoing.value = !!startDate.value && shouldDefaultOngoing(startDate.value);
      endDate.value = isOngoing.value || !startDate.value ? '' : addYearsToKey(startDate.value, 1);
      colorKey.value = 'violet';
      description.value = '';
    }
  },
  { immediate: true }
);

const schema = z.object({
  title: z.string().min(1).max(120),
  startDate: dateKeySchema,
  endDate: dateKeySchema.nullable()
}).refine((data) => {
  if (!data.endDate) return true;
  return data.endDate >= data.startDate;
}, { message: 'End date must be on/after start date' });

const titleInvalid = computed(() => didAttemptSubmit.value && title.value.trim().length === 0);
const startInvalid = computed(() => didAttemptSubmit.value && !dateKeySchema.safeParse(startDate.value).success);
const endInvalid = computed(() => {
  if (!didAttemptSubmit.value) return false;
  if (!endDate.value) return false;
  return !dateKeySchema.safeParse(endDate.value).success;
});

watch(isOngoing, (v) => {
  if (v) {
    endDate.value = '';
    return;
  }
  if (!endDate.value && dateKeySchema.safeParse(startDate.value).success) {
    endDate.value = addYearsToKey(startDate.value, 1);
  }
});

const handleSave = () => {
  didAttemptSubmit.value = true;
  error.value = null;

  const parsed = schema.safeParse({
    title: title.value.trim(),
    startDate: startDate.value,
    endDate: isOngoing.value ? null : (endDate.value ? endDate.value : null)
  });
  if (!parsed.success) {
    error.value = parsed.error.issues[0]?.message ?? 'Invalid values';
    return;
  }

  const payload = {
    title: parsed.data.title,
    startDate: parsed.data.startDate,
    endDate: parsed.data.endDate,
    colorKey: colorKey.value,
    description: description.value.trim() ? description.value.trim() : null
  };

  if (props.mode === 'edit' && props.phase) {
    emit('save', { id: props.phase.id, patch: payload });
  } else {
    emit('save', { create: payload });
  }

  emit('update:open', false);
};

const handleDelete = () => {
  if (!props.phase) return;
  // Minimal confirm: we can swap for a dedicated confirm modal later if needed.
  if (!confirm('Delete this phase?')) return;
  emit('delete', props.phase.id);
  emit('update:open', false);
};
</script>

<template>
  <UModal
    v-model:open="open"
    :title="mode === 'edit' ? 'Edit Phase' : 'New Phase'"
    :description="mode === 'edit' ? 'Update the phase dates, category, and notes.' : 'Create a new phase with start and end dates, a category, and optional notes.'"
    :ui="{ content: 'app-modal-content w-[calc(100vw-2rem)] max-w-xl' }"
  >
    <template #content>
      <UCard class="w-full max-w-xl" :ui="{ root: 'app-modal-card' }">
        <template #header>
          <div class="flex items-center justify-between">
            <h3 class="text-base font-semibold tracking-tight">{{ mode === 'edit' ? 'Edit Phase' : 'New Phase' }}</h3>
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
              <div class="text-sm font-medium text-default">Start</div>
              <DatePopoverPicker
                v-model="startDate"
                :week-starts-on="weekStartsOn"
                size="md"
                trigger-class="w-full"
                :invalid="startInvalid"
                aria-label="Select start date"
              />
            </div>
            <div class="space-y-2">
              <div class="flex items-center justify-between gap-3">
                <div class="text-sm font-medium text-default">End</div>
                <div class="flex items-center gap-2">
                  <div class="text-xs text-muted">Ongoing</div>
                  <UCheckbox v-model="isOngoing" />
                </div>
              </div>
              <div :class="isOngoing ? 'opacity-50 pointer-events-none' : ''">
                <DatePopoverPicker
                  v-model="endDate"
                  :week-starts-on="weekStartsOn"
                  size="md"
                  trigger-class="w-full"
                  :invalid="endInvalid"
                  aria-label="Select end date"
                />
              </div>
            </div>
          </div>

          <div class="space-y-2">
            <div class="text-sm font-medium text-default">Category</div>
            <USelect v-model="colorKey" :items="categoryOptions" value-key="value" label-key="label" class="w-fit min-w-0" />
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
