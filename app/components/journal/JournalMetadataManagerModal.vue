<script setup lang="ts">
import type { JournalStatusSeries, JournalStatusOption, JournalTag } from '~~/lib/domain/journal';
import {
  cloneJournalStatusSeries,
  cloneJournalTags,
  createDefaultJournalStatusSeries,
  createDefaultJournalTags
} from '~~/lib/domain/journal';

type ManagerTab = 'statuses' | 'tags';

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
const colorMode = useColorMode();

const activeTab = ref<ManagerTab>('statuses');
const seriesDraft = ref<JournalStatusSeries[]>([]);
const tagsDraft = ref<JournalTag[]>([]);
const selectedSeriesId = ref<string>('');
const resetConfirmOpen = ref(false);
const initialSeriesSnapshot = ref('');
const initialTagsSnapshot = ref('');
const error = ref<string | null>(null);
const saving = ref(false);

const newSeriesLabel = ref('');
const newTagLabel = ref('');
const newTagSwatch = ref<JournalTag['swatch']>('amber');
const statusTabHelp = 'For each day, pick one status in every active group.';
const tagsTabHelp = 'For each day, you can add as many tags as you want.';
const MAX_OPTIONS_PER_SERIES = 8;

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

const ensureSelectedSeries = () => {
  if (seriesDraft.value.length === 0) {
    selectedSeriesId.value = '';
    return;
  }
  if (!seriesDraft.value.some((series) => series.id === selectedSeriesId.value)) {
    selectedSeriesId.value = seriesDraft.value[0]!.id;
  }
};

const selectedSeries = computed(() => seriesDraft.value.find((series) => series.id === selectedSeriesId.value) ?? null);

const LEGACY_REMOVED_TAG_IDS = new Set(['exercise', 'challenge', 'win', 'reflection']);

const normalizeTagsForDraft = (tags: JournalTag[]): JournalTag[] => {
  const filtered = tags.filter((tag) => !LEGACY_REMOVED_TAG_IDS.has(tag.id.toLocaleLowerCase()));
  const hasPersonal = filtered.some((tag) => tag.id.toLocaleLowerCase() === 'personal' || tag.label.trim().toLocaleLowerCase() === 'personal');

  const next = (!hasPersonal && filtered.length < tags.length)
    ? [
      ...filtered,
      {
        id: 'personal',
        label: 'Personal',
        swatch: 'amber',
        enabled: true,
        sortOrder: filtered.length
      }
    ]
    : filtered;

  return next.map((tag, index) => ({ ...tag, sortOrder: index }));
};

const serializeSeries = (series: JournalStatusSeries[]) => JSON.stringify(
  series.map((item) => ({
    ...item,
    label: item.label.trim(),
    options: item.options.map((option, index) => ({
      ...option,
      label: option.label.trim(),
      sortOrder: index
    }))
  }))
);

const serializeTags = (tags: JournalTag[]) => JSON.stringify(
  tags.map((tag, index) => ({
    ...tag,
    label: tag.label.trim(),
    sortOrder: index
  }))
);

const hasChanges = computed(() => (
  serializeSeries(seriesDraft.value) !== initialSeriesSnapshot.value
  || serializeTags(tagsDraft.value) !== initialTagsSnapshot.value
));

const canAddOption = computed(() => (
  !!selectedSeries.value && selectedSeries.value.options.length < MAX_OPTIONS_PER_SERIES
));

const lightContainerStyle = computed<Record<string, string>>(() => (
  colorMode.value === 'dark'
    ? {}
    : {
      background: 'var(--home-panel-bg)'
    }
));

const lightInsetStyle = computed<Record<string, string>>(() => (
  colorMode.value === 'dark'
    ? {}
    : {
      background: 'var(--home-panel-elevated-bg)'
    }
));

const hydrateDraft = () => {
  seriesDraft.value = cloneJournalStatusSeries(journalStatusSeries.value);
  tagsDraft.value = normalizeTagsForDraft(cloneJournalTags(journalTags.value));
  initialSeriesSnapshot.value = serializeSeries(seriesDraft.value);
  initialTagsSnapshot.value = serializeTags(tagsDraft.value);
  ensureSelectedSeries();
  error.value = null;
  newSeriesLabel.value = '';
  newTagLabel.value = '';
  newTagSwatch.value = 'amber';
  activeTab.value = 'statuses';
};

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return;
    hydrateDraft();
  },
  { immediate: true }
);

watch(
  () => seriesDraft.value.map((series) => series.id).join('|'),
  () => ensureSelectedSeries()
);

