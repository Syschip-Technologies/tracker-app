<script setup lang="ts">
import { appIcons } from '~/utils/appIcons'
import { billingMutationProblem } from '~~/lib/domain/billingErrors'
import type { StoryCategory, StoryEvent, StoryPhase } from '~~/lib/domain/story'
import type { MobileStoryProgressMode, StoryCardAccentMode } from '~~/lib/domain/userPreferences'
import { resolveStoryCategory, storyCategoryColorKey } from '~~/lib/domain/story'
import { buildMobileStoryTimeline, type StoryTimelineDensity } from '~~/lib/domain/storyMobileTimeline'
import { buildStoryLifeArc, storyYearProgressPercent } from '~~/lib/domain/storyLifeArc'
import type { MobileStoryEditorFocusTarget, MobileStoryEditorKind, MobileStoryEditorSave, MobileStorySelection } from '~/types/mobileStory'
import type { MediaUploadProgress } from '~/types/mediaUpload'

const props = withDefaults(defineProps<{
  phases: StoryPhase[]
  events: StoryEvent[]
  categories: StoryCategory[]
  birthDate: string | null
  timelineBirthDate: string
  lifespanYears: number
  weekStartsOn: number
  loading?: boolean
  error?: string | null
  example?: boolean
  showStats?: boolean
  progressMode?: MobileStoryProgressMode
  cardAccentMode?: StoryCardAccentMode
  lifeSetupAvailable?: boolean
  // Invitation card only: respects "Not now"; the Add sheet keeps using lifeSetupAvailable.
  invitationLifeSetupAvailable?: boolean
  lifeSetupResume?: boolean
  showLifeSetupInvitation?: boolean
  developmentResetAvailable?: boolean
  initialKind?: 'memory' | 'phase' | null
  initialId?: string | null
  initialCompose?: MobileStoryEditorKind | null
  composeDraft?: { title?: string; eventDate?: string | null; description?: string | null } | null
  saveItem: (payload: MobileStoryEditorSave, onProgress: (progress: MediaUploadProgress, failedMediaIds?: string[]) => void) => Promise<StoryEvent | StoryPhase>
  deleteItem: (selection: Exclude<MobileStorySelection, null>) => Promise<void>
  dismissDetailPrompt: (selection: Exclude<MobileStorySelection, null>) => Promise<StoryEvent | StoryPhase>
  openLifeSetup: () => Promise<void>
  saveBirthDate: (date: string) => Promise<void> | void
  retry: () => Promise<unknown>
  clearCategoryReferences: (categoryIds: string[]) => Promise<void>
}>(), {
  loading: false,
  error: null,
  example: false,
  showStats: true,
  progressMode: 'none',
  cardAccentMode: 'tint',
  lifeSetupAvailable: false,
  invitationLifeSetupAvailable: false,
  lifeSetupResume: false,
  showLifeSetupInvitation: false,
  developmentResetAvailable: false,
  initialKind: null,
  initialId: null,
  initialCompose: null,
  composeDraft: null
})
const emit = defineEmits<{
  dismissExample: []
  clearEntry: []
  returnExternal: []
  dismissLifeSetupInvitation: []
  resetStoryDevelopment: []
}>()

const today = computed(() => todayKey())
const addSheetOpen = ref(false)
const searchOpen = ref(false)
const lifeArcOpen = ref(false)
const editorOpen = ref(false)
const editorKind = ref<MobileStoryEditorKind>('memory')
const editorItem = ref<StoryEvent | StoryPhase | null>(null)
const editorDefaultDate = ref('')
const editorDefaultTitle = ref('')
const editorDefaultDescription = ref<string | null>(null)
const editorFocusTarget = ref<MobileStoryEditorFocusTarget | null>(null)
const editorSaving = ref(false)
const editorError = ref<string | null>(null)
const editorProgress = ref<(MediaUploadProgress & { failedMediaIds: string[] }) | null>(null)
const editorReturnsExternal = ref(false)
const detailOpen = ref(false)
const selection = ref<MobileStorySelection>(null)
const selectionReadonly = ref(false)
const detailReturnsExternal = ref(false)
const deleteOpen = ref(false)
const deleting = ref(false)
const dismissingDetailPrompt = ref(false)
const visibleRows = ref(100)
const density = ref<StoryTimelineDensity>('expanded')
const openingLifeSetup = ref(false)
const toast = useToast()
const billingPaywall = useBillingPaywall()
const loadSentinel = ref<HTMLElement | null>(null)
let loadObserver: IntersectionObserver | null = null
let yearScrollRevision = 0

