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
    <p v-if="description" class="pt-1 text-xs leading-relaxed text-toned">{{ description }}</p>
    <div class="flex flex-wrap items-center gap-x-2">
      <button
        type="button"
        class="min-h-11 min-w-0 flex-1 rounded-md py-2 text-left text-xs leading-relaxed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        @click="emit('create')"
      >
        <span class="text-toned">{{ label }}</span>
        <span class="px-1 text-muted" aria-hidden="true">·</span>
        <span class="font-semibold text-primary">{{ actionLabel }} <UIcon name="i-lucide-arrow-right" class="inline size-3.5 align-middle" aria-hidden="true" /></span>
      </button>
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
