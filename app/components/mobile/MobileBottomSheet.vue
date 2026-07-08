<script setup lang="ts">
const open = defineModel<boolean>('open', { default: false })

withDefaults(defineProps<{
  title?: string
  description?: string
  dismissible?: boolean
}>(), {
  dismissible: true
})
</script>

<template>
  <UDrawer
    v-model:open="open"
    direction="bottom"
    :dismissible="dismissible"
    :handle="true"
    :ui="{
      content: 'max-h-[88dvh] rounded-t-lg bg-[color:var(--ui-bg)]',
      body: 'overflow-y-auto px-4 pb-[max(1rem,var(--native-safe-area-bottom))]',
      header: 'px-4 pt-3',
      footer: 'px-4 pb-[max(1rem,var(--native-safe-area-bottom))]'
    }"
  >
    <slot name="trigger" />

    <template v-if="title || description || $slots.actions" #header>
      <div class="flex min-h-11 items-start gap-3">
        <div class="min-w-0 flex-1">
          <h2 v-if="title" class="text-base font-semibold text-highlighted">
            {{ title }}
          </h2>
          <p v-if="description" class="mt-1 text-sm text-muted">
            {{ description }}
          </p>
        </div>
        <slot name="actions" />
      </div>
    </template>

    <template #body>
      <slot />
    </template>

    <template v-if="$slots.footer" #footer>
      <slot name="footer" />
    </template>
  </UDrawer>
</template>
