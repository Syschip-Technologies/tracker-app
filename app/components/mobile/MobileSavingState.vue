<script setup lang="ts">
withDefaults(defineProps<{
  label?: string
  busy?: boolean
  state?: 'saving' | 'saved' | 'failed'
  inline?: boolean
  retryable?: boolean
}>(), {
  label: 'Saving...',
  busy: true,
  state: 'saving',
  inline: false,
  retryable: false
})

const emit = defineEmits<{
  retry: []
}>()
</script>

<template>
  <component
    :is="state === 'failed' && retryable ? 'button' : 'div'"
    :type="state === 'failed' && retryable ? 'button' : undefined"
    class="inline-flex items-center gap-1.5 border-0 text-xs font-bold"
    :class="{
      'min-h-[28px] rounded-lg px-3': !inline,
      'min-h-6 px-0': inline,
      'bg-[color:var(--mobile-ledger-progress-bg)] text-[color:var(--mobile-ledger-progress-text)]': state === 'saving',
      'bg-[color:var(--mobile-ledger-done-bg)] text-[color:var(--mobile-ledger-done-text)]': state === 'saved',
      'bg-[color:var(--mobile-ledger-behind-bg)] text-[color:var(--mobile-ledger-behind-text)]': state === 'failed',
      '!bg-transparent': inline,
      'cursor-pointer': state === 'failed' && retryable
    }"
    :role="state === 'failed' && retryable ? undefined : 'status'"
    :aria-live="state === 'failed' && retryable ? undefined : 'polite'"
    @click="state === 'failed' && retryable && emit('retry')"
  >
    <UIcon
      :name="state === 'failed' ? 'i-lucide-circle-alert' : state === 'saved' ? 'i-lucide-check' : 'i-lucide-loader-circle'"
      class="size-3.5"
      :class="{ 'animate-spin': busy && state === 'saving' }"
      aria-hidden="true"
    />
    <span>
      <slot>
        {{ state === 'failed' ? (retryable ? 'Failed - tap to retry' : 'Save failed') : state === 'saved' ? 'Saved' : label }}
      </slot>
    </span>
  </component>
</template>
