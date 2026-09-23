<script setup lang="ts">
import type { WeeklyReview, WeeklyReviewSourceRef } from '~~/lib/domain/weeklyReview'
import { formatStoryDate } from '~~/lib/domain/storyDates'
import { plainDictationTarget } from '~/utils/mobileDictationText'
import { useMobileDictation } from '~/composables/useMobileDictation'

const props = defineProps<{
  review: WeeklyReview | null
  pending: boolean
  errorMessage: string | null
  note: string
  selectedKey: string
  selectionItems: Array<{ label: string; value: string }>
  canPrevious: boolean
  canNext: boolean
  saving: boolean
  saveError: string | null
  conflict: boolean
}>()
const emit = defineEmits<{
  'update:note': [value: string]
  'update:selectedKey': [value: string]
  previous: []
  next: []
  save: []
  reloadConflict: []
  keepConflict: []
  retry: []
  openItem: [ref: WeeklyReviewSourceRef]
  openHistory: []
  historySeen: []
}>()
const historyShell = ref<HTMLElement | null>(null)
const noteField = ref<HTMLElement | null>(null)
const dictationControl = ref<{ beforeLeave: () => Promise<boolean>; handleBack: () => boolean } | null>(null)
const dictation = useMobileDictation()
const user = useSupabaseUser()
const dictationOwner = computed(() => {
  const value = user.value as { id?: string; sub?: string } | null
  return value?.sub || value?.id || ''
})
const noteIdentity = computed(() => `weekly_reflection:${dictationOwner.value}:${props.review?.weekStart ?? ''}`)
const noteTarget = computed(() => plainDictationTarget({
  owner: dictationOwner.value, identity: noteIdentity.value, surface: 'weekly_reflection', limit: 1000,
  element: () => noteField.value?.querySelector('textarea') ?? null,
  value: () => props.note, update: value => emit('update:note', value),
  currentIdentity: () => props.review && !props.pending && !props.saving && !props.conflict ? noteIdentity.value : ''
}))
const noteDictating = computed(() => dictation?.state.owner === noteIdentity.value
  && ['requesting_permission', 'starting', 'listening', 'settling'].includes(dictation.state.phase))
defineExpose({
  beforeLeave: async () => await dictationControl.value?.beforeLeave() ?? true,
  handleBack: () => dictationControl.value?.handleBack() ?? false
})
useMeaningfulVisibility(
  historyShell,
  () => props.review?.history?.resurfacingKey ?? null,
  () => emit('historySeen')
)
const dateLabel = (key: string) => new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
}).format(new Date(`${key}T00:00:00.000Z`))
const itemDateLabel = (item: WeeklyReview['chronology'][number]) => item.ref.kind === 'story-event' || item.ref.kind === 'story-phase'
  ? formatStoryDate({ date: item.date, precision: item.datePrecision })
  : dateLabel(item.date)
const aspectRatio = (width: number | null | undefined, height: number | null | undefined) => (
  width && height ? `${width} / ${height}` : undefined
)
</script>

