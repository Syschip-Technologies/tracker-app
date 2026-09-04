<script setup lang="ts">
import type { JournalStatusOption, JournalStatusSelections, JournalStatusSeries, JournalTag } from '~~/lib/domain/journal'
import {
  JOURNAL_STATUS_MAX_OPTIONS,
  JOURNAL_SWATCH_OPTIONS,
  cloneJournalStatusSeries,
  cloneJournalTags,
  pickAutoJournalTagSwatch
} from '~~/lib/domain/journal'
import { journalDotStyle, journalSelectedStyle, journalSwatchColorValue } from '~/utils/journalUi'

type JournalPicker = { type: 'status'; seriesId: string } | { type: 'tags' }
type MetadataDraftItem = JournalStatusOption | JournalTag
type MetadataDeleteCandidate =
  | { kind: 'status'; seriesId: string; optionId: string; label: string }
  | { kind: 'tag'; tagId: string; label: string }
type MetadataDeleteTarget = MetadataDeleteCandidate & { used: boolean }

const props = defineProps<{
  picker: JournalPicker | null
  statusSelections: JournalStatusSelections
  tagIds: string[]
}>()

const emit = defineEmits<{
  close: []
  'update:statusSelections': [value: JournalStatusSelections]
  'update:tagIds': [value: string[]]
}>()

const {
  journalStatusSeries,
  journalTags,
  setJournalStatusSeries,
  setJournalTags,
  persistNow
} = useUserPreferences()
const { removeMetadataReferences } = useJournalData()
const manager = ref<'status' | 'tags' | null>(null)
const editingSeriesId = ref<string | null>(null)
const statusDraft = ref<JournalStatusSeries | null>(null)
const tagDraft = ref<JournalTag[]>([])
const saving = ref(false)
const error = ref<string | null>(null)
const pendingMetadataDelete = ref<MetadataDeleteTarget | null>(null)
const reorderListEl = ref<HTMLElement | null>(null)

const enabledSeries = computed(() => journalStatusSeries.value.filter(series => series.enabled))
const enabledTags = computed(() => journalTags.value
  .filter(tag => tag.enabled)
  .sort((a, b) => a.sortOrder - b.sortOrder))
const activeSeries = computed(() => {
  const picker = props.picker
  if (picker?.type !== 'status') return null
  return enabledSeries.value.find(series => series.id === picker.seriesId) ?? null
})
const pickerOptionClass = 'flex min-h-11 min-w-0 items-center gap-2 rounded-md border px-3 text-left text-sm font-semibold transition-transform active:scale-[0.98]'
const pickerEditButtonClass = 'mobile-icon-button--header h-8 min-h-0 justify-center rounded-lg border-transparent px-3 py-1 text-xs font-bold'
const pickerOptionStateClass = (selected: boolean) => selected
  ? 'text-[color:var(--mobile-ledger-heading)]'
  : 'border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] text-[color:var(--mobile-ledger-text)]'
const withoutStatusSelection = (selections: JournalStatusSelections, seriesId: string) => Object.fromEntries(
  Object.entries(selections).filter(([key]) => key !== seriesId)
) as JournalStatusSelections

watch(() => props.picker, (picker) => {
  if (picker) return
  manager.value = null
  error.value = null
})

const selectStatus = (seriesId: string, optionId: string) => {
  const next = props.statusSelections[seriesId] === optionId
    ? withoutStatusSelection(props.statusSelections, seriesId)
    : { ...props.statusSelections, [seriesId]: optionId }
  emit('update:statusSelections', next)
  emit('close')
}

const toggleTag = (tagId: string) => {
  emit('update:tagIds', props.tagIds.includes(tagId)
    ? props.tagIds.filter(id => id !== tagId)
    : [...props.tagIds, tagId])
}

const openStatusManager = (series: JournalStatusSeries) => {
  editingSeriesId.value = series.id
  statusDraft.value = cloneJournalStatusSeries([series])[0] ?? null
  error.value = null
  manager.value = 'status'
}

const openTagManager = () => {
  tagDraft.value = cloneJournalTags(journalTags.value)
  error.value = null
  manager.value = 'tags'
}