const addCustomSeries = () => {
  const label = newSeriesLabel.value.trim();
  if (!label) {
    error.value = 'Add a series name before creating a new status group.';
    return;
  }
  const next: JournalStatusSeries = {
    id: makeId('series'),
    label,
    source: 'custom',
    enabled: true,
    options: [
      buildCustomOption('Option 1', 'blue', 0),
      buildCustomOption('Option 2', 'amber', 1)
    ]
  };
  seriesDraft.value = [...seriesDraft.value, next];
  selectedSeriesId.value = next.id;
  newSeriesLabel.value = '';
  error.value = null;
};

const removeCustomSeries = (seriesId: string) => {
  seriesDraft.value = seriesDraft.value.filter((series) => series.id !== seriesId);
};

const addCustomOption = (seriesId: string) => {
  const target = seriesDraft.value.find((series) => series.id === seriesId);
  if (!target) return;
  if (target.options.length >= MAX_OPTIONS_PER_SERIES) return;
  target.options.push(buildCustomOption(`Option ${target.options.length + 1}`, 'cyan', target.options.length));
};

const removeCustomOption = (seriesId: string, optionId: string) => {
  const target = seriesDraft.value.find((series) => series.id === seriesId);
  if (!target || target.options.length <= 2) return;
  target.options = target.options.filter((option) => option.id !== optionId);
};

const addTag = () => {
  const label = newTagLabel.value.trim();
  if (!label) {
    error.value = 'Add a tag name before creating it.';
    return;
  }
  tagsDraft.value = [
    ...tagsDraft.value,
    {
      id: makeId('tag'),
      label,
      swatch: newTagSwatch.value,
      enabled: true,
      sortOrder: tagsDraft.value.length
    }
  ];
  newTagLabel.value = '';
  newTagSwatch.value = 'amber';
  error.value = null;
};

const removeTag = (tagId: string) => {
  tagsDraft.value = tagsDraft.value.filter((tag) => tag.id !== tagId);
};

const restoreStatusDefaults = () => {
  seriesDraft.value = createDefaultJournalStatusSeries();
  ensureSelectedSeries();
  error.value = null;
};

const restoreTagDefaults = () => {
  tagsDraft.value = normalizeTagsForDraft(createDefaultJournalTags());
  error.value = null;
};

const requestResetDefaults = () => {
  resetConfirmOpen.value = true;
};

const confirmResetDefaults = () => {
  if (activeTab.value === 'statuses') {
    restoreStatusDefaults();
  } else {
    restoreTagDefaults();
  }
  resetConfirmOpen.value = false;
};

