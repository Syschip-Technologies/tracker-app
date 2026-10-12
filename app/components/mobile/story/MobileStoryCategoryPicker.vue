<script setup lang="ts">
import type { StoryCategory } from '~~/lib/domain/story'
import { STORY_CATEGORY_SWATCH_OPTIONS, cloneStoryCategories, pickAutoStoryCategorySwatch, resolveStoryCategory } from '~~/lib/domain/story'

const model = defineModel<string | null>({ default: null })
const props = withDefaults(defineProps<{
  categories: StoryCategory[]
  usedCategoryIds?: string[]
  clearCategoryReferences?: (categoryIds: string[]) => Promise<void>
}>(), { usedCategoryIds: () => [] })

const { setStoryCategories, persistNow } = useUserPreferences()
const open = ref(false)
const editing = ref(false)
const saving = ref(false)
const error = ref('')
const draft = ref<StoryCategory[]>([])
const deleteCandidate = ref<StoryCategory | null>(null)
const deletedIds = ref<string[]>([])
const listEl = ref<HTMLElement | null>(null)
const selected = computed(() => resolveStoryCategory(props.categories, model.value))
const enabledCategories = computed(() => props.categories.filter(item => item.enabled))
const usedIds = computed(() => new Set(props.usedCategoryIds))
const pickerEditButtonClass = 'mobile-icon-button--header relative h-8 min-h-0 justify-center rounded-full border-transparent px-3 py-1 text-xs font-bold before:absolute before:-inset-1.5'

const reorder = useMobileListReorder<StoryCategory>({
  items: () => draft.value,
  setItems: items => { draft.value = items.map((item, index) => ({ ...item, sortOrder: index })) },
  itemKey: item => item.id,
  listElement: listEl,
  disabled: () => saving.value
})

function choose(id: string | null) {
  model.value = id && model.value === id ? null : id
  open.value = false
}

function beginEdit() {
  if (!props.clearCategoryReferences) return
  draft.value = cloneStoryCategories(props.categories)
  deletedIds.value = []
  error.value = ''
  editing.value = true
  open.value = false
}

function addCategory() {
  const label = `Category ${draft.value.length + 1}`
  draft.value.push({
    id: `story-category-${crypto.randomUUID().slice(0, 8)}`,
    label,
    swatch: pickAutoStoryCategorySwatch(draft.value, label),
    enabled: true,
    sortOrder: draft.value.length
  })
}

function requestDelete(category: StoryCategory) {
  if (usedIds.value.has(category.id)) deleteCandidate.value = category
  else removeCategory(category.id)
}

function removeCategory(id: string) {
  if (props.categories.some(category => category.id === id)) deletedIds.value = [...new Set([...deletedIds.value, id])]
  draft.value = draft.value.filter(category => category.id !== id)
  if (model.value === id) model.value = null
  deleteCandidate.value = null
}

