<script setup lang="ts">
withDefaults(defineProps<{
  label?: string
  busy?: boolean
  state?: 'saving' | 'saved' | 'failed'
}>(), {
  label: 'Saving...',
  busy: true,
  state: 'saving'
})
</script>

<template>
  <div
    class="inline-flex min-h-5 items-center gap-1.5 rounded-full border px-2 text-[10.5px] font-semibold"
    :class="{
      'border-primary/25 bg-primary/10 text-primary': state === 'saving',
      'border-success/30 bg-success/10 text-success': state === 'saved',
      'border-error/30 bg-error/10 text-error': state === 'failed'
    }"
    role="status"
    aria-live="polite"
  >
    <UIcon
      :name="state === 'failed' ? 'i-lucide-circle-alert' : state === 'saved' ? 'i-lucide-check' : 'i-lucide-loader-circle'"
      class="size-3"
      :class="{ 'animate-spin': state === 'saving' || busy && state === 'saving' }"
      aria-hidden="true"
    />
    <span>
      <slot>
        {{ state === 'failed' ? 'Failed - tap to retry' : state === 'saved' ? 'Saved' : label }}
      </slot>
    </span>
  </div>
</template>
