<script setup lang="ts">
import type { StoryCategory, StoryEvent, StoryPhase } from '~~/lib/domain/story'
import type { MobileStoryProgressMode, StoryCardAccentMode } from '~~/lib/domain/userPreferences'
import { resolveStoryCategory, storyCategoryColorKey } from '~~/lib/domain/story'
import { buildMobileStoryTimeline, type StoryTimelineDensity } from '~~/lib/domain/storyMobileTimeline'
import { buildStoryLifeArc, storyYearProgressPercent } from '~~/lib/domain/storyLifeArc'
import type { MobileStoryEditorKind, MobileStoryEditorSave, MobileStorySelection } from '~/types/mobileStory'

const props = withDefaults(defineProps<{
  phases: StoryPhase[]
  events: StoryEvent[]
  categories: StoryCategory[]
  birthDate: string | null
  lifespanYears: number
  weekStartsOn: number
  loading?: boolean
  error?: string | null
  example?: boolean
  showStats?: boolean
  progressMode?: MobileStoryProgressMode
  cardAccentMode?: StoryCardAccentMode
  initialKind?: 'memory' | 'phase' | null
  initialId?: string | null
  initialCompose?: MobileStoryEditorKind | null
  composeDraft?: { title?: string; eventDate?: string | null; description?: string | null } | null
  saveItem: (payload: MobileStoryEditorSave, onProgress: (current: number, total: number, failedMediaIds?: string[]) => void) => Promise<StoryEvent | StoryPhase>
  deleteItem: (selection: Exclude<MobileStorySelection, null>) => Promise<void>
  saveBirthDate: (date: string) => Promise<void> | void
  retry: () => Promise<unknown>
  clearCategoryReferences: (categoryIds: string[]) => Promise<void>
}>(), {
  loading: false,
  error: null,
  example: false,
  showStats: true,
  progressMode: 'life',
  cardAccentMode: 'tint',
  initialKind: null,
  initialId: null,
  initialCompose: null,
  composeDraft: null
})
const emit = defineEmits<{ dismissExample: []; clearEntry: []; returnExternal: [] }>()

const today = computed(() => todayKey())
const addSheetOpen = ref(false)
const searchSheetOpen = ref(false)
const lifeArcOpen = ref(false)
const editorOpen = ref(false)
const editorKind = ref<MobileStoryEditorKind>('memory')
const editorItem = ref<StoryEvent | StoryPhase | null>(null)
const editorDefaultDate = ref('')
const editorDefaultTitle = ref('')
const editorDefaultDescription = ref<string | null>(null)
const editorSaving = ref(false)
const editorError = ref<string | null>(null)
const editorProgress = ref<{ current: number; total: number; failedMediaIds: string[] } | null>(null)
const editorReturnsExternal = ref(false)
const detailOpen = ref(false)
const selection = ref<MobileStorySelection>(null)
const selectionReadonly = ref(false)
const detailReturnsExternal = ref(false)
const deleteOpen = ref(false)
const deleting = ref(false)
const visibleRows = ref(100)
const density = ref<StoryTimelineDensity>('compact')
const searchQuery = ref('')
const birthDateDraft = ref('')
const setupError = ref('')
const toast = useToast()
const loadSentinel = ref<HTMLElement | null>(null)
let loadObserver: IntersectionObserver | null = null
let yearScrollRevision = 0

const account = useSupabaseUser()
const accountKey = computed(() => {
  const value = account.value as { id?: string; sub?: string } | null
  return value?.id ?? value?.sub ?? 'anonymous'
})
const densityStorageKey = computed(() => `all-my-days:story-density:${accountKey.value}`)
const densityHydrated = ref(false)

