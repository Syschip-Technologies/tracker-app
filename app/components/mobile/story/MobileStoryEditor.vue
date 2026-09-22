<script setup lang="ts">
import { focusStoryInvalidField } from '~/utils/focusStoryInvalidField'
import type { StoryCategory, StoryEvent, StoryEventMediaItem, StoryPhase } from '~~/lib/domain/story'
import { storyCategoryColorKey } from '~~/lib/domain/story'
import { MAX_DAY_MEDIA_ITEMS } from '~~/lib/domain/media'
import { MEDIA_UPLOAD_ACCEPT } from '~/utils/mediaClient'
import { chooseAndroidMediaFiles, usesAndroidNativeMediaPicker } from '~/utils/nativeMediaPicker'
import { appIcons } from '~/utils/appIcons'
import { STORY_FORM_DESCRIPTION_MAX_LENGTH, STORY_FORM_TITLE_MAX_LENGTH } from '~/utils/storyFormLimits'
import type { MobileStoryEditorFocusTarget, MobileStoryEditorKind, MobileStoryEditorSave } from '~/types/mobileStory'
import { evaluateStoryPhaseRules } from '~~/lib/domain/storyPhaseRules'
import { clonePlainData, type StoryIngestionItem } from '~~/lib/domain/storyIngestion'
import { projectStoryDate, storyDateInputSchema, type StoryDateInput } from '~~/lib/domain/storyDates'

const open = defineModel<boolean>('open', { default: false })
const props = withDefaults(defineProps<{
  kind: MobileStoryEditorKind
  draftItem?: StoryIngestionItem | null
  item?: StoryEvent | StoryPhase | null
  categories: StoryCategory[]
  phases: StoryPhase[]
  weekStartsOn?: number
  usedCategoryIds?: string[]
  clearCategoryReferences?: (categoryIds: string[]) => Promise<void>
  defaultDate?: string
  defaultTitle?: string
  defaultDescription?: string | null
  saving?: boolean
  progress?: { current: number; total: number; failedMediaIds: string[] } | null
  error?: string | null
  focusTarget?: MobileStoryEditorFocusTarget | null
}>(), {
  item: null,
  draftItem: null,
  weekStartsOn: 1,
  usedCategoryIds: () => [],
  defaultDate: '',
  defaultTitle: '',
  defaultDescription: null,
  saving: false,
  progress: null,
  error: null,
  focusTarget: null
})
const emit = defineEmits<{
  save: [payload: MobileStoryEditorSave]
  'save-draft': [item: StoryIngestionItem]
}>()

type DraftMedia = {
  key: string
  previewUrl: string
  existing?: StoryEventMediaItem
  file?: File
}

const title = ref('')
const currentKind = ref(props.kind)
const draftDate = ref<StoryDateInput | null>(null)
const draftEndDate = ref<StoryDateInput | null>(null)
const draftEndState = ref<'ongoing' | 'ended' | 'unknown'>('unknown')
const submitted = ref(false)
const isDraft = computed(() => !!props.draftItem)
const formRoot = ref<HTMLElement | null>(null)
const showMissing = computed(() => submitted.value)
const primaryDate = computed(() => isDraft.value
  ? draftDate.value && storyDateInputSchema.safeParse(draftDate.value).success
    ? projectStoryDate(draftDate.value, 'start') : ''
  : date.value)
const finalDate = computed(() => isDraft.value
  ? draftEndDate.value && storyDateInputSchema.safeParse(draftEndDate.value).success
    ? projectStoryDate(draftEndDate.value, 'end', today.value) : ''
  : endDate.value)
