<script setup lang="ts">
import type { StoryEventMediaItem } from '~~/lib/domain/story'
import { buildStoryMediaMasonryColumns, storyMediaAspectRatio } from '~~/lib/domain/storyMediaLayout'
import { appIcons } from '~/utils/appIcons'

const mediaUrl = useMediaUrl()

const props = defineProps<{ media: StoryEventMediaItem[]; title: string }>()
const emit = defineEmits<{ activate: [index: number] }>()

const collapsedLimit = 4
const expanded = ref(false)
const disclosure = ref<HTMLElement | null>(null)
const visibleMedia = computed(() => expanded.value ? props.media : props.media.slice(0, collapsedLimit))
const columns = computed(() => buildStoryMediaMasonryColumns(
  visibleMedia.value,
  visibleMedia.value.length === 1 ? 1 : 2
))
const hasMore = computed(() => props.media.length > collapsedLimit)
const originalIndex = (entry: StoryEventMediaItem) => props.media.findIndex(item => item.id === entry.id)

watch(() => props.media.map(item => item.id).join('|'), () => { expanded.value = false })

async function collapse() {
  const topBefore = disclosure.value?.getBoundingClientRect().top ?? 0
  expanded.value = false
  await nextTick()
  if (topBefore < 80) disclosure.value?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}
</script>

<template>
  <section class="grid min-w-0 max-w-full gap-3">
    <div class="flex min-w-0 items-start gap-2.5">
      <div v-for="(column, columnIndex) in columns" :key="columnIndex" class="flex min-w-0 flex-1 flex-col gap-2.5">
        <button
          v-for="entry in column"
          :key="entry.id"
          type="button"
          class="relative block w-full min-w-0 overflow-hidden rounded-card border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] p-0 shadow-[var(--mobile-ledger-shadow)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          :style="{ aspectRatio: String(storyMediaAspectRatio(entry)) }"
          :aria-label="`Open ${title} media ${originalIndex(entry) + 1}`"
          @click="emit('activate', originalIndex(entry))"
        >
          <img
            :src="mediaUrl(entry.thumbUrl)"
            class="block size-full max-w-full object-cover"
            :alt="`${title} media ${originalIndex(entry) + 1}`"
            loading="lazy"
          >
          <span v-if="entry.mediaKind === 'video'" class="absolute inset-0 grid place-items-center bg-black/15" aria-hidden="true">
            <span class="grid size-10 place-items-center rounded-full bg-black/55 text-white">
              <UIcon name="i-lucide-play" class="ml-0.5 size-5 fill-current" />
            </span>
          </span>
        </button>
      </div>
    </div>

    <div v-if="hasMore" ref="disclosure" class="max-w-full justify-self-center">
      <UButton
        color="neutral"
        variant="soft"
        size="sm"
        class="min-h-10 max-w-full rounded-full px-4 font-bold"
        :icon="expanded ? 'i-lucide-chevron-up' : appIcons.media"
        :label="expanded ? 'View less' : `View more (${media.length - collapsedLimit})`"
        :aria-expanded="expanded"
        @click="expanded ? collapse() : expanded = true"
      />
    </div>
  </section>
</template>
