<script setup lang="ts">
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
  allowEdit?: boolean;
  disabled?: boolean;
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
const draggedCategoryIndex = ref<number | null>(null);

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
const canAddCategory = computed(() => draft.value.length < STORY_CATEGORY_SWATCH_OPTIONS.length);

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
  if (props.disabled) return;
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
  const duplicateSwatch = normalized.find((category, index) => (
    normalized.findIndex((candidate) => candidate.swatch === category.swatch) !== index
  ));
  if (duplicateSwatch) {
    inlineError.value = 'Each category must use a different color.';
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
  if (!canAddCategory.value) return;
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

function categoryUnavailableSwatches(categoryId: string) {
  return draft.value
    .filter((category) => category.id !== categoryId)
    .map((category) => category.swatch);
}

function startCategoryDrag(index: number, event: DragEvent) {
  draggedCategoryIndex.value = index;
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
}

function dropCategory(index: number) {
  const fromIndex = draggedCategoryIndex.value;
  draggedCategoryIndex.value = null;
  if (fromIndex == null || fromIndex === index) return;
  const next = [...draft.value];
  const [moved] = next.splice(fromIndex, 1);
  if (!moved) return;
  next.splice(index, 0, moved);
  draft.value = next;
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
  if (props.disabled) return;
  emit('update:modelValue', categoryId);
  open.value = false;
}

function handleOpenChange(value: boolean) {
  if (!props.disabled) open.value = value;
}

</script>

<template>
  <UPopover
    :open="props.disabled ? false : open"
    @update:open="handleOpenChange"
    :content="{ side: 'bottom', align: 'start', sideOffset: 4, collisionPadding: 12 }"
  >
    <button
      type="button"
      class="flex h-10 min-h-10 w-full items-center justify-between gap-2 rounded-md border border-default/70 bg-[color:var(--habit-modal-flat-bg)] px-3 text-left text-sm font-medium leading-5 shadow-none transition-colors hover:bg-muted/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:cursor-default disabled:opacity-70 disabled:hover:bg-[color:var(--habit-modal-flat-bg)]"
      :disabled="props.disabled"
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
      <div class="w-max min-w-[var(--reka-popover-trigger-width)] max-w-[calc(100vw-2rem)] rounded-md bg-default p-2 shadow-lg ring ring-default">
        <template v-if="!editMode">
          <button
            v-for="category in storyCategories.filter((item) => item.enabled)"
            :key="category.id"
            type="button"
            class="flex min-h-9 w-max min-w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted/25"
            @click="selectCategory(category.id)"
          >
            <span
              class="h-3.5 w-3.5 shrink-0 rounded-full border border-black/8 dark:border-white/15"
              :style="{ backgroundColor: swatchColor(category.swatch) }"
            />
            <span class="max-w-[18rem] flex-1 truncate whitespace-nowrap">{{ category.label }}</span>
            <UIcon v-if="modelValue === category.id" name="i-lucide-check" class="size-4 shrink-0 text-primary" />
          </button>
          <button
            type="button"
            class="flex min-h-9 w-max min-w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted/25"
            @click="selectCategory(null)"
          >
            <span class="h-3.5 w-3.5 shrink-0" :class="noneDotClass" />
            <span class="max-w-[18rem] flex-1 truncate whitespace-nowrap">None</span>
            <UIcon v-if="!modelValue" name="i-lucide-check" class="size-4 shrink-0 text-primary" />
          </button>
          <div v-if="allowEdit !== false" class="mt-2 flex justify-end border-t border-[color:var(--ui-border)] px-1 pt-2 pb-1">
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
          <div class="max-h-80 space-y-2 overflow-y-auto overscroll-contain p-1">
            <div
              v-for="(category, categoryIndex) in draft"
              :key="category.id"
              class="flex w-max min-w-full items-center gap-2 rounded-md border border-default/70 bg-[color:var(--home-panel-elevated-bg)] px-2 py-2"
              draggable="true"
              @dragstart="startCategoryDrag(categoryIndex, $event)"
              @dragend="draggedCategoryIndex = null"
              @dragover.prevent
              @drop.prevent="dropCategory(categoryIndex)"
            >
              <StoryCategorySwatchPicker
                v-model="category.swatch"
                :disabled-values="categoryUnavailableSwatches(category.id)"
              />
              <UInput
                v-model="category.label"
                placeholder="Category name"
                class="w-[12rem] min-w-0 flex-1"
                :ui="{ base: 'h-9' }"
              />
              <UButton
                size="xs"
                color="error"
                variant="ghost"
                icon="i-lucide-x"
                aria-label="Delete category"
                @click="removeCategory(category.id)"
              />
              <button
                type="button"
                class="inline-flex size-8 shrink-0 cursor-grab items-center justify-center rounded-md text-muted hover:bg-muted/25 hover:text-default"
                aria-label="Drag to reorder category"
              >
                <UIcon name="i-lucide-grip-vertical" class="size-4" />
              </button>
            </div>
          </div>
          <UAlert v-if="inlineError" color="error" variant="soft" :title="inlineError" class="mt-2" />
          <div class="mt-2 flex items-center justify-between gap-2 border-t border-[color:var(--ui-border)] px-1 pt-2 pb-1">
            <UTooltip text="All category colors are in use" :disabled="canAddCategory" :content="{ side: 'top' }">
              <span class="inline-flex">
                <UButton
                  size="sm"
                  color="primary"
                  variant="subtle"
                  :disabled="!canAddCategory"
                  @click="addCategory"
                >
                  Add category
                </UButton>
              </span>
            </UTooltip>
            <div class="flex items-center gap-1">
              <UButton size="sm" color="neutral" variant="ghost" @click="cancelEdit">Cancel</UButton>
              <UButton size="sm" color="primary" variant="solid" @click="saveEdit">Save</UButton>
            </div>
          </div>
        </template>
      </div>
    </template>
  </UPopover>
</template>
