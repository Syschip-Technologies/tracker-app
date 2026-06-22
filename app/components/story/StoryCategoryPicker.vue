<script setup lang="ts">
import type { JournalPresetSwatch } from '~~/lib/domain/journal';
import type { StoryCategory } from '~~/lib/domain/story';
import {
  STORY_CATEGORY_SWATCH_OPTIONS,
  cloneStoryCategories,
  pickAutoStoryCategorySwatch,
  resolveStoryCategory,
  storyCategoryColorKey
} from '~~/lib/domain/story';

const props = defineProps<{
  modelValue: string | null;
  usedCategoryIds?: string[];
}>();

const emit = defineEmits<{
  'update:modelValue': [value: string | null];
  'category-deleted': [categoryId: string];
}>();

const open = ref(false);
const editMode = ref(false);
const draft = ref<StoryCategory[]>([]);
const inlineError = ref<string | null>(null);
const pendingDeletedUsedCategoryIds = ref<string[]>([]);

const {
  storyCategories,
  setStoryCategories,
  persistNow
} = useUserPreferences();

const usedIds = computed(() => new Set(props.usedCategoryIds ?? []));
const selectedCategory = computed(() => resolveStoryCategory(storyCategories.value, props.modelValue));
const selectedLabel = computed(() => selectedCategory.value?.label ?? 'None');
const selectedColorKey = computed(() => storyCategoryColorKey(storyCategories.value, props.modelValue, 'neutral'));
const noneDotClass = 'rounded-full border border-dashed border-[color:var(--ui-text-muted)] bg-transparent';

const swatchColor = (swatch: string) => `var(--story-phase-${swatch}-500)`;

function makeInlineId(prefix: string) {
  const randomPart = globalThis.crypto?.randomUUID?.().slice(0, 8) ?? Math.random().toString(16).slice(2, 10);
  return `${prefix}-${randomPart}`;
}

function uniqueLabel(base: string, labels: string[]) {
  const existing = new Set(labels.map((label) => label.trim().toLocaleLowerCase()).filter(Boolean));
  if (!existing.has(base.toLocaleLowerCase())) return base;
  let index = 2;
  while (existing.has(`${base} ${index}`.toLocaleLowerCase())) index += 1;
  return `${base} ${index}`;
}

function startEdit() {
  draft.value = cloneStoryCategories(storyCategories.value);
  editMode.value = true;
  inlineError.value = null;
}

function cancelEdit() {
  editMode.value = false;
  draft.value = [];
  inlineError.value = null;
  pendingDeletedUsedCategoryIds.value = [];
}

async function saveEdit() {
  const normalized = draft.value
    .map((category, index) => ({
      ...category,
      label: category.label.trim(),
      sortOrder: index
    }))
    .filter((category) => category.label.length > 0);

  const duplicate = normalized.find((category, index) => (
    normalized.findIndex((candidate) => candidate.label.toLocaleLowerCase() === category.label.toLocaleLowerCase()) !== index
  ));
  if (duplicate) {
    inlineError.value = `Category "${duplicate.label}" is duplicated.`;
    return;
  }

  setStoryCategories(normalized);
  await persistNow();
  for (const categoryId of pendingDeletedUsedCategoryIds.value) {
    emit('category-deleted', categoryId);
  }
  editMode.value = false;
  draft.value = [];
  inlineError.value = null;
  pendingDeletedUsedCategoryIds.value = [];
}

function addCategory() {
  const label = uniqueLabel('Category', draft.value.map((category) => category.label));
  const next: StoryCategory = {
    id: makeInlineId('story-category'),
    label,
    swatch: pickAutoStoryCategorySwatch(draft.value, label),
    enabled: true,
    sortOrder: draft.value.length
  };
  draft.value = [...draft.value, next];
}

function removeCategory(categoryId: string) {
  const category = draft.value.find((item) => item.id === categoryId);
  if (!category) return;

  if (usedIds.value.has(categoryId)) {
    const confirmed = window.confirm(
      `Delete "${category.label}"? Existing phases and memories using it will become uncategorized.`
    );
    if (!confirmed) return;
    if (!pendingDeletedUsedCategoryIds.value.includes(categoryId)) {
      pendingDeletedUsedCategoryIds.value = [...pendingDeletedUsedCategoryIds.value, categoryId];
    }
    if (props.modelValue === categoryId) emit('update:modelValue', null);
  }

  draft.value = draft.value.filter((item) => item.id !== categoryId);
}

function selectCategory(categoryId: string | null) {
  emit('update:modelValue', categoryId);
  open.value = false;
}

function updateDraftSwatch(categoryId: string, swatch: JournalPresetSwatch) {
  draft.value = draft.value.map((category) => (
    category.id === categoryId ? { ...category, swatch } : category
  ));
}
</script>

