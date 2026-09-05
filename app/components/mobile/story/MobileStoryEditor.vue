<script setup lang="ts">
import type { StoryCategory, StoryEvent, StoryEventMediaItem, StoryPhase } from '~~/lib/domain/story'
import { storyCategoryColorKey } from '~~/lib/domain/story'
import { MAX_DAY_MEDIA_ITEMS } from '~~/lib/domain/media'
import { MEDIA_UPLOAD_ACCEPT } from '~/utils/mediaClient'
import { STORY_FORM_DESCRIPTION_MAX_LENGTH, STORY_FORM_TITLE_MAX_LENGTH } from '~/utils/storyFormLimits'
import type { MobileStoryEditorKind, MobileStoryEditorSave } from '~/types/mobileStory'
import { evaluateStoryPhaseRules } from '~~/lib/domain/storyPhaseRules'

const open = defineModel<boolean>('open', { default: false })
const props = withDefaults(defineProps<{
  kind: MobileStoryEditorKind
  item?: StoryEvent | StoryPhase | null
  categories: StoryCategory[]
  phases: StoryPhase[]
  weekStartsOn: number
  usedCategoryIds: string[]
  clearCategoryReferences: (categoryIds: string[]) => Promise<void>
  defaultDate?: string
  defaultTitle?: string
  defaultDescription?: string | null
  saving?: boolean
  progress?: { current: number; total: number } | null
  error?: string | null
}>(), {
  item: null,
  defaultDate: '',
  defaultTitle: '',
  defaultDescription: null,
  saving: false,
  progress: null,
  error: null
})
const emit = defineEmits<{ save: [payload: MobileStoryEditorSave] }>()

type DraftMedia = {
  key: string
  previewUrl: string
  existing?: StoryEventMediaItem
  file?: File
}

const title = ref('')
const date = ref('')
const endDate = ref('')
const ongoing = ref(false)
const categoryId = ref<string | null>(null)
const description = ref('')
const media = ref<DraftMedia[]>([])
const initialSignature = ref('')
const clientId = ref('')
const fileInput = ref<HTMLInputElement | null>(null)
const discardOpen = ref(false)
const today = computed(() => todayKey())
const isEditing = computed(() => !!props.item)
const colorKey = computed(() => storyCategoryColorKey(props.categories, categoryId.value, props.item?.colorKey ?? 'neutral'))
const headerTitle = computed(() => `${isEditing.value ? 'Edit' : 'New'} ${props.kind === 'memory' ? 'memory' : 'phase'}`)
const dateLabel = computed(() => props.kind === 'memory' ? 'When did it happen?' : 'When did it begin?')
const phaseRules = computed(() => props.kind === 'phase' && date.value && (ongoing.value || endDate.value)
  ? evaluateStoryPhaseRules({
      phases: props.phases,
      phaseId: props.item?.id,
      draft: { startDate: date.value, endDate: ongoing.value ? null : endDate.value || null },
      todayDate: today.value
    })
  : null)
const valid = computed(() => title.value.trim().length > 0
  && !!date.value
  && date.value <= today.value
  && (props.kind === 'memory' || ongoing.value || (!!endDate.value && endDate.value >= date.value && endDate.value <= today.value))
  && !phaseRules.value?.blockingMessage)

const signature = () => JSON.stringify({
  title: title.value,
  date: date.value,
  endDate: endDate.value,
  ongoing: ongoing.value,
  categoryId: categoryId.value,
  description: description.value,
  media: media.value.map(item => item.existing?.id ?? item.key)
})
const dirty = computed(() => signature() !== initialSignature.value)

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
  const item = props.item
  title.value = item?.title ?? props.defaultTitle
  date.value = item
    ? ('eventDate' in item ? item.eventDate : item.startDate)
    : (props.defaultDate || today.value)
  endDate.value = item && 'startDate' in item ? item.endDate ?? '' : ''
  ongoing.value = props.kind === 'phase' && !!item && 'startDate' in item ? item.endDate == null : props.kind === 'phase'
  categoryId.value = item?.categoryId ?? null
  description.value = item?.description ?? props.defaultDescription ?? ''
  media.value = (item?.media ?? []).map(entry => ({ key: entry.id, previewUrl: entry.thumbUrl, existing: entry }))
  clientId.value = item?.id ?? makeClientId()
  nextTick(() => { initialSignature.value = signature() })
}

