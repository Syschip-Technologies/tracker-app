<script setup lang="ts">
import { focusStoryInvalidField } from '~/utils/focusStoryInvalidField'
import type { StoryCategory, StoryEvent, StoryEventMediaItem, StoryPhase } from '~~/lib/domain/story'
import { storyCategoryColorKey } from '~~/lib/domain/story'
import { MAX_DAY_MEDIA_ITEMS } from '~~/lib/domain/media'
import { MEDIA_UPLOAD_ACCEPT } from '~/utils/mediaClient'
import { chooseAndroidMediaFiles, usesAndroidNativeMediaPicker } from '~/utils/nativeMediaPicker'
import { appIcons } from '~/utils/appIcons'
import { plainDictationTarget } from '~/utils/mobileDictationText'
import { useMobileDictation } from '~/composables/useMobileDictation'
import { STORY_FORM_DESCRIPTION_MAX_LENGTH, STORY_FORM_TITLE_MAX_LENGTH } from '~/utils/storyFormLimits'
import { initializeMobileStoryEditorDates, mobileStoryEditorDateValues } from '~/utils/mobileStoryEditorDates'
import type { MobileStoryEditorFocusTarget, MobileStoryEditorKind, MobileStoryEditorSave } from '~/types/mobileStory'
import { evaluateStoryPhaseDateRules, evaluateStoryPhaseRules } from '~~/lib/domain/storyPhaseRules'
import { clonePlainData, type StoryIngestionItem } from '~~/lib/domain/storyIngestion'
import {
  isStoryDateInputWhollyAfter,
  projectStoryDate,
  storyDateInputSchema,
  type StoryDateInput
} from '~~/lib/domain/storyDates'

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
const dateInput = ref<StoryDateInput | null>(null)
const endDateInput = ref<StoryDateInput | null>(null)
const phaseEndState = ref<'ongoing' | 'ended' | 'unknown'>('unknown')
const submitted = ref(false)
const isDraft = computed(() => !!props.draftItem)
const formRoot = ref<HTMLElement | null>(null)
const showMissing = computed(() => submitted.value)
const primaryDate = computed(() => dateInput.value && storyDateInputSchema.safeParse(dateInput.value).success
  ? projectStoryDate(dateInput.value, currentKind.value === 'memory' ? 'event' : 'start')
  : '')
const finalDate = computed(() => endDateInput.value && storyDateInputSchema.safeParse(endDateInput.value).success
  ? projectStoryDate(endDateInput.value, 'end', today.value)
  : '')
const isOngoing = computed(() => phaseEndState.value === 'ongoing')
const categoryId = ref<string | null>(null)
const description = ref('')
const media = ref<DraftMedia[]>([])
const mediaGrid = ref<HTMLElement | null>(null)
const descriptionSection = ref<HTMLElement | null>(null)
const descriptionDictationControl = ref<{ beforeLeave: () => Promise<boolean>; handleBack: () => boolean } | null>(null)
const dictation = useMobileDictation()
const user = useSupabaseUser()
const dictationOwner = computed(() => {
  const value = user.value as { id?: string; sub?: string } | null
  return value?.sub || value?.id || ''
})
const descriptionIdentity = computed(() => `story_description:${dictationOwner.value}:${props.draftItem?.id ?? props.item?.id ?? clientId.value}`)
const descriptionTarget = computed(() => plainDictationTarget({
  owner: dictationOwner.value, identity: descriptionIdentity.value, surface: 'story_description',
  limit: STORY_FORM_DESCRIPTION_MAX_LENGTH,
  element: () => descriptionSection.value?.querySelector('textarea') ?? null,
  value: () => description.value, update: value => { description.value = value },
  currentIdentity: () => open.value && !props.saving ? descriptionIdentity.value : ''
}))
const descriptionDictating = computed(() => dictation?.state.owner === descriptionIdentity.value
  && ['requesting_permission', 'starting', 'listening', 'settling'].includes(dictation.state.phase))