const isOngoing = computed(() => isDraft.value ? draftEndState.value === 'ongoing' : ongoing.value)
const date = ref('')
const endDate = ref('')
const lastExplicitEndDate = ref('')
const ongoing = ref(false)
const categoryId = ref<string | null>(null)
const description = ref('')
const media = ref<DraftMedia[]>([])
const mediaGrid = ref<HTMLElement | null>(null)
const descriptionSection = ref<HTMLElement | null>(null)
const mediaSection = ref<HTMLElement | null>(null)
const initialSignature = ref('')
const clientId = ref('')
const fileInput = ref<HTMLInputElement | null>(null)
const selectingMedia = ref(false)
const mediaPickerError = ref('')
const discardOpen = ref(false)
const today = computed(() => todayKey())
const mediaReorder = useMobileListReorder<DraftMedia>({
  items: () => media.value,
  setItems: items => { media.value = items },
  itemKey: item => item.key,
  listElement: mediaGrid,
  axis: 'grid',
  disabled: () => props.saving
})
const isEditing = computed(() => !!props.item || isDraft.value)
const colorKey = computed(() => storyCategoryColorKey(props.categories, categoryId.value, props.item?.colorKey ?? 'neutral'))
const headerTitle = computed(() => `${isEditing.value ? 'Edit' : 'New'} ${currentKind.value === 'memory' ? 'Memory' : 'Phase'}`)
const dateLabel = computed(() => currentKind.value === 'memory' ? 'Date' : 'Start')
const phaseRules = computed(() => currentKind.value === 'phase' && primaryDate.value && (isOngoing.value || finalDate.value)
  ? evaluateStoryPhaseRules({
      phases: props.phases,
      phaseId: props.draftItem?.canonicalId ?? props.item?.id,
      draft: {
        startDate: primaryDate.value,
        startDatePrecision: isDraft.value ? draftDate.value?.precision : undefined,
        endDate: isOngoing.value ? null : finalDate.value || null,
        endDatePrecision: isDraft.value ? draftEndDate.value?.precision : undefined
      },
      todayDate: today.value
    })
  : null)
const valid = computed(() => title.value.trim().length > 0
  && !!primaryDate.value
  && primaryDate.value <= today.value
  && (currentKind.value === 'memory' || isOngoing.value || ((!isDraft.value || draftEndState.value === 'ended') && !!finalDate.value && finalDate.value >= primaryDate.value && finalDate.value <= today.value))
  && !phaseRules.value?.blockingMessage)

const signature = () => JSON.stringify({
  title: title.value,
  kind: currentKind.value,
  draftDate: draftDate.value,
  draftEndDate: draftEndDate.value,
  draftEndState: draftEndState.value,
  date: date.value,
  endDate: endDate.value,
  ongoing: ongoing.value,
  categoryId: categoryId.value,
  description: description.value,
  media: media.value.map(item => item.existing?.id ?? item.key)
})
const dirty = computed(() => signature() !== initialSignature.value)
const failedMediaIds = computed(() => new Set(props.progress?.failedMediaIds ?? []))

function makeClientId() {
  const id = globalThis.crypto?.randomUUID?.()
  if (!id) throw new Error('Secure identifiers are unavailable on this device.')
  return id
}

function clearObjectUrls() {
  for (const entry of media.value) if (entry.file) URL.revokeObjectURL(entry.previewUrl)
}

function resetDraft() {
  clearObjectUrls()
  mediaPickerError.value = ''
  const item = props.item
  currentKind.value = props.draftItem?.kind ?? props.kind
  submitted.value = false
  title.value = item?.title ?? props.defaultTitle
  date.value = item
    ? ('eventDate' in item ? item.eventDate : item.startDate)
    : (props.defaultDate || today.value)
  endDate.value = item && 'startDate' in item ? item.endDate ?? '' : ''
  lastExplicitEndDate.value = endDate.value
  ongoing.value = props.kind === 'phase' && !!item && 'startDate' in item ? item.endDate == null : props.kind === 'phase'
  categoryId.value = item?.categoryId ?? null
  description.value = item?.description ?? props.defaultDescription ?? ''
  media.value = (item?.media ?? []).map(entry => ({ key: entry.id, previewUrl: entry.thumbUrl, existing: entry }))
  clientId.value = item?.id ?? makeClientId()
  if (props.draftItem) {
    const draft = props.draftItem
    title.value = draft.title
    description.value = draft.description ?? ''
    categoryId.value = draft.categoryId
    draftDate.value = clonePlainData(draft.kind === 'memory' ? draft.eventDate : draft.startDate)
    draftEndDate.value = clonePlainData(draft.endDate)
    draftEndState.value = draft.phaseEndState ?? 'unknown'
  }
  nextTick(() => { initialSignature.value = signature() })
}

