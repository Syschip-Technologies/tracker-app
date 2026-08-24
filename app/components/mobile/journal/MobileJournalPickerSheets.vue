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

const clearStatus = (seriesId: string) => {
  emit('update:statusSelections', withoutStatusSelection(props.statusSelections, seriesId))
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
    journal-toned
    :title="props.picker?.type === 'tags' ? 'Tags' : activeSeries?.label"
    :description="props.picker?.type === 'tags' ? 'Choose any tags that fit this day.' : 'Choose the option that feels closest.'"
    @update:open="value => { if (!value) emit('close') }"
  >
    <template #actions>
      <UButton
        v-if="activeSeries"
        label="Edit"
        size="xs"
        color="neutral"
        variant="ghost"
        class="min-h-11 min-w-11 px-2.5 font-bold text-[color:var(--mobile-ledger-header-text)]"
        :aria-label="`Edit ${activeSeries.label} options`"
        @click="openStatusManager(activeSeries)"
      />
      <UButton
        v-else-if="props.picker?.type === 'tags'"
        label="Edit"
        size="xs"
        color="neutral"
        variant="ghost"
        class="min-h-11 min-w-11 px-2.5 font-bold text-[color:var(--mobile-ledger-header-text)]"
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
      <button
        type="button"
        :class="[pickerOptionClass, 'col-span-2 mt-1 justify-center', pickerOptionStateClass(!props.statusSelections[activeSeries.id])]"
        :style="!props.statusSelections[activeSeries.id] ? journalSelectedStyle('blue') : undefined"
        :aria-pressed="!props.statusSelections[activeSeries.id]"
        @click="clearStatus(activeSeries.id)"
      >
        <UIcon name="i-lucide-circle-off" class="size-3.5" />
        No selection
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

    <template v-if="props.picker?.type === 'tags' && enabledTags.length" #footer>
      <div class="flex justify-center">
        <UButton size="lg" label="Done" class="min-h-11 min-w-32 justify-center" @click="emit('close')" />
      </div>
    </template>
  </MobileBottomSheet>

  <MobileBottomSheet
    :open="manager !== null"
    :layer="120"
    journal-toned
    :title="manager === 'tags' ? 'Edit tags' : `Edit ${statusDraft?.label || 'mood'}`"
    description="Rename, recolor, or reorder your choices."
    :dismissible="!saving"
    @update:open="value => { if (!value && !saving) manager = null }"
  >
    <div v-if="manager === 'status' && statusDraft" class="space-y-2 pt-2">
      <div
        v-for="(option, index) in statusDraft.options"
        :key="option.id"
        class="flex items-center gap-2 rounded-md border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] p-2.5"
      >
        <button
          type="button"
          class="size-11 shrink-0 rounded-full border border-black/5 shadow-sm"
          :style="{ backgroundColor: journalSwatchColorValue(option.swatch) }"
          :aria-label="`Change ${option.label || 'option'} color`"
          @click="option.swatch = cycleSwatch(option.swatch)"
        />
        <input
          v-model="option.label"
          maxlength="40"
          class="min-w-0 flex-1 bg-transparent text-sm font-semibold text-[color:var(--mobile-ledger-heading)] outline-none"
          :aria-label="`${statusDraft.label} option ${index + 1}`"
        />
        <div class="flex">
          <UButton icon="i-lucide-chevron-up" size="xs" color="neutral" variant="ghost" class="size-11 text-[color:var(--mobile-ledger-text)]" :ui="{ leadingIcon: 'size-3.5' }" :disabled="index === 0" :aria-label="`Move ${option.label || 'option'} up`" @click="statusDraft.options = move(statusDraft.options, index, -1)" />
          <UButton icon="i-lucide-chevron-down" size="xs" color="neutral" variant="ghost" class="size-11 text-[color:var(--mobile-ledger-text)]" :ui="{ leadingIcon: 'size-3.5' }" :disabled="index === statusDraft.options.length - 1" :aria-label="`Move ${option.label || 'option'} down`" @click="statusDraft.options = move(statusDraft.options, index, 1)" />
        </div>
        <UButton icon="i-lucide-trash-2" size="xs" color="error" variant="ghost" class="size-11" :ui="{ leadingIcon: 'size-3.5' }" :disabled="statusDraft.options.length <= 2" :aria-label="`Delete ${option.label || 'option'}`" @click="statusDraft.options.splice(index, 1)" />
      </div>
      <div v-if="statusDraft.options.length < JOURNAL_STATUS_MAX_OPTIONS" class="flex justify-center pt-1">
        <UButton icon="i-lucide-plus" label="Add option" size="lg" color="primary" variant="soft" class="min-h-11 min-w-36 justify-center font-bold" @click="addStatusOption" />
      </div>
    </div>

    <div v-else-if="manager === 'tags'" class="space-y-2 pt-2">
      <div
        v-for="(tag, index) in tagDraft"
        :key="tag.id"
        class="flex items-center gap-2 rounded-md border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] p-2.5"
      >
        <button type="button" class="size-11 shrink-0 rounded-full border border-black/5 shadow-sm" :style="{ backgroundColor: journalSwatchColorValue(tag.swatch) }" :aria-label="`Change ${tag.label || 'tag'} color`" @click="tag.swatch = cycleSwatch(tag.swatch)" />
        <input v-model="tag.label" maxlength="40" class="min-w-0 flex-1 bg-transparent text-sm font-semibold text-[color:var(--mobile-ledger-heading)] outline-none" :aria-label="`Tag ${index + 1}`" />
        <div class="flex">
          <UButton icon="i-lucide-chevron-up" size="xs" color="neutral" variant="ghost" class="size-11 text-[color:var(--mobile-ledger-text)]" :ui="{ leadingIcon: 'size-3.5' }" :disabled="index === 0" :aria-label="`Move ${tag.label || 'tag'} up`" @click="tagDraft = move(tagDraft, index, -1)" />
          <UButton icon="i-lucide-chevron-down" size="xs" color="neutral" variant="ghost" class="size-11 text-[color:var(--mobile-ledger-text)]" :ui="{ leadingIcon: 'size-3.5' }" :disabled="index === tagDraft.length - 1" :aria-label="`Move ${tag.label || 'tag'} down`" @click="tagDraft = move(tagDraft, index, 1)" />
        </div>
        <UButton icon="i-lucide-trash-2" size="xs" color="error" variant="ghost" class="size-11" :ui="{ leadingIcon: 'size-3.5' }" :aria-label="`Delete ${tag.label || 'tag'}`" @click="tagDraft.splice(index, 1)" />
      </div>
      <div class="flex justify-center pt-1">
        <UButton icon="i-lucide-plus" label="Add tag" size="lg" color="primary" variant="soft" class="min-h-11 min-w-36 justify-center font-bold" @click="addTag" />
      </div>
    </div>

    <p v-if="error" class="mt-3 text-sm font-semibold text-error">{{ error }}</p>
    <template #footer>
      <div class="flex justify-center">
        <UButton size="lg" label="Done" class="min-h-11 min-w-32 justify-center" :loading="saving" @click="manager === 'tags' ? saveTags() : saveStatus()" />
      </div>
    </template>
  </MobileBottomSheet>
</template>
