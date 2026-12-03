<!--
  Invariants: the one auth surface. Supporting pages (forgot and update password, the email code) pass their title
  (the page's h1) and description as the card header and a back action, which closes the card below the content
  (as Forgot password? closes the login card). The card carries the auth-card view-transition name.
-->
<script setup lang="ts">
const props = withDefaults(defineProps<{
  bodyClass?: string
  title?: string
  description?: string
  backLabel?: string
}>(), {
  bodyClass: '',
  title: '',
  description: '',
  backLabel: ''
})

const emit = defineEmits<{
  back: []
}>()
</script>

<template>
  <UCard
    class="auth-card overflow-hidden !rounded-[1.25rem] !border !border-[var(--auth-border)] !bg-[var(--auth-surface)] !shadow-[var(--auth-card-shadow)]"
    :ui="{ body: `p-4 sm:p-[1.125rem] ${props.bodyClass}` }"
  >
    <header v-if="props.title" class="mb-5">
      <h1 v-if="props.title" class="font-display text-[1.375rem] font-bold leading-tight tracking-[-0.02em] text-[var(--auth-text)]">{{ props.title }}</h1>
      <p v-if="props.description" class="mt-1.5 text-sm leading-[1.45] text-[var(--auth-text-muted)]">{{ props.description }}</p>
    </header>
    <slot />
    <footer v-if="props.backLabel" class="mt-3 flex justify-center">
      <button
        type="button"
        class="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-[var(--auth-text-muted)] transition-colors hover:text-[var(--auth-text)] focus-visible:text-[var(--auth-text)] focus-visible:outline-2 focus-visible:outline-[var(--auth-primary)]"
        @click="emit('back')"
      >
        <UIcon name="i-lucide-arrow-left" class="size-4 shrink-0" aria-hidden="true" />
        {{ props.backLabel }}
      </button>
    </footer>
  </UCard>
</template>
