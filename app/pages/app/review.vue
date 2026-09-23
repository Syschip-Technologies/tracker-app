<script setup lang="ts">
import type { WeeklyReview, WeeklyReviewSourceRef } from '~~/lib/domain/weeklyReview'
import { reviewWeekAfter, reviewWeekBefore, reviewWeekLastDay } from '~~/lib/domain/weeklyReview'
import type { ResurfacingCardPayload } from '~~/lib/domain/home'
import { formatStoryDate } from '~~/lib/domain/storyDates'

definePageMeta({ appView: 'review' })

const route = useRoute()
const router = useRouter()
const api = useAppApi()
const { useMobileShell, isPreview } = useMobileShellRuntime()
const toast = useToast()
const requestedWeek = computed(() => typeof route.query.weekStart === 'string' ? route.query.weekStart : '')
const user = useSupabaseUser()
const ownerId = computed(() => String((user.value as { id?: string; sub?: string } | null)?.id
  || (user.value as { id?: string; sub?: string } | null)?.sub || 'session'))
const asyncKey = computed(() => `weekly-review:${ownerId.value}:${requestedWeek.value || 'latest'}`)
const { data, pending, error, refresh } = await useAsyncData(asyncKey, () => api.fetchApi<{ review: WeeklyReview }>('/api/reviews/weekly', {
  query: requestedWeek.value ? { weekStart: requestedWeek.value } : undefined
}), { watch: [requestedWeek] })
const review = computed(() => data.value?.review ?? null)
const weeklyBody = ref<{ beforeLeave: () => Promise<boolean>; handleBack: () => boolean } | null>(null)

const note = ref('')
const selectedKey = ref('')
const baseline = ref('')
const saving = ref(false)
const saveError = ref<string | null>(null)
const conflict = ref(false)
const keyForRef = (ref: WeeklyReviewSourceRef | null | undefined) => ref ? `${ref.kind}:${ref.id}` : ''
const currentSnapshot = computed(() => JSON.stringify({ note: note.value, selectedKey: selectedKey.value }))
const dirty = computed(() => Boolean(review.value) && currentSnapshot.value !== baseline.value)

watch(review, value => {
  if (!value) return
  note.value = value.reflection?.note ?? ''
  selectedKey.value = keyForRef(value.reflection?.selectedSource)
  baseline.value = currentSnapshot.value
  saveError.value = null
  conflict.value = false
}, { immediate: true })

