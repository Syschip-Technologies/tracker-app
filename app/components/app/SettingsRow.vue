<!--
  Invariants:
  The settings row for sections composed once for both platforms (Your data and account, Plan and usage). Web: the
  OptionsModal label/control grid (145px label column, stacked when narrow, border between rows). Mobile: a
  MobileSettingsControlRow-shaped row inside a MobileRowGroup (title and muted detail, control on the right, stacked
  when the row is <= 17.5rem; slotted buttons keep a 44px pill target). `body` holds full-width content under the row
  (inputs, checkboxes, progress, lists). `live` makes the text a polite status region; `tone="warning"` colours the
  detail for states that need action. `platform` overrides the shell for callers that receive it as a prop.
-->
<script setup lang="ts">
const props = defineProps<{
  /** Web label column; also the mobile title when no `title` is given. */
  label: string
  title?: string
  detail?: string
  icon?: string
  iconClass?: string
  spin?: boolean
  live?: boolean
  tone?: 'warning'
  platform?: 'web' | 'mobile'
}>()
const { useMobileShell: mobileShell } = useMobileShellRuntime()
const useMobileShell = computed(() => props.platform ? props.platform === 'mobile' : mobileShell.value)
</script>

<template>
  <div
    v-if="useMobileShell"
    class="account-data-row border-b border-[var(--mobile-ledger-divider)] px-3.5 py-3 last:border-b-0"
  >
    <div class="account-data-row__main grid min-h-[38px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-2">
      <div class="min-w-0" :role="live ? 'status' : undefined" :aria-live="live ? 'polite' : undefined">
        <p class="flex items-center gap-1.5 text-sm font-semibold leading-tight text-[var(--mobile-ledger-heading)]">
          <span v-if="icon" class="inline-flex size-4 shrink-0" :class="[iconClass, spin ? 'animate-[spin_0.8s_linear_infinite] motion-reduce:animate-none' : '']" aria-hidden="true">
            <UIcon :name="icon" class="size-4" />
          </span>
          <span class="min-w-0 break-words">{{ title ?? label }}</span>
        </p>
        <p v-if="detail" class="mt-1 text-xs leading-snug" :class="tone === 'warning' ? 'text-warning' : 'text-[var(--mobile-ledger-muted)]'">{{ detail }}</p>
      </div>
      <div
        v-if="$slots.default"
        class="account-data-row__control flex min-w-0 flex-wrap items-center justify-end gap-2 [&_button]:min-h-11 [&_button]:rounded-full"
      >
        <slot />
      </div>
    </div>
    <div v-if="$slots.body" class="mt-3"><slot name="body" /></div>
  </div>

  <div v-else class="grid grid-cols-1 gap-2 border-b border-default/40 py-4.5 last:border-b-0 sm:grid-cols-[145px_minmax(0,1fr)] sm:gap-4">
    <p class="text-sm font-medium text-highlighted sm:pt-1.5">{{ label }}</p>
    <div class="min-w-0 space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div class="min-w-0 flex-1 basis-56" :role="live ? 'status' : undefined" :aria-live="live ? 'polite' : undefined">
          <p v-if="title" class="flex items-center gap-1.5 text-sm font-semibold text-highlighted">
            <span v-if="icon" class="inline-flex size-4 shrink-0" :class="[iconClass, spin ? 'animate-[spin_0.8s_linear_infinite] motion-reduce:animate-none' : '']" aria-hidden="true">
              <UIcon :name="icon" class="size-4" />
            </span>
            <span class="min-w-0 break-words">{{ title }}</span>
          </p>
          <p v-if="detail" class="text-sm" :class="[tone === 'warning' ? 'text-warning' : 'text-muted', title ? 'mt-0.5' : '']">{{ detail }}</p>
        </div>
        <div v-if="$slots.default" class="flex shrink-0 flex-wrap items-center gap-2"><slot /></div>
      </div>
      <slot name="body" />
    </div>
  </div>
</template>

<style scoped>
.account-data-row { container-type: inline-size; }
@container (max-width: 17.5rem) {
  .account-data-row__main { grid-template-columns: minmax(0, 1fr); }
  .account-data-row__control { justify-content: flex-start; }
}
</style>
