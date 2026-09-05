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
  progress?: { current: number; total: number; failedMediaIds: string[] } | null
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
const lastExplicitEndDate = ref('')
const ongoing = ref(false)
const categoryId = ref<string | null>(null)
const description = ref('')
const media = ref<DraftMedia[]>([])
const mediaStrip = ref<HTMLElement | null>(null)
const initialSignature = ref('')
const clientId = ref('')
const fileInput = ref<HTMLInputElement | null>(null)
const discardOpen = ref(false)
const today = computed(() => todayKey())
const mediaReorder = useMobileListReorder<DraftMedia>({
  items: () => media.value,
  setItems: items => { media.value = items },
  itemKey: item => item.key,
  listElement: mediaStrip,
  axis: 'horizontal',
  disabled: () => props.saving
})
const isEditing = computed(() => !!props.item)
const colorKey = computed(() => storyCategoryColorKey(props.categories, categoryId.value, props.item?.colorKey ?? 'neutral'))
const headerTitle = computed(() => `${isEditing.value ? 'Edit' : 'New'} ${props.kind === 'memory' ? 'Memory' : 'Phase'}`)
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
  const item = props.item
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
  nextTick(() => { initialSignature.value = signature() })
}

watch(open, isOpen => { if (isOpen) resetDraft() })
watch(() => props.item?.id, () => { if (open.value) resetDraft() })
watch(ongoing, (isOngoing, wasOngoing) => {
  if (props.kind !== 'phase' || isOngoing === wasOngoing) return
  if (isOngoing) {
    if (endDate.value) lastExplicitEndDate.value = endDate.value
    return
  }
  endDate.value = lastExplicitEndDate.value || today.value
})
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
      <UButton class="mobile-icon-button mobile-icon-button--header" color="neutral" variant="soft" square icon="i-lucide-x" aria-label="Close editor" @click="requestClose" />
    </template>
    <template #done><span /></template>

    <form class="mobile-page space-y-6 py-5" @submit.prevent="save">
      <section class="space-y-5">
        <div class="flex items-start gap-3 border-b border-[color:var(--mobile-ledger-border)] pb-3">
          <span v-if="kind === 'phase'" class="mt-1.5 min-h-9 w-1 shrink-0 rounded-full" :style="{ backgroundColor: `var(--story-phase-${colorKey}-500, var(--story-phase-neutral-500))` }" />
          <div class="min-w-0 flex-1">
            <label for="story-title" class="sr-only">{{ kind === 'memory' ? 'Memory title' : 'Phase title' }}</label>
            <input id="story-title" v-model="title" type="text" :maxlength="STORY_FORM_TITLE_MAX_LENGTH" :placeholder="kind === 'memory' ? 'Name this memory' : 'Name this phase'" :autofocus="false" class="w-full bg-transparent font-display text-[clamp(1.35rem,7vw,1.75rem)] font-black leading-tight text-[color:var(--mobile-ledger-heading)] outline-none placeholder:text-[color:var(--mobile-ledger-muted)]" />
            <div class="mt-1 flex items-center justify-between gap-3 text-[10px] font-bold uppercase tracking-[0.1em] text-[color:var(--mobile-ledger-muted)]">
              <span>{{ kind === 'memory' ? 'Memory title' : 'Phase title' }}</span>
              <span class="tabular-nums">{{ title.length }}/{{ STORY_FORM_TITLE_MAX_LENGTH }}</span>
            </div>
          </div>
        </div>

        <div class="space-y-2">
          <label class="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[color:var(--mobile-ledger-muted)]">{{ dateLabel }}</label>
          <DatePopoverPicker v-model="date" :max="today" :week-starts-on="weekStartsOn" input-class="w-full" />
        </div>

        <template v-if="kind === 'phase'">
          <div class="flex min-h-12 items-center justify-between gap-4 rounded-md bg-[color:var(--mobile-ledger-card)] px-3">
            <div class="min-w-0">
              <p class="text-sm font-bold text-[color:var(--mobile-ledger-heading)]">Ongoing</p>
              <p class="text-xs leading-relaxed text-[color:var(--mobile-ledger-muted)]">This chapter is still part of your life.</p>
            </div>
            <USwitch v-model="ongoing" aria-label="This phase is ongoing" />
          </div>
          <div v-if="!ongoing" class="space-y-2">
            <label class="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[color:var(--mobile-ledger-muted)]">When did it end?</label>
            <DatePopoverPicker v-model="endDate" :min="date" :max="today" :week-starts-on="weekStartsOn" input-class="w-full" />
          </div>
        </template>

        <UAlert v-if="phaseRules?.blockingMessage" color="error" variant="soft" :title="phaseRules.blockingMessage" />
        <UAlert v-else-if="phaseRules?.advisoryMessage" color="warning" variant="soft" :title="phaseRules.advisoryMessage" />

        <div class="space-y-2">
          <div class="flex items-end justify-between gap-3">
            <label for="story-category" class="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[color:var(--mobile-ledger-muted)]">Category</label>
            <span class="text-[11px] text-[color:var(--mobile-ledger-muted)]">Shared across My Story</span>
          </div>
          <MobileStoryCategoryPicker v-model="categoryId" :categories="categories" :used-category-ids="usedCategoryIds" :clear-category-references="clearCategoryReferences" />
        </div>

        <div class="space-y-2">
          <label for="story-description" class="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[color:var(--mobile-ledger-muted)]">Description</label>
          <UTextarea id="story-description" v-model="description" :rows="4" autoresize :maxrows="10" :maxlength="STORY_FORM_DESCRIPTION_MAX_LENGTH" :placeholder="kind === 'memory' ? 'What do you want to remember?' : 'What was this chapter of life about?'" class="w-full" />
          <p class="text-right text-[11px] tabular-nums text-[color:var(--mobile-ledger-muted)]">{{ description.length }}/{{ STORY_FORM_DESCRIPTION_MAX_LENGTH }}</p>
        </div>
      </section>

      <section class="space-y-2">
        <div>
          <h2 class="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[color:var(--mobile-ledger-muted)]">Photos and videos</h2>
          <p class="mt-1 text-xs text-[color:var(--mobile-ledger-muted)]">The first item becomes the preview.</p>
        </div>
        <input ref="fileInput" type="file" class="hidden" multiple :accept="MEDIA_UPLOAD_ACCEPT" @change="addFiles">
        <div ref="mediaStrip" class="flex gap-2 overflow-x-auto pb-1">
          <article v-for="(entry, index) in media" :key="entry.key" :data-mobile-reorder-id="entry.key" class="relative size-[76px] shrink-0 select-none overflow-hidden rounded-md bg-[color:var(--mobile-ledger-field)] transition-[transform,box-shadow]" :class="mediaReorder.activeId.value === entry.key ? 'z-10 scale-[1.04] shadow-[0_0_0_2px_var(--ui-primary)]' : ''" @pointerdown="mediaReorder.start($event, entry.key)">
            <img :src="entry.previewUrl" alt="" class="pointer-events-none size-full object-cover" draggable="false">
            <span v-if="index === 0" class="absolute bottom-1 left-1 rounded-full bg-black/65 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">Cover</span>
            <span v-if="entry.file && failedMediaIds.has(entry.key.replace(/^file:/, ''))" class="absolute inset-x-1 bottom-1 rounded-full bg-error px-1.5 py-0.5 text-center text-[9px] font-bold text-white">Failed</span>
            <UButton color="neutral" variant="ghost" size="xs" square icon="i-lucide-x" class="absolute right-1 top-1 bg-black/60 text-white" :aria-label="`Remove media ${index + 1}`" @pointerdown.stop @click.stop="removeMedia(index)" />
          </article>
          <button type="button" class="flex size-[76px] shrink-0 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] text-xs font-bold text-[color:var(--mobile-ledger-muted)] disabled:opacity-45" :disabled="media.length >= MAX_DAY_MEDIA_ITEMS" @click="fileInput?.click()">
            <UIcon name="i-lucide-image-plus" class="size-5" /><span>Add</span>
          </button>
        </div>
      </section>

      <div v-if="saving && progress" class="flex justify-center" aria-live="polite">
        <span class="inline-flex items-center gap-2 rounded-full bg-primary/12 px-3 py-1.5 text-xs font-bold text-primary">
          <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin" /> Saving {{ progress.current }}/{{ progress.total }}
        </span>
      </div>
      <UAlert v-if="error" color="error" variant="soft" title="Some changes were not saved" :description="error" />
    </form>

    <template #footer>
      <UButton color="primary" variant="solid" size="lg" block class="min-h-11 justify-center rounded-full" icon="i-lucide-check" :loading="saving" :disabled="!valid" @click="save">Save {{ kind === 'memory' ? 'memory' : 'phase' }}</UButton>
    </template>
  </MobileFullscreenSurface>

  <MobileConfirmDialog v-model:open="discardOpen" title="Discard changes?" description="Your unsaved changes will be lost." confirm-label="Discard" confirm-icon="i-lucide-trash-2" @confirm="discardOpen = false; open = false" />
</template>
