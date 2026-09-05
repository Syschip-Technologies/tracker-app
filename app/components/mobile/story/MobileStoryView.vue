<script setup lang="ts">
import type { StoryCategory, StoryEvent, StoryPhase } from '~~/lib/domain/story'
import { resolveStoryCategory, storyCategoryColorKey } from '~~/lib/domain/story'
import { buildMobileStoryTimeline, type StoryTimelineDensity } from '~~/lib/domain/storyMobileTimeline'
import { buildStoryLifeArc } from '~~/lib/domain/storyLifeArc'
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
  initialKind: null,
  initialId: null,
  initialCompose: null,
  composeDraft: null
})
const emit = defineEmits<{ dismissExample: []; clearEntry: []; returnExternal: [] }>()

const today = computed(() => todayKey())
const rootMenuOpen = ref(false)
const addSheetOpen = ref(false)
const searchSheetOpen = ref(false)
const yearSheetOpen = ref(false)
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
const expandedGapKeys = ref(new Set<string>())
const visibleRows = ref(100)
const density = ref<StoryTimelineDensity>('compact')
const searchQuery = ref('')
const jumpYear = ref(Number(todayKey().slice(0, 4)))
const birthDateDraft = ref('')
const setupError = ref('')
const toast = useToast()
const loadSentinel = ref<HTMLElement | null>(null)
let loadObserver: IntersectionObserver | null = null

const account = useSupabaseUser()
const accountKey = computed(() => {
  const value = account.value as { id?: string; sub?: string } | null
  return value?.id ?? value?.sub ?? 'anonymous'
})
const densityStorageKey = computed(() => `all-my-days:story-density:${accountKey.value}`)

onMounted(() => {
  const stored = localStorage.getItem(densityStorageKey.value)
  if (stored === 'compact' || stored === 'expanded') density.value = stored
})
watch(density, value => {
  if (import.meta.client) localStorage.setItem(densityStorageKey.value, value)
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
      todayDate: today.value,
      expandedGapKeys: expandedGapKeys.value
    })
  : { rows: [], laneCount: 1 })
const rows = computed(() => timeline.value.rows.slice(0, visibleRows.value))
const canLoadMore = computed(() => visibleRows.value < timeline.value.rows.length)
const lifeSummary = computed(() => props.birthDate ? buildStoryLifeArc({ birthDate: props.birthDate, todayDate: today.value, lifespanYears: props.lifespanYears, phases: props.phases, events: props.events }) : null)
const yearOptions = computed(() => {
  const newest = Number(today.value.slice(0, 4))
  const oldest = Number((props.birthDate ?? today.value).slice(0, 4))
  return Array.from({ length: Math.max(1, newest - oldest + 1) }, (_, index) => ({ label: String(newest - index), value: newest - index }))
})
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

function toggleGap(key: string) {
  const next = new Set(expandedGapKeys.value)
  next.has(key) ? next.delete(key) : next.add(key)
  expandedGapKeys.value = next
}

