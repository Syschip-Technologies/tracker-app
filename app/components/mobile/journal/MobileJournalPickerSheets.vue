<script setup lang="ts">
import type { JournalStatusSelections, JournalStatusSeries, JournalTag } from '~~/lib/domain/journal'
import {
  JOURNAL_STATUS_MAX_OPTIONS,
  JOURNAL_SWATCH_OPTIONS,
  cloneJournalStatusSeries,
  cloneJournalTags,
  pickAutoJournalTagSwatch
} from '~~/lib/domain/journal'
import { journalDotStyle, journalSelectedStyle, journalSwatchColorValue } from '~/utils/journalUi'

type JournalPicker = { type: 'status'; seriesId: string } | { type: 'tags' }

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
const pickerEditButtonClass = 'h-8 min-h-0 justify-center rounded-lg !border !border-white/15 !bg-white/10 px-3 py-1 text-xs font-bold !text-white hover:!border-white/20 hover:!bg-white/15 active:!bg-white/20'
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

const move = <T,>(items: T[], index: number, direction: -1 | 1) => {
  const target = index + direction
  if (target < 0 || target >= items.length) return items
  const next = [...items]
  const [item] = next.splice(index, 1)
  if (item) next.splice(target, 0, item)
  return next
}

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
    <div v-if="manager === 'status' && statusDraft" class="space-y-2 pt-2">
      <div
        v-for="(option, index) in statusDraft.options"
        :key="option.id"
        class="flex items-center gap-2 rounded-md border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] p-2"
      >
        <button
          type="button"
          class="grid size-11 shrink-0 place-items-center rounded-full border border-[color:var(--mobile-ledger-border)] bg-transparent outline-none transition-colors hover:bg-[color:var(--mobile-ledger-card)] disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-primary/40"
          :disabled="saving"
          :aria-label="`Change ${option.label || 'option'} color`"
          @click="option.swatch = cycleSwatch(option.swatch)"
        >
          <span
            class="size-5 rounded-full border border-black/10 shadow-sm dark:border-white/15"
            :style="{ backgroundColor: journalSwatchColorValue(option.swatch) }"
          />
        </button>
        <input
          v-model="option.label"
          maxlength="40"
          :disabled="saving"
          class="min-w-0 flex-1 bg-transparent text-sm font-semibold text-[color:var(--mobile-ledger-heading)] outline-none"
          :aria-label="`${statusDraft.label} option ${index + 1}`"
        />
        <div class="flex gap-1">
          <UButton square icon="i-lucide-chevron-up" size="xs" color="neutral" variant="outline" class="size-11 justify-center rounded-full p-0 text-[color:var(--mobile-ledger-text)]" :ui="{ leadingIcon: 'size-3.5 shrink-0' }" :disabled="saving || index === 0" :aria-label="`Move ${option.label || 'option'} up`" @click="statusDraft.options = move(statusDraft.options, index, -1)" />
          <UButton square icon="i-lucide-chevron-down" size="xs" color="neutral" variant="outline" class="size-11 justify-center rounded-full p-0 text-[color:var(--mobile-ledger-text)]" :ui="{ leadingIcon: 'size-3.5 shrink-0' }" :disabled="saving || index === statusDraft.options.length - 1" :aria-label="`Move ${option.label || 'option'} down`" @click="statusDraft.options = move(statusDraft.options, index, 1)" />
        </div>
        <UButton square icon="i-lucide-trash-2" size="xs" color="neutral" variant="outline" class="size-11 justify-center rounded-full p-0 !text-error" :ui="{ leadingIcon: 'size-3.5 shrink-0' }" :disabled="saving || statusDraft.options.length <= 2" :aria-label="`Delete ${option.label || 'option'}`" @click="statusDraft.options.splice(index, 1)" />
      </div>
    </div>

    <div v-else-if="manager === 'tags'" class="space-y-2 pt-2">
      <div
        v-for="(tag, index) in tagDraft"
        :key="tag.id"
        class="flex items-center gap-2 rounded-md border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] p-2"
      >
        <button
          type="button"
          class="grid size-11 shrink-0 place-items-center rounded-full border border-[color:var(--mobile-ledger-border)] bg-transparent outline-none transition-colors hover:bg-[color:var(--mobile-ledger-card)] disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-primary/40"
          :disabled="saving"
          :aria-label="`Change ${tag.label || 'tag'} color`"
          @click="tag.swatch = cycleSwatch(tag.swatch)"
        >
          <span
            class="size-5 rounded-full border border-black/10 shadow-sm dark:border-white/15"
            :style="{ backgroundColor: journalSwatchColorValue(tag.swatch) }"
          />
        </button>
        <input v-model="tag.label" maxlength="40" :disabled="saving" class="min-w-0 flex-1 bg-transparent text-sm font-semibold text-[color:var(--mobile-ledger-heading)] outline-none" :aria-label="`Tag ${index + 1}`" />
        <div class="flex gap-1">
          <UButton square icon="i-lucide-chevron-up" size="xs" color="neutral" variant="outline" class="size-11 justify-center rounded-full p-0 text-[color:var(--mobile-ledger-text)]" :ui="{ leadingIcon: 'size-3.5 shrink-0' }" :disabled="saving || index === 0" :aria-label="`Move ${tag.label || 'tag'} up`" @click="tagDraft = move(tagDraft, index, -1)" />
          <UButton square icon="i-lucide-chevron-down" size="xs" color="neutral" variant="outline" class="size-11 justify-center rounded-full p-0 text-[color:var(--mobile-ledger-text)]" :ui="{ leadingIcon: 'size-3.5 shrink-0' }" :disabled="saving || index === tagDraft.length - 1" :aria-label="`Move ${tag.label || 'tag'} down`" @click="tagDraft = move(tagDraft, index, 1)" />
        </div>
        <UButton square icon="i-lucide-trash-2" size="xs" color="neutral" variant="outline" class="size-11 justify-center rounded-full p-0 !text-error" :ui="{ leadingIcon: 'size-3.5 shrink-0' }" :disabled="saving" :aria-label="`Delete ${tag.label || 'tag'}`" @click="tagDraft.splice(index, 1)" />
      </div>
    </div>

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
          :disabled="saving || (manager === 'status' && (!statusDraft || statusDraft.options.length >= JOURNAL_STATUS_MAX_OPTIONS))"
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
          @click="manager === 'tags' ? saveTags() : saveStatus()"
        />
      </div>
    </template>
  </MobileBottomSheet>
</template>