const validateAndBuildSeries = (): JournalStatusSeries[] | null => {
  const seriesLabelSet = new Set<string>();
  const next = seriesDraft.value.map((series) => {
    const label = series.label.trim();
    if (!label) {
      throw new Error('Every status series needs a label.');
    }
    const seriesKey = label.toLocaleLowerCase();
    if (seriesLabelSet.has(seriesKey)) {
      throw new Error(`Duplicate status series label: ${label}.`);
    }
    seriesLabelSet.add(seriesKey);

    const optionLabelSet = new Set<string>();
    const options = series.options.map((option, index) => {
      const optionLabel = option.label.trim();
      if (!optionLabel) {
        throw new Error(`Every option in ${label} needs a label.`);
      }
      const optionKey = optionLabel.toLocaleLowerCase();
      if (optionLabelSet.has(optionKey)) {
        throw new Error(`Duplicate option label in ${label}: ${optionLabel}.`);
      }
      optionLabelSet.add(optionKey);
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
  const tagLabelSet = new Set<string>();
  return tagsDraft.value.map((tag, index) => {
    const label = tag.label.trim();
    if (!label) {
      throw new Error('Every tag needs a label.');
    }
    const tagKey = label.toLocaleLowerCase();
    if (tagLabelSet.has(tagKey)) {
      throw new Error(`Duplicate tag label: ${label}.`);
    }
    tagLabelSet.add(tagKey);
    return {
      ...tag,
      label,
      enabled: true,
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
    :ui="{ content: 'w-[calc(100vw-2rem)] max-w-5xl h-[calc(100vh-9.5rem)] h-[calc(100dvh-9.5rem)] max-h-[40rem] overflow-hidden border-0 ring-0 shadow-none rounded-xl' }"
  >
    <template #content>
      <UCard :ui="{ root: 'flex h-full min-h-0 w-full flex-col border-0 ring-0 shadow-none', header: 'shrink-0 p-4', body: 'flex min-h-0 flex-1 flex-col gap-4 p-4', footer: 'shrink-0 p-4' }">
        <template #header>
          <div class="flex items-center justify-between gap-4">
            <h2 class="text-lg font-semibold tracking-tight text-default">Statuses and Tags</h2>
            <UButton icon="i-lucide-x" variant="ghost" color="neutral" size="sm" @click="open = false" />
          </div>
        </template>

        <div class="flex w-full justify-center">
          <div class="inline-flex h-11 w-full max-w-xs items-center gap-1 rounded-full border border-default/70 bg-default/60 p-1">
            <button
              type="button"
              class="flex h-full flex-1 items-center justify-center rounded-full px-3 py-1.5 text-sm font-medium transition-colors"
              :class="activeTab === 'statuses' ? 'app-soft-primary-surface ring-1 ring-[color:var(--app-soft-primary-border)] shadow-sm' : 'text-muted hover:bg-default/70 hover:text-default'"
              @click="activeTab = 'statuses'"
            >
              <span class="inline-flex items-center gap-1.5">
                <span>Statuses</span>
                <UTooltip :text="statusTabHelp" :content="{ side: 'top' }">
                  <UIcon name="i-lucide-info" class="size-3.5 text-muted" />
                </UTooltip>
              </span>
            </button>
            <button
              type="button"
              class="flex h-full flex-1 items-center justify-center rounded-full px-3 py-1.5 text-sm font-medium transition-colors"
              :class="activeTab === 'tags' ? 'app-soft-primary-surface ring-1 ring-[color:var(--app-soft-primary-border)] shadow-sm' : 'text-muted hover:bg-default/70 hover:text-default'"
              @click="activeTab = 'tags'"
            >
              <span class="inline-flex items-center gap-1.5">
                <span>Tags</span>
                <UTooltip :text="tagsTabHelp" :content="{ side: 'top' }">
                  <UIcon name="i-lucide-info" class="size-3.5 text-muted" />
                </UTooltip>
              </span>
            </button>
          </div>
        </div>

        <section v-if="activeTab === 'statuses'" class="flex min-h-0 flex-1 flex-col gap-4">
          <div class="grid min-h-0 flex-1 gap-4 md:grid-cols-[13rem_minmax(0,1fr)]">
            <div class="min-h-0 overflow-y-auto rounded-lg p-1.5" :style="lightContainerStyle">
              <div class="space-y-1">
                <button
                  v-for="series in seriesDraft"
                  :key="series.id"
                  type="button"
                  class="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left transition-colors"
                  :class="selectedSeriesId === series.id ? 'app-soft-primary-surface ring-1 ring-[color:var(--app-soft-primary-border)]' : 'bg-default/70 text-muted hover:bg-default hover:text-default'"
                  @click="selectedSeriesId = series.id"
                >
                  <span class="min-w-0">
                    <span class="block truncate text-sm font-medium">{{ series.label }}</span>
                    <span class="block text-[11px] text-muted">{{ series.options.length }} options</span>
                  </span>
                  <USwitch
                    v-model="series.enabled"
                    :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
                    @click.stop
                  />
                </button>
              </div>
            </div>

            <div v-if="selectedSeries" class="min-h-0 overflow-y-auto rounded-lg p-3" :style="lightContainerStyle">
              <div class="relative flex items-center justify-center pb-1">
                <div class="min-w-0 w-full max-w-sm">
                  <UInput
                    v-if="selectedSeries.source === 'custom'"
                    v-model="selectedSeries.label"
                    placeholder="Series label"
                    class="text-center"
                    :ui="{ base: 'text-center' }"
                  />
                  <div v-else class="text-center text-sm font-semibold text-default">{{ selectedSeries.label }}</div>
                </div>
                <UButton
                  v-if="selectedSeries"
                  color="error"
                  variant="ghost"
                  size="sm"
                  icon="i-lucide-trash-2"
                  aria-label="Delete status group"
                  title="Delete status group"
                  class="absolute right-0 top-1/2 -translate-y-1/2"
                  @click="removeCustomSeries(selectedSeries.id)"
                />
              </div>

              <div class="grid gap-2 border-t border-default/60 pt-3 md:grid-cols-2">
                <div
                  v-for="option in selectedSeries.options"
                  :key="option.id"
                  class="flex items-center gap-2 rounded-md px-2.5 py-2"
                  :style="lightInsetStyle"
                >
                  <UInput v-model="option.label" placeholder="Option label" class="min-w-0 flex-1" />
                  <JournalSwatchPicker v-model="option.swatch" />
                  <div class="flex items-center justify-end">
                    <UButton
                      v-if="selectedSeries.options.length > 2"
                      color="error"
                      variant="ghost"
                      size="sm"
                      icon="i-lucide-trash-2"
                      @click="removeCustomOption(selectedSeries.id, option.id)"
                    />
                  </div>
                </div>
              </div>

              <div class="flex justify-center pt-2">
                <UButton
                  v-if="selectedSeries"
                  color="neutral"
                  variant="outline"
                  class="app-soft-primary-action min-w-[10.5rem] justify-center"
                  size="sm"
                  icon="i-lucide-plus"
                  :disabled="!canAddOption"
                  @click="addCustomOption(selectedSeries.id)"
                >
                  Add option
                </UButton>
              </div>
            </div>
          </div>

          <div class="rounded-lg p-3" :style="lightContainerStyle">
            <div class="mb-2 text-xs font-semibold uppercase tracking-[0.1em] text-muted">Add Status Group</div>
            <div class="flex flex-wrap items-end gap-2">
              <UInput
                v-model="newSeriesLabel"
                placeholder="New status group"
                class="w-full min-w-0 flex-1 md:w-auto"
              />
              <UButton color="neutral" variant="outline" class="app-soft-primary-action" icon="i-lucide-plus" @click="addCustomSeries">
                Add group
              </UButton>
            </div>
          </div>
        </section>

        <section v-else class="flex min-h-0 flex-1 flex-col gap-4">
          <div class="min-h-0 flex-1 overflow-y-auto rounded-lg p-2" :style="lightContainerStyle">
            <div class="grid gap-2 md:grid-cols-3">
              <div
                v-for="tag in tagsDraft"
                :key="tag.id"
                class="flex items-center gap-2 rounded-md px-2.5 py-2"
                :style="lightInsetStyle"
              >
                <UInput v-model="tag.label" placeholder="Tag label" class="min-w-0 flex-1" />
                <JournalSwatchPicker v-model="tag.swatch" />
                <div class="flex items-center justify-end">
                  <UButton
                    color="error"
                    variant="ghost"
                    size="sm"
                    icon="i-lucide-trash-2"
                    aria-label="Delete tag"
                    title="Delete tag"
                    @click="removeTag(tag.id)"
                  />
                </div>
              </div>
            </div>
          </div>

          <div class="rounded-lg p-3" :style="lightContainerStyle">
            <div class="mb-2 text-xs font-semibold uppercase tracking-[0.1em] text-muted">Add Tag</div>
            <div class="flex flex-wrap items-end gap-2">
              <UInput
                v-model="newTagLabel"
                placeholder="New tag"
                class="w-full min-w-0 flex-1 md:w-auto"
              />
              <JournalSwatchPicker v-model="newTagSwatch" />
              <UButton color="neutral" variant="outline" class="app-soft-primary-action" icon="i-lucide-plus" @click="addTag">
                Add tag
              </UButton>
            </div>
          </div>
        </section>

        <template #footer>
          <div class="space-y-3">
            <UAlert v-if="error" color="error" variant="soft" :title="error" />

            <div class="flex items-center justify-end gap-2">
              <UButton color="neutral" variant="outline" class="app-soft-secondary-action" @click="requestResetDefaults">
                Reset
              </UButton>
              <div aria-hidden="true" class="w-px self-stretch bg-[var(--ui-border)]" />
              <UButton color="neutral" variant="outline" class="app-soft-secondary-action" @click="open = false">
                Cancel
              </UButton>
              <UButton
                color="neutral"
                variant="outline"
                class="app-soft-primary-action"
                :loading="saving"
                :disabled="!hasChanges || saving"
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

  <UModal
    v-model:open="resetConfirmOpen"
    :ui="{ content: 'w-[calc(100vw-2rem)] max-w-sm border-0 ring-0 shadow-none' }"
  >
    <template #content>
      <UCard :ui="{ root: 'border-0 ring-0 shadow-none', header: 'p-4', body: 'p-4', footer: 'p-4' }">
        <template #header>
          <div class="text-base font-semibold tracking-tight text-default">Reset defaults?</div>
        </template>

        <p class="text-sm text-muted">
          This will reset {{ activeTab === 'statuses' ? 'statuses' : 'tags' }} to the default set.
        </p>

        <template #footer>
          <div class="flex items-center justify-end gap-2">
            <UButton color="neutral" variant="outline" class="app-soft-secondary-action" @click="resetConfirmOpen = false">
              Cancel
            </UButton>
            <UButton color="neutral" variant="outline" class="app-soft-primary-action" @click="confirmResetDefaults">
              Confirm
            </UButton>
          </div>
        </template>
      </UCard>
    </template>
  </UModal>
</template>