async function goToYear() {
  const gap = timeline.value.rows.find(row => row.kind === 'gap' && row.years.includes(jumpYear.value))
  if (gap?.kind === 'gap') toggleGap(gap.key)
  await nextTick()
  const targetIndex = timeline.value.rows.findIndex(row => row.key === `year:${jumpYear.value}`)
  if (targetIndex >= 0) visibleRows.value = Math.max(visibleRows.value, targetIndex + 1)
  await nextTick()
  document.querySelector(`[data-story-row-key="year:${jumpYear.value}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  yearSheetOpen.value = false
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
  <div class="flex h-full min-h-0 flex-col bg-[color:var(--mobile-ledger-page)]">
    <MobileStoryHeader :loading="loading" @life="lifeArcOpen = true" @menu="rootMenuOpen = true" />

    <div v-if="!birthDate && !loading" class="mobile-page flex min-h-0 flex-1 items-center justify-center py-6">
      <section class="w-full rounded-md bg-[color:var(--mobile-ledger-card)] p-5 text-center">
        <UIcon name="i-lucide-waypoints" class="mx-auto size-8 text-primary" />
        <h2 class="mt-3 font-display text-xl font-extrabold text-[color:var(--mobile-ledger-heading)]">Start your story</h2>
        <p class="mx-auto mt-2 max-w-64 text-sm leading-relaxed text-[color:var(--mobile-ledger-muted)]">Your birth date anchors the timeline. It stays private and can be changed in Settings.</p>
        <div class="mx-auto mt-5 max-w-52">
          <DatePopoverPicker v-model="birthDateDraft" :max="today" :week-starts-on="weekStartsOn" />
        </div>
        <p v-if="setupError" class="mt-2 text-sm text-error">{{ setupError }}</p>
        <UButton color="primary" variant="solid" size="lg" class="mt-5 min-h-11 justify-center rounded-full px-7" @click="saveSetup">Continue</UButton>
      </section>
    </div>

    <div v-else-if="loading" class="mobile-page flex-1 space-y-3 py-4" aria-label="Loading My Story">
      <USkeleton v-for="width in ['70%', '92%', '78%', '88%']" :key="width" class="app-skeleton h-20 rounded-md" :style="{ width }" />
    </div>

    <div v-else-if="error" class="mobile-page flex flex-1 items-center py-6">
      <div class="w-full space-y-3">
        <UAlert color="error" variant="soft" title="Could not load My Story" :description="error" />
        <UButton color="primary" variant="solid" label="Try again" class="rounded-full" @click="retry" />
      </div>
    </div>

    <template v-else>
      <div v-if="showStats && lifeSummary" class="shrink-0 border-b border-[color:var(--mobile-ledger-divider)] px-[var(--mobile-page-x)] py-2.5">
        <div class="flex items-center gap-3">
          <span class="shrink-0 text-[10px] font-extrabold uppercase tracking-[0.1em] text-[color:var(--mobile-ledger-muted)]">Life · {{ lifeSummary.percent }}%</span>
          <span class="h-1 min-w-8 flex-1 overflow-hidden rounded-full bg-[color:var(--mobile-ledger-divider)]"><span class="block h-full rounded-full bg-primary" :style="{ width: `${lifeSummary.percent}%` }" /></span>
          <span class="shrink-0 text-[10px] font-bold text-[color:var(--mobile-ledger-muted)]">{{ phases.length }} phases · {{ events.length }} memories</span>
        </div>
      </div>

      <main class="relative min-h-[calc(100dvh-var(--mobile-page-header-height)-var(--mobile-tabbar-height))]">
        <div v-if="example" class="mx-[var(--mobile-page-x)] mt-3 flex items-center gap-3 rounded-md border border-primary/20 bg-primary/8 px-3 py-2.5">
          <p class="min-w-0 flex-1 text-xs leading-relaxed text-[color:var(--mobile-ledger-text)]">This example shows how phases and memories fit together.</p>
          <UButton color="neutral" variant="ghost" size="xs" label="Hide example" @click="emit('dismissExample')" />
        </div>
        <MobileStoryTimeline v-if="rows.length" :rows="rows" :phases="phases" :categories="categories" :density="density" @memory="selectItem({ kind: 'memory', item: $event })" @phase="selectItem({ kind: 'phase', item: $event })" @gap="toggleGap" />
        <div v-else class="mobile-page flex min-h-[55dvh] flex-col items-center justify-center text-center">
          <UIcon name="i-lucide-waypoints" class="size-8 text-primary" />
          <h2 class="mt-3 font-display text-lg font-extrabold text-[color:var(--mobile-ledger-heading)]">Your story starts here</h2>
          <p class="mt-1 max-w-64 text-sm text-[color:var(--mobile-ledger-muted)]">Add a memory or a phase of life. They will form a timeline over time.</p>
          <UButton color="primary" variant="solid" class="mt-5 rounded-full px-6" label="Add to My Story" icon="i-lucide-plus" @click="addSheetOpen = true" />
        </div>
        <div v-if="canLoadMore" ref="loadSentinel" class="flex justify-center pb-24 pt-2">
          <UButton color="neutral" variant="soft" icon="i-lucide-chevron-down" label="Load more" class="rounded-full" @click="visibleRows += 100" />
        </div>
      </main>

      <UButton v-if="rows.length" color="primary" variant="solid" size="xl" square icon="i-lucide-plus" class="fixed bottom-[calc(var(--mobile-tabbar-height)+var(--native-safe-area-bottom)+12px)] right-[var(--mobile-page-x)] z-30 size-14 rounded-full shadow-lg" aria-label="Add to My Story" @click="addSheetOpen = true" />
    </template>

    <MobileBottomSheet v-model:open="addSheetOpen" title="Add to My Story" description="Choose what you want to remember.">
      <div class="grid grid-cols-2 gap-2 py-3">
        <button type="button" class="flex min-h-28 flex-col items-center justify-center rounded-md bg-[color:var(--mobile-ledger-field)] px-3 text-center" @click="openEditor('memory')">
          <UIcon name="i-lucide-sparkles" class="size-6 text-primary" />
          <span class="mt-2 font-display text-base font-extrabold text-[color:var(--mobile-ledger-heading)]">Memory</span>
          <span class="mt-1 text-xs text-[color:var(--mobile-ledger-muted)]">A moment on one day</span>
        </button>
        <button type="button" class="flex min-h-28 flex-col items-center justify-center rounded-md bg-[color:var(--mobile-ledger-field)] px-3 text-center" @click="openEditor('phase')">
          <UIcon name="i-lucide-route" class="size-6 text-primary" />
          <span class="mt-2 font-display text-base font-extrabold text-[color:var(--mobile-ledger-heading)]">Phase</span>
          <span class="mt-1 text-xs text-[color:var(--mobile-ledger-muted)]">A chapter over time</span>
        </button>
      </div>
    </MobileBottomSheet>

    <MobileBottomSheet v-model:open="rootMenuOpen" title="My Story">
      <div class="space-y-1 py-2">
        <MobileActionRow icon="i-lucide-search" label="Search" @click="rootMenuOpen = false; searchSheetOpen = true" />
        <MobileActionRow icon="i-lucide-calendar-search" label="Jump to year" @click="rootMenuOpen = false; yearSheetOpen = true" />
        <MobileActionRow icon="i-lucide-chart-no-axes-column-increasing" label="Open Life Arc" @click="rootMenuOpen = false; lifeArcOpen = true" />
        <MobileActionRow :icon="density === 'compact' ? 'i-lucide-align-justify' : 'i-lucide-rows-3'" :label="density === 'compact' ? 'Use expanded timeline' : 'Use compact timeline'" @click="setDensity(density === 'compact' ? 'expanded' : 'compact'); rootMenuOpen = false" />
      </div>
    </MobileBottomSheet>

    <MobileBottomSheet v-model:open="yearSheetOpen" title="Jump to year" description="Choose a year on your timeline.">
      <div class="flex items-center gap-2 py-4">
        <USelect v-model="jumpYear" :items="yearOptions" value-key="value" size="lg" class="min-w-0 flex-1" />
        <UButton color="primary" variant="solid" size="lg" label="Go" class="min-h-11 rounded-full px-6" @click="goToYear" />
      </div>
    </MobileBottomSheet>

    <MobileBottomSheet v-model:open="searchSheetOpen" title="Search My Story" :avoid-tab-bar="false">
      <div class="space-y-3 py-3">
        <UInput v-model="searchQuery" autofocus size="lg" icon="i-lucide-search" placeholder="Search memories and phases..." />
        <p v-if="searchQuery && !filteredResults.length" class="py-8 text-center text-sm text-[color:var(--mobile-ledger-muted)]">No matching memories or phases.</p>
        <button v-for="result in filteredResults" :key="`${result.kind}:${result.item.id}`" type="button" class="flex min-h-14 w-full items-center gap-3 rounded-md bg-[color:var(--mobile-ledger-field)] px-3 text-left" @click="selectItem(result)">
          <span class="size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: `var(--story-phase-${storyCategoryColorKey(categories, result.item.categoryId, result.item.colorKey)}-500)` }" />
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-bold text-[color:var(--mobile-ledger-heading)]">{{ result.item.title }}</span>
            <span class="block text-xs text-[color:var(--mobile-ledger-muted)]">{{ result.date }}</span>
          </span>
        </button>
      </div>
    </MobileBottomSheet>

    <MobileStoryDetail v-if="selection" v-model:open="detailOpen" :kind="selection.kind" :item="selection.item" :category-label="selectedCategory?.label" :category-color="selectedColor" :readonly="selectionReadonly || example || selection.item.id.startsWith('example-')" @edit="openEditor(selection.kind, selection.item)" @delete="deleteOpen = true" />
    <MobileStoryEditor v-model:open="editorOpen" :kind="editorKind" :item="editorItem" :default-date="editorDefaultDate" :default-title="editorDefaultTitle" :default-description="editorDefaultDescription" :categories="categories" :phases="phases" :week-starts-on="weekStartsOn" :used-category-ids="usedCategoryIds" :clear-category-references="clearCategoryReferences" :saving="editorSaving" :progress="editorProgress" :error="editorError" @save="saveEditor" />
    <MobileStoryLifeArc v-if="birthDate" v-model:open="lifeArcOpen" :birth-date="birthDate" :today-date="today" :lifespan-years="lifespanYears" :phases="phases" :events="events" :categories="categories" :show-stats="showStats" @phase="lifeArcOpen = false; selectItem({ kind: 'phase', item: $event })" @memory="lifeArcOpen = false; selectItem({ kind: 'memory', item: $event })" />
    <MobileConfirmDialog v-if="selection" v-model:open="deleteOpen" :title="`Delete ${selection.kind}?`" :description="`Delete “${selection.item.title}”? This cannot be undone.`" :loading="deleting" @confirm="confirmDelete" />
  </div>
</template>