watch(open, isOpen => { if (isOpen) resetDraft() })
watch(() => props.item?.id, () => { if (open.value) resetDraft() })
onMounted(() => { if (open.value) resetDraft() })
watch(
  [open, () => props.focusTarget, () => props.item?.id],
  async ([isOpen, target]) => {
    if (!isOpen || !target) return
    await nextTick()
    requestAnimationFrame(() => {
      const element = target === 'description' ? descriptionSection.value : mediaSection.value
      element?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    })
  },
  { flush: 'post' }
)
watch(ongoing, (isOngoing, wasOngoing) => {
  if (props.kind !== 'phase' || isOngoing === wasOngoing) return
  if (isOngoing) {
    if (endDate.value) lastExplicitEndDate.value = endDate.value
    return
  }
  endDate.value = lastExplicitEndDate.value || today.value
})
watch(draftEndDate, (value) => {
  if (storyDateInputSchema.safeParse(value).success && draftEndState.value === 'unknown') draftEndState.value = 'ended'
})
onBeforeUnmount(clearObjectUrls)

function setDraftOngoing(value: boolean) {
  draftEndState.value = value ? 'ongoing' : 'ended'
}

function requestClose() {
  if (props.saving) return
  if (dirty.value) discardOpen.value = true
  else open.value = false
}

function appendFiles(files: File[]) {
  const remaining = Math.max(0, MAX_DAY_MEDIA_ITEMS - media.value.length)
  media.value = [...media.value, ...files.slice(0, remaining).map(file => ({
    key: `file:${makeClientId()}`,
    previewUrl: URL.createObjectURL(file),
    file
  }))]
}

function addFiles(event: Event) {
  const input = event.target as HTMLInputElement
  appendFiles(Array.from(input.files ?? []))
  input.value = ''
}

async function openMediaPicker() {
  if (props.saving || selectingMedia.value) return
  const remaining = Math.max(0, MAX_DAY_MEDIA_ITEMS - media.value.length)
  if (remaining <= 0) return
  if (!usesAndroidNativeMediaPicker()) {
    fileInput.value?.click()
    return
  }

  selectingMedia.value = true
  mediaPickerError.value = ''
  try {
    appendFiles(await chooseAndroidMediaFiles(remaining))
  } catch {
    mediaPickerError.value = 'Media could not be opened. Please try again.'
  } finally {
    selectingMedia.value = false
  }
}

function removeMedia(index: number) {
  const entry = media.value[index]
  if (entry?.file) URL.revokeObjectURL(entry.previewUrl)
  media.value = media.value.filter((_, candidate) => candidate !== index)
}

function save() {
  submitted.value = true
  if (props.saving) return
  if (!valid.value) {
    void focusStoryInvalidField(formRoot.value)
    return
  }
  if (props.draftItem) {
    emit('save-draft', {
      ...clonePlainData(props.draftItem),
      kind: currentKind.value,
      title: title.value.trim(),
      categoryId: categoryId.value,
      description: description.value.trim() || null,
      eventDate: currentKind.value === 'memory' ? clonePlainData(draftDate.value) : null,
      startDate: currentKind.value === 'phase' ? clonePlainData(draftDate.value) : null,
      endDate: currentKind.value === 'phase' && draftEndState.value === 'ended' ? clonePlainData(draftEndDate.value) : null,
      phaseEndState: currentKind.value === 'phase' ? draftEndState.value : null
    })
    return
  }
  const retainedMediaIds = media.value.flatMap(entry => entry.existing ? [entry.existing.id] : [])
  const originalIds = props.item?.media.map(entry => entry.id) ?? []
  emit('save', {
    kind: props.kind,
    id: props.item?.id,
    clientId: clientId.value,
    values: {
      title: title.value.trim(),
      ...(props.kind === 'memory'
        ? { eventDate: date.value }
        : { startDate: date.value, endDate: ongoing.value ? null : endDate.value || null }),
      categoryId: categoryId.value,
      colorKey: colorKey.value,
      description: description.value.trim() || null
    },
    files: media.value.flatMap(entry => entry.file ? [{ id: entry.key.replace(/^file:/, ''), file: entry.file }] : []),
    mediaOrderIds: media.value.map(entry => entry.existing?.id ?? entry.key.replace(/^file:/, '')),
    removedMediaIds: originalIds.filter(id => !retainedMediaIds.includes(id))
  })
}
</script>