async function save() {
  if (!props.clearCategoryReferences) return
  const normalized = draft.value.map((category, index) => ({ ...category, label: category.label.trim(), sortOrder: index }))
  if (normalized.some(category => !category.label)) {
    error.value = 'Give every category a name.'
    return
  }
  if (new Set(normalized.map(category => category.label.toLocaleLowerCase())).size !== normalized.length) {
    error.value = 'Each category needs a different name.'
    return
  }
  if (new Set(normalized.map(category => category.swatch)).size !== normalized.length) {
    error.value = 'Each category needs a different color.'
    return
  }
  saving.value = true
  error.value = ''
  try {
    const usedDeletedIds = deletedIds.value.filter(id => usedIds.value.has(id))
    setStoryCategories(normalized)
    await persistNow()
    if (usedDeletedIds.length) await props.clearCategoryReferences(usedDeletedIds)
    editing.value = false
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not save categories.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="w-full min-w-0 max-w-full">
    <MobileStoryMetadataTrigger
      label="Category"
      :value="selected?.label"
      :swatch="selected?.swatch"
      :aria-label="selected ? `Category: ${selected.label}` : 'Choose category'"
      @click="open = true"
    />
  </div>

  <MobileBottomSheet v-model:open="open" title="Category" header-tone="ledger" :avoid-tab-bar="false" roomy-bottom>
    <template #actions>
      <UButton
        v-if="clearCategoryReferences"
        type="button"
        label="Edit"
        size="xs"
        color="neutral"
        variant="soft"
        :class="pickerEditButtonClass"
        aria-label="Edit categories"
        @click="beginEdit"
      />
    </template>

    <div class="grid min-w-0 grid-cols-2 gap-2 pt-2">
      <MobileStoryMetadataOption
        v-for="category in enabledCategories"
        :key="category.id"
        :label="category.label"
        :swatch="category.swatch"
        :selected="model === category.id"
        :aria-pressed="model === category.id"
        @click="choose(category.id)"
      />
      <MobileStoryMetadataOption
        label="None"
        :selected="!model"
        :aria-pressed="!model"
        @click="choose(null)"
      />
    </div>
    <MobileEmptyState v-if="!enabledCategories.length && clearCategoryReferences" class="mt-2" title="No categories yet" :show-icon="false">
      <UButton color="primary" variant="solid" icon="i-lucide-plus" label="Create category" class="min-h-11 rounded-full font-bold" @click="beginEdit" />
    </MobileEmptyState>
    <MobileEmptyState v-else-if="!enabledCategories.length" class="mt-2" title="No categories available" description="You can leave this item uncategorized." :show-icon="false" />
  </MobileBottomSheet>

  <MobileBottomSheet v-model:open="editing" title="Edit categories" description="Rename, recolor, or reorder your categories." header-tone="ledger" :avoid-tab-bar="false" roomy-bottom :dismissible="!saving">
    <div ref="listEl" class="mobile-group mt-2 min-w-0 max-w-full">
      <div v-for="category in draft" :key="category.id" :data-mobile-reorder-id="category.id" class="mobile-reorder-row border-b border-[var(--mobile-ledger-divider)] px-2.5 py-2 last:border-b-0" :data-dragging="reorder.activeId.value === category.id">
        <div class="flex min-w-0 items-center gap-2">
          <button type="button" data-reorder-handle class="inline-flex min-h-11 w-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-full text-[color:var(--mobile-ledger-muted)] active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[color-mix(in_srgb,var(--ui-primary)_45%,transparent)]" :aria-label="`Drag ${category.label || 'category'} to reorder`" @pointerdown="reorder.start($event, category.id)">
            <UIcon name="i-lucide-grip-vertical" class="size-4" aria-hidden="true" />
          </button>
          <UInput v-model="category.label" size="md" maxlength="40" class="min-w-0 flex-1" :ui="{ base: 'text-base' }" aria-label="Category name" />
          <UButton color="error" variant="soft" square icon="i-lucide-trash-2" class="mobile-icon-button mobile-icon-button--danger shrink-0" :aria-label="`Delete ${category.label || 'category'}`" @click="requestDelete(category)" />
        </div>
        <div class="mt-1 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 pb-1 pl-9 pr-9">
          <span class="text-sm font-semibold text-[color:var(--mobile-ledger-heading)]">Color</span>
          <USelect v-model="category.swatch" :items="STORY_CATEGORY_SWATCH_OPTIONS" value-key="value" label-key="label" size="md" class="min-w-0 w-full" :aria-label="`${category.label} color`" />
        </div>
      </div>
    </div>
    <MobileErrorState v-if="error" class="mt-3 min-w-0 max-w-full [overflow-wrap:anywhere]" title="Categories not saved" :message="error" />
    <template #footer>
      <div class="grid min-w-0 grid-cols-2 gap-2">
        <UButton color="neutral" variant="soft" block class="min-h-11 justify-center rounded-full font-bold" icon="i-lucide-plus" :disabled="draft.length >= STORY_CATEGORY_SWATCH_OPTIONS.length" @click="addCategory">Add category</UButton>
        <UButton color="primary" variant="solid" block class="min-h-11 justify-center rounded-full font-bold" icon="i-lucide-check" :loading="saving" @click="save">Save</UButton>
      </div>
    </template>
  </MobileBottomSheet>

  <MobileConfirmDialog v-if="deleteCandidate" :open="!!deleteCandidate" title="Delete category?" :description="`Delete “${deleteCandidate.label}”? Existing memories and phases will become uncategorized.`" @update:open="value => { if (!value) deleteCandidate = null }" @confirm="removeCategory(deleteCandidate.id)" />
</template>
