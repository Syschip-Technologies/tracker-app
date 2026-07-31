<script setup lang="ts">
import type { JournalTag } from '~~/lib/domain/journal'
import {
  JOURNAL_SWATCH_OPTIONS,
  cloneJournalTags,
  pickAutoJournalTagSwatch
} from '~~/lib/domain/journal'
import { journalDotStyle, journalSelectedStyle, journalSwatchColorValue } from '~/utils/journalUi'

const props = defineProps<{
  open: boolean
  tagIds: string[]
}>()

const emit = defineEmits<{
  close: []
  'update:tagIds': [value: string[]]
}>()

const {
  journalTags,
  setJournalTags,
  persistNow
} = useUserPreferences()
const { removeMetadataReferences } = useJournalData()
const managerOpen = ref(false)
const tagDraft = ref<JournalTag[]>([])
const saving = ref(false)
const error = ref<string | null>(null)

const enabledTags = computed(() => journalTags.value
  .filter(tag => tag.enabled)
  .sort((a, b) => a.sortOrder - b.sortOrder))

watch(() => props.open, (open) => {
  if (open) return
  managerOpen.value = false
  error.value = null
})

const toggleTag = (tagId: string) => {
  emit('update:tagIds', props.tagIds.includes(tagId)
    ? props.tagIds.filter(id => id !== tagId)
    : [...props.tagIds, tagId])
}

const openTagManager = () => {
  tagDraft.value = cloneJournalTags(journalTags.value)
  error.value = null
  managerOpen.value = true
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
    managerOpen.value = false
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not save tags.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <MobileBottomSheet
    :open="props.open && !managerOpen"
    title="Add context"
    description="Choose any tags that fit this day."
    @update:open="value => { if (!value) emit('close') }"
  >
    <template #actions>
      <UButton
        icon="i-lucide-settings-2"
        size="sm"
        color="neutral"
        variant="ghost"
        class="size-9 justify-center rounded-full text-[color:var(--mobile-ledger-text)]"
        aria-label="Edit tags"
        @click="openTagManager"
      />
    </template>

    <div class="pt-3">
      <div v-if="enabledTags.length" class="grid grid-cols-2 gap-2">
        <button
          v-for="tag in enabledTags"
          :key="tag.id"
          type="button"
          class="flex min-h-10 min-w-0 items-center gap-2 rounded-md border px-3 text-left text-sm font-semibold transition-transform active:scale-[0.98]"
          :class="props.tagIds.includes(tag.id) ? 'text-[color:var(--mobile-ledger-heading)]' : 'border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] text-[color:var(--mobile-ledger-text)]'"
          :style="props.tagIds.includes(tag.id) ? journalSelectedStyle(tag.swatch) : undefined"
          :aria-pressed="props.tagIds.includes(tag.id)"
          @click="toggleTag(tag.id)"
        >
          <span class="size-3 shrink-0 rounded-full border border-black/10 dark:border-white/15" :style="journalDotStyle(tag.swatch)" />
          <span class="min-w-0 flex-1 truncate">{{ tag.label }}</span>
          <UIcon v-if="props.tagIds.includes(tag.id)" name="i-lucide-check" class="size-4 shrink-0 text-primary" />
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
    <template v-if="enabledTags.length" #footer>
      <div class="flex justify-center">
        <UButton size="lg" label="Done" class="min-w-32 justify-center" @click="emit('close')" />
      </div>
    </template>
  </MobileBottomSheet>

  <MobileBottomSheet
    :open="props.open && managerOpen"
    title="Edit tags"
    description="Rename, recolor, or reorder your choices."
    :dismissible="!saving"
    @update:open="value => { if (!value && !saving) managerOpen = false }"
  >
    <div class="space-y-2 pt-2">
      <div
        v-for="(tag, index) in tagDraft"
        :key="tag.id"
        class="flex items-center gap-2 rounded-md border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] p-2.5"
      >
        <button
          type="button"
          class="size-8 shrink-0 rounded-full border border-black/5 shadow-sm"
          :style="{ backgroundColor: journalSwatchColorValue(tag.swatch) }"
          :aria-label="`Change ${tag.label || 'tag'} color`"
          @click="tag.swatch = cycleSwatch(tag.swatch)"
        />
        <input
          v-model="tag.label"
          maxlength="40"
          class="min-w-0 flex-1 bg-transparent text-sm font-semibold text-[color:var(--mobile-ledger-heading)] outline-none"
          :aria-label="`Tag ${index + 1}`"
        />
        <div class="flex">
          <UButton
            icon="i-lucide-chevron-up"
            size="xs"
            color="neutral"
            variant="ghost"
            class="size-8 text-[color:var(--mobile-ledger-text)]"
            :disabled="index === 0"
            :aria-label="`Move ${tag.label || 'tag'} up`"
            @click="tagDraft = move(tagDraft, index, -1)"
          />
          <UButton
            icon="i-lucide-chevron-down"
            size="xs"
            color="neutral"
            variant="ghost"
            class="size-8 text-[color:var(--mobile-ledger-text)]"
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
      <div class="flex justify-center pt-1">
        <UButton
          icon="i-lucide-plus"
          label="Add tag"
          size="lg"
          color="primary"
          variant="soft"
          class="min-h-11 min-w-36 justify-center font-bold"
          @click="addTag"
        />
      </div>
    </div>
    <p v-if="error" class="mt-3 text-sm font-semibold text-error">{{ error }}</p>
    <template #footer>
      <div class="flex justify-center">
        <UButton size="lg" label="Done" class="min-w-32 justify-center" :loading="saving" @click="saveTags" />
      </div>
    </template>
  </MobileBottomSheet>
</template>
