<script setup lang="ts">
import type { StoryMediaUploadProgress } from '~/types/storyMediaUpload'

const props = defineProps<{
  progress: StoryMediaUploadProgress
}>()

const label = computed(() => {
  const { current, total, stage } = props.progress
  if (stage === 'failed') return 'Media upload paused'
  if (stage === 'preparing') return total > 1 ? `Preparing ${total} media items` : 'Preparing media'
  const position = Math.min(total, current + 1)
  if (stage === 'attaching') return total > 1 ? `Finishing media ${position} of ${total}` : 'Finishing media'
  return total > 1 ? `Uploading media ${position} of ${total}` : 'Uploading media'
})
</script>

<template>
  <div
    class="border-y border-default bg-muted/10 px-4 py-2.5 sm:px-5"
    role="status"
    aria-live="polite"
  >
    <div class="mb-2 flex min-w-0 items-center justify-between gap-3 text-xs font-semibold">
      <span class="flex min-w-0 items-center gap-2" :class="progress.stage === 'failed' ? 'text-error' : 'text-default'">
        <UIcon
          :name="progress.stage === 'failed' ? 'i-lucide-circle-alert' : 'i-lucide-loader-circle'"
          class="size-4 shrink-0"
          :class="progress.stage === 'failed' ? '' : 'animate-spin motion-reduce:animate-none'"
          aria-hidden="true"
        />
        <span class="truncate">{{ label }}</span>
      </span>
      <span class="shrink-0 tabular-nums text-muted">{{ Math.round(progress.percent) }}%</span>
    </div>
    <UProgress :value="progress.percent" :color="progress.stage === 'failed' ? 'error' : 'primary'" size="xs" />
  </div>
</template>
