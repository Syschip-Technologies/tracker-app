<script setup lang="ts">
import { appIcons } from '~/utils/appIcons'
import { countJournalSnippetMatches, parseJournalSnippetSegments } from '~/utils/journalSearchSnippet'
import { JOURNAL_SEARCH_MIN_CHARS } from '~~/lib/constants/search'
import type { JournalSearchResult } from '~/composables/useJournalSearch'

const emit = defineEmits<{ close: []; select: [result: JournalSearchResult] }>()
const searchOpen = ref(true)
useMobileOverlayBack(searchOpen, () => { searchOpen.value = false; emit('close') })
useFullscreenViewportLock(searchOpen)
const searchField = ref('')
const searchInput = ref<HTMLInputElement | null>(null)
const { results, search, loading, error, reset } = useJournalSearch()
let timer: ReturnType<typeof setTimeout> | null = null

watch(searchField, (value) => {
  if (timer) clearTimeout(timer)
  if (value.trim().length < JOURNAL_SEARCH_MIN_CHARS) {
    reset()
    return
  }
  timer = setTimeout(() => void search(value), 220)
})
onMounted(() => nextTick(() => searchInput.value?.focus()))
onBeforeUnmount(() => {
  if (timer) clearTimeout(timer)
  reset()
})

const decoratedResults = computed(() => results.value.map(result => ({
  ...result,
  segments: parseJournalSnippetSegments(result),
  matches: countJournalSnippetMatches(parseJournalSnippetSegments(result))
})))
const formatDate = (dateKey: string) => new Intl.DateTimeFormat(undefined, {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
}).format(new Date(`${dateKey}T12:00:00Z`))
</script>

<template>
  <section class="fixed inset-0 z-[90] flex min-h-dvh w-full min-w-0 max-w-none flex-col bg-[color:var(--mobile-ledger-page)] pb-[calc(var(--native-safe-area-bottom)+var(--native-keyboard-inset))] text-[color:var(--mobile-ledger-text)]">
    <MobileFullscreenHeader title="Search journal" layout="title-leading">
      <template #leading>
        <UButton
          icon="i-lucide-chevron-left"
          color="neutral"
          variant="soft"
          square
          class="mobile-icon-button directional-chevron-button shrink-0"
          aria-label="Back to journal"
          @click="emit('close')"
        />
      </template>
      <template #title>
        <div class="flex min-h-[38px] w-full min-w-0 max-w-none flex-1 items-center gap-2 overflow-hidden rounded-xl bg-[color:var(--mobile-ledger-field)] px-3">
          <UIcon v-if="!searchField" name="i-lucide-search" class="size-4 text-[color:var(--mobile-ledger-muted)]" />
          <input
            ref="searchInput"
            v-model="searchField"
            type="text"
            autocomplete="off"
            class="min-w-0 flex-1 appearance-none bg-transparent text-base font-medium outline-none placeholder:text-[color:var(--mobile-ledger-faint)]"
            placeholder="Search your journal"
            aria-label="Search your journal"
          >
          <UButton
            v-if="searchField"
            icon="i-lucide-circle-x"
            size="xs"
            color="neutral"
            variant="ghost"
            class="relative size-7 shrink-0 rounded-full text-[color:var(--mobile-ledger-muted)] before:absolute before:-inset-2"
            aria-label="Clear search"
            @click="searchField = ''"
          />
        </div>
      </template>
    </MobileFullscreenHeader>

    <div class="relative min-h-0 w-full min-w-0 max-w-none flex-1">
      <div class="mobile-journal-search-scroll h-full min-h-0 overscroll-contain overflow-y-auto px-[var(--mobile-page-x)] py-4">
        <MobileEmptyState v-if="searchField.trim().length < JOURNAL_SEARCH_MIN_CHARS" icon="i-lucide-search" title="Find a moment" description="Search journal text, daily summaries, or tags." />
        <div v-else-if="loading" class="space-y-2">
          <USkeleton v-for="index in 5" :key="index" class="h-20 rounded-card" />
        </div>
        <MobileErrorState v-else-if="error" title="Search unavailable" :message="error" />
        <MobileEmptyState v-else-if="!decoratedResults.length" icon="i-lucide-search-x" title="No matches" description="Try another word or a tag name." />
        <div v-else class="w-full min-w-0 max-w-none">
          <p class="mobile-section-label px-1">{{ decoratedResults.length }} {{ decoratedResults.length === 1 ? 'result' : 'results' }}</p>
          <div class="w-full min-w-0 max-w-none overflow-hidden rounded-card border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] shadow-[var(--mobile-ledger-shadow)]">
            <button
              v-for="result in decoratedResults"
              :key="`${result.date}-${result.snippet}`"
              type="button"
              class="block w-full min-w-0 max-w-none border-b border-[color:var(--mobile-ledger-divider)] px-3.5 py-3 text-left last:border-b-0 active:bg-[color:var(--mobile-ledger-field)]"
              @click="emit('select', result)"
            >
              <div class="flex min-w-0 items-center gap-2">
                <time class="font-display text-micro font-extrabold uppercase tracking-wide text-primary">{{ formatDate(result.date) }}</time>
                <UIcon
                  v-if="(result.mediaCount ?? 0) > 0"
                  :name="appIcons.media"
                  class="size-3.5 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <UIcon
                  v-if="result.hasJournalEntry"
                  :name="appIcons.journalEntry"
                  class="size-3.5 shrink-0 text-primary"
                  aria-hidden="true"
                />
              </div>
              <p class="mt-1 line-clamp-2 text-sm leading-[1.45] text-[color:var(--mobile-ledger-text)]">
                <template v-for="(segment, index) in result.segments" :key="index"><mark v-if="segment.match" class="rounded bg-primary/15 px-0.5 text-inherit">{{ segment.text }}</mark><template v-else>{{ segment.text }}</template></template>
              </p>
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