<template>
  <UPopover
    v-model:open="open"
    :content="{ side: 'bottom', align: 'start', sideOffset: 4, collisionPadding: 12 }"
  >
    <button
      type="button"
      class="flex h-10 min-h-10 w-full items-center justify-between gap-2 rounded-md border border-default/70 bg-[color:var(--habit-modal-flat-bg)] px-3 text-left text-sm font-medium leading-5 shadow-none transition-colors hover:bg-muted/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
    >
      <span class="flex min-w-0 items-center gap-2 truncate">
        <span
          class="h-3 w-3 shrink-0"
          :class="selectedCategory ? 'rounded-full border border-black/8 dark:border-white/15' : noneDotClass"
          :style="selectedCategory ? { backgroundColor: swatchColor(selectedColorKey) } : undefined"
        />
        <span class="truncate">{{ selectedLabel }}</span>
      </span>
      <UIcon name="i-lucide-chevron-down" class="size-4 shrink-0 text-muted" />
    </button>

    <template #content>
      <div class="w-[21rem] max-w-[calc(100vw-2rem)] rounded-md bg-default p-2 shadow-lg ring ring-default">
        <template v-if="!editMode">
          <button
            type="button"
            class="flex min-h-9 w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted/25"
            @click="selectCategory(null)"
          >
            <span class="h-3.5 w-3.5 shrink-0" :class="noneDotClass" />
            <span class="flex-1 truncate">None</span>
            <UIcon v-if="!modelValue" name="i-lucide-check" class="size-4 shrink-0 text-primary" />
          </button>
          <button
            v-for="category in storyCategories.filter((item) => item.enabled)"
            :key="category.id"
            type="button"
            class="flex min-h-9 w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted/25"
            @click="selectCategory(category.id)"
          >
            <span
              class="h-3.5 w-3.5 shrink-0 rounded-full border border-black/8 dark:border-white/15"
              :style="{ backgroundColor: swatchColor(category.swatch) }"
            />
            <span class="flex-1 truncate">{{ category.label }}</span>
            <UIcon v-if="modelValue === category.id" name="i-lucide-check" class="size-4 shrink-0 text-primary" />
          </button>
          <div class="mt-2 flex justify-end border-t border-[color:var(--ui-border)] px-1 pt-2 pb-1">
            <UButton
              color="primary"
              variant="soft"
              size="xs"
              class="justify-start px-3 text-sm"
              @click.stop="startEdit"
            >
              Edit
            </UButton>
          </div>
        </template>

        <template v-else>
          <div class="max-h-[19rem] space-y-2 overflow-y-auto pr-1">
            <div
              v-for="category in draft"
              :key="category.id"
              class="rounded-lg bg-muted/20 p-2"
            >
              <div class="flex items-center gap-2">
                <UInput
                  v-model="category.label"
                  size="sm"
                  variant="ghost"
                  class="min-w-0 flex-1"
                  :ui="{ base: 'h-8 min-h-8 rounded-md border-transparent bg-default/80 px-2.5 text-sm shadow-none hover:!bg-default/80 focus:!bg-default/80 focus:ring-0 focus-visible:!ring-0' }"
                />
                <UButton
                  size="xs"
                  color="error"
                  variant="ghost"
                  icon="i-lucide-trash-2"
                  aria-label="Delete category"
                  @click="removeCategory(category.id)"
                />
              </div>
              <div class="mt-2 grid grid-cols-7 gap-2">
                <button
                  v-for="swatch in STORY_CATEGORY_SWATCH_OPTIONS"
                  :key="swatch.value"
                  type="button"
                  class="flex size-7 items-center justify-center rounded-full border transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                  :class="category.swatch === swatch.value
                    ? 'border-[color:var(--ui-bg)] bg-[color:var(--ui-bg)] ring-2 ring-[color:var(--ui-text-highlighted)] shadow-sm'
                    : 'border-default/60 bg-muted/10'"
                  :aria-label="`Use ${swatch.label}`"
                  :title="swatch.label"
                  @click="updateDraftSwatch(category.id, swatch.value)"
                >
                  <span
                    class="size-[18px] rounded-full border border-black/8 dark:border-white/15"
                    :style="{ backgroundColor: swatchColor(swatch.value) }"
                  />
                </button>
              </div>
            </div>
          </div>
          <UAlert v-if="inlineError" color="error" variant="soft" :title="inlineError" class="mt-2" />
          <div class="mt-2 flex items-center justify-between gap-2 border-t border-[color:var(--ui-border)] px-1 pt-2 pb-1">
            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-lucide-plus"
              class="justify-start px-3 text-sm"
              @click="addCategory"
            >
              Add
            </UButton>
            <div class="flex items-center gap-1">
              <UButton size="xs" color="neutral" variant="ghost" @click="cancelEdit">Cancel</UButton>
              <UButton size="xs" color="neutral" variant="outline" class="app-soft-primary-action" @click="saveEdit">Save</UButton>
            </div>
          </div>
        </template>
      </div>
    </template>
  </UPopover>
</template>
