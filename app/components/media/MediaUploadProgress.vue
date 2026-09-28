<script setup lang="ts">
import type { MediaUploadProgress as MediaUploadProgressState } from '~/types/mediaUpload'

const props = defineProps<{
  progress: MediaUploadProgressState
  label?: string
}>()

const statusLabel = computed(() => {
  if (props.label?.trim()) return props.label.trim()
  const { current, total, stage } = props.progress
  if (stage === 'failed') return 'Media upload paused'
  if (stage === 'complete') return total > 1 ? `${total} media items uploaded` : 'Media uploaded'
  if (stage === 'preparing') return total > 1 ? `Preparing ${total} media items` : 'Preparing media'
  const position = Math.max(1, Math.min(total, current + 1))
  if (stage === 'attaching') return total > 1 ? `Finishing media ${position} of ${total}` : 'Finishing media'
  return total > 1 ? `Uploading media ${position} of ${total}` : 'Uploading media'
})

const displayPercent = computed(() => Math.min(100, Math.max(0, Math.round(props.progress.percent))))

const statusIcon = computed(() => {
  if (props.progress.stage === 'failed') return 'i-lucide-circle-alert'
  if (props.progress.stage === 'complete') return 'i-lucide-circle-check'
  return 'i-lucide-loader-circle'
})
</script>

<template>
  <div class="min-w-0 space-y-2" role="status" aria-live="polite">
    <div class="flex min-w-0 items-center justify-between gap-3 text-xs font-semibold">
      <span
        class="flex min-w-0 items-center gap-2"
        :class="progress.stage === 'failed' ? 'text-error' : progress.stage === 'complete' ? 'text-success' : 'text-default'"
      >
        <UIcon
          :name="statusIcon"
          class="size-4 shrink-0"
          :class="progress.stage === 'preparing' || progress.stage === 'uploading' || progress.stage === 'attaching' ? 'animate-spin motion-reduce:animate-none' : ''"
          aria-hidden="true"
        />
        <span class="truncate">{{ statusLabel }}</span>
      </span>
      <div class="flex shrink-0 items-center gap-2">
        <slot name="actions" />
        <span class="tabular-nums text-muted">{{ displayPercent }}%</span>
      </div>
    </div>
    <UProgress :value="displayPercent" :color="progress.stage === 'failed' ? 'error' : progress.stage === 'complete' ? 'success' : 'primary'" size="xs" />
  </div>
</template>
