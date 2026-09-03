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
type MetadataDraftKind = 'status' | 'tags'
type MetadataDeleteCandidate =
  | { kind: 'status'; seriesId: string; optionId: string; label: string }
  | { kind: 'tag'; tagId: string; label: string }
type MetadataDeleteTarget = MetadataDeleteCandidate & { used: boolean }
type MetadataReorderDrag = {
  kind: MetadataDraftKind
  itemId: string
  pointerId: number
  pointerOffsetY: number
  y: number
  left: number
  width: number
  height: number
  scrollContainer: HTMLElement | null
  initialScrollTop: number
  slotCenters: number[]
  sourceIndex: number
  targetIndex: number
  lastReorderDirection: -1 | 0 | 1
  lastReorderY: number
}

const REORDER_EDGE_MAX_PX = 56
const REORDER_EDGE_HEIGHT_RATIO = 0.18
const REORDER_SCROLL_DIVISOR = 5
const REORDER_MAX_SCROLL_STEP = 14
const REORDER_MIDPOINT_HYSTERESIS_PX = 6
const REORDER_REVERSAL_DISTANCE_PX = 14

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
const haptics = useNativeHaptics()
const reorderDrag = shallowRef<MetadataReorderDrag | null>(null)
let reorderAutoScrollFrame: number | null = null
let reorderMoveFrame: number | null = null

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

const reorderItems = <T,>(items: T[], from: number, to: number) => {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items
  const next = [...items]
  const [item] = next.splice(from, 1)
  if (item) next.splice(to, 0, item)
  return next
}

const reorderDraftItems = (kind: MetadataDraftKind, from: number, to: number) => {
  if (kind === 'status' && statusDraft.value) {
    statusDraft.value.options = reorderItems(statusDraft.value.options, from, to)
    return
  }
  if (kind === 'tags') tagDraft.value = reorderItems(tagDraft.value, from, to)
}

const draftItemIndex = (kind: MetadataDraftKind, itemId: string) => kind === 'status'
  ? (statusDraft.value?.options.findIndex(option => option.id === itemId) ?? -1)
  : tagDraft.value.findIndex(tag => tag.id === itemId)

const draggedDraftItem = computed(() => {
  const drag = reorderDrag.value
  if (!drag) return null
  return drag.kind === 'status'
    ? statusDraft.value?.options.find(option => option.id === drag.itemId) ?? null
    : tagDraft.value.find(tag => tag.id === drag.itemId) ?? null
})

const reorderPreviewStyle = computed(() => {
  const drag = reorderDrag.value
  if (!drag) return undefined
  return {
    width: `${drag.width}px`,
    minHeight: `${drag.height}px`,
    transform: `translate3d(${drag.left}px, ${drag.y - drag.pointerOffsetY}px, 0)`
  }
})

const captureReorderSlotCenters = (kind: MetadataDraftKind) => {
  if (!import.meta.client) return null
  return Array.from(document.querySelectorAll<HTMLElement>(`[data-metadata-kind="${kind}"][data-metadata-index]`))
    .sort((left, right) => Number(left.dataset.metadataIndex) - Number(right.dataset.metadataIndex))
    .map((row) => {
      const bounds = row.getBoundingClientRect()
      return bounds.top + (bounds.height / 2)
    })
}