const swatchAt = (index: number) => JOURNAL_SWATCH_OPTIONS[index % JOURNAL_SWATCH_OPTIONS.length]?.value ?? 'blue'
const cycleSwatch = (current: string) => {
  const index = JOURNAL_SWATCH_OPTIONS.findIndex(option => option.value === current)
  return swatchAt(index + 1)
}

const metadataReorder = useMobileListReorder<MetadataDraftItem>({
  items: () => manager.value === 'status'
    ? (statusDraft.value?.options ?? [])
    : manager.value === 'tags'
      ? tagDraft.value
      : [],
  setItems: (items) => {
    if (manager.value === 'status' && statusDraft.value) {
      statusDraft.value.options = (items as JournalStatusOption[]).map((option, index) => ({ ...option, sortOrder: index }))
    } else if (manager.value === 'tags') {
      tagDraft.value = (items as JournalTag[]).map((tag, index) => ({ ...tag, sortOrder: index }))
    }
  },
  itemKey: item => item.id,
  listElement: reorderListEl,
  disabled: () => saving.value
})

const addStatusOption = () => {
  if (!statusDraft.value || statusDraft.value.options.length >= JOURNAL_STATUS_MAX_OPTIONS) return
  const index = statusDraft.value.options.length
  statusDraft.value.options.push({
    id: `option-${crypto.randomUUID().slice(0, 8)}`,
    label: 'New option',
    swatch: swatchAt(index),
    sortOrder: index
  })
}

const addTag = () => {
  const index = tagDraft.value.length
  tagDraft.value.push({
    id: `tag-${crypto.randomUUID().slice(0, 8)}`,
    label: 'New tag',
    swatch: pickAutoJournalTagSwatch(tagDraft.value),
    enabled: true,
    sortOrder: index
  })
}

const removeMetadataDraftItem = (target: MetadataDeleteCandidate) => {
  if (target.kind === 'status' && statusDraft.value) {
    statusDraft.value.options = statusDraft.value.options.filter(option => option.id !== target.optionId)
    return
  }
  if (target.kind === 'tag') tagDraft.value = tagDraft.value.filter(tag => tag.id !== target.tagId)
}

const metadataUsage = async (target: MetadataDeleteCandidate) => {
  try {
    const query = target.kind === 'status'
      ? { kind: 'status', seriesId: target.seriesId, optionId: target.optionId }
      : { kind: 'tag', tagId: target.tagId }
    const result = await $fetch<{ usedDays: number }>('/api/journal/metadata-usage', { query })
    return Number(result.usedDays) > 0
  } catch {
    return true
  }
}

const requestMetadataDelete = async (target: MetadataDeleteCandidate) => {
  const persisted = target.kind === 'status'
    ? journalStatusSeries.value.some(series => series.id === target.seriesId && series.options.some(option => option.id === target.optionId))
    : journalTags.value.some(tag => tag.id === target.tagId)
  if (!persisted) {
    removeMetadataDraftItem(target)
    return
  }
  pendingMetadataDelete.value = { ...target, used: await metadataUsage(target) }
}

const confirmMetadataDelete = () => {
  if (!pendingMetadataDelete.value) return
  removeMetadataDraftItem(pendingMetadataDelete.value)
  pendingMetadataDelete.value = null
}

const metadataDeleteOpen = computed({
  get: () => pendingMetadataDelete.value !== null,
  set: value => { if (!value) pendingMetadataDelete.value = null }
})
useMobileOverlayBack(metadataDeleteOpen, () => { metadataDeleteOpen.value = false })
const metadataDeleteDescription = computed(() => {
  const target = pendingMetadataDelete.value
  if (!target) return 'This cannot be undone.'
  const name = target.kind === 'tag' ? 'tag' : 'status option'
  return target.used
    ? `Delete this ${name}? It will also be removed from previous journal entries.`
    : `Delete this ${name}? This cannot be undone.`
})

