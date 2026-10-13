<!--
  Invariants:
  Shared progress primitive for journal, memory, phase and phone-upload (pages/u/[token].vue) media flows. Callers place it as a compact centered surface inside the media workspace below its header, never in an item's details or writing area.
  Animated dashed icon (stops under reduced motion), a determinate bar capped at 99% until confirmed complete, and a completed/total counter for multi-item uploads. This component does not enforce monotonic progress: producers must never report a lower value within a batch (useStoryMediaUpload, JournalModal).
  Feature owners may add per-file recovery details beneath it.
-->
<script setup lang="ts">
import type { MediaUploadProgress as MediaUploadProgressState } from '~/types/mediaUpload'

const props = defineProps<{
  progress: MediaUploadProgressState
  label?: string
}>()

const statusLabel = computed(() => {
  if (props.label?.trim()) return props.label.trim()
  const { total, stage } = props.progress
  if (stage === 'failed') return 'Media upload paused'
  if (stage === 'complete') return total > 1 ? `${total} media items uploaded` : 'Media uploaded'
  if (stage === 'preparing') return total > 1 ? `Preparing ${total} media items` : 'Preparing media'
  if (stage === 'attaching') return 'Finishing upload'
  return 'Uploading media'
})

const isBusy = computed(() => (
  props.progress.stage === 'preparing'
  || props.progress.stage === 'uploading'
  || props.progress.stage === 'attaching'
))
const displayPercent = computed(() => {
  const percent = Math.min(100, Math.max(0, Math.round(props.progress.percent)))
  return props.progress.stage === 'complete' ? 100 : Math.min(99, percent)
})
const completedCount = computed(() => Math.min(
  Math.max(0, props.progress.total),
  Math.max(0, Math.round(props.progress.completed))
))
const countLabel = computed(() => `${completedCount.value} of ${Math.max(0, props.progress.total)} complete`)

const statusIcon = computed(() => {
  if (props.progress.stage === 'failed') return 'i-lucide-circle-alert'
  if (props.progress.stage === 'complete') return 'i-lucide-circle-check'
  return 'i-lucide-circle-dashed'
})
</script>

<template>
  <div class="min-w-0 space-y-2.5" role="status" aria-live="polite">
    <div class="flex min-w-0 items-center justify-between gap-3 text-sm font-semibold">
      <span
        class="flex min-w-0 items-center gap-2"
        :class="progress.stage === 'failed' ? 'text-error' : progress.stage === 'complete' ? 'text-success' : 'text-default'"
      >
        <span v-if="isBusy" class="media-upload-progress-spinner inline-flex size-4 shrink-0 items-center justify-center" aria-hidden="true">
          <UIcon :name="statusIcon" class="size-4" />
        </span>
        <UIcon v-else :name="statusIcon" class="size-4 shrink-0" aria-hidden="true" />
        <span class="truncate">{{ statusLabel }}</span>
      </span>
      <span class="flex shrink-0 items-center gap-2 tabular-nums text-xs font-semibold text-muted">
        <span v-if="progress.total > 1">
          <span aria-hidden="true">{{ completedCount }}/{{ progress.total }}</span>
          <span class="sr-only">{{ countLabel }}</span>
        </span>
        <span>{{ displayPercent }}%</span>
      </span>
    </div>
    <UProgress
      :model-value="displayPercent"
      :color="progress.stage === 'failed' ? 'error' : progress.stage === 'complete' ? 'success' : 'primary'"
      size="xs"
      :ui="{ indicator: 'transition-transform duration-200 ease-out motion-reduce:transition-none' }"
    />
    <div v-if="$slots.actions" class="flex justify-end">
      <div class="flex shrink-0 items-center gap-1">
        <slot name="actions" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.media-upload-progress-spinner {
  animation: media-upload-progress-spin 800ms linear infinite !important;
  transform-origin: center;
  will-change: transform;
}

@keyframes media-upload-progress-spin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .media-upload-progress-spinner { animation: none !important; }
}
</style>