watch(editorOpen, (isOpen) => {
  if (!isOpen) editorFocusTarget.value = null
})

const account = useSupabaseUser()
const accountKey = computed(() => {
  const value = account.value as { id?: string; sub?: string } | null
  return value?.id ?? value?.sub ?? 'anonymous'
})
const densityStorageKey = computed(() => `all-my-days:story-density:${accountKey.value}`)
const densityHydrated = ref(false)

function hydrateDensity() {
  const stored = localStorage.getItem(densityStorageKey.value)
  density.value = stored === 'compact' || stored === 'expanded' ? stored : 'expanded'
  densityHydrated.value = true
}

onMounted(hydrateDensity)
watch(densityStorageKey, () => {
  if (import.meta.client) hydrateDensity()
})
watch(density, value => {
  if (import.meta.client && densityHydrated.value) localStorage.setItem(densityStorageKey.value, value)
})

async function setDensity(value: StoryTimelineDensity) {
  if (density.value === value) return
  const candidates = Array.from(document.querySelectorAll<HTMLElement>('[data-story-row-key]'))
  const anchor = candidates.find(element => element.getBoundingClientRect().bottom > 0)
  const key = anchor?.dataset.storyRowKey
  const top = anchor?.getBoundingClientRect().top ?? 0
  density.value = value
  await nextTick()
  if (!key) return
  const nextAnchor = document.querySelector<HTMLElement>(`[data-story-row-key="${CSS.escape(key)}"]`)
  if (nextAnchor) window.scrollBy({ top: nextAnchor.getBoundingClientRect().top - top })
}

const timeline = computed(() => buildMobileStoryTimeline({
  phases: props.phases,
  events: props.events,
  birthDate: props.timelineBirthDate,
  todayDate: today.value
}))
const rows = computed(() => timeline.value.rows.slice(0, visibleRows.value))
const canLoadMore = computed(() => visibleRows.value < timeline.value.rows.length)
const lifeSummary = computed(() => props.birthDate ? buildStoryLifeArc({ birthDate: props.birthDate, todayDate: today.value, lifespanYears: props.lifespanYears, phases: props.phases, events: props.events }) : null)
const headerProgress = computed(() => props.progressMode === 'year'
  ? storyYearProgressPercent(today.value)
  : props.progressMode === 'life'
    ? lifeSummary.value?.percent ?? null
    : null)
const headerProgressLabel = computed(() => props.progressMode === 'year' ? 'Year progress' : 'Life progress')
const hasStoryItems = computed(() => props.phases.length > 0 || props.events.length > 0)
const timelineYears = computed(() => {
  const newest = Number(today.value.slice(0, 4))
  const oldest = Number(props.timelineBirthDate.slice(0, 4))
  return Array.from({ length: Math.max(1, newest - oldest + 1) }, (_, index) => newest - index)
})
const selectedCategory = computed(() => selection.value ? resolveStoryCategory(props.categories, selection.value.item.categoryId) : null)
const usedCategoryIds = computed(() => [...new Set([...props.events, ...props.phases].flatMap(item => item.categoryId ? [item.categoryId] : []))])
const selectedColor = computed(() => selection.value
  ? `var(--story-phase-${storyCategoryColorKey(props.categories, selection.value.item.categoryId, selection.value.item.colorKey)}-500, var(--story-phase-neutral-500))`
  : 'var(--story-phase-neutral-500)')

function selectItem(next: Exclude<MobileStorySelection, null>, readonly = false, returnExternal = false) {
  selection.value = next
  selectionReadonly.value = readonly
  detailReturnsExternal.value = returnExternal
  detailOpen.value = true
  searchOpen.value = false
}

async function openEditor(kind: MobileStoryEditorKind, item: StoryEvent | StoryPhase | null = null, date = today.value, draft?: { title?: string; description?: string | null }, returnExternal = false, focusTarget: MobileStoryEditorFocusTarget | null = null, admitted = false) {
  if (!item && !admitted && !await billingPaywall.admit({
    resource: 'story_items', action: 'story_item',
    onUnlocked: () => openEditor(kind, item, date, draft, returnExternal, focusTarget, true)
  })) return
  editorKind.value = kind
  editorItem.value = item
  editorDefaultDate.value = date
  editorDefaultTitle.value = draft?.title ?? ''
  editorDefaultDescription.value = draft?.description ?? null
  editorFocusTarget.value = focusTarget
  editorError.value = null
  editorProgress.value = null
  editorReturnsExternal.value = returnExternal
  addSheetOpen.value = false
  editorOpen.value = true
}

