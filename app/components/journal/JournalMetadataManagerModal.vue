<script setup lang="ts">
import type { JournalStatusSeries, JournalStatusOption, JournalTag } from '~~/lib/domain/journal';
import {
  cloneJournalStatusSeries,
  cloneJournalTags,
  createDefaultJournalTags
} from '~~/lib/domain/journal';

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
}>();

const open = computed({
  get: () => props.open,
  set: (value) => emit('update:open', value)
});

const {
  journalStatusSeries,
  journalTags,
  setJournalStatusSeries,
  setJournalTags,
  persistNow
} = useUserPreferences();

const seriesDraft = ref<JournalStatusSeries[]>([]);
const tagsDraft = ref<JournalTag[]>([]);
const error = ref<string | null>(null);
const saving = ref(false);

const defaultTagIds = new Set(createDefaultJournalTags().map((tag) => tag.id));

const makeId = (prefix: string) => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.round(Math.random() * 1000)}`;
};

const buildCustomOption = (label: string, swatch: JournalStatusOption['swatch'], sortOrder: number): JournalStatusOption => ({
  id: makeId('option'),
  label,
  swatch,
  sortOrder
});

const hydrateDraft = () => {
  seriesDraft.value = cloneJournalStatusSeries(journalStatusSeries.value);
  tagsDraft.value = cloneJournalTags(journalTags.value);
  error.value = null;
};

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return;
    hydrateDraft();
  },
  { immediate: true }
);

const addCustomSeries = () => {
  seriesDraft.value = [
    ...seriesDraft.value,
    {
      id: makeId('series'),
      label: '',
      source: 'custom',
      enabled: true,
      options: [
        buildCustomOption('Option 1', 'blue', 0),
        buildCustomOption('Option 2', 'amber', 1),
        buildCustomOption('Option 3', 'violet', 2)
      ]
    }
  ];
};

const removeCustomSeries = (seriesId: string) => {
  seriesDraft.value = seriesDraft.value.filter((series) => series.id !== seriesId);
};

const addCustomOption = (seriesId: string) => {
  const target = seriesDraft.value.find((series) => series.id === seriesId);
  if (!target) return;
  target.options.push(buildCustomOption(`Option ${target.options.length + 1}`, 'cyan', target.options.length));
};

const removeCustomOption = (seriesId: string, optionId: string) => {
  const target = seriesDraft.value.find((series) => series.id === seriesId);
  if (!target || target.options.length <= 2) return;
  target.options = target.options.filter((option) => option.id !== optionId);
};

const addTag = () => {
  tagsDraft.value = [
    ...tagsDraft.value,
    {
      id: makeId('tag'),
      label: '',
      swatch: 'amber',
      enabled: true,
      sortOrder: tagsDraft.value.length
    }
  ];
};

const removeTag = (tagId: string) => {
  tagsDraft.value = tagsDraft.value.filter((tag) => tag.id !== tagId);
};

const validateAndBuildSeries = (): JournalStatusSeries[] | null => {
  const next = seriesDraft.value.map((series) => {
    const label = series.source === 'custom' ? series.label.trim() : series.label;
    if (!label) {
      throw new Error('Every custom status series needs a label.');
    }

    const options = series.options.map((option, index) => {
      const optionLabel = option.label.trim();
      if (!optionLabel) {
        throw new Error(`Every option in ${series.label || 'this series'} needs a label.`);
      }
      return {
        ...option,
        label: optionLabel,
        sortOrder: index
      };
    });

    if (options.length < 2) {
      throw new Error(`${label} needs at least two options.`);
    }

    return {
      ...series,
      label,
      options
    };
  });

  return next;
};

const validateAndBuildTags = (): JournalTag[] | null => {
  return tagsDraft.value.map((tag, index) => {
    const label = tag.label.trim();
    if (!label) {
      throw new Error('Every tag needs a label.');
    }
    return {
      ...tag,
      label,
      sortOrder: index
    };
  });
};

const handleSave = async () => {
  error.value = null;
  saving.value = true;

  try {
    const nextSeries = validateAndBuildSeries();
    const nextTags = validateAndBuildTags();
    if (!nextSeries || !nextTags) return;

    setJournalStatusSeries(nextSeries);
    setJournalTags(nextTags);
    await persistNow();
    open.value = false;
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Could not save journal metadata preferences.';
  } finally {
    saving.value = false;
  }
};
</script>

<template>
  <UModal
    v-model:open="open"
    title="Manage Statuses & Tags"
    description="Configure the status series and tag library used across Journal and Home."
    :ui="{ content: 'w-[calc(100vw-2rem)] max-w-5xl rounded-xl' }"
  >
    <template #content>
      <UCard :ui="{ root: 'w-full', header: 'p-4', body: 'space-y-6 p-4', footer: 'p-4' }">
        <template #header>
          <div class="flex items-center justify-between gap-4">
            <div>
              <h3 class="text-base font-semibold tracking-tight">Manage Statuses &amp; Tags</h3>
              <p class="text-sm text-muted">Enabled status series show up in the journal composer, day cards, and home quick journal.</p>
            </div>
            <UButton icon="i-lucide-x" variant="ghost" color="neutral" size="sm" @click="open = false" />
          </div>
        </template>

        <div class="space-y-6">
          <section class="space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 class="text-sm font-semibold text-default">Status series</h4>
                <p class="text-xs text-muted">Preset series can be toggled on or off. Custom series must keep at least two options.</p>
              </div>
              <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-plus" class="app-soft-primary-action" @click="addCustomSeries">
                Add custom series
              </UButton>
            </div>

            <div class="max-h-[44vh] space-y-3 overflow-y-auto pr-1">
              <section
                v-for="series in seriesDraft"
                :key="series.id"
                class="rounded-xl border border-default bg-muted/10 p-3 space-y-3"
              >
                <div class="flex flex-wrap items-start justify-between gap-3">
                  <div class="min-w-0 flex-1 space-y-2">
                    <div class="flex flex-wrap items-center gap-2">
                      <UBadge color="neutral" variant="soft">{{ series.source === 'preset' ? 'Preset' : 'Custom' }}</UBadge>
                      <span class="text-xs text-muted">{{ series.options.length }} options</span>
                    </div>

                    <UInput
                      v-if="series.source === 'custom'"
                      v-model="series.label"
                      placeholder="Series label"
                    />
                    <div v-else class="text-sm font-semibold text-default">{{ series.label }}</div>
                  </div>

                  <div class="flex items-center gap-3">
                    <div class="flex items-center gap-2 text-xs text-muted">
                      <span>Enabled</span>
                      <USwitch v-model="series.enabled" :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }" />
                    </div>
                    <UButton
                      v-if="series.source === 'custom'"
                      color="error"
                      variant="ghost"
                      size="sm"
                      icon="i-lucide-trash-2"
                      @click="removeCustomSeries(series.id)"
                    >
                      Remove
                    </UButton>
                  </div>
                </div>

                <div class="space-y-2">
                  <div
                    v-for="option in series.options"
                    :key="option.id"
                    class="grid gap-2 rounded-lg border border-default/70 bg-default/70 p-2.5 md:grid-cols-[minmax(0,1fr)_auto_auto]"
                  >
                    <UInput v-model="option.label" placeholder="Option label" />
                    <JournalSwatchPicker v-model="option.swatch" />
                    <div class="flex items-center justify-end">
                      <UButton
                        v-if="series.source === 'custom' && series.options.length > 2"
                        color="neutral"
                        variant="ghost"
                        size="sm"
                        icon="i-lucide-minus"
                        @click="removeCustomOption(series.id, option.id)"
                      />
                    </div>
                  </div>
                </div>

                <UButton
                  v-if="series.source === 'custom'"
                  color="neutral"
                  variant="ghost"
                  size="sm"
                  icon="i-lucide-plus"
                  @click="addCustomOption(series.id)"
                >
                  Add option
                </UButton>
              </section>
            </div>
          </section>

          <section class="space-y-3 border-t border-default pt-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 class="text-sm font-semibold text-default">Tags</h4>
                <p class="text-xs text-muted">Tags stay reusable across days and show up as quick-toggle chips in the journal composer.</p>
              </div>
              <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-plus" class="app-soft-primary-action" @click="addTag">
                Add tag
              </UButton>
            </div>

            <div class="max-h-[30vh] space-y-2 overflow-y-auto pr-1">
              <div
                v-for="tag in tagsDraft"
                :key="tag.id"
                class="grid gap-2 rounded-xl border border-default bg-muted/10 p-3 md:grid-cols-[minmax(0,1fr)_auto_auto_auto]"
              >
                <UInput v-model="tag.label" placeholder="Tag label" />
                <JournalSwatchPicker v-model="tag.swatch" />
                <div class="flex items-center gap-2 text-xs text-muted">
                  <span>Enabled</span>
                  <USwitch v-model="tag.enabled" :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }" />
                </div>
                <div class="flex items-center justify-end">
                  <UButton
                    v-if="!defaultTagIds.has(tag.id)"
                    color="error"
                    variant="ghost"
                    size="sm"
                    icon="i-lucide-trash-2"
                    @click="removeTag(tag.id)"
                  >
                    Remove
                  </UButton>
                </div>
              </div>
            </div>
          </section>
        </div>

        <template #footer>
          <div class="space-y-3">
            <UAlert v-if="error" color="error" variant="soft" :title="error" />

            <div class="flex items-center justify-end gap-2">
              <UButton color="neutral" variant="ghost" @click="open = false">
                Cancel
              </UButton>
              <UButton
                color="neutral"
                variant="outline"
                class="app-soft-primary-action"
                :loading="saving"
                @click="handleSave"
              >
                Save
              </UButton>
            </div>
          </div>
        </template>
      </UCard>
    </template>
  </UModal>
</template>
