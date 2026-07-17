<script setup lang="ts">
import type { MobileJournalMonthOverview } from '~/types/mobileJournal'
import { journalSwatchColorValue } from '~/utils/journalUi'

const props = defineProps<{
  overview: MobileJournalMonthOverview
}>()

const statusesExpanded = ref(false)
const tagsExpanded = ref(false)
const tagRail = ref<HTMLElement | null>(null)
const tagsOverflow = ref(false)

const updateTagOverflow = () => {
  if (!tagRail.value) return
  tagsOverflow.value = tagRail.value.scrollHeight > tagRail.value.clientHeight + 2
}

let resizeObserver: ResizeObserver | null = null
onMounted(() => {
  updateTagOverflow()
  resizeObserver = new ResizeObserver(updateTagOverflow)
  if (tagRail.value) resizeObserver.observe(tagRail.value)
})
onBeforeUnmount(() => resizeObserver?.disconnect())
watch(() => props.overview.topTags, () => nextTick(updateTagOverflow), { deep: true })

const visibleStatuses = computed(() => (
  statusesExpanded.value ? props.overview.statusSeries : props.overview.statusSeries.slice(0, 1)
))
const hasMoreStatuses = computed(() => props.overview.statusSeries.length > 1)

const segmentStyle = (count: number, total: number, swatch: Parameters<typeof journalSwatchColorValue>[0]) => ({
  flexGrow: Math.max(count, 0),
  flexBasis: total > 0 ? `${(count / total) * 100}%` : '0%',
  backgroundColor: journalSwatchColorValue(swatch)
})
</script>

<template>
  <section class="overflow-hidden rounded-[18px] border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] shadow-[var(--mobile-ledger-shadow)]">
    <div class="grid grid-cols-3 divide-x divide-[color:var(--mobile-ledger-divider)] border-b border-[color:var(--mobile-ledger-divider)]">
      <div v-for="metric in [
        { label: 'Entries', value: props.overview.entries },
        { label: 'Journaled', value: props.overview.journaled },
        { label: 'Captures', value: props.overview.captures }
      ]" :key="metric.label" class="px-2 py-3 text-center">
        <strong class="block font-display text-[17px] font-extrabold leading-none text-[color:var(--mobile-ledger-heading)]">{{ metric.value }}</strong>
        <span class="mt-1 block text-[10px] font-bold uppercase tracking-[0.13em] text-[color:var(--mobile-ledger-muted)]">{{ metric.label }}</span>
      </div>
    </div>

    <div v-if="props.overview.statusSeries.length" class="px-3.5 pb-3 pt-3">
      <p class="mb-2 text-[10px] font-extrabold uppercase tracking-[0.15em] text-[color:var(--mobile-ledger-muted)]">Status groups</p>
      <div class="space-y-3">
        <div v-for="series in visibleStatuses" :key="series.id" class="min-w-0">
          <div class="flex min-w-0 items-baseline gap-2">
            <span class="shrink-0 text-xs font-extrabold text-[color:var(--mobile-ledger-heading)]">{{ series.label }}</span>
            <span class="min-w-0 truncate text-[10px] text-[color:var(--mobile-ledger-muted)]">
              <template v-for="(option, index) in series.options.filter(item => item.count > 0)" :key="option.id">
                <span v-if="index" aria-hidden="true"> · </span>{{ option.label }} {{ option.count }}
              </template>
            </span>
          </div>
          <div class="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-[color:var(--mobile-ledger-field)]">
            <span
              v-for="option in series.options.filter(item => item.count > 0)"
              :key="option.id"
              class="min-w-[3px] first:rounded-l-full last:rounded-r-full"
              :style="segmentStyle(option.count, series.total, option.swatch)"
            />
          </div>
        </div>
      </div>
      <button
        v-if="hasMoreStatuses"
        type="button"
        class="mx-auto mt-3 flex size-7 items-center justify-center rounded-full border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] text-[color:var(--mobile-ledger-muted)] shadow-sm"
        :aria-label="statusesExpanded ? 'Collapse status groups' : 'Expand status groups'"
        :aria-expanded="statusesExpanded"
        @click="statusesExpanded = !statusesExpanded"
      >
        <UIcon :name="statusesExpanded ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="size-3.5" />
      </button>
    </div>

    <div v-if="props.overview.topTags.length" class="border-t border-[color:var(--mobile-ledger-divider)] px-3.5 pb-3 pt-3">
      <div class="mb-2 flex items-center justify-between gap-3">
        <p class="text-[10px] font-extrabold uppercase tracking-[0.15em] text-[color:var(--mobile-ledger-muted)]">Tags</p>
        <span class="text-[10px] text-[color:var(--mobile-ledger-faint)]">{{ props.overview.topTags.length }} used</span>
      </div>
      <div class="relative">
        <div
          ref="tagRail"
          class="flex flex-wrap gap-1.5 overflow-hidden pr-8"
          :class="tagsExpanded ? 'max-h-none' : 'max-h-7'"
        >
          <span
            v-for="tag in props.overview.topTags"
            :key="tag.id"
            class="inline-flex h-7 items-center gap-1.5 rounded-full border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] px-2.5 text-[11px] font-bold text-[color:var(--mobile-ledger-text)]"
          >
            <span class="size-1.5 rounded-full" :style="{ backgroundColor: journalSwatchColorValue(tag.swatch) }" />
            {{ tag.label }}
            <span class="font-medium text-[color:var(--mobile-ledger-muted)]">{{ tag.count }}</span>
          </span>
        </div>
        <button
          v-if="tagsOverflow || tagsExpanded"
          type="button"
          class="absolute bottom-0 right-0 flex size-7 items-center justify-center rounded-full border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] text-[color:var(--mobile-ledger-muted)] shadow-sm"
          :aria-label="tagsExpanded ? 'Collapse tags' : 'Expand tags'"
          :aria-expanded="tagsExpanded"
          @click="tagsExpanded = !tagsExpanded"
        >
          <UIcon :name="tagsExpanded ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="size-3.5" />
        </button>
      </div>
    </div>
  </section>
</template>