const moveDraggedItem = () => {
  const drag = reorderDrag.value
  if (!drag) return
  const currentIndex = drag.targetIndex
  const draggedCenterY = drag.y - drag.pointerOffsetY + (drag.height / 2)
  const midpointHysteresis = Math.min(REORDER_MIDPOINT_HYSTERESIS_PX, drag.height * 0.1)
  const scrollDelta = (drag.scrollContainer?.scrollTop ?? 0) - drag.initialScrollTop
  const slotCenters = drag.slotCenters.map(center => center - scrollDelta)
  let targetIndex = currentIndex
  if (draggedCenterY > (slotCenters[currentIndex] ?? draggedCenterY)) {
    for (let index = currentIndex + 1; index < slotCenters.length; index += 1) {
      const boundary = ((slotCenters[index - 1] ?? 0) + (slotCenters[index] ?? 0)) / 2
      if (draggedCenterY < boundary + midpointHysteresis) break
      targetIndex = index
    }
  } else {
    for (let index = currentIndex - 1; index >= 0; index -= 1) {
      const boundary = ((slotCenters[index] ?? 0) + (slotCenters[index + 1] ?? 0)) / 2
      if (draggedCenterY > boundary - midpointHysteresis) break
      targetIndex = index
    }
  }
  const direction: -1 | 0 | 1 = targetIndex < currentIndex ? -1 : targetIndex > currentIndex ? 1 : 0
  if (!direction) return
  const isQuickReversal = drag.lastReorderDirection !== 0
    && direction !== drag.lastReorderDirection
    && Math.abs(drag.y - drag.lastReorderY) < REORDER_REVERSAL_DISTANCE_PX
  if (isQuickReversal) return
  reorderDrag.value = {
    ...drag,
    targetIndex,
    lastReorderDirection: direction,
    lastReorderY: drag.y
  }
  void haptics.selection()
}

const scheduleReorderMove = () => {
  if (reorderMoveFrame !== null) return
  reorderMoveFrame = requestAnimationFrame(() => {
    reorderMoveFrame = null
    moveDraggedItem()
  })
}

const stopScheduledReorderMove = () => {
  if (reorderMoveFrame === null) return
  cancelAnimationFrame(reorderMoveFrame)
  reorderMoveFrame = null
}

const findReorderScrollContainer = (row: HTMLElement) => {
  let element = row.parentElement
  while (element) {
    const overflowY = window.getComputedStyle(element).overflowY
    if ((overflowY === 'auto' || overflowY === 'scroll') && element.scrollHeight > element.clientHeight + 1) return element
    element = element.parentElement
  }
  return null
}

const stopReorderAutoScroll = () => {
  if (reorderAutoScrollFrame === null) return
  cancelAnimationFrame(reorderAutoScrollFrame)
  reorderAutoScrollFrame = null
}

const continueReorderAutoScroll = () => {
  reorderAutoScrollFrame = null
  const drag = reorderDrag.value
  const container = drag?.scrollContainer
  if (!drag || !container) return
  const bounds = container.getBoundingClientRect()
  const edgeSize = Math.min(REORDER_EDGE_MAX_PX, bounds.height * REORDER_EDGE_HEIGHT_RATIO)
  const topDistance = drag.y - bounds.top
  const bottomDistance = bounds.bottom - drag.y
  const velocity = topDistance < edgeSize
    ? -Math.min(REORDER_MAX_SCROLL_STEP, Math.ceil((edgeSize - topDistance) / REORDER_SCROLL_DIVISOR))
    : bottomDistance < edgeSize
      ? Math.min(REORDER_MAX_SCROLL_STEP, Math.ceil((edgeSize - bottomDistance) / REORDER_SCROLL_DIVISOR))
      : 0
  if (!velocity) return
  const previousScrollTop = container.scrollTop
  container.scrollTop += velocity
  if (container.scrollTop === previousScrollTop) return
  scheduleReorderMove()
  reorderAutoScrollFrame = requestAnimationFrame(continueReorderAutoScroll)
}

const scheduleReorderAutoScroll = () => {
  if (reorderAutoScrollFrame !== null) return
  reorderAutoScrollFrame = requestAnimationFrame(continueReorderAutoScroll)
}

const removeReorderListeners = () => {
  if (!import.meta.client) return
  window.removeEventListener('pointermove', continueMetadataReorder)
  window.removeEventListener('pointerup', finishMetadataReorder)
  window.removeEventListener('pointercancel', cancelMetadataReorder)
}

