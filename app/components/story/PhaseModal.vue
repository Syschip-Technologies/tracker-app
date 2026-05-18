<script setup lang="ts">
import { z } from 'zod';
import type { StoryPhase } from '~~/lib/domain/story';
import { dateKeySchema } from '~~/lib/domain/appData';
import { evaluateStoryPhaseRules } from '~~/lib/domain/storyPhaseRules';

const props = defineProps<{
  open: boolean;
  mode: 'create' | 'edit';
  phase?: StoryPhase | null;
  defaultStartDate?: string | null;
  phases: StoryPhase[];
  saving?: boolean;
  submitError?: string | null;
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
const lastAutoEndDate = ref<string | null>(null);
let isApplyingAutoEndDate = false;

const categoryOptions = [
  { label: 'Work', value: 'blue' },
  { label: 'Relationships', value: 'rose' },
  { label: 'Health', value: 'emerald' },
  { label: 'Home', value: 'amber' },
  { label: 'Learning', value: 'violet' }
];

const dropdownContent = { align: 'start' as const, style: { width: 'var(--reka-combobox-trigger-width)', minWidth: 'var(--reka-combobox-trigger-width)' } };
const phaseCategoryColor = (value: string) => `var(--story-phase-${value}-500)`;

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
const defaultEndDateForStart = (startKey: string) => {
  if (!dateKeySchema.safeParse(startKey).success) return '';
  const oneYearOnward = addYearsToKey(startKey, 1);
  const today = todayKey();
  return oneYearOnward > today ? oneYearOnward : today;
};
const setAutoEndDateForStart = (startKey: string) => {
  const nextEndDate = defaultEndDateForStart(startKey);
  if (!nextEndDate) return;
  isApplyingAutoEndDate = true;
  endDate.value = nextEndDate;
  lastAutoEndDate.value = nextEndDate;
  queueMicrotask(() => {
    isApplyingAutoEndDate = false;
  });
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
      lastAutoEndDate.value = null;
      isOngoing.value = !props.phase.endDate;
      colorKey.value = props.phase.colorKey || 'violet';
      description.value = props.phase.description ?? '';
    } else {
      title.value = '';
      startDate.value = props.defaultStartDate ?? '';
      isOngoing.value = false;
      if (startDate.value) {
        setAutoEndDateForStart(startDate.value);
      } else {
        endDate.value = '';
        lastAutoEndDate.value = null;
      }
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

const phaseRuleEvaluation = computed(() => {
  const parsed = schema.safeParse({
    title: title.value.trim(),
    startDate: startDate.value,
    endDate: isOngoing.value ? null : (endDate.value ? endDate.value : null)
  });
  if (!parsed.success) {
    return {
      blockingMessage: null,
      advisoryMessage: null,
      durationDays: null
    };
  }

  return evaluateStoryPhaseRules({
    phases: props.phases,
    phaseId: props.mode === 'edit' ? (props.phase?.id ?? null) : null,
    draft: {
      id: props.mode === 'edit' ? (props.phase?.id ?? null) : null,
      startDate: parsed.data.startDate,
      endDate: parsed.data.endDate
    },
    todayDate: todayKey()
  });
});

const visibleError = computed(() => error.value ?? props.submitError ?? phaseRuleEvaluation.value.blockingMessage);
const durationWarning = computed(() => phaseRuleEvaluation.value.blockingMessage ? null : phaseRuleEvaluation.value.advisoryMessage);

const handleStartDateUpdate = (value: string) => {
  startDate.value = value;
  if (!isOngoing.value && dateKeySchema.safeParse(value).success) {
    setAutoEndDateForStart(value);
  }
};
const handleEndDateUpdate = (value: string) => {
  endDate.value = value;
};

watch(isOngoing, (v) => {
  if (v) {
    lastAutoEndDate.value = null;
    endDate.value = '';
    return;
  }
  if (!endDate.value && dateKeySchema.safeParse(startDate.value).success) {
    setAutoEndDateForStart(startDate.value);
  }
});

watch(startDate, (value, previousValue) => {
  if (!dateKeySchema.safeParse(value).success || isOngoing.value) return;
  const shouldApplyDefault = !endDate.value
    || endDate.value === lastAutoEndDate.value
    || (previousValue && endDate.value === defaultEndDateForStart(previousValue));
  if (shouldApplyDefault) {
    setAutoEndDateForStart(value);
  }
});

watch(endDate, (value) => {
  if (isApplyingAutoEndDate) return;
  if (value !== lastAutoEndDate.value) {
    lastAutoEndDate.value = null;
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
  if (phaseRuleEvaluation.value.blockingMessage) {
    error.value = phaseRuleEvaluation.value.blockingMessage;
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
    title="Phase"
    description="Create or edit a structural story phase."
    :close="false"
    :ui="{ header: 'sr-only', content: '!p-0 overflow-hidden !ring-0 !border-0 sm:max-w-[36rem]', body: '!p-0' }"
  >
    <template #body>
      <div class="max-h-[85vh] overflow-y-auto bg-default px-3 py-2" style="scrollbar-gutter: stable both-edges">
        <div class="border-b border-default pb-3 pt-3">
          <div class="flex items-center justify-between gap-4">
            <h3 class="text-xl font-semibold tracking-tight text-default">Phase</h3>
            <UButton icon="i-lucide-x" variant="ghost" color="neutral" size="sm" @click="open = false" />
          </div>
        </div>

        <div class="space-y-4 py-3">
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div class="space-y-2">
              <label class="block text-sm font-medium text-default">Title</label>
              <UInput v-model="title" autofocus class="w-full" :ui="titleInvalid ? { base: 'ring-2 ring-error' } : undefined" />
            </div>

            <div class="space-y-2">
              <label class="block text-sm font-medium text-default">Category</label>
              <USelectMenu v-model="colorKey" :items="categoryOptions" value-key="value" label-key="label" :search-input="false" :content="dropdownContent" class="w-full">
                <template #leading>
                  <span class="h-2.5 w-2.5 rounded-full" :style="{ backgroundColor: phaseCategoryColor(colorKey) }" />
                </template>
                <template #item-leading="{ item }">
                  <span class="h-2.5 w-2.5 rounded-full" :style="{ backgroundColor: phaseCategoryColor(item.value) }" />
                </template>
              </USelectMenu>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div class="space-y-2">
              <label class="block text-sm font-medium text-default">Start</label>
              <DatePopoverPicker
                :model-value="startDate"
                :week-starts-on="weekStartsOn"
                size="md"
                trigger-class="w-full"
                :invalid="startInvalid"
                aria-label="Select start date"
                @update:model-value="handleStartDateUpdate"
              />
            </div>
            <div class="space-y-2">
              <div class="flex items-center justify-between gap-3">
                <label class="text-sm font-medium text-default">End</label>
                <label class="flex items-center gap-2 text-xs text-muted">
                  Ongoing
                  <UCheckbox v-model="isOngoing" />
                </label>
              </div>
              <div :class="isOngoing ? 'opacity-50 pointer-events-none' : ''">
                <DatePopoverPicker
                  :model-value="endDate"
                  :week-starts-on="weekStartsOn"
                  size="md"
                  trigger-class="w-full"
                  :invalid="endInvalid"
                  aria-label="Select end date"
                  @update:model-value="handleEndDateUpdate"
                />
              </div>
            </div>
          </div>

          <div class="space-y-2">
            <label class="block text-sm font-medium text-default">Description</label>
            <UTextarea v-model="description" :rows="7" autoresize class="w-full" placeholder="Optional notes about this period." />
          </div>

          <UAlert v-if="visibleError" color="error" variant="soft" :title="visibleError" />
          <UAlert v-else-if="durationWarning" color="warning" variant="soft" :title="durationWarning" />
        </div>

        <div class="flex items-center justify-between border-t border-default bg-default py-3">
          <UButton v-if="mode === 'edit'" color="error" variant="ghost" @click="handleDelete">Delete</UButton>
          <div v-else />
          <div class="flex items-center gap-2">
            <UButton variant="ghost" color="neutral" @click="open = false">Cancel</UButton>
            <UButton color="neutral" variant="outline" class="app-soft-primary-action" :loading="!!saving" :disabled="!!saving || !!phaseRuleEvaluation.blockingMessage" @click="handleSave">
              {{ mode === 'edit' ? 'Save' : 'Create' }}
            </UButton>
          </div>
        </div>
      </div>
    </template>
  </UModal>
</template>
