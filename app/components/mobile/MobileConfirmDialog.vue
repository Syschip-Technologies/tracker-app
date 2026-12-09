<!--
  Invariants:
  Responsive two-action dialog for persisted destructive actions and compact mobile confirmations; layered z-160/161, above every other overlay.
  Confirm only emits `confirm`; the caller closes the dialog. While `loading`, Cancel and Confirm are both disabled so it cannot be dismissed mid-operation.
  Callers name the consequence and make history-impact copy conditional on actual usage.
  It is the top Back target while open (Android Back dismisses it, as Cancel does, unless loading).
-->
<script setup lang="ts">
const props = withDefaults(defineProps<{
  title: string
  description: string
  confirmLabel?: string
  confirmIcon?: string
  confirmColor?: 'primary' | 'error'
  cancelLabel?: string
  loading?: boolean
}>(), {
  confirmLabel: 'Delete',
  confirmIcon: 'i-lucide-trash-2',
  confirmColor: 'error',
  cancelLabel: 'Cancel',
  loading: false
})

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ confirm: [] }>()
useMobileOverlayBack(open, () => { if (!props.loading) open.value = false })
</script>

<template>
  <UModal
    v-model:open="open"
    :title="title"
    :description="description"
    :ui="{
      overlay: 'z-[160]',
      content: 'z-[161] w-[min(calc(100vw-2rem),22rem)] max-w-none rounded-card',
      header: 'p-4 pb-2',
      body: 'px-4 py-2 text-sm leading-relaxed',
      footer: 'p-4 pt-3'
    }"
  >
    <template #close="{ ui }">
      <CloseButton platform="mobile" label="Close" :disabled="loading" :class="ui.close()" />
    </template>
    <template #footer>
      <div class="grid w-full grid-cols-2 gap-2">
        <UButton color="neutral" variant="outline" size="md" block class="min-h-11 justify-center rounded-full" :disabled="loading" @click="open = false">
          {{ cancelLabel }}
        </UButton>
        <UButton :color="confirmColor" variant="solid" size="md" block class="min-h-11 justify-center rounded-full" :icon="confirmIcon || undefined" :loading="loading" :disabled="loading" @click="emit('confirm')">
          {{ confirmLabel }}
        </UButton>
      </div>
    </template>
  </UModal>
</template>
