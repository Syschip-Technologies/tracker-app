<script setup lang="ts">
import { countJournalSnippetMatches, parseJournalSnippetSegments } from '~/utils/journalSearchSnippet'
import { JOURNAL_SEARCH_MIN_CHARS } from '~~/lib/constants/search'

const emit = defineEmits<{ close: []; select: [dateKey: string] }>()
const searchOpen = ref(true)
useMobileOverlayBack(searchOpen, () => { searchOpen.value = false; emit('close') })
useFullscreenViewportLock(searchOpen)
const searchField = ref('')
const searchInput = ref<HTMLInputElement | null>(null)
const searchScrollElement = ref<HTMLElement | null>(null)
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
  <section class="fixed inset-0 z-[90] flex min-h-dvh w-full min-w-0 max-w-none flex-col bg-[color:var(--mobile-ledger-page)] pt-[var(--native-safe-area-top)] text-[color:var(--mobile-ledger-text)]">
    <header class="mobile-journal-search-header flex min-h-[var(--mobile-page-header-height)] w-full min-w-0 max-w-none items-center gap-0 border-b border-[color:var(--mobile-ledger-divider)] bg-[color:var(--mobile-ledger-card)] pl-[max(0.875rem,var(--native-safe-area-left))] pr-[max(0.875rem,var(--native-safe-area-right))]">
      <UButton
        icon="i-lucide-arrow-left"
        size="sm"
        color="neutral"
        variant="soft"
        class="mobile-icon-button mobile-icon-button--compact mr-2 shrink-0"
        :ui="{ leadingIcon: 'size-[18px]' }"
        aria-label="Back to journal"
        @click="emit('close')"
      />
      <div class="flex min-h-11 w-full min-w-0 max-w-none flex-1 items-center gap-2 overflow-hidden rounded-xl bg-[color:var(--mobile-ledger-field)] px-3">
        <UIcon name="i-lucide-search" class="size-4 text-[color:var(--mobile-ledger-muted)]" />
        <input
          ref="searchInput"
          v-model="searchField"
          type="text"
          autocomplete="off"
          class="min-w-0 flex-1 appearance-none bg-transparent text-[15px] font-medium outline-none placeholder:text-[color:var(--mobile-ledger-faint)]"
          placeholder="Search your journal"
        />
        <UButton
          v-if="searchField"
          icon="i-lucide-circle-x"
          size="xs"
          color="neutral"
          variant="ghost"
          class="size-7 shrink-0 rounded-full text-[color:var(--mobile-ledger-muted)]"
          aria-label="Clear search"
          @click="searchField = ''"
        />
      </div>
    </header>

    <div class="relative min-h-0 w-full min-w-0 max-w-none flex-1">
      <div ref="searchScrollElement" class="mobile-journal-search-scroll h-full min-h-0 overscroll-contain overflow-y-auto px-[var(--mobile-page-x)] py-4">
        <div v-if="searchField.trim().length < JOURNAL_SEARCH_MIN_CHARS" class="flex min-h-[45vh] flex-col items-center justify-center text-center">
          <div class="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary"><UIcon name="i-lucide-search" class="size-5" /></div>
          <p class="mt-3 text-sm font-bold text-[color:var(--mobile-ledger-heading)]">Find a moment</p>
          <p class="mt-1 max-w-56 text-xs leading-relaxed text-[color:var(--mobile-ledger-muted)]">Search journal text, daily summaries, or tags.</p>
        </div>
        <div v-else-if="loading" class="space-y-2">
          <USkeleton v-for="index in 5" :key="index" class="h-20 rounded-md" />
        </div>
        <MobileErrorState v-else-if="error" title="Search unavailable" :message="error" />
        <MobileEmptyState v-else-if="!decoratedResults.length" icon="i-lucide-search-x" title="No matches" description="Try another word or a tag name." />
        <div v-else class="w-full min-w-0 max-w-none">
          <p class="mb-2 px-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[color:var(--mobile-ledger-muted)]">{{ decoratedResults.length }} results</p>
          <div class="w-full min-w-0 max-w-none overflow-hidden rounded-md border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] shadow-[var(--mobile-ledger-shadow)]">
            <button
              v-for="result in decoratedResults"
              :key="`${result.date}-${result.snippet}`"
              type="button"
              class="block w-full min-w-0 max-w-none border-b border-[color:var(--mobile-ledger-divider)] px-3.5 py-3 text-left last:border-b-0 active:bg-[color:var(--mobile-ledger-field)]"
              @click="emit('select', result.date)"
            >
              <time class="text-[10px] font-extrabold uppercase tracking-wide text-primary">{{ formatDate(result.date) }}</time>
              <p class="mt-1 line-clamp-2 text-[13px] leading-[1.45] text-[color:var(--mobile-ledger-text)]">
                <template v-for="(segment, index) in result.segments" :key="index"><mark v-if="segment.match" class="rounded bg-primary/15 px-0.5 text-inherit">{{ segment.text }}</mark><template v-else>{{ segment.text }}</template></template>
              </p>
            </button>
          </div>
        </div>
      </div>
      <MobileTransientScrollbar :scroll-element="searchScrollElement" />
    </div>
  </section>
</template>