function continueMetadataReorder(event: PointerEvent) {
  const drag = reorderDrag.value
  if (!drag || drag.pointerId !== event.pointerId) return
  event.preventDefault()
  reorderDrag.value = { ...drag, y: event.clientY }
  scheduleReorderMove()
  scheduleReorderAutoScroll()
}

const completeMetadataReorder = (commit: boolean) => {
  const drag = reorderDrag.value
  stopReorderAutoScroll()
  stopScheduledReorderMove()
  removeReorderListeners()
  if (commit && drag && drag.sourceIndex !== drag.targetIndex) {
    reorderDraftItems(drag.kind, drag.sourceIndex, drag.targetIndex)
  }
  reorderDrag.value = null
}

function finishMetadataReorder(event?: PointerEvent) {
  const drag = reorderDrag.value
  if (event && drag && drag.pointerId !== event.pointerId) return
  completeMetadataReorder(true)
}

function cancelMetadataReorder(event?: PointerEvent) {
  const drag = reorderDrag.value
  if (event && drag && drag.pointerId !== event.pointerId) return
  completeMetadataReorder(false)
}

const beginMetadataReorder = (kind: MetadataDraftKind, itemId: string, event: PointerEvent) => {
  if (saving.value || !event.isPrimary || event.button !== 0) return
  const row = (event.currentTarget as HTMLElement | null)?.closest<HTMLElement>('[data-metadata-kind]')
  if (!row) return
  event.preventDefault()
  const bounds = row.getBoundingClientRect()
  const scrollContainer = findReorderScrollContainer(row)
  const slotCenters = captureReorderSlotCenters(kind)
  const sourceIndex = draftItemIndex(kind, itemId)
  if (!slotCenters?.length || sourceIndex < 0) return
  reorderDrag.value = {
    kind,
    itemId,
    pointerId: event.pointerId,
    pointerOffsetY: event.clientY - bounds.top,
    y: event.clientY,
    left: bounds.left,
    width: bounds.width,
    height: bounds.height,
    scrollContainer,
    initialScrollTop: scrollContainer?.scrollTop ?? 0,
    slotCenters,
    sourceIndex,
    targetIndex: sourceIndex,
    lastReorderDirection: 0,
    lastReorderY: event.clientY
  }
  window.addEventListener('pointermove', continueMetadataReorder, { passive: false })
  window.addEventListener('pointerup', finishMetadataReorder)
  window.addEventListener('pointercancel', cancelMetadataReorder)
  void haptics.impact('light')
}

const reorderRowStyle = (kind: MetadataDraftKind, itemId: string, index: number) => {
  const drag = reorderDrag.value
  if (!drag || drag.kind !== kind || drag.itemId === itemId) return undefined
  const { sourceIndex, targetIndex, slotCenters } = drag
  if (sourceIndex < targetIndex && index > sourceIndex && index <= targetIndex) {
    const distance = (slotCenters[index - 1] ?? 0) - (slotCenters[index] ?? 0)
    return { transform: `translate3d(0, ${distance}px, 0)` }
  }
  if (targetIndex < sourceIndex && index >= targetIndex && index < sourceIndex) {
    const distance = (slotCenters[index + 1] ?? 0) - (slotCenters[index] ?? 0)
    return { transform: `translate3d(0, ${distance}px, 0)` }
  }
  return undefined
}

const handleReorderKeydown = (kind: MetadataDraftKind, itemId: string, event: KeyboardEvent) => {
  const direction = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
  if (!direction) return
  event.preventDefault()
  const currentIndex = draftItemIndex(kind, itemId)
  const targetIndex = currentIndex + direction
  if (currentIndex < 0) return
  reorderDraftItems(kind, currentIndex, targetIndex)
  if (draftItemIndex(kind, itemId) !== currentIndex) void haptics.selection()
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
  if (!value) cancelMetadataReorder()
})