// Story's post-setup next step (T0049) opens the same composer as the Add sheet.
defineExpose({ openEditor: (kind: MobileStoryEditorKind, item: null = null, date = today.value) => openEditor(kind, item, date) })

function resetStoryDevelopment() {
  addSheetOpen.value = false
  emit('resetStoryDevelopment')
}

async function openLifeSetupFromSheet() {
  if (openingLifeSetup.value) return
  openingLifeSetup.value = true
  try {
    await props.openLifeSetup()
    addSheetOpen.value = false
  } catch (error: any) {
    toast.add({
      title: 'Could not open Life Setup',
      description: error?.message ?? 'Please try again.',
      color: 'error'
    })
  } finally {
    openingLifeSetup.value = false
  }
}

function editSelection(focusTarget?: MobileStoryEditorFocusTarget) {
  if (!selection.value) return
  openEditor(selection.value.kind, selection.value.item, today.value, undefined, false, focusTarget ?? null)
}

function createFromExample() {
  if (!selection.value) return
  void openEditor(selection.value.kind)
}

function dismissOpenExample() {
  detailOpen.value = false
  emit('dismissExample')
}

watch(() => props.example, (example, wasExample) => {
  if (!example && wasExample && selection.value?.item.id.startsWith('example-')) detailOpen.value = false
})

async function saveEditor(payload: MobileStoryEditorSave) {
  editorSaving.value = true
  editorError.value = null
  editorProgress.value = null
  try {
    const saved = await props.saveItem(payload, (progress, failedMediaIds = []) => {
      editorProgress.value = { ...progress, failedMediaIds }
    })
    const next: Exclude<MobileStorySelection, null> = payload.kind === 'memory'
      ? { kind: 'memory', item: saved as StoryEvent }
      : { kind: 'phase', item: saved as StoryPhase }
    selection.value = next
    selectionReadonly.value = false
    detailReturnsExternal.value = editorReturnsExternal.value
    detailOpen.value = true
    editorReturnsExternal.value = false
    editorFocusTarget.value = null
    editorOpen.value = false
  } catch (error: any) {
    const problem = billingMutationProblem(error)
    billingPaywall.handleMutationError(error, {
      action: problem?.resource === 'storage_bytes' ? 'media' : 'story_item',
      onUnlocked: () => saveEditor(payload)
    })
    editorError.value = apiErrorMessage(error, 'Please try again.')
  } finally {
    editorSaving.value = false
  }
}

async function confirmDelete() {
  if (!selection.value || deleting.value) return
  deleting.value = true
  try {
    await props.deleteItem(selection.value)
    deleteOpen.value = false
    detailOpen.value = false
    selection.value = null
    emit('clearEntry')
  } catch (error: any) {
    toast.add({ title: 'Could not delete this item', description: error?.message ?? 'Please try again.', color: 'error' })
  } finally {
    deleting.value = false
  }
}

async function handleDismissDetailPrompt() {
  if (!selection.value || dismissingDetailPrompt.value) return
  dismissingDetailPrompt.value = true
  try {
    const updated = await props.dismissDetailPrompt(selection.value)
    selection.value = selection.value.kind === 'memory'
      ? { kind: 'memory', item: updated as StoryEvent }
      : { kind: 'phase', item: updated as StoryPhase }
  } catch (error: any) {
    toast.add({
      title: 'Could not hide this suggestion',
      description: error?.message ?? 'Please try again.',
      color: 'error'
    })
  } finally {
    dismissingDetailPrompt.value = false
  }
}