function hydrateDensity() {
  const stored = localStorage.getItem(densityStorageKey.value)
  density.value = stored === 'compact' || stored === 'expanded' ? stored : 'compact'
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

const timeline = computed(() => props.birthDate
  ? buildMobileStoryTimeline({
      phases: props.phases,
      events: props.events,
      birthDate: props.birthDate,
      todayDate: today.value
    })
  : { rows: [], laneCount: 1 })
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
  const oldest = Number((props.birthDate ?? today.value).slice(0, 4))
  return Array.from({ length: Math.max(1, newest - oldest + 1) }, (_, index) => newest - index)
})
const searchDateFormatter = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const formatSearchDate = (dateKey: string) => searchDateFormatter.format(new Date(`${dateKey}T00:00:00.000Z`))
const filteredResults = computed(() => {
  const query = searchQuery.value.trim().toLocaleLowerCase()
  if (!query) return []
  return [
    ...props.events.filter(item => `${item.title} ${item.description ?? ''}`.toLocaleLowerCase().includes(query)).map(item => ({ kind: 'memory' as const, item, date: item.eventDate })),
    ...props.phases.filter(item => `${item.title} ${item.description ?? ''}`.toLocaleLowerCase().includes(query)).map(item => ({ kind: 'phase' as const, item, date: item.startDate }))
  ].sort((left, right) => right.date.localeCompare(left.date))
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
  searchSheetOpen.value = false
}

function openEditor(kind: MobileStoryEditorKind, item: StoryEvent | StoryPhase | null = null, date = today.value, draft?: { title?: string; description?: string | null }, returnExternal = false) {
  editorKind.value = kind
  editorItem.value = item
  editorDefaultDate.value = date
  editorDefaultTitle.value = draft?.title ?? ''
  editorDefaultDescription.value = draft?.description ?? null
  editorError.value = null
  editorProgress.value = null
  editorReturnsExternal.value = returnExternal
  addSheetOpen.value = false
  editorOpen.value = true
}

async function saveEditor(payload: MobileStoryEditorSave) {
  editorSaving.value = true
  editorError.value = null
  try {
    const saved = await props.saveItem(payload, (current, total, failedMediaIds = []) => { editorProgress.value = { current, total, failedMediaIds } })
    const next: Exclude<MobileStorySelection, null> = payload.kind === 'memory'
      ? { kind: 'memory', item: saved as StoryEvent }
      : { kind: 'phase', item: saved as StoryPhase }
    selection.value = next
    selectionReadonly.value = false
    detailReturnsExternal.value = editorReturnsExternal.value
    detailOpen.value = true
    editorReturnsExternal.value = false
    editorOpen.value = false
  } catch (error: any) {
    editorError.value = error?.statusMessage ?? error?.message ?? 'Please try again.'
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

async function scrollToYear(year: number, behavior: ScrollBehavior) {
  const revision = ++yearScrollRevision
  const targetIndex = timeline.value.rows.findIndex(row => (
    (row.kind === 'year' && row.year === year)
    || (row.kind === 'gap' && row.years.includes(year))
  ))
  if (targetIndex >= 0) visibleRows.value = Math.max(visibleRows.value, targetIndex + 1)
  await nextTick()
  if (revision !== yearScrollRevision) return
  document.querySelector(`[data-story-year="${year}"]`)?.scrollIntoView({ behavior, block: 'center' })
}

async function saveSetup() {
  setupError.value = ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDateDraft.value) || birthDateDraft.value > today.value) {
    setupError.value = 'Choose a birth date that is not in the future.'
    return
  }
  try {
    await props.saveBirthDate(birthDateDraft.value)
  } catch (error: any) {
    setupError.value = error?.message ?? 'Could not save your birth date. Please try again.'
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
onBeforeUnmount(() => loadObserver?.disconnect())
</script>

<template>
  <div class="mobile-story-page flex h-full min-h-0 flex-col bg-[color:var(--mobile-ledger-page)]">
    <MobileStoryHeader
      :loading="loading"
      :density="density"
      :progress="headerProgress"
      :progress-label="headerProgressLabel"
      @density="setDensity(density === 'compact' ? 'expanded' : 'compact')"
      @add="addSheetOpen = true"
      @search="searchSheetOpen = true"
      @life="lifeArcOpen = true"
    />

    <div v-if="!birthDate && !loading" class="mobile-page flex min-h-0 flex-1 items-center justify-center py-8">
      <section class="w-full max-w-md text-center">
        <span class="mx-auto grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
          <UIcon name="i-lucide-waypoints" class="size-6" />
        </span>
        <h2 class="mt-4 text-balance font-display text-2xl font-extrabold tracking-tight text-[color:var(--mobile-ledger-heading)]">Start your story</h2>
        <p class="mx-auto mt-2 max-w-xs text-pretty text-sm leading-relaxed text-[color:var(--mobile-ledger-muted)]">Choose your birth date to place memories and life phases on your timeline. It stays private and can be changed later.</p>
        <div class="mobile-group mx-auto mt-6 max-w-sm p-4 text-left">
          <UFormField label="Birth date" :error="setupError || undefined">
            <DatePopoverPicker v-model="birthDateDraft" :max="today" :week-starts-on="weekStartsOn" input-class="w-full" />
          </UFormField>
        </div>
        <UButton color="primary" variant="solid" size="lg" class="mt-5 min-h-11 justify-center rounded-full px-7" icon="i-lucide-arrow-right" trailing @click="saveSetup">Continue</UButton>
      </section>
    </div>

    <div v-else-if="loading" class="mobile-page flex-1 space-y-2.5 py-4" aria-label="Loading My Story">
      <div v-for="index in 5" :key="index" class="grid grid-cols-[52px_minmax(0,1fr)]">
        <div class="relative"><USkeleton class="app-skeleton absolute left-5 top-5 size-2.5 rounded-full" /></div>
        <USkeleton class="app-skeleton h-[68px] w-full rounded-[var(--mobile-surface-radius)]" />
      </div>
    </div>

    <div v-else-if="error" class="mobile-page flex flex-1 items-center py-8">
      <div class="mx-auto w-full max-w-md space-y-4">
        <UAlert color="error" variant="soft" title="Could not load My Story" :description="error" />
        <div class="flex justify-center"><UButton color="primary" variant="solid" label="Try again" icon="i-lucide-refresh-cw" class="min-h-11 rounded-full px-6" @click="retry" /></div>
      </div>
    </div>

    <template v-else>
      <main class="relative min-h-[calc(100dvh-var(--mobile-page-header-height)-var(--mobile-tabbar-height))]" :class="showStats && headerProgress != null ? 'pt-3' : ''">
        <div v-if="example" class="mobile-group mx-[var(--mobile-page-x)] mt-4 flex items-center gap-3 px-3.5 py-3">
          <UIcon name="i-lucide-info" class="size-4 shrink-0 text-primary" aria-hidden="true" />
          <p class="min-w-0 flex-1 text-[13px] leading-snug text-[color:var(--mobile-ledger-text)]">This example shows how phases and memories fit together.</p>
          <UButton color="neutral" variant="soft" size="xs" label="Hide" class="shrink-0 rounded-full" @click="emit('dismissExample')" />
        </div>
        <MobileStoryTimeline v-if="hasStoryItems && rows.length && birthDate" :rows="rows" :phases="phases" :categories="categories" :density="density" :card-accent-mode="cardAccentMode" :birth-date="birthDate" :today-date="today" @memory="selectItem({ kind: 'memory', item: $event })" @phase="selectItem({ kind: 'phase', item: $event })" />
        <div v-else class="mobile-page flex min-h-[55dvh] flex-col items-center justify-center py-10 text-center">
          <span class="grid size-12 place-items-center rounded-full bg-primary/10 text-primary"><UIcon name="i-lucide-waypoints" class="size-6" /></span>
          <h2 class="mt-4 text-balance font-display text-xl font-extrabold text-[color:var(--mobile-ledger-heading)]">Your story starts here</h2>
          <p class="mt-2 max-w-xs text-pretty text-sm leading-relaxed text-[color:var(--mobile-ledger-muted)]">Add a memory from one day or a phase that spans part of your life.</p>
          <UButton color="primary" variant="solid" class="mt-5 min-h-11 rounded-full px-6" label="Add to My Story" icon="i-lucide-plus" @click="addSheetOpen = true" />
        </div>
        <div v-if="canLoadMore" ref="loadSentinel" class="flex justify-center pb-24 pt-2">
          <UButton color="neutral" variant="soft" icon="i-lucide-chevron-down" label="Load more" class="rounded-full" @click="visibleRows += 100" />
        </div>
      </main>
      <MobileStoryScrollAssist v-if="hasStoryItems && rows.length" :years="timelineYears" @select="scrollToYear($event, 'auto')" />

    </template>

    <MobileBottomSheet v-model:open="addSheetOpen" title="Add to My Story" description="What would you like to add?" roomy-bottom>
      <div class="mobile-group mt-2">
        <MobileActionRow title="Memory" description="A meaningful moment on one day" icon="i-lucide-sparkles" @click="openEditor('memory')" />
        <MobileActionRow title="Phase" description="A chapter that lasted over time" icon="i-lucide-signpost" @click="openEditor('phase')" />
      </div>
    </MobileBottomSheet>

    <MobileBottomSheet v-model:open="searchSheetOpen" title="Search My Story" :avoid-tab-bar="false" roomy-bottom>
      <div class="space-y-3 pt-2">
        <UInput v-model="searchQuery" autofocus size="lg" :icon="searchQuery ? undefined : 'i-lucide-search'" placeholder="Search memories and phases..." class="w-full" />
        <div v-if="filteredResults.length" class="mobile-group">
          <MobileActionRow v-for="result in filteredResults" :key="`${result.kind}:${result.item.id}`" :title="result.item.title" :description="`${result.kind === 'memory' ? 'Memory' : 'Phase'} · ${formatSearchDate(result.date)}`" @click="selectItem(result)">
            <template #leading><span class="size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: `var(--story-phase-${storyCategoryColorKey(categories, result.item.categoryId, result.item.colorKey)}-500)` }" /></template>
          </MobileActionRow>
        </div>
        <div v-else-if="searchQuery" class="py-10 text-center">
          <UIcon name="i-lucide-search-x" class="mx-auto size-6 text-[color:var(--mobile-ledger-muted)]" />
          <p class="mt-2 text-sm font-semibold text-[color:var(--mobile-ledger-heading)]">No matches found</p>
          <p class="mt-1 text-xs text-[color:var(--mobile-ledger-muted)]">Try a different word or phrase.</p>
        </div>
        <p v-else class="px-2 py-8 text-center text-sm leading-relaxed text-[color:var(--mobile-ledger-muted)]">Search titles and descriptions across your memories and phases.</p>
      </div>
    </MobileBottomSheet>

    <MobileStoryDetail v-if="selection" v-model:open="detailOpen" :kind="selection.kind" :item="selection.item" :category-label="selectedCategory?.label" :category-color="selectedColor" :readonly="selectionReadonly || example || selection.item.id.startsWith('example-')" @edit="openEditor(selection.kind, selection.item)" @delete="deleteOpen = true" />
    <MobileStoryEditor v-model:open="editorOpen" :kind="editorKind" :item="editorItem" :default-date="editorDefaultDate" :default-title="editorDefaultTitle" :default-description="editorDefaultDescription" :categories="categories" :phases="phases" :week-starts-on="weekStartsOn" :used-category-ids="usedCategoryIds" :clear-category-references="clearCategoryReferences" :saving="editorSaving" :progress="editorProgress" :error="editorError" @save="saveEditor" />
    <MobileStoryLifeArc v-if="birthDate" v-model:open="lifeArcOpen" :birth-date="birthDate" :today-date="today" :lifespan-years="lifespanYears" :phases="phases" :events="events" :categories="categories" :show-stats="showStats" @phase="lifeArcOpen = false; selectItem({ kind: 'phase', item: $event })" @memory="lifeArcOpen = false; selectItem({ kind: 'memory', item: $event })" />
    <MobileConfirmDialog v-if="selection" v-model:open="deleteOpen" :title="`Delete ${selection.kind}?`" :description="`Delete “${selection.item.title}”? This cannot be undone.`" :loading="deleting" @confirm="confirmDelete" />
  </div>
</template>

<style>
html:has(.mobile-story-page),
html:has(.mobile-story-page) body,
html:has(.mobile-story-page) .mobile-app-frame,
html:has(.mobile-story-page) .mobile-app-content,
.mobile-story-page {
  scrollbar-width: none !important;
}

html:has(.mobile-story-page)::-webkit-scrollbar,
html:has(.mobile-story-page) body::-webkit-scrollbar,
html:has(.mobile-story-page) .mobile-app-frame::-webkit-scrollbar,
html:has(.mobile-story-page) .mobile-app-content::-webkit-scrollbar,
.mobile-story-page::-webkit-scrollbar {
  display: none;
  width: 0;
  height: 0;
}
</style>