watch(open, isOpen => { if (isOpen) resetDraft() })
watch(() => props.item?.id, () => { if (open.value) resetDraft() })
onBeforeUnmount(clearObjectUrls)

function requestClose() {
  if (props.saving) return
  if (dirty.value) discardOpen.value = true
  else open.value = false
}

function addFiles(event: Event) {
  const input = event.target as HTMLInputElement
  const remaining = Math.max(0, MAX_DAY_MEDIA_ITEMS - media.value.length)
  const files = Array.from(input.files ?? []).slice(0, remaining)
  media.value = [...media.value, ...files.map(file => ({
    key: `file:${makeClientId()}`,
    previewUrl: URL.createObjectURL(file),
    file
  }))]
  input.value = ''
}

function removeMedia(index: number) {
  const entry = media.value[index]
  if (entry?.file) URL.revokeObjectURL(entry.previewUrl)
  media.value = media.value.filter((_, candidate) => candidate !== index)
}

function moveMedia(index: number, offset: number) {
  const target = index + offset
  if (target < 0 || target >= media.value.length) return
  const next = [...media.value]
  const [entry] = next.splice(index, 1)
  if (!entry) return
  next.splice(target, 0, entry)
  media.value = next
}

function save() {
  if (!valid.value || props.saving) return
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
    <template #close>
      <UButton class="mobile-icon-button mobile-icon-button--header" color="neutral" variant="soft" square icon="i-lucide-chevron-left" aria-label="Back" @click="requestClose" />
    </template>
    <template #done><span /></template>

    <form class="mobile-page space-y-5 py-5" @submit.prevent="save">
      <section class="space-y-4 rounded-md bg-[color:var(--mobile-ledger-card)] p-4">
        <div class="space-y-1.5">
          <label for="story-title" class="text-sm font-bold text-[color:var(--mobile-ledger-heading)]">Title</label>
          <UInput id="story-title" v-model="title" size="lg" :maxlength="STORY_FORM_TITLE_MAX_LENGTH" placeholder="Give this part of your story a name" :autofocus="false" />
          <p class="text-right text-[11px] tabular-nums text-[color:var(--mobile-ledger-muted)]">{{ title.length }}/{{ STORY_FORM_TITLE_MAX_LENGTH }}</p>
        </div>

        <div class="space-y-1.5">
          <label class="text-sm font-bold text-[color:var(--mobile-ledger-heading)]">{{ dateLabel }}</label>
          <DatePopoverPicker v-model="date" :max="today" :week-starts-on="weekStartsOn" size="sm" input-class="w-full" />
        </div>

        <template v-if="kind === 'phase'">
          <div class="flex min-h-11 items-center justify-between gap-4">
            <div class="min-w-0">
              <p class="text-sm font-bold text-[color:var(--mobile-ledger-heading)]">Ongoing</p>
              <p class="text-xs text-[color:var(--mobile-ledger-muted)]">This phase is still part of your life.</p>
            </div>
            <USwitch v-model="ongoing" aria-label="This phase is ongoing" />
          </div>
          <div v-if="!ongoing" class="space-y-1.5">
            <label class="text-sm font-bold text-[color:var(--mobile-ledger-heading)]">When did it end?</label>
            <DatePopoverPicker v-model="endDate" :min="date" :max="today" :week-starts-on="weekStartsOn" size="sm" input-class="w-full" />
          </div>
        </template>

        <UAlert v-if="phaseRules?.blockingMessage" color="error" variant="soft" :title="phaseRules.blockingMessage" />
        <UAlert v-else-if="phaseRules?.advisoryMessage" color="warning" variant="soft" :title="phaseRules.advisoryMessage" />

        <div class="space-y-1.5">
          <label for="story-category" class="text-sm font-bold text-[color:var(--mobile-ledger-heading)]">Category</label>
          <MobileStoryCategoryPicker v-model="categoryId" :categories="categories" :used-category-ids="usedCategoryIds" :clear-category-references="clearCategoryReferences" />
        </div>

        <div class="space-y-1.5">
          <label for="story-description" class="text-sm font-bold text-[color:var(--mobile-ledger-heading)]">Notes</label>
          <UTextarea id="story-description" v-model="description" :rows="5" autoresize :maxrows="10" :maxlength="STORY_FORM_DESCRIPTION_MAX_LENGTH" placeholder="Add the details you want to remember..." class="w-full" />
          <p class="text-right text-[11px] tabular-nums text-[color:var(--mobile-ledger-muted)]">{{ description.length }}/{{ STORY_FORM_DESCRIPTION_MAX_LENGTH }}</p>
        </div>
      </section>

      <section class="space-y-3">
        <div class="flex items-center justify-between gap-3">
          <div>
            <h3 class="text-sm font-bold text-[color:var(--mobile-ledger-heading)]">Photos and videos</h3>
            <p class="text-xs text-[color:var(--mobile-ledger-muted)]">The first item becomes the preview.</p>
          </div>
          <UButton color="neutral" variant="soft" icon="i-lucide-plus" label="Add" :disabled="media.length >= MAX_DAY_MEDIA_ITEMS" @click="fileInput?.click()" />
        </div>
        <input ref="fileInput" type="file" class="hidden" multiple :accept="MEDIA_UPLOAD_ACCEPT" @change="addFiles">
        <div v-if="media.length" class="grid grid-cols-2 gap-2">
          <article v-for="(entry, index) in media" :key="entry.key" class="relative aspect-square overflow-hidden rounded-md bg-[color:var(--mobile-ledger-field)]">
            <img :src="entry.previewUrl" alt="" class="size-full object-cover">
            <div class="absolute inset-x-1 bottom-1 flex items-center justify-center gap-1 rounded-full bg-black/60 p-0.5">
              <UButton color="neutral" variant="ghost" size="xs" square icon="i-lucide-chevron-left" class="text-white" :disabled="index === 0" :aria-label="`Move media ${index + 1} left`" @click="moveMedia(index, -1)" />
              <span class="text-[10px] font-bold text-white">{{ index + 1 }}</span>
              <UButton color="neutral" variant="ghost" size="xs" square icon="i-lucide-chevron-right" class="text-white" :disabled="index === media.length - 1" :aria-label="`Move media ${index + 1} right`" @click="moveMedia(index, 1)" />
            </div>
            <UButton color="neutral" variant="ghost" size="xs" square icon="i-lucide-x" class="absolute right-1 top-1 bg-black/60 text-white" :aria-label="`Remove media ${index + 1}`" @click="removeMedia(index)" />
          </article>
        </div>
        <button v-else type="button" class="flex min-h-24 w-full items-center justify-center gap-2 rounded-md border border-dashed border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] text-sm font-bold text-[color:var(--mobile-ledger-muted)]" @click="fileInput?.click()">
          <UIcon name="i-lucide-images" class="size-5" /> Add media
        </button>
      </section>

      <div v-if="saving && progress" class="flex justify-center" aria-live="polite">
        <span class="inline-flex items-center gap-2 rounded-full bg-primary/12 px-3 py-1.5 text-xs font-bold text-primary">
          <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin" /> Saving {{ progress.current }}/{{ progress.total }}
        </span>
      </div>
      <UAlert v-if="error" color="error" variant="soft" title="Some changes were not saved" :description="error" />
    </form>

    <template #footer>
      <UButton color="primary" variant="solid" size="lg" block class="min-h-11 justify-center rounded-full" icon="i-lucide-check" :loading="saving" :disabled="!valid" @click="save">Save</UButton>
    </template>
  </MobileFullscreenSurface>

  <MobileConfirmDialog v-model:open="discardOpen" title="Discard changes?" description="Your unsaved changes will be lost." confirm-label="Discard" confirm-icon="i-lucide-trash-2" @confirm="discardOpen = false; open = false" />
</template>
