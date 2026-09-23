<script setup lang="ts">
defineProps<{
  label: string
  actionLabel: string
  description?: string
  dismissible?: boolean
  dismissLabel?: string
}>()

const emit = defineEmits<{ create: []; dismiss: [] }>()
</script>

<template>
  <div class="border-t border-default/70 bg-[color:var(--example-helper-bg)] px-3 py-1.5">
    <div class="flex flex-col items-center gap-1 text-center">
      <p class="text-xs leading-relaxed text-toned">{{ label }}<span v-if="description"> {{ description }}</span></p>
      <button
        type="button"
        class="inline-flex min-h-9 items-center justify-center rounded-md px-2.5 py-1 text-xs font-semibold text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        @click="emit('create')"
      >
        {{ actionLabel }} <UIcon name="i-lucide-arrow-right" class="ml-1 inline size-3.5 align-middle" aria-hidden="true" />
      </button>
    </div>
    <div class="mt-1.5 flex justify-center">
      <AppButton
        v-if="dismissible"
        tone="example"
        size="xs"
        class="min-h-11 shrink-0 px-3"
        :aria-label="dismissLabel ?? `Hide ${label.toLowerCase()}`"
        @click="emit('dismiss')"
      >Hide</AppButton>
    </div>
  </div>
</template>