const parseDate = (key: string) => new Date(`${key}T00:00:00.000Z`)
const formatDate = (key: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(parseDate(key))
const dateRange = computed(() => review.value
  ? `${formatDate(review.value.weekStart)} – ${formatDate(reviewWeekLastDay(review.value.weekStart))}`
  : '')
const selectedSourceInChronology = computed(() => Boolean(review.value?.reflection?.selectedSource
  && review.value.chronology.some(item => keyForRef(item.ref) === keyForRef(review.value?.reflection?.selectedSource))))
const selectionItems = computed(() => [
  { label: 'No selected item', value: '' },
  ...(review.value?.reflection?.selectedSource && !selectedSourceInChronology.value
    ? [{
        label: review.value.reflection.selectedSourceAvailable ? 'Previously selected item' : 'Item no longer available',
        value: keyForRef(review.value.reflection.selectedSource)
      }]
    : []),
  ...(review.value?.chronology.map(item => ({ label: `${formatStoryDate({ date: item.date, precision: item.datePrecision })} · ${item.title || item.label}`, value: keyForRef(item.ref) })) ?? [])
])
const selectedRef = computed(() => review.value?.chronology.find(item => keyForRef(item.ref) === selectedKey.value)?.ref
  ?? (selectedKey.value === keyForRef(review.value?.reflection?.selectedSource) ? review.value?.reflection?.selectedSource : null))
const canPrevious = computed(() => Boolean(review.value && reviewWeekBefore(review.value.weekStart) >= review.value.earliestWeekStart))
const canNext = computed(() => Boolean(review.value && reviewWeekAfter(review.value.weekStart) <= review.value.latestWeekStart))

async function moveWeek(direction: -1 | 1) {
  if (!review.value || saving.value) return
  if (await weeklyBody.value?.beforeLeave() === false) return
  const weekStart = direction < 0 ? reviewWeekBefore(review.value.weekStart) : reviewWeekAfter(review.value.weekStart)
  await router.push({ path: '/app/review', query: { ...route.query, weekStart } })
}

async function goBack() {
  if (saving.value) return
  if (await weeklyBody.value?.beforeLeave() === false) return
  if (import.meta.client && window.history.length > 1) router.back()
  else await router.push('/app')
}

function isRevisionConflict(reason: any) {
  return reason?.statusCode === 409 || reason?.status === 409
    || reason?.data?.statusCode === 409 || reason?.data?.data?.code === 'weekly_review_revision_conflict'
}

async function refreshAfterConflict(weekStart: string, saveOwner: string) {
  const latest = await api.fetchApi<{ review: WeeklyReview }>('/api/reviews/weekly', { query: { weekStart, peek: '1' } })
  if (ownerId.value !== saveOwner || review.value?.weekStart !== weekStart) return
  const draft = currentSnapshot.value
  data.value = latest
  await nextTick()
  if (ownerId.value !== saveOwner || review.value?.weekStart !== weekStart) return
  baseline.value = currentSnapshot.value
  const local = JSON.parse(draft) as { note: string, selectedKey: string }
  note.value = local.note
  selectedKey.value = local.selectedKey
  conflict.value = true
}

function reloadConflictingReflection() {
  if (!review.value) return
  note.value = review.value.reflection?.note ?? ''
  selectedKey.value = keyForRef(review.value.reflection?.selectedSource)
  baseline.value = currentSnapshot.value
  conflict.value = false
  saveError.value = null
}

function keepConflictingDraft() {
  conflict.value = false
  saveError.value = null
}

async function saveReflection() {
  if (!review.value || saving.value || conflict.value) return
  if (await weeklyBody.value?.beforeLeave() === false) return
  const saveOwner = ownerId.value
  const saveWeek = review.value.weekStart
  const submittedSnapshot = currentSnapshot.value
  const submitted = JSON.parse(submittedSnapshot) as { note: string, selectedKey: string }
  const submittedRef = selectedRef.value ?? null
  const expectedRevision = review.value.reflection?.revision ?? 1
  saving.value = true
  saveError.value = null
  conflict.value = false
  try {
    const response = await api.fetchApi<{ review: WeeklyReview }>('/api/reviews/weekly/reflection', {
      method: 'PUT',
      body: {
        weekStart: saveWeek,
        note: submitted.note,
        selectedSource: submittedRef,
        expectedRevision
      }
    })
    if (ownerId.value !== saveOwner || review.value?.weekStart !== saveWeek) return
    const liveDraft = currentSnapshot.value
    data.value = response
    await nextTick()
    if (ownerId.value !== saveOwner || review.value?.weekStart !== saveWeek) return
    baseline.value = submittedSnapshot
    if (liveDraft !== submittedSnapshot) {
      const local = JSON.parse(liveDraft) as { note: string, selectedKey: string }
      note.value = local.note
      selectedKey.value = local.selectedKey
    }
    toast.add({ title: 'Reflection saved', color: 'success' })
  } catch (reason: any) {
    if (ownerId.value !== saveOwner || review.value?.weekStart !== saveWeek) return
    if (isRevisionConflict(reason)) {
      try {
        await refreshAfterConflict(saveWeek, saveOwner)
        if (ownerId.value !== saveOwner || review.value?.weekStart !== saveWeek) return
        saveError.value = 'This reflection changed elsewhere. Reload that version, or keep your draft and save it against the latest revision.'
      } catch {
        if (ownerId.value !== saveOwner || review.value?.weekStart !== saveWeek) return
        saveError.value = 'This reflection changed elsewhere. Refresh the review before saving again.'
      }
    } else {
      saveError.value = reason?.data?.statusMessage || reason?.message || 'Your reflection was not saved. Try again.'
    }
  } finally {
    saving.value = false
  }
}

async function allowDraftNavigation() {
  if (saving.value) return false
  if (await weeklyBody.value?.beforeLeave() === false) return false
  if (!dirty.value || !import.meta.client) return true
  return window.confirm('Discard your unsaved reflection changes?')
}
onBeforeRouteUpdate(allowDraftNavigation)
onBeforeRouteLeave(allowDraftNavigation)
const beforeUnload = (event: BeforeUnloadEvent) => { if (dirty.value) event.preventDefault() }
onMounted(() => window.addEventListener('beforeunload', beforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', beforeUnload))

function openItem(ref: WeeklyReviewSourceRef) {
  const mobileShell = isPreview.value ? { mobileShell: '1' } : {}
  if (ref.kind === 'journal-day') return navigateTo({ path: '/app/journal', query: { ...mobileShell, entry: 'page', date: ref.id, tab: 'journal' } })
  if (ref.kind === 'story-event' || ref.kind === 'story-phase') return navigateTo({ path: '/app/story', query: { ...mobileShell, source: ref.kind === 'story-event' ? 'event' : 'phase', sourceId: ref.id } })
  const habitId = ref.kind === 'habit-achievement' && ref.id.startsWith('habit:') ? ref.id.split(':')[1] : null
  return navigateTo({ path: '/app/habits', query: { ...mobileShell, ...(habitId ? { habitId } : {}) } })
}

function openHistory(card: ResurfacingCardPayload) {
  const mobileShell = isPreview.value ? { mobileShell: '1' } : {}
  if ((card.sourceKind === 'journal-day' || card.sourceKind === 'media-day') && card.sourceId.startsWith('day:')) {
    return navigateTo({ path: '/app/journal', query: { ...mobileShell, entry: 'page', date: card.sourceId.slice(4), tab: card.sourceKind === 'media-day' ? 'media' : 'journal' } })
  }
  if (card.sourceKind === 'story-event' && card.sourceId.startsWith('event:')) {
    return navigateTo({ path: '/app/story', query: { ...mobileShell, source: 'event', sourceId: card.sourceId.slice(6) } })
  }
  if (card.sourceKind === 'phase-start' && card.sourceId.startsWith('phase:')) {
    return navigateTo({ path: '/app/story', query: { ...mobileShell, source: 'phase', sourceId: card.sourceId.slice(6, -6) } })
  }
  return navigateTo({ path: '/app/habits', query: mobileShell })
}

async function markHistorySeen() {
  if (!review.value?.history) return
  await api.fetchApi('/api/reviews/weekly/history-seen', {
    method: 'POST',
    body: { weekStart: review.value.weekStart, sourceIdentity: review.value.history.sourceId }
  }).catch(() => undefined)
}
</script>

<template>
  <section :class="useMobileShell ? 'flex h-full min-h-0 flex-col' : 'px-3 py-8 sm:px-4 lg:px-5'">
    <MobileFullscreenHeader v-if="useMobileShell" title="Weekly Review" :description="dateRange" edge>
      <template #leading><UButton color="neutral" variant="ghost" icon="i-lucide-arrow-left" aria-label="Back" class="mobile-icon-button" @click="goBack" /></template>
    </MobileFullscreenHeader>
    <MobileScrollSurface v-if="useMobileShell" class="min-h-0 flex-1">
      <div class="mx-auto w-full max-w-2xl space-y-4 py-4">
        <WeeklyReviewBody
          ref="weeklyBody"
          :review="review" :pending="pending" :error-message="error ? 'This review could not load.' : null"
          :note="note" :selected-key="selectedKey" :selection-items="selectionItems"
          :can-previous="canPrevious" :can-next="canNext" :saving="saving" :save-error="saveError" :conflict="conflict"
          @update:note="note = $event" @update:selected-key="selectedKey = $event"
          @previous="moveWeek(-1)" @next="moveWeek(1)" @save="saveReflection" @reload-conflict="reloadConflictingReflection" @keep-conflict="keepConflictingDraft" @retry="refresh" @open-item="openItem" @open-history="review?.history && openHistory(review.history)" @history-seen="markHistorySeen"
        />
      </div>
    </MobileScrollSurface>
    <div v-else class="mx-auto w-full max-w-4xl space-y-5">
      <header class="flex min-w-0 flex-wrap items-end justify-between gap-4">
        <div class="min-w-0"><UButton color="neutral" variant="ghost" icon="i-lucide-arrow-left" class="mb-2" @click="goBack">Back</UButton><h1 class="font-display text-3xl font-bold text-highlighted">Weekly Review</h1><p class="mt-1 text-sm text-muted">{{ dateRange }}</p></div>
      </header>
      <WeeklyReviewBody
        :review="review" :pending="pending" :error-message="error ? 'This review could not load.' : null"
        :note="note" :selected-key="selectedKey" :selection-items="selectionItems"
        :can-previous="canPrevious" :can-next="canNext" :saving="saving" :save-error="saveError" :conflict="conflict"
        @update:note="note = $event" @update:selected-key="selectedKey = $event"
        @previous="moveWeek(-1)" @next="moveWeek(1)" @save="saveReflection" @reload-conflict="reloadConflictingReflection" @keep-conflict="keepConflictingDraft" @retry="refresh" @open-item="openItem" @open-history="review?.history && openHistory(review.history)" @history-seen="markHistorySeen"
      />
    </div>
  </section>
</template>