const saveStatus = async () => {
  const draft = statusDraft.value
  const original = journalStatusSeries.value.find(series => series.id === editingSeriesId.value)
  if (!draft || !original) return
  const labels = draft.options.map(option => option.label.trim())
  if (draft.options.length < 2 || labels.some(label => !label)) {
    error.value = 'Keep at least two options and give each one a name.'
    return
  }
  saving.value = true
  error.value = null
  try {
    const deleted = original.options
      .filter(option => !draft.options.some(item => item.id === option.id))
      .map(option => ({ seriesId: original.id, optionId: option.id }))
    if (deleted.length) {
      await $fetch('/api/journal/metadata-cleanup', {
        method: 'POST',
        body: { statusOptions: deleted, tagIds: [] }
      })
      removeMetadataReferences({ statusOptions: deleted, tagIds: [] })
      const nextSelections = deleted.some(item => props.statusSelections[item.seriesId] === item.optionId)
        ? withoutStatusSelection(props.statusSelections, original.id)
        : { ...props.statusSelections }
      emit('update:statusSelections', nextSelections)
    }
    const normalized = {
      ...draft,
      label: draft.label.trim(),
      options: draft.options.map((option, index) => ({
        ...option,
        label: option.label.trim(),
        sortOrder: index
      }))
    }
    setJournalStatusSeries(journalStatusSeries.value.map(series => (
      series.id === normalized.id ? normalized : series
    )))
    await persistNow()
    manager.value = null
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not save status options.'
  } finally {
    saving.value = false
  }
}

const saveTags = async () => {
  if (tagDraft.value.some(tag => !tag.label.trim())) {
    error.value = 'Give every tag a name.'
    return
  }
  saving.value = true
  error.value = null
  try {
    const deletedIds = journalTags.value
      .filter(tag => !tagDraft.value.some(item => item.id === tag.id))
      .map(tag => tag.id)
    if (deletedIds.length) {
      await $fetch('/api/journal/metadata-cleanup', {
        method: 'POST',
        body: { statusOptions: [], tagIds: deletedIds }
      })
      removeMetadataReferences({ statusOptions: [], tagIds: deletedIds })
      emit('update:tagIds', props.tagIds.filter(id => !deletedIds.includes(id)))
    }
    setJournalTags(tagDraft.value.map((tag, index) => ({
      ...tag,
      label: tag.label.trim(),
      sortOrder: index
    })))
    await persistNow()
    manager.value = null
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not save tags.'
  } finally {
    saving.value = false
  }
}

watch(manager, (value) => {
  if (!value) metadataReorder.cancel()
})
</script>