const mediaSection = ref<HTMLElement | null>(null)
const initialSignature = ref('')
const clientId = ref('')
const fileInput = ref<HTMLInputElement | null>(null)
const selectingMedia = ref(false)
const mediaPickerError = ref('')
const discardOpen = ref(false)
let resolveNavigation: ((allowed: boolean) => void) | null = null
useMobileOverlayBack(discardOpen, () => { discardOpen.value = false })
watch(discardOpen, visible => {
  if (!visible && resolveNavigation) { resolveNavigation(false); resolveNavigation = null }
})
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
const phaseRules = computed(() => {
  if (currentKind.value !== 'phase' || !primaryDate.value || (!isOngoing.value && !finalDate.value)) return null
  const draft = {
    startDate: primaryDate.value,
    startDatePrecision: dateInput.value?.precision,
    endDate: isOngoing.value ? null : finalDate.value || null,
    endDatePrecision: isOngoing.value ? null : endDateInput.value?.precision
  }
  return isDraft.value
    ? evaluateStoryPhaseDateRules(draft, today.value)
    : evaluateStoryPhaseRules({
        phases: props.phases,
        phaseId: props.item?.id,
        draft,
        todayDate: today.value
      })
})
const dateBlockingMessage = computed(() => {
  if (currentKind.value === 'memory' && dateInput.value
    && isStoryDateInputWhollyAfter(dateInput.value, today.value)) {
    return 'A memory cannot be in the future.'
  }
  return phaseRules.value?.blockingMessage ?? null
})
const visibleDateBlockingMessage = computed(() => (
  !isDraft.value || submitted.value ? dateBlockingMessage.value : null
))
const valid = computed(() => title.value.trim().length > 0
  && !!primaryDate.value
  && (currentKind.value === 'memory'
    || isOngoing.value
    || (phaseEndState.value === 'ended' && !!finalDate.value))
  && !dateBlockingMessage.value)