<template>
  <div v-if="pending && !review" class="space-y-4" aria-label="Loading Weekly Review">
    <USkeleton class="app-skeleton h-20 rounded-xl" />
    <USkeleton class="app-skeleton h-48 rounded-xl" />
    <USkeleton class="app-skeleton h-40 rounded-xl" />
  </div>
  <div v-else-if="errorMessage && !review" class="rounded-xl border border-[var(--ui-border)] p-5 text-center">
    <p class="text-sm text-muted">{{ errorMessage }}</p>
    <UButton class="mt-3" color="neutral" variant="outline" @click="emit('retry')">Try again</UButton>
  </div>
  <div v-else-if="review" class="space-y-5">
    <nav class="flex items-center justify-between gap-3" aria-label="Review week navigation">
      <UButton color="neutral" variant="ghost" icon="i-lucide-chevron-left" :disabled="saving || !canPrevious" @click="emit('previous')">Previous week</UButton>
      <UButton color="neutral" variant="ghost" trailing-icon="i-lucide-chevron-right" :disabled="saving || !canNext" @click="emit('next')">Next week</UButton>
    </nav>

    <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <div class="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-bg)] p-3">
        <div class="font-display text-2xl font-semibold text-highlighted">{{ review.facts.journaledDays }}</div>
        <div class="text-xs text-muted">Journaled</div>
      </div>
      <div v-if="review.facts.habitPeriodsEligible > 0" class="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-bg)] p-3">
        <div class="font-display text-2xl font-semibold text-highlighted">{{ review.facts.habitPeriodsCompleted }} of {{ review.facts.habitPeriodsEligible }}</div>
        <div class="text-xs text-muted">Habit periods</div>
      </div>
      <div v-if="review.facts.mediaAdded > 0" class="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-bg)] p-3">
        <div class="font-display text-2xl font-semibold text-highlighted">{{ review.facts.mediaAdded }}</div>
        <div class="text-xs text-muted">Media added</div>
      </div>
    </div>

    <section class="space-y-3" aria-labelledby="review-chronology-title">
      <h2 id="review-chronology-title" class="font-display text-lg font-semibold text-highlighted">This week</h2>
      <div v-if="!review.chronology.length" class="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-bg)] p-5">
        <p class="text-sm text-muted">No entries for this week yet.</p>
        <UButton to="/app" color="neutral" variant="ghost" class="mt-2">Go to Today</UButton>
      </div>
      <article v-for="item in review.chronology" :key="`${item.ref.kind}:${item.ref.id}`" class="overflow-hidden rounded-xl border border-[var(--ui-border)] bg-[var(--ui-bg)]">
        <div v-if="item.media.length" class="grid max-h-80 grid-cols-2 gap-px overflow-hidden bg-[var(--ui-border)]">
          <img v-for="entry in item.media" :key="entry.id" :src="entry.thumbUrl" :alt="item.title || item.label" :style="{ aspectRatio: aspectRatio(entry.width, entry.height) }" class="min-h-36 w-full bg-[var(--ui-bg-muted)] object-cover">
        </div>
        <div class="p-4">
          <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted"><span>{{ item.label }}</span><span aria-hidden="true">·</span><time :datetime="item.date">{{ itemDateLabel(item) }}</time></div>
          <h3 v-if="item.title" class="mt-1 font-display text-lg font-semibold text-highlighted">{{ item.title }}</h3>
          <p v-if="item.description" class="mt-2 whitespace-pre-wrap text-sm leading-6 text-toned">{{ item.description }}</p>
          <UButton color="neutral" variant="ghost" size="sm" class="mt-2" @click="emit('openItem', item.ref)">Open item</UButton>
        </div>
      </article>
    </section>

    <section v-if="review.history" ref="historyShell" class="space-y-3" aria-labelledby="review-history-title">
      <h2 id="review-history-title" class="font-display text-lg font-semibold text-highlighted">From your journey</h2>
      <button type="button" class="block w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-bg)] p-4 text-left transition-colors hover:bg-[var(--ui-bg-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" @click="emit('openHistory')">
        <img
          v-if="review.history.media[0]"
          :src="review.history.media[0].thumbUrl"
          :alt="review.history.headline"
          :style="{ aspectRatio: aspectRatio(review.history.media[0].width, review.history.media[0].height) }"
          class="mb-4 max-h-80 w-full rounded-lg bg-[var(--ui-bg-muted)] object-cover"
        >
        <p class="text-xs text-muted">{{ review.history.badge }} · {{ review.history.dateLabel }}</p>
        <h3 class="mt-1 font-display text-lg font-semibold text-highlighted">{{ review.history.headline }}</h3>
        <p v-if="review.history.snippet || review.history.longText || review.history.supportingText" class="mt-2 line-clamp-3 text-sm leading-6 text-toned">{{ review.history.snippet || review.history.longText || review.history.supportingText }}</p>
      </button>
    </section>

    <section class="space-y-3 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-bg)] p-4" aria-labelledby="review-reflection-title">
      <div><h2 id="review-reflection-title" class="font-display text-lg font-semibold text-highlighted">What mattered most this week?</h2><p class="mt-1 text-sm text-muted">Optional. Choose an item, write a note, or skip this.</p></div>
      <USelect :model-value="selectedKey" :items="selectionItems" value-key="value" class="w-full" aria-label="Select an item from this review" @update:model-value="emit('update:selectedKey', String($event ?? ''))" />
      <div ref="noteField">
        <UTextarea :model-value="note" :maxlength="1000" :rows="5" autoresize :readonly="noteDictating" placeholder="Write a private reflection" aria-label="Weekly reflection note" @update:model-value="emit('update:note', String($event ?? ''))" @select="noteTarget.rememberSelection()" @keyup="noteTarget.rememberSelection()" />
      </div>
      <MobileDictationControl v-if="dictation && review && !pending && !saving && !conflict && dictationOwner" ref="dictationControl" :target="noteTarget" />
      <p class="text-right text-xs text-muted">{{ note.length }}/1000</p>
      <UAlert v-if="saveError" color="error" variant="soft" :description="saveError">
        <template v-if="conflict" #actions>
          <div class="flex flex-wrap gap-2">
            <UButton color="neutral" variant="soft" size="sm" @click="emit('reloadConflict')">Reload saved version</UButton>
            <UButton color="primary" variant="soft" size="sm" @click="emit('keepConflict')">Keep my draft</UButton>
          </div>
        </template>
      </UAlert>
      <div class="flex justify-end"><UButton color="primary" :loading="saving" :disabled="conflict" @click="emit('save')">Save reflection</UButton></div>
    </section>

    <div class="text-center"><UButton to="/app" color="neutral" variant="ghost">Go to Today</UButton></div>
  </div>
</template>