async function scrollToYear(year: number, behavior: ScrollBehavior) {
  const revision = ++yearScrollRevision
  const targetIndex = timeline.value.rows.findIndex(row => (
    (row.kind === 'year' && row.year === year)
    || (row.kind === 'chronology-marker' && row.year === year)
    || (row.kind === 'gap' && row.years.includes(year))
  ))
  if (targetIndex >= 0) visibleRows.value = Math.max(visibleRows.value, targetIndex + 1)
  await nextTick()
  if (revision !== yearScrollRevision) return
  const target = document.querySelector<HTMLElement>(`[data-story-year="${year}"]`)
  if (!target) return
  const styles = getComputedStyle(document.documentElement)
  const tokenPixels = (name: string) => Number.parseFloat(styles.getPropertyValue(name)) || 0
  const contextBottom = document.querySelector<HTMLElement>('[data-mobile-story-phase-context]')?.getBoundingClientRect().bottom ?? 0
  const viewportTop = Math.max(tokenPixels('--native-safe-area-top'), contextBottom) + 8
  const viewportBottom = window.innerHeight
    - tokenPixels('--native-safe-area-bottom')
    - tokenPixels('--mobile-tabbar-height')
  const viewportCenter = viewportTop + (Math.max(0, viewportBottom - viewportTop) / 2)
  const targetBounds = target.getBoundingClientRect()
  window.scrollBy({ top: targetBounds.top + (targetBounds.height / 2) - viewportCenter, behavior })
}

async function completeInitialSetup(path: 'guided' | 'manual' | 'dismiss') {
  if (path === 'guided') {
    await props.openLifeSetup()
  } else if (path === 'manual') {
    openEditor('memory')
  } else {
    emit('dismissLifeSetupInvitation')
  }
}

function revealInitial() {
  if (!props.initialKind || !props.initialId) return
  const item = props.initialKind === 'memory'
    ? props.events.find(candidate => candidate.id === props.initialId)
    : props.phases.find(candidate => candidate.id === props.initialId)
  if (!item) {
    toast.add({ title: `${props.initialKind === 'memory' ? 'Memory' : 'Phase'} unavailable`, description: 'It may have been deleted or is no longer available.', color: 'warning' })
    emit('clearEntry')
    return
  }
  selectItem({ kind: props.initialKind, item } as Exclude<MobileStorySelection, null>, true, true)
}

watch(() => [props.initialKind, props.initialId, props.loading] as const, () => {
  if (!props.loading) revealInitial()
}, { immediate: true, flush: 'post' })

watch(() => [props.initialCompose, props.loading] as const, ([compose, loading]) => {
  if (!loading && compose) {
    openEditor(compose, null, props.composeDraft?.eventDate ?? today.value, props.composeDraft ?? undefined, true)
  }
}, { immediate: true, flush: 'post' })

watch(detailOpen, open => {
  if (open) return
  if (detailReturnsExternal.value) emit('returnExternal')
  else emit('clearEntry')
  selectionReadonly.value = false
  detailReturnsExternal.value = false
})
watch(editorOpen, open => {
  if (!open && editorReturnsExternal.value) {
    editorReturnsExternal.value = false
    emit('returnExternal')
  }
})

// The year scroller (MobileStoryScrollAssist) is My Story's only scroll indicator; iOS draws the page's own
// natively, so hide it while this view is mounted.
const native = useNativeCapabilities()
onMounted(() => { void native.setPageScrollIndicator(false) })
onBeforeUnmount(() => { void native.setPageScrollIndicator(true) })

onMounted(() => {
  loadObserver = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting) && canLoadMore.value) visibleRows.value += 100
  }, { rootMargin: '240px 0px' })
  if (loadSentinel.value) loadObserver.observe(loadSentinel.value)
})
watch(loadSentinel, (next, previous) => {
  if (previous) loadObserver?.unobserve(previous)
  if (next) loadObserver?.observe(next)
})
onBeforeUnmount(() => {
  loadObserver?.disconnect()
})
</script>

