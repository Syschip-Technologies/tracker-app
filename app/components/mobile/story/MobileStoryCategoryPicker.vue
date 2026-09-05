<script setup lang="ts">
import type { StoryCategory } from '~~/lib/domain/story'
import { STORY_CATEGORY_SWATCH_OPTIONS, cloneStoryCategories, pickAutoStoryCategorySwatch, resolveStoryCategory } from '~~/lib/domain/story'

const model = defineModel<string | null>({ default: null })
const props = defineProps<{
  categories: StoryCategory[]
  usedCategoryIds: string[]
  clearCategoryReferences: (categoryIds: string[]) => Promise<void>
}>()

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
const usedIds = computed(() => new Set(props.usedCategoryIds))
const swatchColor = (swatch: string) => `var(--story-phase-${swatch}-500, var(--story-phase-neutral-500))`

const reorder = useMobileListReorder<StoryCategory>({
  items: () => draft.value,
  setItems: items => { draft.value = items.map((item, index) => ({ ...item, sortOrder: index })) },
  itemKey: item => item.id,
  listElement: listEl,
  disabled: () => saving.value
})

function choose(id: string | null) {
  model.value = id
  open.value = false
}

function beginEdit() {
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
  <div class="flex items-stretch gap-2">
    <button type="button" class="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 rounded-md border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] px-3 text-left" @click="open = true">
      <span class="flex min-w-0 items-center gap-2">
        <span class="size-3 shrink-0 rounded-full border border-black/10 dark:border-white/15" :class="selected ? '' : 'border-dashed bg-transparent'" :style="selected ? { backgroundColor: swatchColor(selected.swatch) } : undefined" />
        <span class="min-w-0 flex-1 text-sm font-semibold text-[color:var(--mobile-ledger-heading)]">{{ selected?.label ?? 'None' }}</span>
      </span>
      <UIcon name="i-lucide-chevron-down" class="size-4 shrink-0 text-[color:var(--mobile-ledger-muted)]" />
    </button>
    <UButton color="neutral" variant="soft" label="Edit" class="shrink-0 rounded-full px-3" aria-label="Edit story categories" @click="beginEdit" />
  </div>

  <MobileBottomSheet v-model:open="open" title="Category" :avoid-tab-bar="false" header-tone="ledger" roomy-bottom>
    <div class="grid grid-cols-2 gap-2 pt-2">
      <button v-for="category in categories.filter(item => item.enabled)" :key="category.id" type="button" class="flex min-h-11 items-center gap-2 rounded-md bg-[color:var(--mobile-ledger-field)] px-3 text-left text-sm font-bold" @click="choose(category.id)">
        <span class="size-3 shrink-0 rounded-full" :style="{ backgroundColor: swatchColor(category.swatch) }" />
        <span class="min-w-0 flex-1">{{ category.label }}</span>
        <UIcon v-if="model === category.id" name="i-lucide-check" class="size-4 shrink-0 text-primary" />
      </button>
      <button type="button" class="flex min-h-11 items-center gap-2 rounded-md bg-[color:var(--mobile-ledger-field)] px-3 text-left text-sm font-bold" @click="choose(null)">
        <span class="size-3 shrink-0 rounded-full border border-dashed border-[color:var(--mobile-ledger-muted)]" />
        <span class="min-w-0 flex-1">None</span>
        <UIcon v-if="!model" name="i-lucide-check" class="size-4 shrink-0 text-primary" />
      </button>
    </div>
  </MobileBottomSheet>

  <MobileBottomSheet v-model:open="editing" title="Edit categories" :avoid-tab-bar="false" header-tone="ledger" roomy-bottom :dismissible="!saving">
    <div ref="listEl" class="space-y-2 pt-2">
      <div v-for="category in draft" :key="category.id" :data-mobile-reorder-id="category.id" class="mobile-reorder-row flex min-h-12 items-center gap-2 rounded-md bg-[color:var(--mobile-ledger-field)] px-2" :data-reorder-active="reorder.activeId.value === category.id || undefined">
        <button type="button" data-reorder-handle class="grid size-10 shrink-0 touch-none place-items-center text-[color:var(--mobile-ledger-muted)]" aria-label="Hold and drag to reorder" @pointerdown="reorder.start($event, category.id)">
          <UIcon name="i-lucide-grip-vertical" class="size-4" />
        </button>
        <USelect v-model="category.swatch" :items="STORY_CATEGORY_SWATCH_OPTIONS" value-key="value" label-key="label" size="sm" class="w-24 shrink-0" />
        <UInput v-model="category.label" size="sm" maxlength="40" class="min-w-0 flex-1" aria-label="Category name" />
        <UButton color="error" variant="soft" size="xs" square icon="i-lucide-trash-2" class="shrink-0 rounded-full" aria-label="Delete category" @click="requestDelete(category)" />
      </div>
      <UAlert v-if="error" color="error" variant="soft" :title="error" />
    </div>
    <template #footer>
      <div class="grid grid-cols-2 gap-2">
        <UButton color="neutral" variant="outline" class="min-h-11 justify-center rounded-full" icon="i-lucide-plus" :disabled="draft.length >= STORY_CATEGORY_SWATCH_OPTIONS.length" @click="addCategory">Add category</UButton>
        <UButton color="primary" variant="solid" class="min-h-11 justify-center rounded-full" icon="i-lucide-check" :loading="saving" @click="save">Save</UButton>
      </div>
    </template>
  </MobileBottomSheet>

  <MobileConfirmDialog v-if="deleteCandidate" :open="!!deleteCandidate" title="Delete category?" :description="`Delete “${deleteCandidate.label}”? Existing memories and phases will become uncategorized.`" @update:open="value => { if (!value) deleteCandidate = null }" @confirm="removeCategory(deleteCandidate.id)" />
</template>