<template>
  <MobileBottomSheet
    :open="props.picker !== null && manager === null"
    :layer="110"
    :avoid-tab-bar="false"
    header-tone="ledger"
    roomy-bottom
    :title="props.picker?.type === 'tags' ? 'Tags' : activeSeries?.label"
    @update:open="value => { if (!value) emit('close') }"
  >
    <template #actions>
      <UButton
        v-if="activeSeries"
        type="button"
        label="Edit"
        size="xs"
        color="neutral"
        variant="soft"
        :class="pickerEditButtonClass"
        :aria-label="`Edit ${activeSeries.label} options`"
        @click="openStatusManager(activeSeries)"
      />
      <UButton
        v-else-if="props.picker?.type === 'tags'"
        type="button"
        label="Edit"
        size="xs"
        color="neutral"
        variant="soft"
        :class="pickerEditButtonClass"
        aria-label="Edit tags"
        @click="openTagManager"
      />
    </template>

    <div v-if="activeSeries" class="grid grid-cols-2 gap-2 pt-2">
      <button
        v-for="option in activeSeries.options"
        :key="option.id"
        type="button"
        :class="[pickerOptionClass, pickerOptionStateClass(props.statusSelections[activeSeries.id] === option.id)]"
        :style="props.statusSelections[activeSeries.id] === option.id ? journalSelectedStyle(option.swatch) : undefined"
        :aria-pressed="props.statusSelections[activeSeries.id] === option.id"
        @click="selectStatus(activeSeries.id, option.id)"
      >
        <span class="size-3 shrink-0 rounded-full border border-black/10 dark:border-white/15" :style="journalDotStyle(option.swatch)" />
        <span class="min-w-0 flex-1 truncate">{{ option.label }}</span>
      </button>
    </div>

    <div v-else-if="props.picker?.type === 'tags'" class="pt-2">
      <div v-if="enabledTags.length" class="grid grid-cols-2 gap-2">
        <button
          v-for="tag in enabledTags"
          :key="tag.id"
          type="button"
          :class="[pickerOptionClass, pickerOptionStateClass(props.tagIds.includes(tag.id))]"
          :style="props.tagIds.includes(tag.id) ? journalSelectedStyle(tag.swatch) : undefined"
          :aria-pressed="props.tagIds.includes(tag.id)"
          @click="toggleTag(tag.id)"
        >
          <span class="size-3 shrink-0 rounded-full border border-black/10 dark:border-white/15" :style="journalDotStyle(tag.swatch)" />
          <span class="min-w-0 flex-1 truncate">{{ tag.label }}</span>
        </button>
      </div>
      <button
        v-else
        type="button"
        class="flex min-h-24 w-full flex-col items-center justify-center gap-2 rounded-md border border-dashed border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] text-sm font-bold text-[color:var(--mobile-ledger-text)]"
        @click="openTagManager"
      >
        <UIcon name="i-lucide-tag" class="size-5 text-primary" />
        Create your first tag
      </button>
    </div>

  </MobileBottomSheet>

  <MobileBottomSheet
    :open="manager !== null"
    :layer="120"
    :avoid-tab-bar="false"
    header-tone="ledger"
    roomy-bottom
    :title="manager === 'tags' ? 'Edit tags' : `Edit ${statusDraft?.label || 'mood'}`"
    :dismissible="!saving"
    @update:open="value => { if (!value && !saving) manager = null }"
  >
    <div v-if="manager === 'status' && statusDraft" ref="reorderListEl" class="relative space-y-2 pt-2">
      <div
        v-for="(option, index) in statusDraft.options"
        :key="option.id"
        class="mobile-reorder-row flex items-center gap-2 rounded-md border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] p-2"
        :data-mobile-reorder-id="option.id"
        :data-dragging="metadataReorder.activeId.value === option.id"
      >
        <UButton
          square
          icon="i-lucide-grip-vertical"
          size="xs"
          color="neutral"
          variant="ghost"
          class="size-9 touch-none cursor-grab justify-center rounded-full p-0 text-[color:var(--mobile-ledger-text)] active:cursor-grabbing"
          :ui="{ leadingIcon: 'size-4 shrink-0' }"
          data-reorder-handle
          :disabled="saving"
          :aria-label="`Drag ${option.label || 'option'} to reorder`"
          aria-describedby="metadata-reorder-instructions"
          @pointerdown="metadataReorder.start($event, option.id)"
          @keydown.up.prevent="metadataReorder.move(option.id, -1)"
          @keydown.down.prevent="metadataReorder.move(option.id, 1)"
        />
        <button
          type="button"
          class="grid size-9 shrink-0 place-items-center rounded-full border border-[color:var(--mobile-ledger-border)] bg-transparent outline-none transition-colors hover:bg-[color:var(--mobile-ledger-card)] disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-primary/40"
          :disabled="saving"
          :aria-label="`Change ${option.label || 'option'} color`"
          @click="option.swatch = cycleSwatch(option.swatch)"
        >
          <span
            class="size-4 rounded-full border border-black/10 shadow-sm dark:border-white/15"
            :style="{ backgroundColor: journalSwatchColorValue(option.swatch) }"
          />
        </button>
        <UInput
          v-model="option.label"
          maxlength="40"
          :disabled="saving"
          size="md"
          color="neutral"
          variant="outline"
          autocomplete="off"
          class="min-w-0 flex-1"
          :ui="{ base: 'h-11 rounded-md bg-[color:var(--mobile-ledger-card)] text-sm font-semibold text-[color:var(--mobile-ledger-heading)]' }"
          :aria-label="`${statusDraft.label} option ${index + 1}`"
        />
        <UButton square icon="i-lucide-trash-2" size="xs" color="neutral" variant="outline" class="size-9 justify-center rounded-full p-0 !text-error" :ui="{ leadingIcon: 'size-3.5 shrink-0' }" :disabled="saving || statusDraft.options.length <= 2" :aria-label="`Delete ${option.label || 'option'}`" @click="requestMetadataDelete({ kind: 'status', seriesId: statusDraft.id, optionId: option.id, label: option.label })" />
      </div>
    </div>

    <div v-else-if="manager === 'tags'" ref="reorderListEl" class="relative space-y-2 pt-2">
      <div
        v-for="(tag, index) in tagDraft"
        :key="tag.id"
        class="mobile-reorder-row flex items-center gap-2 rounded-md border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] p-2"
        :data-mobile-reorder-id="tag.id"
        :data-dragging="metadataReorder.activeId.value === tag.id"
      >
        <UButton
          square
          icon="i-lucide-grip-vertical"
          size="xs"
          color="neutral"
          variant="ghost"
          class="size-9 touch-none cursor-grab justify-center rounded-full p-0 text-[color:var(--mobile-ledger-text)] active:cursor-grabbing"
          :ui="{ leadingIcon: 'size-4 shrink-0' }"
          data-reorder-handle
          :disabled="saving"
          :aria-label="`Drag ${tag.label || 'tag'} to reorder`"
          aria-describedby="metadata-reorder-instructions"
          @pointerdown="metadataReorder.start($event, tag.id)"
          @keydown.up.prevent="metadataReorder.move(tag.id, -1)"
          @keydown.down.prevent="metadataReorder.move(tag.id, 1)"
        />
        <button
          type="button"
          class="grid size-9 shrink-0 place-items-center rounded-full border border-[color:var(--mobile-ledger-border)] bg-transparent outline-none transition-colors hover:bg-[color:var(--mobile-ledger-card)] disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-primary/40"
          :disabled="saving"
          :aria-label="`Change ${tag.label || 'tag'} color`"
          @click="tag.swatch = cycleSwatch(tag.swatch)"
        >
          <span
            class="size-4 rounded-full border border-black/10 shadow-sm dark:border-white/15"
            :style="{ backgroundColor: journalSwatchColorValue(tag.swatch) }"
          />
        </button>
        <UInput
          v-model="tag.label"
          maxlength="40"
          :disabled="saving"
          size="md"
          color="neutral"
          variant="outline"
          autocomplete="off"
          class="min-w-0 flex-1"
          :ui="{ base: 'h-11 rounded-md bg-[color:var(--mobile-ledger-card)] text-sm font-semibold text-[color:var(--mobile-ledger-heading)]' }"
          :aria-label="`Tag ${index + 1}`"
        />
        <UButton square icon="i-lucide-trash-2" size="xs" color="neutral" variant="outline" class="size-9 justify-center rounded-full p-0 !text-error" :ui="{ leadingIcon: 'size-3.5 shrink-0' }" :disabled="saving" :aria-label="`Delete ${tag.label || 'tag'}`" @click="requestMetadataDelete({ kind: 'tag', tagId: tag.id, label: tag.label })" />
      </div>
    </div>

    <p id="metadata-reorder-instructions" class="sr-only">Drag the reorder handle to move an item. When the handle is focused, use the up and down arrow keys.</p>

    <p v-if="error" class="mt-3 text-sm font-semibold text-error">{{ error }}</p>
    <template #footer>
      <div class="grid w-full grid-cols-2 gap-2">
        <UButton
          icon="i-lucide-plus"
          :label="manager === 'tags' ? 'Add tag' : 'Add option'"
          size="lg"
          color="neutral"
          variant="outline"
          block
          class="min-h-11 justify-center rounded-full font-bold"
          :disabled="saving || metadataReorder.dragging.value || (manager === 'status' && (!statusDraft || statusDraft.options.length >= JOURNAL_STATUS_MAX_OPTIONS))"
          @click="manager === 'tags' ? addTag() : addStatusOption()"
        />
        <UButton
          size="lg"
          label="Done"
          color="primary"
          variant="outline"
          block
          class="min-h-11 justify-center rounded-full font-bold"
          :loading="saving"
          :disabled="metadataReorder.dragging.value"
          @click="manager === 'tags' ? saveTags() : saveStatus()"
        />
      </div>
    </template>
  </MobileBottomSheet>

  <MobileConfirmDialog
    v-model:open="metadataDeleteOpen"
    :title="pendingMetadataDelete?.kind === 'tag' ? 'Delete tag?' : 'Delete status option?'"
    :description="metadataDeleteDescription"
    @confirm="confirmMetadataDelete"
  />

</template>
