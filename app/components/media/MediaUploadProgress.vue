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

const displayPercent = computed(() => Math.min(100, Math.max(0, Math.round(props.progress.percent))))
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
        <UIcon
          :name="statusIcon"
          class="size-4 shrink-0"
          :class="progress.stage === 'preparing' || progress.stage === 'uploading' || progress.stage === 'attaching' ? 'animate-spin motion-reduce:animate-none' : ''"
          aria-hidden="true"
        />
        <span class="truncate">{{ statusLabel }}</span>
      </span>
      <span class="shrink-0 tabular-nums text-xs font-semibold text-muted">{{ displayPercent }}%</span>
    </div>
    <UProgress
      :model-value="displayPercent"
      :color="progress.stage === 'failed' ? 'error' : progress.stage === 'complete' ? 'success' : 'primary'"
      size="xs"
      :ui="{ indicator: 'transition-transform duration-200 ease-out motion-reduce:transition-none' }"
    />
    <div v-if="progress.total > 1 || $slots.actions" class="flex min-w-0 items-center justify-between gap-3 text-xs">
      <span v-if="progress.total > 1" class="tabular-nums text-muted">{{ countLabel }}</span>
      <span v-else />
      <div v-if="$slots.actions" class="flex shrink-0 items-center gap-1">
        <slot name="actions" />
      </div>
    </div>
  </div>
</template>