const signature = () => JSON.stringify({
  title: title.value,
  kind: currentKind.value,
  dateInput: dateInput.value,
  endDateInput: endDateInput.value,
  phaseEndState: phaseEndState.value,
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
  const draft = props.draftItem
  currentKind.value = props.draftItem?.kind ?? props.kind
  submitted.value = false
  title.value = item?.title ?? props.defaultTitle
  if (draft) {
    dateInput.value = clonePlainData(draft.kind === 'memory' ? draft.eventDate : draft.startDate)
    endDateInput.value = clonePlainData(draft.endDate)
    phaseEndState.value = draft.phaseEndState ?? 'unknown'
  } else {
    const dates = initializeMobileStoryEditorDates({
      kind: props.kind,
      item,
      defaultDate: props.defaultDate || today.value
    })
    dateInput.value = dates.dateInput
    endDateInput.value = dates.endDateInput
    phaseEndState.value = dates.phaseEndState
  }
  categoryId.value = item?.categoryId ?? null
  description.value = item?.description ?? props.defaultDescription ?? ''
  media.value = (item?.media ?? []).map(entry => ({ key: entry.id, previewUrl: entry.thumbUrl, existing: entry }))
  clientId.value = item?.id ?? makeClientId()
  if (draft) {
    title.value = draft.title
    description.value = draft.description ?? ''
    categoryId.value = draft.categoryId
  }
  nextTick(() => { initialSignature.value = signature() })
}

watch(open, isOpen => { if (isOpen) resetDraft() })
watch([() => props.item?.id, () => props.draftItem?.id], () => { if (open.value) resetDraft() })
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
watch(endDateInput, (value) => {
  if (storyDateInputSchema.safeParse(value).success && phaseEndState.value === 'unknown') phaseEndState.value = 'ended'
})
onBeforeUnmount(clearObjectUrls)
onBeforeUnmount(() => { resolveNavigation?.(false); resolveNavigation = null })
onBeforeRouteLeave(async () => {
  if (!open.value) return true
  if (props.saving || resolveNavigation) return false
  if (await descriptionDictationControl.value?.beforeLeave() === false) return false
  if (!dirty.value) return true
  discardOpen.value = true
  return new Promise<boolean>(resolve => { resolveNavigation = resolve })
})

function discardChanges() {
  resolveNavigation?.(true)
  resolveNavigation = null
  discardOpen.value = false
  open.value = false
}

function setPhaseOngoing(value: boolean) {
  phaseEndState.value = value ? 'ongoing' : 'ended'
  if (!isDraft.value && !value && !endDateInput.value) endDateInput.value = { value: today.value, precision: 'day' }
}

async function requestClose() {
  if (props.saving) return
  if (await descriptionDictationControl.value?.beforeLeave() === false) return
  if (dirty.value) discardOpen.value = true
  else open.value = false
}

function handleNativeBack() {
  if (descriptionDictationControl.value?.handleBack()) return
  void requestClose()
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

async function save() {
  if (await descriptionDictationControl.value?.beforeLeave() === false) return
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
      eventDate: currentKind.value === 'memory' ? clonePlainData(dateInput.value) : null,
      startDate: currentKind.value === 'phase' ? clonePlainData(dateInput.value) : null,
      endDate: currentKind.value === 'phase' && phaseEndState.value === 'ended' ? clonePlainData(endDateInput.value) : null,
      phaseEndState: currentKind.value === 'phase' ? phaseEndState.value : null
    })
    return
  }
  const retainedMediaIds = media.value.flatMap(entry => entry.existing ? [entry.existing.id] : [])
  const originalIds = props.item?.media.map(entry => entry.id) ?? []
  const dateValues = mobileStoryEditorDateValues({
    kind: props.kind,
    dateInput: dateInput.value!,
    endDateInput: endDateInput.value,
    phaseEndState: phaseEndState.value,
    currentDay: today.value
  })
  emit('save', {
    kind: props.kind,
    id: props.item?.id,
    clientId: clientId.value,
    values: {
      title: title.value.trim(),
      ...dateValues,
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
  <MobileFullscreenSurface v-model:open="open" :title="headerTitle" header-tone="surface" layer="raised" :footer-visible="true" :native-back="handleNativeBack">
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
        <StorySetupDateField v-model="dateInput" :label="dateLabel" required mobile :max-date="today" :week-starts-on="weekStartsOn" :invalid="showMissing && !primaryDate" />
        <div v-if="currentKind === 'phase'" class="mobile-story-editor-field-divider">
          <StorySetupDateField
            v-model="endDateInput"
            label="End"
            :required="phaseEndState !== 'ongoing'"
            mobile
            :disabled="phaseEndState === 'ongoing'"
            :max-date="today"
            :week-starts-on="weekStartsOn"
            :invalid="showMissing && phaseEndState !== 'ongoing' && !finalDate"
          >
            <template #after-label>
              <div class="mb-2 flex items-center justify-start">
                <label class="flex min-h-11 items-center gap-2 text-[13px] font-semibold text-[color:var(--mobile-ledger-muted)]">
                  <UCheckbox :model-value="phaseEndState === 'ongoing'" @update:model-value="setPhaseOngoing(Boolean($event))" />
                  Ongoing
                </label>
              </div>
            </template>
          </StorySetupDateField>
        </div>
      </div>

      <UAlert v-if="visibleDateBlockingMessage" color="error" variant="soft" :title="visibleDateBlockingMessage" class="min-w-0 max-w-full [overflow-wrap:anywhere]" />
      <UAlert v-else-if="phaseRules?.advisoryMessage" color="warning" variant="soft" :title="phaseRules.advisoryMessage" class="min-w-0 max-w-full [overflow-wrap:anywhere]" />

      <div class="mobile-story-editor-form-card">
        <UFormField label="Category">
          <MobileStoryCategoryPicker v-model="categoryId" :categories="categories" :used-category-ids="usedCategoryIds" :clear-category-references="isDraft ? undefined : clearCategoryReferences" />
        </UFormField>
        <div ref="descriptionSection" class="mobile-story-editor-field-divider">
          <UFormField label="Notes">
            <UTextarea id="story-description" v-model="description" size="lg" :rows="3" autoresize :maxrows="10" :readonly="descriptionDictating" :maxlength="STORY_FORM_DESCRIPTION_MAX_LENGTH" :placeholder="currentKind === 'memory' ? 'What do you want to remember?' : 'What was this chapter of life about?'" class="w-full" @select="descriptionTarget.rememberSelection()" @keyup="descriptionTarget.rememberSelection()" />
          </UFormField>
          <MobileDictationControl v-if="dictation && open && !saving && dictationOwner" ref="descriptionDictationControl" :target="descriptionTarget" />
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

  <MobileConfirmDialog v-model:open="discardOpen" title="Discard changes?" description="Your unsaved changes will be lost." confirm-label="Discard" confirm-icon="i-lucide-trash-2" @confirm="discardChanges" />
</template>

<style scoped src="./mobile-story-editor.css"></style>