<template>
  <div class="mobile-story-page flex h-full min-h-0 flex-col bg-[color:var(--mobile-ledger-page)]">
    <MobileStoryHeader
      :loading="loading"
      :density="density"
      :progress="headerProgress"
      :progress-label="headerProgressLabel"
      :show-actions="!!birthDate"
      @density="setDensity(density === 'compact' ? 'expanded' : 'compact')"
      @add="addSheetOpen = true"
      @search="searchOpen = true"
    >
      <template #title>
        <MobileStoryLifeArc
          v-if="birthDate"
          v-model:open="lifeArcOpen"
          :birth-date="birthDate"
          :today-date="today"
          :lifespan-years="lifespanYears"
          :phases="phases"
          :events="events"
          :show-stats="showStats"
        >
          <button
            type="button"
            class="group flex min-w-0 items-center gap-0.5 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
            aria-label="Open Life Arc"
            :aria-expanded="lifeArcOpen"
          >
            <h1 class="mobile-header-title mobile-root-title min-w-0 truncate">My Story</h1>
            <UIcon name="i-lucide-chevrons-up-down" class="size-4 shrink-0 text-[color:var(--mobile-ledger-header-muted)] transition-colors group-active:text-[color:var(--mobile-ledger-header-text)]" aria-hidden="true" />
          </button>
        </MobileStoryLifeArc>
        <button
          v-else
          type="button"
          class="group flex min-w-0 items-center gap-0.5 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
        >
          <h1 class="mobile-header-title mobile-root-title min-w-0 truncate">My Story</h1>
        </button>
      </template>
    </MobileStoryHeader>

    <div v-if="loading" class="mobile-page flex-1 space-y-2.5 py-4" aria-label="Loading My Story">
      <div v-for="index in 5" :key="index" class="grid grid-cols-[52px_minmax(0,1fr)]">
        <div class="relative"><USkeleton class="app-skeleton absolute left-5 top-5 size-2.5 rounded-full" /></div>
        <USkeleton class="app-skeleton h-[68px] w-full rounded-card" />
      </div>
    </div>

    <div v-else-if="error" class="mobile-page flex flex-1 items-center py-8">
      <div class="mx-auto w-full max-w-md space-y-4">
        <MobileErrorState title="Could not load My Story" :message="error" />
        <div class="flex justify-center"><UButton color="primary" variant="solid" label="Try again" icon="i-lucide-refresh-cw" class="min-h-11 rounded-full px-6 font-bold" @click="() => { void retry() }" /></div>
      </div>
    </div>

    <template v-else>
      <main class="relative min-h-[calc(100dvh-var(--mobile-page-header-height)-var(--mobile-tabbar-height))]" :class="showStats && headerProgress != null ? 'pt-3' : ''">
        <div v-if="$slots.top" class="px-[var(--mobile-page-x)] pt-3">
          <slot name="top" />
        </div>
        <div
          v-if="$slots.top && hasStoryItems && rows.length"
          class="mx-[var(--mobile-page-x)] my-6 h-px bg-[color:var(--story-right-panel-divider,var(--ui-border))]"
          aria-hidden="true"
        />
        <div v-if="showLifeSetupInvitation" class="px-[var(--mobile-page-x)] pt-3">
          <StoryInitialSetup
            :life-setup-available="invitationLifeSetupAvailable"
            :life-setup-resume="lifeSetupResume"
            :example-visible="example"
            :complete="completeInitialSetup"
            mobile
          />
        </div>
        <div
          v-if="showLifeSetupInvitation && hasStoryItems && rows.length"
          class="mx-[var(--mobile-page-x)] my-6 h-px bg-[color:var(--story-right-panel-divider,var(--ui-border))]"
          aria-hidden="true"
        />
        <MobileStoryTimeline v-if="hasStoryItems && rows.length" :rows="rows" :phases="phases" :categories="categories" :density="density" :card-accent-mode="cardAccentMode" :birth-date="timelineBirthDate" :today-date="today" :show-birth-marker="!!birthDate" :example="example" @memory="selectItem({ kind: 'memory', item: $event })" @phase="selectItem({ kind: 'phase', item: $event })" @create="openEditor($event)" @dismiss-example="emit('dismissExample')" />
        <div v-else-if="!showLifeSetupInvitation" class="mobile-page flex min-h-[55dvh] flex-col justify-center py-10">
          <MobileEmptyState icon="i-lucide-waypoints" title="Your story starts here" description="Add a memory from one day or a phase that spans part of your life.">
            <UButton color="primary" variant="solid" class="min-h-11 rounded-full px-6 font-bold" label="Add to My Story" icon="i-lucide-plus" @click="addSheetOpen = true" />
          </MobileEmptyState>
        </div>
        <div v-if="canLoadMore" ref="loadSentinel" class="flex justify-center pb-24 pt-2">
          <UButton color="neutral" variant="soft" icon="i-lucide-chevron-down" label="Load more" class="rounded-full" @click="visibleRows += 100" />
        </div>
      </main>
      <MobileStoryScrollAssist v-if="hasStoryItems && rows.length" :years="timelineYears" @select="scrollToYear($event, 'auto')" />

    </template>

    <MobileBottomSheet
      v-model:open="addSheetOpen"
      title="Add to My Story"
      header-tone="ledger"
      body-tone="page"
      :avoid-tab-bar="false"
      roomy-bottom
    >
      <UButton
        v-if="lifeSetupAvailable || lifeSetupResume"
        block
        color="neutral"
        variant="soft"
        icon="i-lucide-sparkles"
        class="mt-2 min-h-11 justify-center rounded-full font-bold"
        :loading="openingLifeSetup"
        :disabled="openingLifeSetup"
        @click="openLifeSetupFromSheet"
      >
        {{ lifeSetupResume ? 'Continue Life Setup' : 'Life Setup' }}
      </UButton>
      <div
        class="mt-2 grid min-h-[4.5rem] w-full grid-cols-2 divide-x divide-[color:var(--mobile-ledger-divider)] overflow-hidden rounded-card border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] shadow-[var(--mobile-ledger-shadow)]"
      >
        <button
          type="button"
          class="flex min-h-0 min-w-0 flex-col items-center justify-center gap-0.5 px-2 py-2 transition-colors hover:bg-[color:var(--mobile-ledger-field)] active:bg-[color:var(--mobile-press-bg)] focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
          aria-label="Add memory"
          @click="openEditor('memory')"
        >
          <span class="flex w-full min-w-0 items-center justify-center gap-1.5 text-center">
            <span class="relative flex size-5 shrink-0 items-center justify-center text-primary">
              <UIcon :name="appIcons.memory" class="size-4" aria-hidden="true" />
            </span>
            <span class="truncate text-sm font-bold text-[color:var(--mobile-ledger-heading)]">Memory</span>
          </span>
          <span class="block w-full line-clamp-2 text-balance text-center text-caption text-[color:var(--mobile-ledger-muted)]">A meaningful event</span>
        </button>

        <button
          type="button"
          class="flex min-h-0 min-w-0 flex-col items-center justify-center gap-0.5 px-2 py-2 transition-colors hover:bg-[color:var(--mobile-ledger-field)] active:bg-[color:var(--mobile-press-bg)] focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
          aria-label="Add phase"
          @click="openEditor('phase')"
        >
          <span class="flex w-full min-w-0 items-center justify-center gap-1.5 text-center">
            <span class="relative flex size-5 shrink-0 items-center justify-center text-primary">
              <UIcon :name="appIcons.phase" class="size-4" aria-hidden="true" />
            </span>
            <span class="truncate text-sm font-bold text-[color:var(--mobile-ledger-heading)]">Phase</span>
          </span>
          <span class="block w-full line-clamp-2 text-balance text-center text-caption text-[color:var(--mobile-ledger-muted)]">A chapter of my life</span>
        </button>
      </div>
      <UButton
        v-if="developmentResetAvailable"
        block
        color="error"
        variant="ghost"
        icon="i-lucide-trash-2"
        class="mt-2 min-h-11 justify-center rounded-full font-bold"
        @click="resetStoryDevelopment"
      >
        Reset My Story test data
      </UButton>
    </MobileBottomSheet>

    <MobileStorySearch v-model:open="searchOpen" :events="events" :phases="phases" :categories="categories" @select="selectItem" />

    <MobileStoryDetail v-if="selection" v-model:open="detailOpen" :kind="selection.kind" :item="selection.item" :category-label="selectedCategory?.label" :category-color="selectedColor" :readonly="selectionReadonly || example || selection.item.id.startsWith('example-')" :example="selection.item.id.startsWith('example-')" :dismissing-detail-prompt="dismissingDetailPrompt" @edit="editSelection" @delete="deleteOpen = true" @dismiss-detail-prompt="handleDismissDetailPrompt" @create="createFromExample" @dismiss-example="dismissOpenExample" />
    <MobileStoryEditor v-model:open="editorOpen" :kind="editorKind" :item="editorItem" :default-date="editorDefaultDate" :default-title="editorDefaultTitle" :default-description="editorDefaultDescription" :focus-target="editorFocusTarget" :categories="categories" :phases="phases" :week-starts-on="weekStartsOn" :used-category-ids="usedCategoryIds" :clear-category-references="clearCategoryReferences" :saving="editorSaving" :progress="editorProgress" :error="editorError" @save="saveEditor" />
    <MobileConfirmDialog v-if="selection" v-model:open="deleteOpen" :title="`Delete ${selection.kind}?`" :description="`Delete “${selection.item.title}”? This cannot be undone.`" :loading="deleting" @confirm="confirmDelete" />
  </div>
</template>