<template>
  <MobileFullscreenSurface v-model:open="open" :title="headerTitle" header-tone="surface" layer="raised" :footer-visible="true" :native-back="requestClose">
    <template #close><span class="size-7" aria-hidden="true" /></template>
    <template #done>
      <UButton class="mobile-icon-button mobile-icon-button--close" color="error" variant="soft" square icon="i-lucide-x" aria-label="Close editor" @click="requestClose" />
    </template>

    <form ref="formRoot" class="mobile-story-editor-body" @submit.prevent="save">
      <StoryKindSwitch v-if="isDraft" v-model="currentKind" class="justify-self-center" />
      <div class="mobile-story-editor-form-card">
        <UFormField label="Title" required :data-story-invalid="(showMissing && !title.trim()) || undefined" :error="showMissing && !title.trim()">
          <UInput id="story-title" v-model="title" type="text" size="lg" :maxlength="STORY_FORM_TITLE_MAX_LENGTH" :placeholder="currentKind === 'memory' ? 'Name this memory' : 'Name this phase'" :autofocus="false" class="w-full" />
        </UFormField>
      </div>

      <div class="mobile-story-editor-form-card">
        <template v-if="isDraft">
          <StorySetupDateField v-model="draftDate" :label="dateLabel" required mobile :max-date="today" :invalid="showMissing && !primaryDate" />
          <div v-if="currentKind === 'phase'" class="mobile-story-editor-field-divider">
            <StorySetupDateField
              v-model="draftEndDate"
              label="End"
              :required="draftEndState !== 'ongoing'"
              mobile
              :disabled="draftEndState === 'ongoing'"
              :max-date="today"
              :invalid="showMissing && draftEndState !== 'ongoing' && !finalDate"
            >
              <template #after-label>
                <div class="mb-2 flex items-center justify-start">
                  <label class="flex min-h-11 items-center gap-2 text-[13px] font-semibold text-[color:var(--mobile-ledger-muted)]">
                    <UCheckbox :model-value="draftEndState === 'ongoing'" @update:model-value="setDraftOngoing(Boolean($event))" />
                    Ongoing
                  </label>
                </div>
              </template>
            </StorySetupDateField>
          </div>
        </template>
        <UFormField v-else :label="dateLabel" required :data-story-invalid="(showMissing && !primaryDate) || undefined" :error="showMissing && !primaryDate">
          <DatePopoverPicker v-model="date" :max="today" :invalid="showMissing && !primaryDate" :week-starts-on="weekStartsOn" input-class="w-full" />
        </UFormField>

        <template v-if="!isDraft && kind === 'phase'">
          <div class="mobile-story-editor-field-divider" :class="{ 'mobile-story-editor-field-divider--ongoing': ongoing }">
            <UFormField label="End" :required="!ongoing" :data-story-invalid="(showMissing && !ongoing && !finalDate) || undefined" :error="showMissing && !ongoing && !finalDate">
              <template #hint>
                <USwitch
                  v-model="ongoing"
                  label="Ongoing"
                  size="sm"
                  class="mobile-story-editor-ongoing-switch"
                  :ui="{ root: 'items-center gap-2', wrapper: 'ms-0' }"
                />
              </template>
              <DatePopoverPicker
                :model-value="ongoing ? '' : endDate"
                :min="date"
                :max="today"
                :week-starts-on="weekStartsOn"
                input-class="w-full"
                :disabled="ongoing"
                :invalid="showMissing && !ongoing && !finalDate"
                aria-label="Phase end date"
                @update:model-value="endDate = $event"
              />
            </UFormField>
          </div>
        </template>
      </div>

      <UAlert v-if="isDraft && finalDate && primaryDate && currentKind === 'phase' && !isOngoing && finalDate < primaryDate" color="error" variant="soft" title="The end date must be on or after the start date." />
      <UAlert v-if="phaseRules?.blockingMessage" color="error" variant="soft" :title="phaseRules.blockingMessage" class="min-w-0 max-w-full [overflow-wrap:anywhere]" />
      <UAlert v-else-if="phaseRules?.advisoryMessage" color="warning" variant="soft" :title="phaseRules.advisoryMessage" class="min-w-0 max-w-full [overflow-wrap:anywhere]" />

      <div class="mobile-story-editor-form-card">
        <UFormField label="Category">
          <MobileStoryCategoryPicker v-model="categoryId" :categories="categories" :used-category-ids="usedCategoryIds" :clear-category-references="isDraft ? undefined : clearCategoryReferences" />
        </UFormField>
        <div ref="descriptionSection" class="mobile-story-editor-field-divider">
          <UFormField label="Notes">
            <UTextarea id="story-description" v-model="description" size="lg" :rows="3" autoresize :maxrows="10" :maxlength="STORY_FORM_DESCRIPTION_MAX_LENGTH" :placeholder="currentKind === 'memory' ? 'What do you want to remember?' : 'What was this chapter of life about?'" class="w-full" />
          </UFormField>
          <p v-if="isDraft" class="mt-3 text-xs leading-relaxed text-[color:var(--mobile-ledger-muted)]">You can add photos and videos after adding this item to My Story.</p>
        </div>
      </div>

      <div v-if="!isDraft" ref="mediaSection" class="mobile-story-editor-form-card">
        <input ref="fileInput" type="file" class="hidden" multiple :accept="MEDIA_UPLOAD_ACCEPT" @change="addFiles">
        <MobileMediaGridHeader
          class="sticky top-0 z-20 bg-[color:var(--mobile-ledger-card)] pt-0.5"
          :count="media.length"
          :limit="MAX_DAY_MEDIA_ITEMS"
          :disabled="props.saving || selectingMedia"
          :loading="selectingMedia"
          @add="openMediaPicker"
        />
        <UAlert v-if="mediaPickerError" color="error" variant="soft" title="Could not open media" :description="mediaPickerError" />
        <div ref="mediaGrid" class="contents">
          <TransitionGroup tag="div" name="media-grid" move-class="transition-transform duration-200 ease-out motion-reduce:transition-none" class="grid min-w-0 grid-cols-2 gap-2.5">
            <article v-for="(entry, index) in media" :key="entry.key" :data-mobile-reorder-id="entry.key" class="relative aspect-square min-w-0 select-none overflow-hidden rounded-sm border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] transition-[transform,box-shadow]" :class="mediaReorder.activeId.value === entry.key ? 'z-10 scale-[0.96] opacity-40 ring-2 ring-primary' : ''" @pointerdown="mediaReorder.start($event, entry.key)">
              <img :src="entry.previewUrl" alt="" class="pointer-events-none size-full object-cover" draggable="false">
              <span v-if="index === 0" class="absolute bottom-1 left-1 rounded-full bg-black/65 px-1.5 py-0.5 text-[9px] font-bold text-white">Cover</span>
              <span v-if="entry.file && failedMediaIds.has(entry.key.replace(/^file:/, ''))" class="absolute inset-x-1 bottom-1 rounded-full bg-error px-1.5 py-0.5 text-center text-[9px] font-bold text-white">Failed</span>
              <UButton color="neutral" variant="ghost" size="xs" square icon="i-lucide-x" class="absolute right-1 top-1 rounded-full bg-black/60 text-white" :aria-label="`Remove media ${index + 1}`" @pointerdown.stop @click.stop="removeMedia(index)" />
            </article>
          </TransitionGroup>
        </div>
        <div v-if="!media.length" class="flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-sm border border-dashed border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] px-4 text-center">
          <UIcon :name="appIcons.media" class="size-5 text-[color:var(--mobile-ledger-muted)]" aria-hidden="true" />
          <p class="text-sm font-semibold text-[color:var(--mobile-ledger-text)]">No media added yet</p>
        </div>
      </div>

      <div v-if="saving && progress" class="flex justify-center" aria-live="polite">
        <span class="inline-flex items-center gap-2 rounded-full bg-primary/12 px-3 py-1.5 text-xs font-bold text-primary">
          <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin" /> Saving {{ progress.current }}/{{ progress.total }}
        </span>
      </div>
      <UAlert v-if="error" color="error" variant="soft" title="Some changes were not saved" :description="error" class="min-w-0 max-w-full [overflow-wrap:anywhere]" />
    </form>

    <template #footer>
      <UButton color="primary" variant="solid" size="lg" block class="min-h-11 justify-center rounded-full" icon="i-lucide-check" :loading="saving" :disabled="saving" @click="save">{{ isDraft ? 'Done' : `Save ${kind === 'memory' ? 'memory' : 'phase'}` }}</UButton>
    </template>
  </MobileFullscreenSurface>

  <MobileConfirmDialog v-model:open="discardOpen" title="Discard changes?" description="Your unsaved changes will be lost." confirm-label="Discard" confirm-icon="i-lucide-trash-2" @confirm="discardOpen = false; open = false" />
</template>

<style scoped src="./mobile-story-editor.css"></style>