onBeforeUnmount(() => cancelMetadataReorder())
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
    <div v-if="manager === 'status' && statusDraft" class="relative space-y-2 pt-2">
      <div
        v-for="(option, index) in statusDraft.options"
        :key="option.id"
        class="metadata-reorder-row flex items-center gap-2 rounded-md border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] p-2"
        data-metadata-kind="status"
        :data-metadata-id="option.id"
        :data-metadata-index="index"
        :data-dragging="reorderDrag?.kind === 'status' && reorderDrag.itemId === option.id"
        :style="reorderRowStyle('status', option.id, index)"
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
          @pointerdown="beginMetadataReorder('status', option.id, $event)"
          @keydown="handleReorderKeydown('status', option.id, $event)"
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

    <div v-else-if="manager === 'tags'" class="relative space-y-2 pt-2">
      <div
        v-for="(tag, index) in tagDraft"
        :key="tag.id"
        class="metadata-reorder-row flex items-center gap-2 rounded-md border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] p-2"
        data-metadata-kind="tags"
        :data-metadata-id="tag.id"
        :data-metadata-index="index"
        :data-dragging="reorderDrag?.kind === 'tags' && reorderDrag.itemId === tag.id"
        :style="reorderRowStyle('tags', tag.id, index)"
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
          @pointerdown="beginMetadataReorder('tags', tag.id, $event)"
          @keydown="handleReorderKeydown('tags', tag.id, $event)"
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
          :disabled="saving || !!reorderDrag || (manager === 'status' && (!statusDraft || statusDraft.options.length >= JOURNAL_STATUS_MAX_OPTIONS))"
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
          :disabled="!!reorderDrag"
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

  <Teleport to="body">
    <div
      v-if="reorderDrag && draggedDraftItem"
      class="metadata-reorder-preview rounded-md"
      :style="reorderPreviewStyle"
      aria-hidden="true"
    >
      <span class="grid size-9 shrink-0 place-items-center rounded-full text-[color:var(--mobile-ledger-text)]">
        <UIcon name="i-lucide-grip-vertical" class="size-4" />
      </span>
      <span class="grid size-9 shrink-0 place-items-center rounded-full border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)]">
        <span class="size-4 rounded-full border border-black/10 shadow-sm dark:border-white/15" :style="{ backgroundColor: journalSwatchColorValue(draggedDraftItem.swatch) }" />
      </span>
      <span class="flex h-11 min-w-0 flex-1 items-center rounded-md border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] px-3 text-sm font-semibold text-[color:var(--mobile-ledger-heading)]">
        <span class="truncate">{{ draggedDraftItem.label }}</span>
      </span>
      <span class="grid size-9 shrink-0 place-items-center rounded-full border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] text-error">
        <UIcon name="i-lucide-trash-2" class="size-3.5" />
      </span>
    </div>
  </Teleport>
</template>

<style scoped>
.metadata-reorder-row {
  position: relative;
  transition: transform 130ms cubic-bezier(.2, .8, .2, 1), border-color 140ms ease, background-color 140ms ease, opacity 100ms ease;
}

.metadata-reorder-row[data-dragging="true"] {
  border-color: color-mix(in srgb, var(--ui-primary) 48%, var(--mobile-ledger-border));
  background: color-mix(in srgb, var(--ui-primary) 7%, var(--mobile-ledger-field));
  opacity: .36;
}

.metadata-reorder-preview {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 130;
  display: flex;
  align-items: center;
  gap: .5rem;
  padding: .5rem;
  border: 1px solid color-mix(in srgb, var(--ui-primary) 52%, var(--mobile-ledger-border));
  background: var(--mobile-ledger-field);
  box-shadow: 0 16px 34px -16px color-mix(in srgb, var(--ui-primary) 48%, rgb(15 23 42 / .42));
  pointer-events: none;
  will-change: transform;
}

@media (prefers-reduced-motion: reduce) {
  .metadata-reorder-row {
    transition: none;
  }
}
</style>
