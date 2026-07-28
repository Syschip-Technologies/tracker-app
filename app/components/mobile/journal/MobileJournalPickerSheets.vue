<script setup lang="ts">
import type { JournalStatusSelections, JournalStatusSeries, JournalTag } from '~~/lib/domain/journal'
import {
  JOURNAL_STATUS_MAX_OPTIONS,
  JOURNAL_SWATCH_OPTIONS,
  cloneJournalStatusSeries,
  cloneJournalTags,
  pickAutoJournalTagSwatch
} from '~~/lib/domain/journal'
import { journalSwatchColorValue } from '~/utils/journalUi'

const props = defineProps<{
  picker: 'status' | 'tags' | null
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
const enabledTags = computed(() => journalTags.value.filter(tag => tag.enabled).sort((a, b) => a.sortOrder - b.sortOrder))

const selectStatus = (seriesId: string, optionId: string) => {
  const next = { ...props.statusSelections }
  if (next[seriesId] === optionId) delete next[seriesId]
  else next[seriesId] = optionId
  emit('update:statusSelections', next)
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
    const deleted = original.options.filter(option => !draft.options.some(item => item.id === option.id))
      .map(option => ({ seriesId: original.id, optionId: option.id }))
    if (deleted.length) {
      await $fetch('/api/journal/metadata-cleanup', { method: 'POST', body: { statusOptions: deleted, tagIds: [] } })
      removeMetadataReferences({ statusOptions: deleted, tagIds: [] })
      const nextSelections = { ...props.statusSelections }
      if (deleted.some(item => nextSelections[item.seriesId] === item.optionId)) delete nextSelections[original.id]
      emit('update:statusSelections', nextSelections)
    }
    const normalized = {
      ...draft,
      label: draft.label.trim(),
      options: draft.options.map((option, index) => ({ ...option, label: option.label.trim(), sortOrder: index }))
    }
    setJournalStatusSeries(journalStatusSeries.value.map(series => series.id === normalized.id ? normalized : series))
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
    const deletedIds = journalTags.value.filter(tag => !tagDraft.value.some(item => item.id === tag.id)).map(tag => tag.id)
    if (deletedIds.length) {
      await $fetch('/api/journal/metadata-cleanup', { method: 'POST', body: { statusOptions: [], tagIds: deletedIds } })
      removeMetadataReferences({ statusOptions: [], tagIds: deletedIds })
      emit('update:tagIds', props.tagIds.filter(id => !deletedIds.includes(id)))
    }
    setJournalTags(tagDraft.value.map((tag, index) => ({ ...tag, label: tag.label.trim(), sortOrder: index })))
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
  <MobileBottomSheet :open="props.picker !== null && manager === null" :title="props.picker === 'tags' ? 'Choose tags' : 'Choose status'" @update:open="value => { if (!value) emit('close') }">
    <div v-if="props.picker === 'status'" class="space-y-4 pt-2">
      <section v-for="series in enabledSeries" :key="series.id">
        <div class="mb-2 flex items-center justify-between gap-3">
          <h3 class="text-sm font-extrabold text-[color:var(--mobile-ledger-heading)]">{{ series.label }}</h3>
          <UButton
            label="Edit"
            size="xs"
            color="primary"
            variant="ghost"
            class="min-h-8 px-2 font-bold"
            @click="openStatusManager(series)"
          />
        </div>
        <div class="grid grid-cols-2 gap-2">
          <button
            v-for="option in series.options"
            :key="option.id"
            type="button"
            class="flex min-h-11 items-center gap-2 rounded-xl border px-3 text-left text-sm font-bold"
            :class="props.statusSelections[series.id] === option.id ? 'border-primary/40 bg-primary/10 text-[color:var(--mobile-ledger-heading)]' : 'border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] text-[color:var(--mobile-ledger-text)]'"
            :aria-pressed="props.statusSelections[series.id] === option.id"
            @click="selectStatus(series.id, option.id)"
          >
            <span class="size-2.5 rounded-full" :style="{ backgroundColor: journalSwatchColorValue(option.swatch) }" />
            {{ option.label }}
            <UIcon v-if="props.statusSelections[series.id] === option.id" name="i-lucide-check" class="ml-auto size-4 text-primary" />
          </button>
        </div>
      </section>
    </div>
    <div v-else class="pt-2">
      <div class="mb-2 flex justify-end">
        <UButton
          label="Edit tags"
          size="xs"
          color="primary"
          variant="ghost"
          class="min-h-8 px-2 font-bold"
          @click="openTagManager"
        />
      </div>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="tag in enabledTags"
          :key="tag.id"
          type="button"
          class="inline-flex min-h-10 items-center gap-2 rounded-full border px-3 text-sm font-bold"
          :class="props.tagIds.includes(tag.id) ? 'border-primary/40 bg-primary/10 text-[color:var(--mobile-ledger-heading)]' : 'border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] text-[color:var(--mobile-ledger-text)]'"
          :aria-pressed="props.tagIds.includes(tag.id)"
          @click="toggleTag(tag.id)"
        ><span class="size-2 rounded-full" :style="{ backgroundColor: journalSwatchColorValue(tag.swatch) }" />{{ tag.label }}<UIcon v-if="props.tagIds.includes(tag.id)" name="i-lucide-check" class="size-3.5 text-primary" /></button>
      </div>
    </div>
    <template #footer><UButton block size="xl" label="Done" @click="emit('close')" /></template>
  </MobileBottomSheet>

  <MobileBottomSheet :open="manager !== null" :title="manager === 'tags' ? 'Edit Tags' : `Edit ${statusDraft?.label || 'Status'} Options`" :dismissible="!saving" @update:open="value => { if (!value && !saving) manager = null }">
    <div v-if="manager === 'status' && statusDraft" class="space-y-2 pt-2">
      <div v-for="(option, index) in statusDraft.options" :key="option.id" class="flex items-center gap-2 rounded-xl border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] p-2">
        <button
          type="button"
          class="size-9 shrink-0 rounded-lg border border-black/5"
          :style="{ backgroundColor: journalSwatchColorValue(option.swatch) }"
          :aria-label="`Change ${option.label || 'option'} color`"
          @click="option.swatch = cycleSwatch(option.swatch)"
        />
        <input
          v-model="option.label"
          maxlength="40"
          class="min-w-0 flex-1 bg-transparent text-sm font-bold outline-none"
          :aria-label="`${statusDraft.label} option ${index + 1}`"
        />
        <div class="flex">
          <UButton
            icon="i-lucide-chevron-up"
            size="xs"
            color="neutral"
            variant="ghost"
            class="size-8 text-[color:var(--mobile-ledger-faint)]"
            :disabled="index === 0"
            :aria-label="`Move ${option.label || 'option'} up`"
            @click="statusDraft.options = move(statusDraft.options, index, -1)"
          />
          <UButton
            icon="i-lucide-chevron-down"
            size="xs"
            color="neutral"
            variant="ghost"
            class="size-8 text-[color:var(--mobile-ledger-faint)]"
            :disabled="index === statusDraft.options.length - 1"
            :aria-label="`Move ${option.label || 'option'} down`"
            @click="statusDraft.options = move(statusDraft.options, index, 1)"
          />
        </div>
        <UButton
          icon="i-lucide-trash-2"
          size="xs"
          color="error"
          variant="ghost"
          class="size-8"
          :disabled="statusDraft.options.length <= 2"
          :aria-label="`Delete ${option.label || 'option'}`"
          @click="statusDraft.options.splice(index, 1)"
        />
      </div>
      <UButton
        v-if="statusDraft.options.length < JOURNAL_STATUS_MAX_OPTIONS"
        block
        icon="i-lucide-plus"
        label="Add option"
        size="lg"
        color="primary"
        variant="outline"
        class="min-h-11 font-bold"
        @click="addStatusOption"
      />
    </div>
    <div v-else-if="manager === 'tags'" class="space-y-2 pt-2">
      <div v-for="(tag, index) in tagDraft" :key="tag.id" class="flex items-center gap-2 rounded-xl border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] p-2">
        <button
          type="button"
          class="size-9 shrink-0 rounded-lg border border-black/5"
          :style="{ backgroundColor: journalSwatchColorValue(tag.swatch) }"
          :aria-label="`Change ${tag.label || 'tag'} color`"
          @click="tag.swatch = cycleSwatch(tag.swatch)"
        />
        <input
          v-model="tag.label"
          maxlength="40"
          class="min-w-0 flex-1 bg-transparent text-sm font-bold outline-none"
          :aria-label="`Tag ${index + 1}`"
        />
        <div class="flex">
          <UButton
            icon="i-lucide-chevron-up"
            size="xs"
            color="neutral"
            variant="ghost"
            class="size-8 text-[color:var(--mobile-ledger-faint)]"
            :disabled="index === 0"
            :aria-label="`Move ${tag.label || 'tag'} up`"
            @click="tagDraft = move(tagDraft, index, -1)"
          />
          <UButton
            icon="i-lucide-chevron-down"
            size="xs"
            color="neutral"
            variant="ghost"
            class="size-8 text-[color:var(--mobile-ledger-faint)]"
            :disabled="index === tagDraft.length - 1"
            :aria-label="`Move ${tag.label || 'tag'} down`"
            @click="tagDraft = move(tagDraft, index, 1)"
          />
        </div>
        <UButton
          icon="i-lucide-trash-2"
          size="xs"
          color="error"
          variant="ghost"
          class="size-8"
          :aria-label="`Delete ${tag.label || 'tag'}`"
          @click="tagDraft.splice(index, 1)"
        />
      </div>
      <UButton
        block
        icon="i-lucide-plus"
        label="Add tag"
        size="lg"
        color="primary"
        variant="outline"
        class="min-h-11 font-bold"
        @click="addTag"
      />
    </div>
    <p v-if="error" class="mt-3 text-sm font-semibold text-error">{{ error }}</p>
    <template #footer><UButton block size="xl" label="Done" :loading="saving" @click="manager === 'tags' ? saveTags() : saveStatus()" /></template>
  </MobileBottomSheet>
</template>
