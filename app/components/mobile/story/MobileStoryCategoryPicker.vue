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
    <button type="button" class="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 rounded-md border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] px-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" @click="open = true">
      <span class="flex min-w-0 items-center gap-2">
        <span class="size-3 shrink-0 rounded-full border border-black/10 dark:border-white/15" :class="selected ? '' : 'border-dashed bg-transparent'" :style="selected ? { backgroundColor: swatchColor(selected.swatch) } : undefined" />
        <span class="min-w-0 flex-1 text-sm font-semibold text-[color:var(--mobile-ledger-heading)]">{{ selected?.label ?? 'None' }}</span>
      </span>
      <UIcon name="i-lucide-chevron-down" class="size-4 shrink-0 text-[color:var(--mobile-ledger-muted)]" />
    </button>
    <UButton color="neutral" variant="soft" icon="i-lucide-settings-2" square class="size-11 shrink-0 rounded-full" aria-label="Edit story categories" @click="beginEdit" />
  </div>

  <MobileBottomSheet v-model:open="open" title="Choose category" :avoid-tab-bar="false" roomy-bottom>
    <div class="mobile-group mt-2">
      <MobileActionRow v-for="category in categories.filter(item => item.enabled)" :key="category.id" :title="category.label" @click="choose(category.id)">
        <template #leading><span class="size-3 shrink-0 rounded-full" :style="{ backgroundColor: swatchColor(category.swatch) }" /></template>
        <template #trailing><UIcon v-if="model === category.id" name="i-lucide-check" class="size-5 shrink-0 text-primary" /><span v-else class="size-5" /></template>
      </MobileActionRow>
      <MobileActionRow title="None" @click="choose(null)">
        <template #leading><span class="size-3 shrink-0 rounded-full border border-dashed border-[color:var(--mobile-ledger-muted)]" /></template>
        <template #trailing><UIcon v-if="!model" name="i-lucide-check" class="size-5 shrink-0 text-primary" /><span v-else class="size-5" /></template>
      </MobileActionRow>
    </div>
  </MobileBottomSheet>

  <MobileBottomSheet v-model:open="editing" title="Edit categories" description="Rename, recolor, or reorder your categories." :avoid-tab-bar="false" roomy-bottom :dismissible="!saving">
    <div ref="listEl" class="space-y-2 pt-2">
      <div v-for="category in draft" :key="category.id" :data-mobile-reorder-id="category.id" class="mobile-reorder-row rounded-[var(--mobile-surface-radius)] bg-[color:var(--mobile-ledger-field)] p-2.5" :data-reorder-active="reorder.activeId.value === category.id || undefined">
        <div class="flex min-w-0 items-center gap-2">
          <button type="button" data-reorder-handle class="grid size-10 shrink-0 touch-none place-items-center text-[color:var(--mobile-ledger-muted)]" aria-label="Hold and drag to reorder" @pointerdown="reorder.start($event, category.id)">
            <UIcon name="i-lucide-grip-vertical" class="size-4" />
          </button>
          <UInput v-model="category.label" size="md" maxlength="40" class="min-w-0 flex-1" aria-label="Category name" />
          <UButton color="error" variant="soft" square icon="i-lucide-trash-2" class="mobile-icon-button shrink-0 rounded-full" aria-label="Delete category" @click="requestDelete(category)" />
        </div>
        <div class="mt-2 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 pl-10">
          <span class="text-xs font-semibold text-[color:var(--mobile-ledger-muted)]">Color</span>
          <USelect v-model="category.swatch" :items="STORY_CATEGORY_SWATCH_OPTIONS" value-key="value" label-key="label" size="sm" class="min-w-0 w-full" :aria-label="`${category.label} color`" />
        </div>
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
